import { Boom } from '@hapi/boom';
import { spawn } from 'child_process';
import * as Crypto from 'crypto';
import { once } from 'events';
import { createReadStream, createWriteStream, promises as fs, WriteStream } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { pipeline, Readable, Transform } from 'stream';
import { URL } from 'url';
import { proto } from '../../WAProto/index.js';
import { DEFAULT_ORIGIN, MEDIA_HKDF_KEY_MAPPING, MEDIA_PATH_MAP, NEWSLETTER_MEDIA_PATH_MAP } from '../Defaults/index.js';
import { getBinaryNodeChild, getBinaryNodeChildBuffer, jidNormalizedUser } from '../WABinary/index.js';
import { aesDecryptGCM, aesEncryptGCM, hkdf } from './crypto.js';
import { generateMessageIDV2 } from './generics.js';
const getTmpFilesDirectory = () => tmpdir();
let imageProcessingLibrary;
export const getImageProcessingLibrary = async () => {
    if (imageProcessingLibrary) {
        return imageProcessingLibrary;
    }
    //@ts-ignore
    const [sharp, image, jimp] = await Promise.all([
        import('sharp').catch(() => { }),
        import('@napi-rs/image').catch(() => { }),
        import('jimp').catch(() => { })
    ]);
    if (sharp) {
        imageProcessingLibrary = { sharp };
    }
    else if (image) {
        imageProcessingLibrary = { image };
    }
    else if (jimp) {
        imageProcessingLibrary = { jimp };
    }
    else {
        throw new Boom('No image processing library available');
    }
    return imageProcessingLibrary;
};
/** WebP header bytes needed to tell whether the file is animated */
const WEBP_ANIMATION_HEADER_LENGTH = 21;
/**
 * Same check as WA Web's WAWebWebp.isAnimatedWebp: a RIFF/WEBP file whose first
 * chunk is VP8X, with the animation bit (0x02) set in the VP8X flags byte.
 */
export const isAnimatedWebp = (buffer) => buffer.length >= WEBP_ANIMATION_HEADER_LENGTH &&
    buffer.toString('latin1', 0, 4) === 'RIFF' &&
    buffer.toString('latin1', 8, 12) === 'WEBP' &&
    buffer.toString('latin1', 12, 16) === 'VP8X' &&
    (buffer[20] & 0x02) !== 0;
export const hkdfInfoKey = (type) => {
    const hkdfInfo = MEDIA_HKDF_KEY_MAPPING[type];
    return `WhatsApp ${hkdfInfo} Keys`;
};
export const getRawMediaUploadData = async (media, mediaType, logger) => {
    const { stream } = await getStream(media);
    logger?.debug('got stream for raw upload');
    const hasher = Crypto.createHash('sha256');
    const filePath = join(tmpdir(), mediaType + generateMessageIDV2());
    const fileWriteStream = createWriteStream(filePath);
    let fileLength = 0;
    try {
        for await (const data of stream) {
            fileLength += data.length;
            hasher.update(data);
            if (!fileWriteStream.write(data)) {
                await once(fileWriteStream, 'drain');
            }
        }
        fileWriteStream.end();
        await once(fileWriteStream, 'finish');
        stream.destroy();
        const fileSha256 = hasher.digest();
        logger?.debug('hashed data for raw upload');
        return {
            filePath: filePath,
            fileSha256,
            fileLength
        };
    }
    catch (error) {
        fileWriteStream.destroy();
        stream.destroy();
        try {
            await fs.unlink(filePath);
        }
        catch {
            //
        }
        throw error;
    }
};
/** generates all the keys required to encrypt/decrypt & sign a media message */
export async function getMediaKeys(buffer, mediaType) {
    if (!buffer) {
        throw new Boom('Cannot derive from empty media key');
    }
    if (typeof buffer === 'string') {
        buffer = Buffer.from(buffer.replace('data:;base64,', ''), 'base64');
    }
    // expand using HKDF to 112 bytes, also pass in the relevant app info
    const expandedMediaKey = hkdf(buffer, 112, { info: hkdfInfoKey(mediaType) });
    return {
        iv: expandedMediaKey.slice(0, 16),
        cipherKey: expandedMediaKey.slice(16, 48),
        macKey: expandedMediaKey.slice(48, 80)
    };
}
/**
 * Builds the per-64 KiB HMAC sidecar required by WhatsApp sound stickers.
 * The audio is encrypted again with the upload media key and verified against
 * fileEncSha256 so a sidecar can never be attached to mismatched media.
 */
