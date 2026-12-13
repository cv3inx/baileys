import { Boom } from '@hapi/boom';
import { createHash, randomBytes } from 'crypto';
import { proto } from '../../WAProto/index.js';
const baileysVersion = [2, 3000, 1058859589];
import { DisconnectReason } from '../Types/index.js';
import { getAllBinaryNodeChildren, jidDecode } from '../WABinary/index.js';
import { sha256 } from './crypto.js';
export const BufferJSON = {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    replacer: (k, value) => {
        if (Buffer.isBuffer(value) || value instanceof Uint8Array || value?.type === 'Buffer') {
            return { type: 'Buffer', data: Buffer.from(value?.data || value).toString('base64') };
        }
        return value;
    },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    reviver: (_, value) => {
        if (typeof value === 'object' && value !== null && value.type === 'Buffer' && typeof value.data === 'string') {
            return Buffer.from(value.data, 'base64');
        }
        if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
            const keys = Object.keys(value);
            if (keys.length > 0 && keys.every(k => !isNaN(parseInt(k, 10)))) {
                const values = Object.values(value);
                if (values.every(v => typeof v === 'number')) {
                    return Buffer.from(values);
                }
            }
        }
        return value;
    }
};
export const getKeyAuthor = (key, meId = 'me') => (key?.fromMe ? meId : key?.participantAlt || key?.remoteJidAlt || key?.participant || key?.remoteJid) || '';
export const isStringNullOrEmpty = (value) => 
// eslint-disable-next-line eqeqeq
value == null || value === '';
export const writeRandomPadMax16 = (msg) => {
    const pad = randomBytes(1);
    const padLength = (pad[0] & 0x0f) + 1;
    return Buffer.concat([msg, Buffer.alloc(padLength, padLength)]);
};
export const unpadRandomMax16 = (e) => {
    const t = new Uint8Array(e);
    if (0 === t.length) {
        throw new Error('unpadPkcs7 given empty bytes');
    }
    var r = t[t.length - 1];
    if (r > t.length) {
        throw new Error(`unpad given ${t.length} bytes, but pad is ${r}`);
    }
    return new Uint8Array(t.buffer, t.byteOffset, t.length - r);
};
// code is inspired by whatsmeow
export const generateParticipantHashV2 = (participants) => {
    participants.sort();
    const sha256Hash = sha256(Buffer.from(participants.join(''))).toString('base64');
    return '2:' + sha256Hash.slice(0, 6);
};
export const encodeWAMessage = (message) => writeRandomPadMax16(proto.Message.encode(message).finish());
export const generateRegistrationId = () => {
    return Uint16Array.from(randomBytes(2))[0] & 16383;
};
export const encodeBigEndian = (e, t = 4) => {
    let r = e;
    const a = new Uint8Array(t);
    for (let i = t - 1; i >= 0; i--) {
        a[i] = 255 & r;
        r >>>= 8;
    }
    return a;
};
export const toNumber = (t) => typeof t === 'object' && t ? ('toNumber' in t ? t.toNumber() : t.low) : t || 0;
/** unix timestamp of a date in seconds */
export const unixTimestampSeconds = (date = new Date()) => date.getTime() / 1000 | 0;
export const debouncedTimeout = (intervalMs = 1000, task) => {
    let timeout;
    return {
        start: (newIntervalMs, newTask) => {
            task = newTask || task;
            intervalMs = newIntervalMs || intervalMs;
            timeout && clearTimeout(timeout);
            timeout = setTimeout(() => task?.(), intervalMs);
        },
        cancel: () => {
            timeout && clearTimeout(timeout);
            timeout = undefined;
        },
        setTask: (newTask) => (task = newTask),
        setInterval: (newInterval) => (intervalMs = newInterval)
    };
};
export const delay = (ms) => delayCancellable(ms).delay;
export const delayCancellable = (ms) => {
    const stack = new Error().stack;
    let timeout;
    let reject;
    const delay = new Promise((resolve, _reject) => {
        timeout = setTimeout(resolve, ms);
        reject = _reject;
    });
    const cancel = () => {
        clearTimeout(timeout);
        reject(new Boom('Cancelled', {
            statusCode: 500,
            data: {
                stack
            }
        }));
    };
    return { delay, cancel };
};
export async function promiseTimeout(ms, promise) {
    if (!ms) {
        return new Promise(promise);
    }
    const stack = new Error().stack;
    // Create a promise that rejects in <ms> milliseconds
    const { delay, cancel } = delayCancellable(ms);
    const p = new Promise((resolve, reject) => {
        delay
            .then(() => reject(new Boom('Timed Out', {
            statusCode: DisconnectReason.timedOut,
            data: {
                stack
            }
        })))
            .catch(err => reject(err));
        promise(resolve, reject);
    }).finally(cancel);
    return p;
}
// inspired from whatsmeow code
// https://github.com/tulir/whatsmeow/blob/64bc969fbe78d31ae0dd443b8d4c80a5d026d07a/send.go#L42
export const generateMessageIDV2 = () => generateMessageID();
// generate a random ID to attach to a message
export const generateMessageID = () => '3EB0' + randomBytes(18).toString('hex').toUpperCase();
export function bindWaitForEvent(ev, event) {
    return async (check, timeoutMs) => {
        let listener;
        let closeListener;
        await promiseTimeout(timeoutMs, (resolve, reject) => {
            closeListener = ({ connection, lastDisconnect }) => {
                if (connection === 'close') {
                    reject(lastDisconnect?.error || new Boom('Connection Closed', { statusCode: DisconnectReason.connectionClosed }));
                }
            };
            ev.on('connection.update', closeListener);
            listener = async (update) => {
                if (await check(update)) {
                    resolve();
                }
            };
            ev.on(event, listener);
        }).finally(() => {
            ev.off(event, listener);
            ev.off('connection.update', closeListener);
        });
    };
}
export const bindWaitForConnectionUpdate = (ev) => bindWaitForEvent(ev, 'connection.update');
/**
 * utility that fetches latest baileys version from the master branch.
 * Use to ensure your WA connection is always on the latest version
 */