export async function createAudioStreamingSidecar(audio, mediaKey, expectedEncryptedHash) {
    if (!(Buffer.isBuffer(audio) || audio instanceof Uint8Array) || !audio.length || !mediaKey?.length || !expectedEncryptedHash?.length) {
        throw new Boom('Incomplete sound sticker audio metadata', { statusCode: 400 });
    }
    const source = Buffer.from(audio);
    const { iv, cipherKey, macKey } = await getMediaKeys(Buffer.from(mediaKey), 'audio');
    const cipher = Crypto.createCipheriv('aes-256-cbc', cipherKey, iv);
    const encrypted = Buffer.concat([cipher.update(source), cipher.final()]);
    const mac = Crypto.createHmac('sha256', macKey)
        .update(iv)
        .update(encrypted)
        .digest()
        .subarray(0, 10);
    const encryptedHash = Crypto.createHash('sha256').update(encrypted).update(mac).digest();
    const expectedHash = Buffer.from(expectedEncryptedHash);
    if (encryptedHash.length !== expectedHash.length || !Crypto.timingSafeEqual(encryptedHash, expectedHash)) {
        throw new Boom('Sound sticker audio does not match uploaded media', { statusCode: 400 });
    }
    const sidecar = [];
    const chunkSize = 64 * 1024;
    for (let start = 0; start < encrypted.length; start += chunkSize) {
        const previous = start === 0 ? iv : encrypted.subarray(start - 16, start);
        const chunk = encrypted.subarray(start, start + chunkSize);
        sidecar.push(Crypto.createHmac('sha256', macKey)
            .update(previous)
            .update(chunk)
            .digest()
            .subarray(0, 10));
    }
    return Buffer.concat(sidecar);
}
/** Extracts video thumb using FFMPEG */
export const extractVideoThumb = async (path, time, size) => {
    const ffmpeg = spawn('ffmpeg', [
        '-loglevel', 'error',
        '-ss', String(time),
        '-i', path,
        '-an', '-sn', '-dn',
        '-map_metadata', '-1',
        '-vf', `scale=${size.width}:-1`,
        '-frames:v', '1',
        '-c:v', 'mjpeg',
        '-f', 'image2pipe',
        'pipe:1'
    ], {
        stdio: ['ignore', 'pipe', 'pipe']
    });
    let buffer = Buffer.alloc(0);
    const stderrChunks = [];
    ffmpeg.stdout.on('data', (chunk) => {
        buffer = Buffer.concat([buffer, chunk]);
    });
    ffmpeg.stderr.on('data', (chunk) => stderrChunks.push(chunk));
    const [code] = await once(ffmpeg, 'close');
    if (code !== 0) {
        throw new Boom(`FFmpeg failed (code ${code}):\n` +
            Buffer.concat(stderrChunks).toString('utf8'));
    }
    return buffer;
};
export const extractImageThumb = async (bufferOrFilePath, width = 32) => {
    // TODO: Move entirely to sharp, removing jimp as it supports readable streams
    // This will have positive speed and performance impacts as well as minimizing RAM usage.
    if (bufferOrFilePath instanceof Readable) {
        bufferOrFilePath = await toBuffer(bufferOrFilePath);
    }
    const lib = await getImageProcessingLibrary();
    if ('sharp' in lib && lib.sharp?.default) {
        const img = lib.sharp.default(bufferOrFilePath);
        const dimensions = await img.metadata();
        const buffer = await img.resize(width).jpeg({ quality: 50 }).toBuffer();
        return {
            buffer,
            original: {
                width: dimensions.width,
                height: dimensions.height
            }
        };
    }
    else if ('image' in lib && lib.image?.Transformer) {
        if (!Buffer.isBuffer(bufferOrFilePath)) {
            bufferOrFilePath = await fs.readFile(bufferOrFilePath);
        }
        const img = new lib.image.Transformer(bufferOrFilePath);
        const dimensions = await img.metadata();
        const buffer = await img.resize(width, undefined, 0).jpeg(50);
        return {
            buffer,
            original: {
                width: dimensions.width,
                height: dimensions.height
            }
        };
    }
    else if ('jimp' in lib && lib.jimp?.Jimp) {
        const jimp = await lib.jimp.Jimp.read(bufferOrFilePath);
        const dimensions = {
            width: jimp.width,
            height: jimp.height
        };
        const buffer = await jimp
            .resize({ w: width, mode: lib.jimp.ResizeStrategy.BILINEAR })
            .getBuffer('image/jpeg', { quality: 50 });
        return {
            buffer,
            original: dimensions
        };
    }
    else {
        throw new Boom('No image processing library available');
    }
};
export const encodeBase64EncodedStringForUpload = (b64) => encodeURIComponent(b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/\=+$/, ''));
export const generateProfilePicture = async (mediaUpload, dimensions) => {
    let buffer;
    const { width: w = 720, height: h = 720 } = dimensions || {};
    if (Buffer.isBuffer(mediaUpload)) {
        buffer = mediaUpload;
    }
    else {
        // Use getStream to handle all WAMediaUpload types (Buffer, Stream, URL)
        const { stream } = await getStream(mediaUpload);
        // Convert the resulting stream to a buffer
        buffer = await toBuffer(stream);
    }
    const lib = await getImageProcessingLibrary();
    let img;
    if ('sharp' in lib && lib.sharp?.default) {
        img = lib.sharp
            .default(buffer)
            .resize(w, h)
            .jpeg({
            quality: 80
        })
            .toBuffer();
    }
    else if ('image' in lib && lib.image?.Transformer) {
        img = new lib.image
            .Transformer(buffer)
            .resize(w, h, 0)
            .jpeg(80);
    }
    else if ('jimp' in lib && lib.jimp?.Jimp) {
        const jimp = await lib.jimp.Jimp.read(buffer);
        const min = Math.min(jimp.width, jimp.height);
        const cropped = jimp.crop({ x: 0, y: 0, w: min, h: min });
        img = cropped.resize({ w, h, mode: lib.jimp.ResizeStrategy.BILINEAR }).getBuffer('image/jpeg', { quality: 80 });
    }
    else {
        throw new Boom('No image processing library available');
    }
    return {
        img: await img
    };
};
/** gets the SHA256 of the given media message */
export const mediaMessageSHA256B64 = (message) => {
    const media = Object.values(message)[0];
    return media?.fileSha256 && Buffer.from(media.fileSha256).toString('base64');
};
export async function getAudioDuration(buffer) {
    const musicMetadata = await import('music-metadata');
    let metadata;
    const options = {
        duration: true
    };
    if (Buffer.isBuffer(buffer)) {
        metadata = await musicMetadata.parseBuffer(buffer, undefined, options);
    }
    else if (typeof buffer === 'string') {
        metadata = await musicMetadata.parseFile(buffer, options);
    }
    else {
        metadata = await musicMetadata.parseStream(buffer, undefined, options);
    }
    return metadata.format.duration;
}
/**
  referenced from and modifying https://github.com/wppconnect-team/wa-js/blob/main/src/chat/functions/prepareAudioWaveform.ts
 */
export async function getAudioWaveform(buffer, logger) {
    try {
        // @ts-ignore
        const { default: decoder } = await import('audio-decode');
        let audioData;
        if (Buffer.isBuffer(buffer)) {
            audioData = buffer;
        }
        else if (typeof buffer === 'string') {
            const rStream = createReadStream(buffer);
            audioData = await toBuffer(rStream);
        }
        else {
            audioData = await toBuffer(buffer);
        }
        const audioBuffer = await decoder(audioData);
        const rawData = audioBuffer.getChannelData(0); // We only need to work with one channel of data
        const samples = 64; // Number of samples we want to have in our final data set
        const blockSize = Math.floor(rawData.length / samples); // the number of samples in each subdivision
        const filteredData = [];
        for (let i = 0; i < samples; i++) {
            const blockStart = blockSize * i; // the location of the first sample in the block
            let sum = 0;
            for (let j = 0; j < blockSize; j++) {
                sum = sum + Math.abs(rawData[blockStart + j]); // find the sum of all the samples in the block
            }
            filteredData.push(sum / blockSize); // divide the sum by the block size to get the average
        }
        // This guarantees that the largest data point will be set to 1, and the rest of the data will scale proportionally.
        const multiplier = Math.pow(Math.max(...filteredData), -1);
        const normalizedData = filteredData.map(n => n * multiplier);
        // Generate waveform like WhatsApp
        const waveform = new Uint8Array(normalizedData.map(n => Math.floor(100 * n)));
        return waveform;
    }
    catch (e) {
        logger?.debug('Failed to generate waveform: ' + e);
    }
}
export const toReadable = (buffer) => {
    const readable = new Readable({ read: () => { } });
    readable.push(buffer);
    readable.push(null);
    return readable;
};
export const toBuffer = async (stream) => {
    const chunks = [];
    for await (const chunk of stream) {
        chunks.push(chunk);
    }
    stream.destroy();
    return Buffer.concat(chunks);
};
export const getStream = async (item, opts) => {
    if (Buffer.isBuffer(item)) {
        return { stream: toReadable(item), type: 'buffer' };
    }
    if ('stream' in item) {
        return { stream: item.stream, type: 'readable' };
    }
    const urlStr = item.url.toString();
    if (urlStr.startsWith('data:')) {
        const buffer = Buffer.from(urlStr.split(',')[1], 'base64');
        return { stream: toReadable(buffer), type: 'buffer' };
    }
    if (urlStr.startsWith('http://') || urlStr.startsWith('https://')) {
        return { stream: await getHttpStream(item.url, opts), type: 'remote' };
    }
    return { stream: createReadStream(item.url), type: 'file' };
};
/** generates a thumbnail for a given media, if required */
export async function generateThumbnail(file, mediaType, options) {
    let thumbnail;
    let originalImageDimensions;
    if (mediaType === 'image') {
        const { buffer, original } = await extractImageThumb(file);
        thumbnail = buffer.toString('base64');
        if (original.width && original.height) {
            originalImageDimensions = {
                width: original.width,
                height: original.height
            };
        }
    }
    else if (mediaType === 'video') {
        try {
            const buff = await extractVideoThumb(file, '00:00:00', { width: 32, height: 32 });
            thumbnail = buff.toString('base64');
        }
        catch (err) {
            options.logger?.debug('could not generate video thumb: ' + err);
        }
    }
    return {
        thumbnail,
        originalImageDimensions
    };
}
const MAX_MEDIA_REDIRECTS = 5;
const MAX_DEFAULT_REDIRECTS = 20;
const isFetchDispatcher = (agent) => typeof agent?.dispatch === 'function';
const getHttpStreamWithNodeHttp = async (url, options) => {
    const { agent, isAllowedRedirect } = options;
    let current = new URL(url.toString());
    const initialOrigin = current.origin;
    const maxRedirects = isAllowedRedirect ? MAX_MEDIA_REDIRECTS : MAX_DEFAULT_REDIRECTS;
    for (let redirects = 0;; redirects++) {
        if (current.protocol !== 'https:' && current.protocol !== 'http:') {
            throw new Boom(`Unsupported protocol in ${current.protocol}`, { statusCode: 400, data: { url } });
        }
        const headers = new Headers(options.headers);
        if (current.origin !== initialOrigin) {
            // credentials are for the original host only
            headers.delete('authorization');
            headers.delete('cookie');
            headers.delete('proxy-authorization');
        }
        const requestHeaders = {};
        headers.forEach((value, key) => {
            requestHeaders[key] = value;
        });
        const httpModule = current.protocol === 'https:' ? await import('https') : await import('http');
        const res = await new Promise((resolve, reject) => {
            let settled = false;
            let responseRef;
            const request = httpModule.request(current, {
                method: 'GET',
                headers: requestHeaders,
                agent,
                signal: options.signal ?? undefined
            }, response => {
                settled = true;
                responseRef = response;
                response.on('close', () => {
                    if (!response.complete) {
                        request.destroy();
                    }
                });
                resolve(response);
            });
            request.on('error', err => {
                if (!settled) {
                    settled = true;
                    reject(err);
                }
                else if (responseRef && !responseRef.destroyed) {
                    responseRef.destroy(err);
                }
            });
            request.on('close', () => {
                if (!settled) {
                    settled = true;
                    reject(new Boom('Media request closed without a response', { statusCode: 502 }));
                }
            });
            request.end();
        });
        const status = res.statusCode ?? 0;
        const locationHeader = res.headers.location;
        const location = Array.isArray(locationHeader) ? locationHeader[0] : locationHeader;
        // only fetch's redirect statuses; a 304 with a Location is not a redirect
        if ([301, 302, 303, 307, 308].includes(status) && location) {
            res.resume();
            const next = new URL(location, current);
            if (redirects >= maxRedirects || (isAllowedRedirect && !isAllowedRedirect(next))) {
                throw new Boom(isAllowedRedirect ? 'Media redirect is not allowed' : `Too many redirects fetching ${url}`, {
                    statusCode: 400,
                    data: { url: next.host }
                });
            }
            current = next;
            continue;
        }
        if (status < 200 || status >= 300) {
            res.resume();
            // Boom only accepts error status codes (400+); report other non-2xx statuses (e.g. 304) as 502
            throw new Boom(`Failed to fetch stream from ${url}`, {
                statusCode: status >= 400 ? status : 502,
                data: { url, status }
            });
        }
        return res;
    }
};
export const getHttpStream = async (url, options = {}) => {
    const { isAllowedRedirect, agent } = options;
    if (agent && !isFetchDispatcher(agent)) {
        return getHttpStreamWithNodeHttp(url, { ...options, agent });
    }
    const dispatcher = options.dispatcher ?? (isFetchDispatcher(agent) ? agent : undefined);
    let current = new URL(url.toString());
    const initialOrigin = current.origin;
    let response;
    for (let redirects = 0;; redirects++) {
        const headers = new Headers(options.headers);
        if (current.origin !== initialOrigin) {
            // credentials are for the original host only
            headers.delete('authorization');
            headers.delete('cookie');
            headers.delete('proxy-authorization');
        }
        response = await fetch(current.toString(), {
            dispatcher,
            method: 'GET',
            headers,
            signal: options.signal,
            redirect: isAllowedRedirect ? 'manual' : 'follow'
        });
        const location = response.headers.get('location');
        // only fetch's redirect statuses; a 304 with a Location is not a redirect
        if (!isAllowedRedirect || ![301, 302, 303, 307, 308].includes(response.status) || !location) {
            break;
        }
        await response.body?.cancel();
        const next = new URL(location, current);
        if (redirects >= MAX_MEDIA_REDIRECTS || !isAllowedRedirect(next)) {
            throw new Boom('Media redirect is not allowed', { statusCode: 400, data: { url: next.host } });
        }
        current = next;
    }
    if (!response.ok) {
        throw new Boom(`Failed to fetch stream from ${url}`, { statusCode: response.status, data: { url } });
    }
    // @ts-ignore Node18+ Readable.fromWeb exists
    return response.body instanceof Readable ? response.body : Readable.fromWeb(response.body);
};
export const encryptedStream = async (media, mediaType, { logger, saveOriginalFileIfRequired, opts, mediaKey: givenMediaKey } = {}) => {
    const { stream, type } = await getStream(media, opts);
    logger?.debug('fetched media stream');
    const mediaKey = givenMediaKey ? Buffer.from(givenMediaKey) : Crypto.randomBytes(32);
    const { cipherKey, iv, macKey } = await getMediaKeys(mediaKey, mediaType);
    const encFilePath = join(getTmpFilesDirectory(), mediaType + generateMessageIDV2() + '-enc');
    const encFileWriteStream = createWriteStream(encFilePath);
    let originalFileStream;
    let originalFilePath;
    if (saveOriginalFileIfRequired) {
        originalFilePath = join(getTmpFilesDirectory(), mediaType + generateMessageIDV2() + '-original');
        originalFileStream = createWriteStream(originalFilePath);
    }
    let fileLength = 0;
    const aes = Crypto.createCipheriv('aes-256-cbc', cipherKey, iv);
    const hmac = Crypto.createHmac('sha256', macKey).update(iv);
    const sha256Plain = Crypto.createHash('sha256');
    const sha256Enc = Crypto.createHash('sha256');
    const onChunk = async (buff) => {
        sha256Enc.update(buff);
        hmac.update(buff);
        // Handle backpressure: if write returns false, wait for drain
        if (!encFileWriteStream.write(buff)) {
            await once(encFileWriteStream, 'drain');
        }
    };
    try {
        for await (const data of stream) {
            fileLength += data.length;
            if (type === 'remote' &&
                opts?.maxContentLength &&
                fileLength + data.length > opts.maxContentLength) {
                throw new Boom(`content length exceeded when encrypting "${type}"`, {
                    data: { media, type }
                });
            }
            if (originalFileStream) {
                if (!originalFileStream.write(data)) {
                    await once(originalFileStream, 'drain');
                }
            }
            sha256Plain.update(data);
            await onChunk(aes.update(data));
        }
        await onChunk(aes.final());
        const mac = hmac.digest().slice(0, 10);
        sha256Enc.update(mac);
        const fileSha256 = sha256Plain.digest();
        const fileEncSha256 = sha256Enc.digest();
        encFileWriteStream.write(mac);
        const encFinishPromise = once(encFileWriteStream, 'finish');
        const originalFinishPromise = originalFileStream ? once(originalFileStream, 'finish') : Promise.resolve();
        encFileWriteStream.end();
        originalFileStream?.end?.();
        stream.destroy();
        // Wait for write streams to fully flush to disk
        // This helps reduce memory pressure by allowing OS to release buffers
        await encFinishPromise;
        await originalFinishPromise;
        logger?.debug('encrypted data successfully');
        return {
            mediaKey,
            originalFilePath,
            encFilePath,
            mac,
            fileEncSha256,
            fileSha256,
            fileLength
        };
    }
    catch (error) {
        // destroy all streams with error
        encFileWriteStream.destroy();
        originalFileStream?.destroy?.();
        aes.destroy();
        hmac.destroy();
        sha256Plain.destroy();
        sha256Enc.destroy();
        stream.destroy();
        try {
            await fs.unlink(encFilePath);
            if (originalFilePath) {
                await fs.unlink(originalFilePath);
            }
        }
        catch (err) {
            logger?.error({ err }, 'failed deleting tmp files');
        }
        throw error;
    }
};
export const DEF_MEDIA_HOST = 'mmg.whatsapp.net';
const AES_CHUNK_SIZE = 16;
const toSmallestChunkSize = (num) => {
    return Math.floor(num / AES_CHUNK_SIZE) * AES_CHUNK_SIZE;
};
const invalidMediaUrl = (message) => new Boom(message, { statusCode: 400 });
export const getUrlFromDirectPath = (directPath, host = DEF_MEDIA_HOST) => {
    // Message paths must stay on the selected media host.
    if (typeof directPath !== 'string' || !directPath.startsWith('/') || directPath.startsWith('//')) {
        throw invalidMediaUrl('Invalid media directPath');
    }
    const url = `https://${host}${directPath}`;
    let parsed;
    let expectedHost;
    try {
        parsed = new URL(url);
        expectedHost = new URL(`https://${host}`).host;
    }
    catch {
        throw invalidMediaUrl('Invalid media URL');
    }
    if (parsed.protocol !== 'https:' || parsed.host !== expectedHost) {
        throw invalidMediaUrl('Invalid media URL');
    }
    return url;
};
// Some media messages (stickers, voice notes, images) carry a `url` on `a.whatsapp.net`,
// which doesn't resolve. Their `directPath` is valid, so it must go to the default host.
const PLACEHOLDER_MEDIA_HOST = 'a.whatsapp.net';
const MEDIA_HOST_DOMAIN = 'whatsapp.net';
/** Whether a host may serve WhatsApp media. Only WhatsApp's own domain is accepted. */
export const isWhatsAppMediaHost = (host) => {
    const hostname = host.toLowerCase();
    return hostname !== PLACEHOLDER_MEDIA_HOST && hostname.endsWith(`.${MEDIA_HOST_DOMAIN}`);
};
/**
 * Parses a media URL carried by a message and returns it only if it is an https URL
 * on a WhatsApp media host, with no port and no credentials.
 * Message content is controlled by the sender, so anything else is ignored.
 */