export const fetchLatestBaileysVersion = async (options = {}) => {
    // 1. Try fetching live WhatsApp Web version directly from sw.js (real-time revision)
    try {
        const waWeb = await fetchLatestWaWebVersion(options);
        if (waWeb && Array.isArray(waWeb.version) && waWeb.version.length === 3 && waWeb.version.every(n => Number.isInteger(n))) {
            return waWeb;
        }
    } catch {}

    // 2. Fallback: WPPConnect wa-version tracking registry
    try {
        const res = await fetch('https://raw.githubusercontent.com/wppconnect-team/wa-version/main/versions.json', {
            dispatcher: options.dispatcher,
            headers: options.headers
        });
        if (res.ok) {
            const data = await res.json();
            const verStr = data.currentAlpha || data.currentVersion || (data.versions && data.versions[0]?.version);
            if (verStr) {
                const parts = verStr.split('-')[0].split('.').map(n => parseInt(n, 10));
                if (parts.length === 3 && parts.every(n => Number.isInteger(n))) {
                    return { version: parts, isLatest: true };
                }
            }
        }
    } catch {}

    // 3. Fallback: upstream WhiskeySockets feed if available
    const URL = 'https://raw.githubusercontent.com/WhiskeySockets/Baileys/refs/heads/update-version/stable/src/Defaults/baileys-version.json';
    try {
        const response = await fetch(URL, {
            dispatcher: options.dispatcher,
            method: 'GET',
            headers: options.headers
        });
        if (response.ok) {
            const { version } = await response.json();
            if (Array.isArray(version) && version.length === 3 && version.every(n => Number.isInteger(n))) {
                return {
                    version,
                    isLatest: true
                };
            }
        }
    }
    catch (error) {
        // Continue to fallback
    }

    // 4. Ultimate fallback: updated modern version constant
    return {
        version: baileysVersion,
        isLatest: false
    };
};
/**
 * A utility that fetches the latest web version of whatsapp.
 * Use to ensure your WA connection is always on the latest version
 */