const parseTrustedMediaUrl = (url, trustedHost) => {
    if (!url)
        return undefined;
    try {
        const parsed = new URL(url);
        if (parsed.protocol !== 'https:' ||
            parsed.port ||
            parsed.username ||
            parsed.password ||
            (!isWhatsAppMediaHost(parsed.hostname) && parsed.host !== trustedHost)) {
            return undefined;
        }
        return parsed;
    }
    catch {
        return undefined;
    }
};
export const downloadContentFromMessage = async ({ mediaKey, directPath, url }, type, opts = {}) => {
    // Host: explicit opt > WhatsApp media host parsed from `url` > DEF_MEDIA_HOST.
    // `url` and `directPath` come from the sender, so neither may pick an arbitrary host.
    // a host the caller passed explicitly (for example its own upload host) is trusted too
    const trustedUrl = parseTrustedMediaUrl(url, opts.host);
    let downloadUrl;
    if (directPath) {
        downloadUrl = getUrlFromDirectPath(directPath, opts.host ?? trustedUrl?.host);
    }
    else if (url) {
        if (!trustedUrl) {
            throw invalidMediaUrl('Media URL is not on a WhatsApp media host');
        }
        downloadUrl = trustedUrl.toString();
    }
    if (!downloadUrl) {
        return Object.assign(Readable.from([]), { __noMedia: true, length: 0 });
    }
    const keys = await getMediaKeys(mediaKey, type);
    return downloadEncryptedContent(downloadUrl, keys, opts);
};
/** WhatsApp media ends with the first 10 bytes of HMAC-SHA256(macKey, iv || ciphertext) */
const MEDIA_MAC_LENGTH = 10;
/**
 * Decrypts and downloads an AES256-CBC encrypted file given the keys.
 * The file is the ciphertext followed by a 10 byte MAC.
 *
 * When the whole file is downloaded and `macKey` is given, the MAC is checked and the
 * stream errors if it does not match. Decrypted bytes are streamed as they arrive, so
 * a consumer reading the stream must treat its data as untrusted until the stream ends
 * without an error. Range downloads (`startByte`/`endByte`) cannot check the MAC.
 * */
export const downloadEncryptedContent = async (downloadUrl, { cipherKey, iv, macKey }, { startByte, endByte, options, agent } = {}) => {
    let bytesFetched = 0;
    let startChunk = 0;
    let firstBlockIsIV = false;
    // if a start byte is specified -- then we need to fetch the previous chunk as that will form the IV
    if (startByte) {
        const chunk = toSmallestChunkSize(startByte || 0);
        if (chunk) {
            startChunk = chunk - AES_CHUNK_SIZE;
            bytesFetched = chunk;
            firstBlockIsIV = true;
        }
    }
    const endChunk = endByte ? toSmallestChunkSize(endByte || 0) + AES_CHUNK_SIZE : undefined;
    const headersInit = options?.headers ? options.headers : undefined;
    const headers = {
        ...(headersInit
            ? Array.isArray(headersInit)
                ? Object.fromEntries(headersInit)
                : headersInit
            : {}),
        Origin: DEFAULT_ORIGIN
    };
    if (startChunk || endChunk) {
        headers.Range = `bytes=${startChunk}-`;
        if (endChunk) {
            headers.Range += endChunk;
        }
    }
    // download the message. Redirects must stay on the same host or a WhatsApp media
    // host, so a redirect can't take the download somewhere the URL check refused.
    const initialHost = new URL(downloadUrl).host;
    const fetched = await getHttpStream(downloadUrl, {
        ...(options || {}),
        ...(agent ? { agent } : {}),
        headers,
        isAllowedRedirect: next => next.protocol === 'https:' &&
            !next.username &&
            !next.password &&
            (next.host === initialHost || (!next.port && isWhatsAppMediaHost(next.hostname)))
    });
    let remainingBytes = Buffer.from([]);
    let aes;
    // the MAC covers the whole file, so it can only be checked on a full download.
    // A Range header the caller set itself also makes this a partial download.
    const isPartial = Boolean(startByte || endByte || Object.keys(headers).some(name => name.toLowerCase() === 'range'));
    const hmac = !isPartial && macKey ? Crypto.createHmac('sha256', macKey).update(iv) : undefined;
    const pushBytes = (bytes, push) => {
        if (startByte || endByte) {
            const start = bytesFetched >= startByte ? undefined : Math.max(startByte - bytesFetched, 0);
            const end = !endByte || bytesFetched + bytes.length < endByte ? undefined : Math.max(endByte - bytesFetched, 0);
            push(bytes.slice(start, end));
            bytesFetched += bytes.length;
        }
        else {
            push(bytes);
        }
    };
    const output = new Transform({
        transform(chunk, _, callback) {
            let data = remainingBytes.length ? Buffer.concat([remainingBytes, chunk]) : chunk;
            // when checking the MAC, hold back the last bytes: they may be the MAC itself
            const reserved = hmac ? MEDIA_MAC_LENGTH : 0;
            const decryptLength = toSmallestChunkSize(Math.max(data.length - reserved, 0));
            remainingBytes = data.slice(decryptLength);
            data = data.slice(0, decryptLength);
            hmac?.update(data);
            if (!aes) {
                if (firstBlockIsIV && data.length < AES_CHUNK_SIZE) {
                    // the IV block has not fully arrived; its bytes wait in remainingBytes
                    callback();
                    return;
                }
                let ivValue = iv;
                if (firstBlockIsIV) {
                    ivValue = data.slice(0, AES_CHUNK_SIZE);
                    data = data.slice(AES_CHUNK_SIZE);
                }
                aes = Crypto.createDecipheriv('aes-256-cbc', cipherKey, ivValue);
                // if an end byte that is not EOF is specified
                // stop auto padding (PKCS7) -- otherwise throws an error for decryption
                if (endByte) {
                    aes.setAutoPadding(false);
                }
            }
            try {
                pushBytes(aes.update(data), b => this.push(b));
                callback();
            }
            catch (error) {
                callback(error);
            }
        },
        final(callback) {
            try {
                if (hmac) {
                    if (remainingBytes.length !== MEDIA_MAC_LENGTH) {
                        throw new Boom('Media file is truncated or malformed', { statusCode: 400 });
                    }
                    const expectedMac = hmac.digest().subarray(0, MEDIA_MAC_LENGTH);
                    if (!Crypto.timingSafeEqual(expectedMac, remainingBytes)) {
                        throw new Boom('Media MAC mismatch', { statusCode: 400 });
                    }
                }
                if (!aes) {
                    throw new Boom('Media file is empty', { statusCode: 400 });
                }
                pushBytes(aes.final(), b => this.push(b));
                callback();
            }
            catch (error) {
                callback(error);
            }
        }
    });
    // pipeline, not pipe: pipe() does not forward a source error, so a connection that
    // drops mid-download raised an 'error' nobody listens to and crashed the process.
    // pipeline() passes it to `output`, where the consumer sees it.
    pipeline(fetched, output, () => { });
    return output;
};
export function extensionForMediaMessage(message) {
    const getExtension = (mimetype) => mimetype.split(';')[0]?.split('/')[1];
    const type = Object.keys(message)[0];
    let extension;
    if (type === 'locationMessage' || type === 'liveLocationMessage' || type === 'productMessage') {
        extension = '.jpeg';
    }
    else {
        const messageContent = message[type];
        extension = getExtension(messageContent.mimetype);
    }
    return extension;
}
const isNodeRuntime = () => {
    return (typeof process !== 'undefined' &&
        process.versions?.node !== null &&
        typeof process.versions.bun === 'undefined' &&
        typeof globalThis.Deno === 'undefined');
};
const DEFAULT_UPLOAD_IDLE_TIMEOUT_MS = 60_000;
export const uploadWithNodeHttp = async ({ url, filePath, headers, timeoutMs = DEFAULT_UPLOAD_IDLE_TIMEOUT_MS, agent }, redirectCount = 0) => {
    if (redirectCount > 5) {
        throw new Error('Too many redirects');
    }
    const parsedUrl = new URL(url);
    const httpModule = parsedUrl.protocol === 'https:' ? await import('https') : await import('http');
    // Get file size for Content-Length header (required for Node.js streaming)
    const fileStats = await fs.stat(filePath);
    const fileSize = fileStats.size;
    return new Promise((resolve, reject) => {
        const req = httpModule.request({
            hostname: parsedUrl.hostname,
            port: parsedUrl.port || (parsedUrl.protocol === 'https:' ? 443 : 80),
            path: parsedUrl.pathname + parsedUrl.search,
            method: 'POST',
            headers: {
                ...headers,
                'Content-Length': fileSize
            },
            agent,
            timeout: timeoutMs
        }, res => {
            // Handle redirects (3xx)
            if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
                res.resume(); // Consume response to free resources
                const newUrl = new URL(res.headers.location, url).toString();
                resolve(uploadWithNodeHttp({
                    url: newUrl,
                    filePath,
                    headers,
                    timeoutMs,
                    agent
                }, redirectCount + 1));
                return;
            }
            let body = '';
            res.on('data', chunk => (body += chunk));
            res.on('end', () => {
                try {
                    resolve(JSON.parse(body));
                }
                catch {
                    resolve(undefined);
                }
            });
        });
        req.on('error', reject);
        req.on('timeout', () => {
            req.destroy();
            reject(new Error('Upload timeout'));
        });
        const stream = createReadStream(filePath);
        req.on('close', () => {
            if (!stream.readableEnded) {
                stream.destroy();
            }
        });
        stream.pipe(req);
        stream.on('error', err => {
            req.destroy();
            reject(err);
        });
    });
};
const uploadWithFetch = async ({ url, filePath, headers, timeoutMs, agent }) => {
    // Convert Node.js Readable to Web ReadableStream
    const nodeStream = createReadStream(filePath);
    const webStream = Readable.toWeb(nodeStream);
    // Native fetch only accepts Undici-style dispatchers, not generic https Agents.
    const dispatcher = typeof agent?.dispatch === 'function' ? agent : undefined;
    const response = await fetch(url, {
        ...(dispatcher ? { dispatcher } : {}),
        method: 'POST',
        body: webStream,
        headers,
        duplex: 'half',
        signal: timeoutMs ? AbortSignal.timeout(timeoutMs) : undefined
    });
    try {
        return (await response.json());
    }
    catch {
        return undefined;
    }
};
/**
 * Uploads media to WhatsApp servers.
 *
 * ## Why we have two upload implementations:
 *
 * Node.js's native `fetch` (powered by undici) has a known bug where it buffers
 * the entire request body in memory before sending, even when using streams.
 * This causes memory issues with large files (e.g., 1GB file = 1GB+ memory usage).
 * See: https://github.com/nodejs/undici/issues/4058
 *
 * Other runtimes (Bun, Deno, browsers) correctly stream the request body without
 * buffering, so we can use the web-standard Fetch API there.
 *
 * ## Future considerations:
 * Once the undici bug is fixed, we can simplify this to use only the Fetch API
 * across all runtimes. Monitor the GitHub issue for updates.
 */