export const fetchLatestWaWebVersion = async (options = {}) => {
    try {
        // Absolute minimal headers required to bypass anti-bot detection
        const defaultHeaders = {
            'sec-fetch-site': 'none',
            'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
        };
        const headers = { ...defaultHeaders, ...options.headers };
        const response = await fetch('https://web.whatsapp.com/sw.js', {
            ...options,
            method: 'GET',
            headers
        });
        if (!response.ok) {
            throw new Boom(`Failed to fetch sw.js: ${response.statusText}`, { statusCode: response.status });
        }
        const data = await response.text();
        const regex = /\\?"client_revision\\?":\s*(\d+)/;
        const match = data.match(regex);
        if (!match?.[1]) {
            return {
                version: baileysVersion,
                isLatest: false,
                error: {
                    message: 'Could not find client revision in the fetched content'
                }
            };
        }
        const clientRevision = match[1];
        return {
            version: [2, 3000, +clientRevision],
            isLatest: true
        };
    }
    catch (error) {
        return {
            version: baileysVersion,
            isLatest: false,
            error
        };
    }
};
/** unique message tag prefix for MD clients */
export const generateMdTagPrefix = () => {
    const bytes = randomBytes(4);
    return `${bytes.readUInt16BE()}.${bytes.readUInt16BE(2)}-`;
};
const STATUS_MAP = {
    sender: proto.WebMessageInfo.Status.SERVER_ACK,
    played: proto.WebMessageInfo.Status.PLAYED,
    read: proto.WebMessageInfo.Status.READ,
    'read-self': proto.WebMessageInfo.Status.READ
};
/**
 * Given a type of receipt, returns what the new status of the message should be
 * @param type type from receipt
 */
export const getStatusFromReceiptType = (type) => {
    const status = STATUS_MAP[type];
    if (typeof type === 'undefined') {
        return proto.WebMessageInfo.Status.DELIVERY_ACK;
    }
    return status;
};
const CODE_MAP = {
    conflict: DisconnectReason.connectionReplaced,
    'system-shutdown': DisconnectReason.restartRequired,
    'reconnect': DisconnectReason.restartRequired,
    'service_unavailable': DisconnectReason.unavailableService,
    'device_removed': DisconnectReason.loggedOut,
    'user_removed': DisconnectReason.loggedOut,
    'connection_lost': DisconnectReason.connectionLost,
    'timeout': DisconnectReason.timedOut,
    'bad-mac': DisconnectReason.badSession,
    'bad-session': DisconnectReason.badSession
};
/**
 * Stream errors generally provide a reason, map that to a baileys DisconnectReason
 * @param reason the string reason given, eg. "conflict"
 */
export const getErrorCodeFromStreamError = (node) => {
    const [reasonNode] = getAllBinaryNodeChildren(node);
    let reason = reasonNode?.tag || 'unknown';
    // Must NEVER default to DisconnectReason.badSession (500) for unknown stream errors.
    // WhatsApp sends transient stream resets that are not corrupt sessions.
    // Stream code 516 or 515 is sent by WhatsApp server for restartRequired.
    const rawCode = +(node.attrs.code || 0);
    const isRestart = rawCode === 516 || rawCode === 515 || reason === 'system-shutdown' || reason === 'reconnect';
    const statusCode = isRestart ? DisconnectReason.restartRequired : (rawCode || CODE_MAP[reason] || DisconnectReason.restartRequired);
    if (statusCode === DisconnectReason.restartRequired || isRestart) {
        reason = 'restart required';
    }
    return {
        reason,
        statusCode
    };
};
export const getCallStatusFromNode = ({ tag, attrs }) => {
    let status;
    switch (tag) {
        case 'offer':
        case 'offer_notice':
            status = 'offer';
            break;
        case 'terminate':
            // map the known end-call reasons to distinct statuses
            switch (attrs.reason) {
                case 'timeout':
                case 'Timeout':
                    status = 'timeout';
                    break;
                case 'RejectDoNotDisturb':
                    status = 'reject_do_not_disturb';
                    break;
                case 'MicPermissionDenied':
                    status = 'mic_permission_denied';
                    break;
                case 'CameraPermissionDenied':
                    status = 'camera_permission_denied';
                    break;
                case 'RemoteBusy':
                    status = 'remote_busy';
                    break;
                case 'RemoteOffline':
                    status = 'remote_offline';
                    break;
                default:
                    //fired when accepted/rejected/caller hangs up
                    status = 'terminate';
                    break;
            }
            break;
        case 'preaccept':
            status = 'preaccept';
            break;
        case 'transport':
            status = 'transport';
            break;
        case 'relaylatency':
            status = 'relaylatency';
            break;
        case 'reject':
            status = 'reject';
            break;
        case 'accept':
            status = 'accept';
            break;
        case 'accept_ack':
            status = 'accept_ack';
            break;
        case 'enc-rekey':
        case 'enc_rekey':
            status = 'enc_rekey';
            break;
        case 'peer_state':
            status = 'peer_state';
            break;
        case 'group_info':
            status = 'group_info';
            break;
        case 'video_state':
            status = 'video_state';
            break;
        case 'video_state_ack':
            status = 'video_state_ack';
            break;
        case 'flow_control':
            status = 'flow_control';
            break;
        case 'mute_v2':
            status = 'mute';
            break;
        case 'waiting_room_request':
            status = 'waiting_room_request';
            break;
        default:
            status = 'ringing';
            break;
    }
    return status;
};
const UNEXPECTED_SERVER_CODE_TEXT = 'Unexpected server response: ';
export const getCodeFromWSError = (error) => {
    let statusCode = 500;
    if (error?.message?.includes(UNEXPECTED_SERVER_CODE_TEXT)) {
        const code = +error?.message.slice(UNEXPECTED_SERVER_CODE_TEXT.length);
        if (!Number.isNaN(code) && code >= 400) {
            statusCode = code;
        }
    }
    else if (
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    error?.code?.startsWith('E') ||
        error?.message?.includes('timed out')) {
        // handle ETIMEOUT, ENOTFOUND etc
        statusCode = 408;
    }
    return statusCode;
};
/**
 * Is the given platform WA business
 * @param platform AuthenticationCreds.platform
 */