const uploadMedia = async (params, logger) => {
    if (isNodeRuntime()) {
        logger?.debug('Using Node.js https module for upload (avoids undici buffering bug)');
        return uploadWithNodeHttp(params);
    }
    else {
        logger?.debug('Using web-standard Fetch API for upload');
        return uploadWithFetch(params);
    }
};
export const getWAUploadToServer = ({ customUploadHosts, fetchAgent, logger, options }, refreshMediaConn) => {
    return async (filePath, { mediaType, fileEncSha256B64, timeoutMs, newsletter }) => {
        // send a query JSON to obtain the url & auth token to upload our media
        const MAX_UPLOAD_RETRIES = 3;
        for (let attempt = 1; attempt <= MAX_UPLOAD_RETRIES; attempt++) {
            let uploadInfo = await refreshMediaConn(false);
            let urls;
            const hosts = [...customUploadHosts, ...uploadInfo.hosts];
            fileEncSha256B64 = encodeBase64EncodedStringForUpload(fileEncSha256B64);
            const customHeaders = (() => {
                const hdrs = options?.headers;
                if (!hdrs)
                    return {};
                return Array.isArray(hdrs) ? Object.fromEntries(hdrs) : hdrs;
            })();
            const headers = {
                ...customHeaders,
                'Content-Type': 'application/octet-stream',
                Origin: DEFAULT_ORIGIN
            };
            for (const { hostname } of hosts) {
                logger.debug(`uploading to "${hostname}"`);
                const auth = encodeURIComponent(uploadInfo.auth);
                const mediaPathMap = newsletter ? NEWSLETTER_MEDIA_PATH_MAP : MEDIA_PATH_MAP;
                let url = `https://${hostname}${mediaPathMap[mediaType]}/${fileEncSha256B64}?auth=${auth}&token=${fileEncSha256B64}`;
                if (newsletter) {
                    url += '&server_thumb_gen=1';
                    if (mediaType === 'video' || mediaType === 'gif' || mediaType === 'ptv') {
                        url += '&server_transcode=1';
                    }
                }
                let result;
                try {
                    result = await uploadMedia({
                        url,
                        filePath,
                        headers,
                        timeoutMs,
                        agent: fetchAgent
                    }, logger);
                    if (result?.url || result?.direct_path) {
                        urls = {
                            mediaUrl: result.url || result.direct_path,
                            directPath: result.direct_path,
                            meta_hmac: result.meta_hmac,
                            fbid: result.fbid,
                            ts: result.ts,
                            thumbnailDirectPath: result.thumbnail_info?.thumbnail_direct_path,
                            thumbnailSha256: result.thumbnail_info?.thumbnail_sha256
                        };
                        break;
                    }
                    else {
                        uploadInfo = await refreshMediaConn(true);
                        throw new Error(`upload failed, reason: ${JSON.stringify(result)}`);
                    }
                }
                catch (error) {
                    // hosts is customUploadHosts + uploadInfo.hosts, so indexing it by the length
                    // of uploadInfo.hosts alone named the wrong host as last.
                    const isLast = hostname === hosts[hosts.length - 1]?.hostname;
                    logger.warn({ trace: error?.stack, uploadResult: result }, `Error in uploading to ${hostname} ${isLast ? '' : ', retrying...'}`);
                }
            }
            if (!urls) {
                if (attempt < MAX_UPLOAD_RETRIES) {
                    logger.warn(`Media upload failed on all hosts, retrying (${attempt}/${MAX_UPLOAD_RETRIES})...`);
                    await new Promise(r => setTimeout(r, 2000));
                    continue;
                }
                logger.error(`Media upload failed on all hosts after ${MAX_UPLOAD_RETRIES} attempts`);
                return null;
            }
            return urls;
        }
    };
};
const getMediaRetryKey = (mediaKey) => {
    return hkdf(mediaKey, 32, { info: 'WhatsApp Media Retry Notification' });
};
/**
 * Generate a binary node that will request the phone to re-upload the media & return the newly uploaded URL
 */