export const isWABusinessPlatform = (platform) => {
    return platform === 'smbi' || platform === 'smba';
};
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function trimUndefined(obj) {
    for (const key in obj) {
        if (typeof obj[key] === 'undefined') {
            delete obj[key];
        }
    }
    return obj;
}
const CROCKFORD_CHARACTERS = '123456789ABCDEFGHJKLMNPQRSTVWXYZ';
/** Trim and upcase a pairing code: the phone upcases what the user types before deriving its key. */
export const normalizePairingCode = (code) => String(code ?? '').trim().toUpperCase();
/**
 * Characters in a custom pairing code that fall outside the alphabet WhatsApp draws link codes
 * from. 0, I, O and U are absent from it on purpose - they are the glyphs a person mistypes - so
 * a code containing them is one the phone may normalize before deriving its key, while we derive
 * ours from the literal string. The keys then differ, the primary device cannot decrypt our
 * wrapped ephemeral key, and the user sees "Couldn't link device" with nothing logged either side.
 *
 * Whether WhatsApp really normalizes is not something this library can observe, so this only
 * reports; the caller warns. Note L IS in this alphabet even though standard Crockford drops it,
 * so it must never be folded into 1.
 */
export const invalidPairingCodeChars = (code) => [
    ...new Set([...normalizePairingCode(code)].filter(c => !CROCKFORD_CHARACTERS.includes(c)))
];
/** The characters WhatsApp's own generated pairing codes are built from. */
export const PAIRING_CODE_ALPHABET = CROCKFORD_CHARACTERS;
export function bytesToCrockford(buffer) {
    let value = 0;
    let bitCount = 0;
    const crockford = [];
    for (const element of buffer) {
        value = (value << 8) | (element & 0xff);
        bitCount += 8;
        while (bitCount >= 5) {
            crockford.push(CROCKFORD_CHARACTERS.charAt((value >>> (bitCount - 5)) & 31));
            bitCount -= 5;
        }
    }
    if (bitCount > 0) {
        crockford.push(CROCKFORD_CHARACTERS.charAt((value << (5 - bitCount)) & 31));
    }
    return crockford.join('');
}
export function encodeNewsletterMessage(message) {
    return proto.Message.encode(message).finish();
}
export function runDetached(work, logger, context = {}) {
    Promise.resolve()
        .then(work)
        .catch(err => {
            logger?.error?.({ ...context, err }, 'runDetached: detached work rejected');
        });
}
//# sourceMappingURL=generics.js.map