export const encryptMediaRetryRequest = (key, mediaKey, meId) => {
    const recp = { stanzaId: key.id };
    const recpBuffer = proto.ServerErrorReceipt.encode(recp).finish();
    const iv = Crypto.randomBytes(12);
    const retryKey = getMediaRetryKey(mediaKey);
    const ciphertext = aesEncryptGCM(recpBuffer, retryKey, iv, Buffer.from(key.id));
    const req = {
        tag: 'receipt',
        attrs: {
            id: key.id,
            to: jidNormalizedUser(meId),
            type: 'server-error'
        },
        content: [
            // this encrypt node is actually pretty useless
            // the media is returned even without this node
            // keeping it here to maintain parity with WA Web
            {
                tag: 'encrypt',
                attrs: {},
                content: [
                    { tag: 'enc_p', attrs: {}, content: ciphertext },
                    { tag: 'enc_iv', attrs: {}, content: iv }
                ]
            },
            {
                tag: 'rmr',
                attrs: {
                    jid: key.remoteJid,
                    from_me: (!!key.fromMe).toString(),
                    // @ts-ignore
                    participant: key.participant || undefined
                }
            }
        ]
    };
    return req;
};
export const decodeMediaRetryNode = (node) => {
    const rmrNode = getBinaryNodeChild(node, 'rmr');
    const event = {
        key: {
            id: node.attrs.id,
            remoteJid: rmrNode.attrs.jid,
            fromMe: rmrNode.attrs.from_me === 'true',
            participant: rmrNode.attrs.participant
        }
    };
    const errorNode = getBinaryNodeChild(node, 'error');
    if (errorNode) {
        const errorCode = +errorNode.attrs.code;
        event.error = new Boom(`Failed to re-upload media (${errorCode})`, {
            data: errorNode.attrs,
            statusCode: getStatusCodeForMediaRetry(errorCode)
        });
    }
    else {
        const encryptedInfoNode = getBinaryNodeChild(node, 'encrypt');
        const ciphertext = getBinaryNodeChildBuffer(encryptedInfoNode, 'enc_p');
        const iv = getBinaryNodeChildBuffer(encryptedInfoNode, 'enc_iv');
        if (ciphertext && iv) {
            event.media = { ciphertext, iv };
        }
        else {
            event.error = new Boom('Failed to re-upload media (missing ciphertext)', { statusCode: 404 });
        }
    }
    return event;
};
export const decryptMediaRetryData = ({ ciphertext, iv }, mediaKey, msgId) => {
    const retryKey = getMediaRetryKey(mediaKey);
    const plaintext = aesDecryptGCM(ciphertext, retryKey, iv, Buffer.from(msgId));
    return proto.MediaRetryNotification.decode(plaintext);
};
export const getStatusCodeForMediaRetry = (code) => MEDIA_RETRY_STATUS_MAP[code];
const MEDIA_RETRY_STATUS_MAP = {
    [proto.MediaRetryNotification.ResultType.SUCCESS]: 200,
    [proto.MediaRetryNotification.ResultType.DECRYPTION_ERROR]: 412,
    [proto.MediaRetryNotification.ResultType.NOT_FOUND]: 404,
    [proto.MediaRetryNotification.ResultType.GENERAL_ERROR]: 418
};
//# sourceMappingURL=messages-media.js.map
