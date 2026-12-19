import NodeCache from '@cacheable/node-cache';
import { Boom } from '@hapi/boom';
import { randomBytes } from 'crypto';
import { LRUCache } from 'lru-cache';
import { proto } from '../../WAProto/index.js';
import { BIZ_BOT_SUPPORT_PAYLOAD, DEFAULT_CACHE_TTLS, WA_DEFAULT_EPHEMERAL } from '../Defaults/index.js';
import { aggregateMessageKeysNotFromMe, assertMediaContent, assertMeId, bindWaitForEvent, decryptMediaRetryData, DEF_MEDIA_HOST, delay, downloadContentFromMessage, downloadMediaMessage, encodeNewsletterMessage, encodeSignedDeviceIdentity, encodeWAMessage, encryptMediaRetryRequest, extractDeviceJids, generateMessageIDV2, generateParticipantHashV2, generateWAMessage, generateWAMessageFromContent, getStatusCodeForMediaRetry, getUrlFromDirectPath, getWAUploadToServer, hasValidAlbumMedia, MessageRetryManager, normalizeMessageContent, parseAndInjectE2ESessions, prepareWAMessageMedia, unixTimestampSeconds } from '../Utils/index.js';
import { AssociationType, DisconnectReason, WAMessageStatus } from '../Types/index.js';
import { setBotMessageSecret } from '../Utils/decode-wa-message.js';
import { getBizNodeForMessage } from '../Utils/interactive-messages.js';
import { getUrlInfo } from '../Utils/link-preview.js';
import { makeKeyedMutex, makeMutex } from '../Utils/make-mutex.js';
import { getMessageReportingToken, shouldIncludeReportingToken } from '../Utils/reporting-utils.js';
import { buildScheduledMessageMetaNode, encryptScheduledMessage, getUnschedulableReason, pendingScheduledMessageCacheKey, SCHEDULED_MESSAGE_LIMIT_NACK_CODE, SCHEDULED_MESSAGE_RETENTION_SECONDS, sentScheduledMessageCacheKey } from '../Utils/scheduled-messages.js';
import { buildMergedTcTokenIndexWrite, isTcTokenExpired, resolveIssuanceJid, resolveTcTokenJid, shouldSendNewTcToken, storeTcTokensFromIqResult } from '../Utils/tc-token-utils.js';
import { areJidsSameUser, getBinaryNodeChild, getBinaryNodeChildren, getBizBinaryNode, isHostedLidUser, isHostedPnUser, isJidBot, isJidGroup, isJidMetaAI, isJidNewsletter, isJidStatusBroadcast, isLidUser, isPnUser, jidDecode, jidEncode, jidNormalizedUser, PSA_WID, S_WHATSAPP_NET } from '../WABinary/index.js';
import { USyncQuery, USyncUser } from '../WAUSync/index.js';
import { makeNewsletterSocket } from './newsletter.js';
const detectMediaTypeFromBuffer = (buffer) => {
    if (buffer.length > 3 &&
        buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
        return 'image';
    }
    if (buffer.length > 2 &&
        buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
        return 'image';
    }
    if (buffer.length > 3 &&
        buffer[0] === 0x47 && buffer[1] === 0x49 && buffer[2] === 0x46) {
        return 'image';
    }
    if (buffer.length > 11 &&
        buffer.toString('latin1', 0, 4) === 'RIFF' &&
        buffer.toString('latin1', 8, 12) === 'WEBP') {
        return 'image';
    }
    if (buffer.length > 11 &&
        buffer.toString('latin1', 4, 8) === 'ftyp') {
        return 'video';
    }
    if (buffer.length > 3 &&
        buffer.toString('latin1', 0, 4) === 'OggS') {
        return 'audio';
    }
    if (buffer.length > 2 &&
        (buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0) ||
        buffer.toString('latin1', 0, 3) === 'ID3') {
        return 'audio';
    }
    return 'image';
};
const detectMediaTypeFromString = (value) => {
    const pathname = value.split(/[?#]/)[0].toLowerCase();
    if (/\.(png|jpe?g|gif|webp|bmp)$/.test(pathname)) return 'image';
    if (/\.(mp4|mkv|mov|3gp|webm|avi)$/.test(pathname)) return 'video';
    if (/\.(mp3|m4a|aac|wav|opus|ogg|amr)$/.test(pathname)) return 'audio';
    return 'image';
};
const MAX_ENC_MEDIA_TYPE_DEPTH = 10;
const newsletterAckKey = (jid, id) => `${jidNormalizedUser(jid)}:${id}`;
const getEncMediaType = (message, depth = 0) => {
    if (!message || depth > MAX_ENC_MEDIA_TYPE_DEPTH) {
        return undefined;
    }
    const wrapped = message.deviceSentMessage ||
        message.ephemeralMessage ||
        message.groupMentionedMessage ||
        message.viewOnceMessageV2Extension ||
        message.viewOnceMessage ||
        message.viewOnceMessageV2 ||
        message.documentWithCaptionMessage ||
        message.spoilerMessage ||
        message.botInvokeMessage ||
        message.associatedChildMessage ||
        message.pollCreationOptionImageMessage;
    if (wrapped) {
        return getEncMediaType(wrapped.message, depth + 1);
    }
    if (message.imageMessage)
        return 'image';
    if (message.instantImageMessage)
        return 'instant_image';
    if (message.instantVideoMessage)
        return 'instant_video';
    if (message.stickerMessage)
        return 'sticker';
    if (message.stickerPackMessage || message.audioStickerPackMessage)
        return 'sticker_pack';
    if (message.lottieStickerMessage || message.audioStickerMessage)
        return 'sticker';
    if (message.locationMessage)
        return message.locationMessage.isLive ? 'livelocation' : 'location';
    if (message.liveLocationMessage)
        return 'livelocation';
    if (message.contactMessage)
        return 'vcard';
    if (message.contactsArrayMessage)
        return 'contact_array';
    if (message.documentMessage)
        return 'document';
    if (message.audioMessage)
        return message.audioMessage.ptt ? 'ptt' : 'audio';
    if (message.videoMessage)
        return message.videoMessage.gifPlayback ? 'gif' : 'video';
    if (message.ptvMessage)
        return 'ptv';
    if (message.buttonsResponseMessage)
        return 'buttons_response';
    if (message.listMessage)
        return 'list';
    if (message.listResponseMessage)
        return 'list_response';
    if (message.orderMessage)
        return 'order';
    if (message.productMessage)
        return 'product';
    if (message.groupInviteMessage || message.eventInviteMessage)
        return 'url';
    if (message.interactiveResponseMessage)
        return 'native_flow_response';
    if (message.messageHistoryBundle)
        return 'group_history';
    if (message.musicMessage)
        return 'music';
    if (message.albumMessage)
        return 'collection';
    const container = message.questionMessage || message.questionReplyMessage || message.newsletterAdminProfileMessage;
    return container ? getEncMediaType(container.message, depth + 1) : undefined;
};
const getMediaTypeForGroupStatus = (media) => {
    if (!media) return null;
    if (Buffer.isBuffer(media)) {
        return detectMediaTypeFromBuffer(media);
    }
    if (typeof media === 'string') {
        return detectMediaTypeFromString(media);
    }
    if (media && typeof media === 'object' && typeof media.url === 'string') {
        return detectMediaTypeFromString(media.url);
    }
    return null;
};
export const makeMessagesSocket = (config) => {
    const { logger, linkPreviewImageThumbnailWidth, generateHighQualityLinkPreview, options: httpRequestOptions, patchMessageBeforeSending, cachedGroupMetadata, enableRecentMessageCache, maxMsgRetryCount } = config;
    const sock = makeNewsletterSocket(config);
    const { ev, authState, messageMutex, signalRepository, upsertMessage, query, fetchPrivacySettings, sendNode, groupMetadata, groupToggleEphemeral, registerSocketEndHandler } = sock;
    /**
     * Echo a message we just sent back into our own store, off the send path.
     *
     * It runs detached on purpose - the caller has already handed the message to the server and
     * must not wait on bookkeeping - which is exactly why it needs its own catch: a rejection from
     * a detached async callback is an unhandled rejection, and Node kills the process over it,
     * disconnecting every other account the host is running.
     */
    let ended = false;
    const emitOwnUpsert = (msg) => {
        if (ended) {
            return;
        }
        messageMutex
            .exclusive(() => !ended && upsertMessage(msg, 'append'))
            .catch((err) => logger.error({ err, key: msg?.key }, 'failed to upsert own message'));
    };
    const getLIDForPN = signalRepository.lidMapping.getLIDForPN.bind(signalRepository.lidMapping);
    /**
     * Set of tctoken storage JIDs with a fire-and-forget `issuePrivacyTokens` IQ in flight.
     * Prevents duplicate IQs from rapid back-to-back sends before `senderTimestamp` persists.
     * Entries are always removed in `.finally()`, so the set is bounded by concurrency.
     */
    const inFlightTcTokenIssuance = new Set();
    const userDevicesCache = config.userDevicesCache ||
        new NodeCache({
            stdTTL: DEFAULT_CACHE_TTLS.USER_DEVICES, // 5 minutes
            useClones: false
        });
    /** Serializes writes to userDevicesCache across USync refresh and device-notification handling. */
    const devicesMutex = makeMutex();
    const groupRelayMutex = makeKeyedMutex();
    const newsletterServerIds = new LRUCache({ max: 1024 });
    const scheduledMessageCache = config.scheduledMessageCache ||
        new NodeCache({ stdTTL: SCHEDULED_MESSAGE_RETENTION_SECONDS, useClones: false });
    // Initialize message retry manager if enabled
    const messageRetryManager = enableRecentMessageCache ? new MessageRetryManager(logger, maxMsgRetryCount) : null;
    // Prevent race conditions in Signal session encryption by user
    const encryptionMutex = makeKeyedMutex();
    // Prevent race conditions in media connection refresh
    const mediaConnMutex = makeKeyedMutex();
    let mediaConn;
    /** Per-socket media host; updated whenever media_conn is fetched. Defaults to the public WhatsApp host. */
    let mediaHost = DEF_MEDIA_HOST;
    const refreshMediaConn = async (forceGet = false) => {
        return mediaConnMutex.mutex('media-conn', async () => {
            const media = await mediaConn;
            if (!media || forceGet || new Date().getTime() - media.fetchDate.getTime() > media.ttl * 1000) {
                const pending = (async () => {
                    const result = await query({
                        tag: 'iq',
                        attrs: {
                            type: 'set',
                            xmlns: 'w:m',
                            to: S_WHATSAPP_NET
                        },
                        content: [{ tag: 'media_conn', attrs: {} }]
                    });
                    const mediaConnNode = getBinaryNodeChild(result, 'media_conn');
                    if (!mediaConnNode) {
                        throw new Boom('Media connection node not found', { statusCode: 500 });
                    }
                    const node = {
                        hosts: getBinaryNodeChildren(mediaConnNode, 'host').map(({ attrs }) => ({
                            hostname: attrs.hostname,
                            maxContentLengthBytes: +attrs.maxContentLengthBytes
                        })),
                        auth: mediaConnNode.attrs.auth,
                        ttl: +mediaConnNode.attrs.ttl,
                        fetchDate: new Date()
                    };
                    logger.debug('fetched media conn');
                    if (node.hosts[0]) {
                        mediaHost = node.hosts[0].hostname;
                    }
                    return node;
                })();
                mediaConn = pending;
                // A failed fetch must not stay cached: the `await mediaConn` above would rethrow
                // the same rejection on every later call, so one transient server hiccup would
                // break media for the rest of the socket's life. Guard against clobbering a newer
                // fetch that already succeeded.
                pending.catch(() => {
                    if (mediaConn === pending) {
                        mediaConn = undefined;
                    }
                });
                return pending;
            }
            return mediaConn;
        });
    };
    /**
     * generic send receipt function
     * used for receipts of phone call, read, delivery etc.
     * */
    const sendReceipt = async (jid, participant, messageIds, type, receiptClass) => {
        if (!messageIds || messageIds.length === 0) {
            throw new Boom('missing ids in receipt');
        }
        const node = {
            tag: 'receipt',
            attrs: {
                id: messageIds[0],
                ...(receiptClass ? { class: receiptClass } : {})
            }
        };
        const isReadReceipt = type === 'read' || type === 'read-self';
        if (isReadReceipt) {
            node.attrs.t = unixTimestampSeconds().toString();
        }
        if (type === 'sender' && participant && (isPnUser(jid) || isLidUser(jid) || isHostedPnUser(jid) || isHostedLidUser(jid))) {
            node.attrs.recipient = jidNormalizedUser(jid);
            node.attrs.to = participant;
        }
        else {
            node.attrs.to = jid;
            if (participant) {
                node.attrs.participant = participant;
            }
        }
        if (type) {
            node.attrs.type = type;
        }
        const remainingMessageIds = messageIds.slice(1);
        if (remainingMessageIds.length) {
            node.content = [
                {
                    tag: 'list',
                    attrs: {},
                    content: remainingMessageIds.map(id => ({
                        tag: 'item',
                        attrs: { id }
                    }))
                }
            ];
        }
        logger.debug({ attrs: node.attrs, messageIds }, 'sending receipt for messages');
        await sendNode(node);
    };
    /** Correctly bulk send receipts to multiple chats, participants */
    const sendReceipts = async (keys, type) => {
        const recps = aggregateMessageKeysNotFromMe(keys);
        for (const { jid, participant, messageIds } of recps) {
            await sendReceipt(jid, participant, messageIds, type);
        }
    };
    /** Bulk read messages. Keys can be from different chats & participants */
    const readMessages = async (keys) => {
        const privacySettings = await fetchPrivacySettings();
        // based on privacy settings, we have to change the read type
        const readType = privacySettings.readreceipts === 'all' ? 'read' : 'read-self';
        await sendReceipts(keys, readType);
    };
    /** Fetch all the devices we've to send a message to */
    const getUSyncDevices = async (jids, useCache, ignoreZeroDevices) => {
        const deviceResults = [];
        if (!useCache) {
            logger.debug('not using cache for devices');
        }
        const toFetch = [];
        const jidsWithUser = jids
            .map(jid => {
            const decoded = jidDecode(jid);
            const user = decoded?.user;
            const device = decoded?.device;
            const isExplicitDevice = typeof device === 'number' && device >= 0;
            if (isExplicitDevice && user) {
                deviceResults.push({
                    user,
                    device,
                    jid
                });
                return null;
            }
            jid = jidNormalizedUser(jid);
            return { jid, user };
        })
            .filter(jid => jid !== null);
        let mgetDevices;
        if (useCache && userDevicesCache.mget) {
            const usersToFetch = jidsWithUser.map(j => j?.user).filter(Boolean);
            mgetDevices = await userDevicesCache.mget(usersToFetch);
        }
        for (const { jid, user } of jidsWithUser) {
            if (useCache) {
                const devices = mgetDevices?.[user] ||
                    (userDevicesCache.mget ? undefined : (await userDevicesCache.get(user)));
                if (devices) {
                    const devicesWithJid = devices.map(d => ({
                        ...d,
                        jid: jidEncode(d.user, d.server, d.device)
                    }));
                    deviceResults.push(...devicesWithJid);
                    logger.trace({ user }, 'using cache for devices');
                }
                else {
                    toFetch.push(jid);
                }
            }
            else {
                toFetch.push(jid);
            }
        }
        if (!toFetch.length) {
            return deviceResults;
        }
        const requestedLidUsers = new Set();
        for (const jid of toFetch) {
            if (isLidUser(jid) || isHostedLidUser(jid)) {
                const user = jidDecode(jid)?.user;
                if (user)
                    requestedLidUsers.add(user);
            }
        }
        const query = new USyncQuery().withContext('message').withDeviceProtocol().withLIDProtocol();
        for (const jid of toFetch) {
            query.withUser(new USyncUser().withId(jid)); // todo: investigate - the idea here is that <user> should have an inline lid field with the lid being the pn equivalent
        }
        const result = await sock.executeUSyncQuery(query);
        if (result) {
            // TODO: LID MAP this stuff (lid protocol will now return lid with devices)
            const lidResults = result.list.filter(a => !!a.lid);
            if (lidResults.length > 0) {
                logger.trace('Storing LID maps from device call');
                const pairs = lidResults.map(a => ({ lid: a.lid, pn: a.id }));
                const byPn = pairs.map(({ lid, pn }) => (isLidUser(lid) || isHostedLidUser(lid) ? { lid, pn } : { lid: pn, pn: lid }));
                const knownLidUserByPnUser = new Map();
                const existing = await signalRepository.lidMapping.getLIDsForPNs(byPn.map(p => p.pn), { useUSync: false });
                for (const { pn, lid } of existing || []) {
                    const pnUser = jidDecode(pn)?.user;
                    const lidUser = jidDecode(lid)?.user;
                    if (pnUser && lidUser)
                        knownLidUserByPnUser.set(pnUser, lidUser);
                }
                await signalRepository.lidMapping.storeLIDPNMappings(pairs);
                const newLids = [];
                const knownLids = [];
                for (const [i, { lid, pn }] of byPn.entries()) {
                    const pnUser = jidDecode(pn)?.user;
                    const lidUser = jidDecode(lid)?.user;
                    if (pnUser && lidUser && knownLidUserByPnUser.get(pnUser) === lidUser) {
                        knownLids.push(pairs[i].lid);
                    }
                    else {
                        newLids.push(pairs[i].lid);
                    }
                }
                // Force-refresh sessions only for newly mapped LIDs so cache misses don't wipe active sessions
                if (newLids.length) {
                    try {
                        await assertSessions(newLids, true);
                    }
                    catch (err) {
                        logger.warn({ err, count: newLids.length }, 'failed to assert sessions for newly mapped LIDs');
                    }
                }
                if (knownLids.length) {
                    try {
                        await assertSessions(knownLids);
                    }
                    catch (err) {
                        logger.warn({ err, count: knownLids.length }, 'failed to assert sessions for known LIDs');
                    }
                }
            }
            const extracted = extractDeviceJids(result?.list, authState.creds.me.id, authState.creds.me.lid, ignoreZeroDevices);
            const deviceMap = {};
            for (const item of extracted) {
                deviceMap[item.user] = deviceMap[item.user] || [];
                deviceMap[item.user]?.push(item);
            }
            // Process each user's devices as a group for bulk LID migration
            for (const [user, userDevices] of Object.entries(deviceMap)) {
                const isLidUser = requestedLidUsers.has(user);
                // Process all devices for this user
                for (const item of userDevices) {
                    const finalJid = isLidUser
                        ? jidEncode(user, item.server, item.device)
                        : jidEncode(item.user, item.server, item.device);
                    deviceResults.push({
                        ...item,
                        jid: finalJid
                    });
                    logger.debug({
                        user: item.user,
                        device: item.device,
                        finalJid,
                        usedLid: isLidUser
                    }, 'Processed device with LID priority');
                }
            }
            await devicesMutex.mutex(async () => {
                if (userDevicesCache.mset) {
                    // if the cache supports mset, we can set all devices in one go
                    await userDevicesCache.mset(Object.entries(deviceMap).map(([key, value]) => ({ key, value })));
                }
                else {
                    for (const key in deviceMap) {
                        if (deviceMap[key])
                            await userDevicesCache.set(key, deviceMap[key]);
                    }
                }
            });
            const userDeviceUpdates = {};
            for (const [userId, devices] of Object.entries(deviceMap)) {
                if (devices && devices.length > 0) {
                    userDeviceUpdates[userId] = devices.map(d => d.device?.toString() || '0');
                }
            }
            if (Object.keys(userDeviceUpdates).length > 0) {
                try {
                    await authState.keys.set({ 'device-list': userDeviceUpdates });
                    logger.debug({ userCount: Object.keys(userDeviceUpdates).length }, 'stored user device lists for bulk migration');
                }
                catch (error) {
                    logger.warn({ error }, 'failed to store user device lists');
                }
            }
        }
        return deviceResults;
    };
    /**
     * Update Member Label
     */
    const updateMemberLabel = (jid, memberLabel) => {
        return relayMessage(jid, {
            protocolMessage: {
                type: proto.Message.ProtocolMessage.Type.GROUP_MEMBER_LABEL_CHANGE,
                memberLabel: {
                    label: memberLabel?.slice(0, 30),
                    labelTimestamp: unixTimestampSeconds()
                }
            }
        }, {
            additionalNodes: [
                {
                    tag: 'meta',
                    attrs: {
                        tag_reason: 'user_update',
                        appdata: 'member_tag'
                    },
                    content: undefined
                }
            ]
        });
    };
    const assertSessions = async (jids, force) => {
        let didFetchNewSession = false;
        const uniqueJids = [...new Set(jids)];
        const jidsRequiringFetch = [];
        logger.debug({ jids }, 'assertSessions call with jids');
        for (const jid of uniqueJids) {
            if (!force) {
                const sessionValidation = await signalRepository.validateSession(jid);
                if (sessionValidation.exists) {
                    continue;
                }
            }
            jidsRequiringFetch.push(jid);
        }
        if (jidsRequiringFetch.length) {
            // LID if mapped, otherwise original
            const wireJids = [
                ...jidsRequiringFetch.filter(jid => !!isLidUser(jid) || !!isHostedLidUser(jid)),
                ...((await signalRepository.lidMapping.getLIDsForPNs(jidsRequiringFetch.filter(jid => !!isPnUser(jid) || !!isHostedPnUser(jid)))) || []).map(a => a.lid)
            ];
            logger.debug({ jidsRequiringFetch, wireJids }, 'fetching sessions');
            let lastError;
            for (let attempt = 0; attempt < 3; attempt++) {
                try {
                    const result = await query({
                        tag: 'iq',
                        attrs: {
                            xmlns: 'encrypt',
                            type: 'get',
                            to: S_WHATSAPP_NET
                        },
                        content: [
                            {
                                tag: 'key',
                                attrs: {},
                                content: wireJids.map(jid => {
                                    const attrs = { jid };
                                    if (force)
                                        attrs.reason = 'identity';
                                    return { tag: 'user', attrs };
                                })
                            }
                        ]
                    });
                    await parseAndInjectE2ESessions(result, signalRepository);
                    didFetchNewSession = true;
                    lastError = null;
                    break;
                } catch (err) {
                    lastError = err;
                    if (err?.data === 503 && attempt < 2) {
                        logger.warn({ attempt, jids: jidsRequiringFetch.length }, 'service-unavailable fetching sessions, retrying');
                        await delay(1000 * Math.pow(2, attempt));
                        continue;
                    }
                    throw err;
                }
            }
            if (lastError) throw lastError;
        }
        return didFetchNewSession;
    };
    /** Fetches missing sessions without failing the send when some devices refuse pre-keys. */
    const assertSessionsForSend = async (jids) => {
        try {
            await assertSessions(jids);
            return undefined;
        }
        catch (err) {
            logger.warn({ err, count: jids.length }, 'could not fetch every session, sending to the devices that have one');
            return err;
        }
    };
    const sendPeerDataOperationMessage = async (pdoMessage) => {
        //TODO: for later, abstract the logic to send a Peer Message instead of just PDO - useful for App State Key Resync with phone
        if (!authState.creds.me?.id) {
            throw new Boom('Not authenticated');
        }
        const protocolMessage = {
            protocolMessage: {
                peerDataOperationRequestMessage: pdoMessage,
                type: proto.Message.ProtocolMessage.Type.PEER_DATA_OPERATION_REQUEST_MESSAGE
            }
        };
        const meJid = jidNormalizedUser(authState.creds.me.id);
        const msgId = await relayMessage(meJid, protocolMessage, {
            additionalAttributes: {
                category: 'peer',
                push_priority: 'high_force'
            },
            additionalNodes: [
                {
                    tag: 'meta',
                    attrs: { appdata: 'default' }
                }
            ]
        });
        return msgId;
    };
    const isOwnDevice = (jid) => {
        const { id, lid } = authState.creds.me;
        return isLidUser(jid) || isHostedLidUser(jid)
            ? !!lid && areJidsSameUser(jid, lid)
            : areJidsSameUser(jid, id);
    };
    const createParticipantNodes = async (recipientJids, message, extraAttrs, dsmMessage, optional = false) => {
        if (!recipientJids.length) {
            return { nodes: [], shouldIncludeDeviceIdentity: false };
        }
        const patched = await patchMessageBeforeSending(message, recipientJids);
        const patchedMessages = Array.isArray(patched)
            ? patched
            : recipientJids.map(jid => ({ recipientJid: jid, message: patched }));
        let shouldIncludeDeviceIdentity = false;
        const meId = authState.creds.me.id;
        const meLid = authState.creds.me?.lid;
        const encryptionPromises = patchedMessages.map(async ({ recipientJid: jid, message: patchedMessage }) => {
            try {
                if (!jid)
                    return null;
                let msgToEncrypt = patchedMessage;
                if (dsmMessage && isOwnDevice(jid) && jid !== meId && jid !== meLid) {
                    msgToEncrypt = dsmMessage;
                    logger.debug({ jid }, 'Using DSM for own device');
                }
                const bytes = encodeWAMessage(msgToEncrypt);
                const mutexKey = jid;
                const node = await encryptionMutex.mutex(mutexKey, async () => {
                    const { type, ciphertext } = await signalRepository.encryptMessage({ jid, data: bytes });
                    if (type === 'pkmsg') {
                        shouldIncludeDeviceIdentity = true;
                    }
                    return {
                        tag: 'to',
                        attrs: { jid },
                        content: [
                            {
                                tag: 'enc',
                                attrs: { v: '2', type, ...(extraAttrs || {}) },
                                content: ciphertext
                            }
                        ]
                    };
                });
                return node;
            }
            catch (err) {
                logger.error({ jid, err }, 'Failed to encrypt for recipient');
                return null;
            }
        });
        const nodes = (await Promise.all(encryptionPromises)).filter(node => node !== null);
        if (nodes.length === 0 && !optional) {
            throw new Boom('All encryptions failed', { statusCode: 500 });
        }
        return { nodes, shouldIncludeDeviceIdentity };
    };
    const sendWithServerAck = async (stanza) => {
        const ack = await query(stanza);
        if (!ack || ack.tag !== 'ack' || ack.attrs.class !== 'message') {
            throw new Boom('Message acknowledgement was not received', { statusCode: DisconnectReason.timedOut });
        }
        if (ack.attrs.error) {
            throw new Boom('Server rejected the message', { statusCode: Number(ack.attrs.error) || 502 });
        }
        return ack;
    };
    const relayMessageInternal = async (jid, message, { messageId: msgId, participant, additionalAttributes, additionalNodes, useUserDevicesCache, useCachedGroupMetadata, addBizAttributes, statusJidList, statusPrivacy, awaitServerAck, encMediaType, newsletterMessage }) => {
        const meId = assertMeId(authState.creds);
        const meLid = authState.creds.me?.lid;
        const isRetryResend = Boolean(participant?.jid);
        let shouldIncludeDeviceIdentity = isRetryResend;
        const statusJid = 'status@broadcast';
        const { user, server } = jidDecode(jid);
        const isGroup = server === 'g.us';
        const isStatus = jid === statusJid;
        const isLid = server === 'lid';
        const isNewsletter = server === 'newsletter';
        const isGroupOrStatus = isGroup || isStatus;
        const finalJid = jid;
        msgId = msgId || generateMessageIDV2(meId);
        useUserDevicesCache = useUserDevicesCache !== false;
        useCachedGroupMetadata = useCachedGroupMetadata !== false && !isStatus;
        const participants = [];
        const destinationJid = !isStatus ? finalJid : statusJid;
        const binaryNodeContent = [];
        const devices = [];
        let reportingMessage;
        const meMsg = {
            deviceSentMessage: {
                destinationJid,
                message
            },
            messageContextInfo: message.messageContextInfo
        };
        const extraAttrs = {};
        // A retry is encrypted once in the retry block below; pushing participant into devices
        // encrypts it twice and triggers server 479 rejection.
        if (participant && !isGroup && !isStatus) {
            additionalAttributes = { ...additionalAttributes, device_fanout: 'false' };
        }
        // Lia@Changes 02-02-26 --- Normalize message first to extract the original message and valid media type
        const innerMessage = normalizeMessageContent(message);
        const statusReactionKey = innerMessage?.reactionMessage?.key ?? innerMessage?.encReactionMessage?.targetMessageKey;
        const isStatusReaction = isStatus && !!(innerMessage?.reactionMessage || innerMessage?.encReactionMessage);
        const mediaType = encMediaType ?? (getEncMediaType(message) || getMediaType(innerMessage));
        if (mediaType) {
            extraAttrs['mediatype'] = mediaType;
        }
        if (isNewsletter) {
            const originalReactionKey = innerMessage?.reactionMessage?.key;
            const originalTargetId = originalReactionKey?.id;
            const originalServerId = originalReactionKey?.server_id;
            const patched = patchMessageBeforeSending ? await patchMessageBeforeSending(message, []) : message;
            const payload = normalizeMessageContent(patched) ?? patched;
            if (payload.reactionMessage) {
                const { key, text } = payload.reactionMessage;
                if (key?.remoteJid && jidNormalizedUser(key.remoteJid) !== jidNormalizedUser(jid)) {
                    throw new Boom('Channel reaction key must match the destination channel', { statusCode: 400 });
                }
                const patchedServerId = key?.id === originalTargetId || key?.server_id !== originalServerId
                    ? key?.server_id : undefined;
                const serverId = patchedServerId ||
                    (key?.id === originalTargetId ? originalServerId : undefined) ||
                    newsletterServerIds.get(newsletterAckKey(jid, key?.id));
                if (!serverId) {
                    throw new Boom('Channel reactions require the post server_id', { statusCode: 400 });
                }
                await sendWithServerAck({
                    tag: 'message',
                    attrs: {
                        to: jid,
                        id: msgId,
                        type: 'reaction',
                        server_id: String(serverId),
                        ...(text ? {} : { edit: '7' })
                    },
                    content: [{ tag: 'reaction', attrs: text ? { code: text } : {} }]
                });
                if (newsletterMessage) {
                    newsletterMessage.status = WAMessageStatus.SERVER_ACK;
                }
                return msgId;
            }
            const channelMediaType = payload.extendedTextMessage?.matchedText?.trim()
                ? 'url'
                : getEncMediaType(patched) || getMediaType(payload);
            const bytes = encodeNewsletterMessage(patched);
            // Lia@Changes 08-02-26 --- Add "additionalNodes" for newsletter too (⁠っ⁠˘̩⁠╭⁠╮⁠˘̩⁠)⁠っ
            if (additionalNodes && additionalNodes.length > 0) {
                ;
                binaryNodeContent.push(...additionalNodes);
            }
            binaryNodeContent.push({
                tag: 'plaintext',
                attrs: channelMediaType ? { mediatype: channelMediaType } : {},
                content: bytes
            });
            const stanza = {
                tag: 'message',
                attrs: {
                    to: jid,
                    id: msgId,
                    type: channelMediaType === 'url' ? 'media' : getMessageType(payload),
                    ...(additionalAttributes || {})
                },
                content: binaryNodeContent
            };
            logger.debug({ msgId }, `sending newsletter message to ${jid}`);
            newsletterServerIds.delete(newsletterAckKey(jid, msgId));
            await sendNode(stanza);
            const serverId = newsletterServerIds.get(newsletterAckKey(jid, msgId));
            if (serverId && newsletterMessage) {
                newsletterMessage.key.server_id = serverId;
                newsletterMessage.status = WAMessageStatus.SERVER_ACK;
            }
            return msgId;
        }
        // Lia@Changes 02-02-26 --- Add keepInChat, editedMessage, mediaNotifyMessage and pollUpdateMessage
        const isNeedMetaAttrs = innerMessage?.pinInChatMessage || innerMessage?.keepInChatMessage || innerMessage?.reactionMessage || isStatusReaction;
        // Lia@Changes 29-09-26 --- Group status messages do NOT carry a meta attr (aligned with moessze/baileyz)
        const isPollUpdate = innerMessage?.pollUpdateMessage;
        if (isNeedMetaAttrs || isPollUpdate) {
            const metaAttrs = {};
            if (isNeedMetaAttrs) {
                metaAttrs.content_type = 'add_on';
            }
            if (isPollUpdate) {
                metaAttrs.polltype = 'vote';
            }
            binaryNodeContent.push({
                tag: 'meta',
                attrs: metaAttrs,
                content: undefined
            });
        }
        // status audience privacy: 'contacts' | 'allowlist' | 'denylist'
        if (isStatus && !isStatusReaction && statusPrivacy && !additionalAttributes?.edit) {
            binaryNodeContent.push({
                tag: 'meta',
                attrs: { status_setting: statusPrivacy, session_scope: 'status' }
            });
        }
        if (isNeedMetaAttrs || innerMessage?.protocolMessage?.memberLabel || innerMessage?.protocolMessage?.editedMessage || innerMessage?.protocolMessage?.mediaNotifyMessage) {
            extraAttrs['decrypt-fail'] = 'hide'; // todo: expand for reactions and other types
        }
        // Lia@Changes 02-02-26 --- Add native_flow_name to extraAttrs when sending interactiveResponseMessage
        if (innerMessage?.interactiveResponseMessage?.nativeFlowResponseMessage) {
            extraAttrs['native_flow_name'] = innerMessage.interactiveResponseMessage.nativeFlowResponseMessage.name;
        }
        let senderKeyMap;
        if (isStatusReaction && !isRetryResend) {
            const me = jidNormalizedUser(meLid || meId);
            const targets = statusReactionKey?.participant
                ? [statusReactionKey.participant]
                : statusReactionKey?.fromMe ? [me] : statusJidList;
            if (!targets?.length) {
                throw new Boom('Status reaction requires key.participant or statusJidList', { statusCode: 400 });
            }
            const resolved = await Promise.all(targets.map(async target => {
                const normalized = jidNormalizedUser(target);
                if (isOwnDevice(normalized)) {
                    return me;
                }
                if (isPnUser(normalized)) {
                    const lid = await getLIDForPN(normalized).catch(() => undefined);
                    return jidNormalizedUser(lid || normalized);
                }
                return normalized;
            }));
            const statusDevices = await getUSyncDevices([...new Set([...resolved, me])], useUserDevicesCache, false);
            const meRecipients = new Set();
            const otherRecipients = new Set();
            for (const { jid: deviceJid, device } of statusDevices) {
                if (deviceJid === meId || deviceJid === meLid || isJidBot(deviceJid) ||
                    isHostedLidUser(deviceJid) || isHostedPnUser(deviceJid) || device === 99) {
                    continue;
                }
                (isOwnDevice(deviceJid) ? meRecipients : otherRecipients).add(deviceJid);
            }
            const recipients = [...meRecipients, ...otherRecipients];
            if (!recipients.length) {
                throw new Boom('No devices available for the status reaction', { statusCode: 404 });
            }
            await assertSessionsForSend(recipients);
            const [own, other] = await Promise.all([
                createParticipantNodes([...meRecipients], meMsg, extraAttrs, undefined, !!otherRecipients.size),
                createParticipantNodes([...otherRecipients], message, extraAttrs)
            ]);
            participants.push(...own.nodes, ...other.nodes);
            shouldIncludeDeviceIdentity ||= own.shouldIncludeDeviceIdentity || other.shouldIncludeDeviceIdentity;
            binaryNodeContent.push({ tag: 'enc', attrs: { v: '2', type: 'skmsg' } });
        }
        else if (isGroupOrStatus && !isRetryResend) {
            const [groupData, skm] = await Promise.all([
                (async () => {
                    let groupData = useCachedGroupMetadata && cachedGroupMetadata ? await cachedGroupMetadata(jid) : undefined; // todo: should we rely on the cache specially if the cache is outdated and the metadata has new fields?
                    if (groupData && Array.isArray(groupData?.participants)) {
                        logger.trace({ jid, participants: groupData.participants.length }, 'using cached group metadata');
                    }
                    else if (!isStatus) {
                        groupData = await groupMetadata(jid); // TODO: start storing group participant list + addr mode in Signal & stop relying on this
                    }
                    return groupData;
                })(),
                (async () => {
                    if (!participant && !isStatus) {
                        // what if sender memory is less accurate than the cached metadata
                        // on participant change in group, we should do sender memory manipulation
                        const result = await authState.keys.get('sender-key-memory', [jid]); // TODO: check out what if the sender key memory doesn't include the LID stuff now?
                        return result[jid] || {};
                    }
                    return {};
                })()
            ]);
            senderKeyMap = skm;
            const participantsList = groupData ? groupData.participants.map(p => p.id) : [];
            if (groupData?.ephemeralDuration && groupData.ephemeralDuration > 0) {
                additionalAttributes = {
                    ...additionalAttributes,
                    expiration: groupData.ephemeralDuration.toString()
                };
            }
            if (isStatus && statusJidList) {
                participantsList.push(...statusJidList);
            }
            const additionalDevices = await getUSyncDevices(participantsList, !!useUserDevicesCache, false);
            devices.push(...additionalDevices);
            if (isGroup) {
                additionalAttributes = {
                    ...additionalAttributes,
                    addressing_mode: groupData?.addressingMode || 'lid'
                };
            }
            const patched = await patchMessageBeforeSending(message);
            if (Array.isArray(patched)) {
                throw new Boom('Per-jid patching is not supported in groups');
            }
            const bytes = encodeWAMessage(patched);
            reportingMessage = patched;
            const groupAddressingMode = additionalAttributes?.['addressing_mode'] || groupData?.addressingMode || 'lid';
            const groupSenderIdentity = groupAddressingMode === 'lid' && meLid ? meLid : meId;
            const { ciphertext, senderKeyDistributionMessage } = await signalRepository.encryptGroupMessage({
                group: destinationJid,
                data: bytes,
                meId: groupSenderIdentity
            });
            const senderKeyRecipients = [];
            const anyDeviceHasKey = devices.some(device => !!senderKeyMap[device.jid]);
            for (const device of devices) {
                const deviceJid = device.jid;
                const hasKey = !!senderKeyMap[deviceJid];
                if ((!hasKey || !!participant) &&
                    !isHostedLidUser(deviceJid) &&
                    !isHostedPnUser(deviceJid) &&
                    device.device !== 99) {
                    //todo: revamp all this logic
                    // the goal is to follow with what I said above for each group, and instead of a true false map of ids, we can set an array full of those the app has already sent pkmsgs
                    senderKeyRecipients.push(deviceJid);
                }
            }
            if (senderKeyRecipients.length) {
                logger.debug({ senderKeyJids: senderKeyRecipients }, 'sending new sender key');
                const senderKeyMsg = {
                    senderKeyDistributionMessage: {
                        axolotlSenderKeyDistributionMessage: senderKeyDistributionMessage,
                        groupId: destinationJid
                    }
                };
                const sessionError = await assertSessionsForSend(senderKeyRecipients);
                const result = await createParticipantNodes(senderKeyRecipients, senderKeyMsg, extraAttrs, undefined, anyDeviceHasKey);
                for (const node of result.nodes) {
                    senderKeyMap[node.attrs.jid] = true;
                }
                if (sessionError && !result.nodes.length) {
                    logger.debug({ err: sessionError, jid }, 'no sender-key copies reached a new device');
                }
                shouldIncludeDeviceIdentity = shouldIncludeDeviceIdentity || result.shouldIncludeDeviceIdentity;
                participants.push(...result.nodes);
            }
            binaryNodeContent.push({
                tag: 'enc',
                attrs: { v: '2', type: 'skmsg', ...extraAttrs },
                content: ciphertext
            });
        }
        else {
            // ADDRESSING CONSISTENCY: Match own identity to conversation context
            // TODO: investigate if this is true
            let ownId = meId;
            if (isLid && meLid) {
                ownId = meLid;
                logger.debug({ to: jid, ownId }, 'Using LID identity for @lid conversation');
            }
            else {
                logger.debug({ to: jid, ownId }, 'Using PN identity for @s.whatsapp.net conversation');
            }
            const { user: ownUser } = jidDecode(ownId);
            if (!participant) {
                const patchedForReporting = await patchMessageBeforeSending(message, [jid]);
                reportingMessage = Array.isArray(patchedForReporting)
                    ? patchedForReporting.find(item => item.recipientJid === jid) || patchedForReporting[0]
                    : patchedForReporting;
            }
            if (!isRetryResend) {
                const targetUserServer = isLid ? 'lid' : 's.whatsapp.net';
                devices.push({
                    user,
                    device: 0,
                    jid: jidEncode(user, targetUserServer, 0) // rajeh, todo: this entire logic is convoluted and weird.
                });
                if (user !== ownUser) {
                    const ownUserServer = isLid ? 'lid' : 's.whatsapp.net';
                    const ownUserForAddressing = isLid && meLid ? jidDecode(meLid).user : jidDecode(meId).user;
                    devices.push({
                        user: ownUserForAddressing,
                        device: 0,
                        jid: jidEncode(ownUserForAddressing, ownUserServer, 0)
                    });
                }
                if (additionalAttributes?.['category'] !== 'peer') {
                    // Clear placeholders and enumerate actual devices
                    devices.length = 0;
                    // Use conversation-appropriate sender identity
                    const senderIdentity = isLid && meLid
                        ? jidEncode(jidDecode(meLid)?.user, 'lid', undefined)
                        : jidEncode(jidDecode(meId)?.user, 's.whatsapp.net', undefined);
                    // Enumerate devices for sender and target with consistent addressing
                    const sessionDevices = await getUSyncDevices([senderIdentity, jid], useUserDevicesCache, false);
                    devices.push(...sessionDevices);
                    logger.debug({
                        deviceCount: devices.length,
                        devices: devices.map(d => `${d.user}:${d.device}@${jidDecode(d.jid)?.server}`)
                    }, 'Device enumeration complete with unified addressing');
                }
            }
            const allRecipients = [];
            const meRecipients = [];
            const otherRecipients = [];
            for (const { jid } of devices) {
                const isExactSenderDevice = jid === meId || (meLid && jid === meLid);
                if (isExactSenderDevice) {
                    logger.debug({ jid, meId, meLid }, 'Skipping exact sender device (whatsmeow pattern)');
                    continue;
                }
                // Check if this is our device (could match either PN or LID user)
                const isMe = isOwnDevice(jid);
                if (isMe) {
                    meRecipients.push(jid);
                }
                else {
                    otherRecipients.push(jid);
                }
                allRecipients.push(jid);
            }
            await assertSessionsForSend(allRecipients);
            const [{ nodes: meNodes, shouldIncludeDeviceIdentity: s1 }, { nodes: otherNodes, shouldIncludeDeviceIdentity: s2 }] = await Promise.all([
                // For own devices: use DSM if available (1:1 chats only)
                createParticipantNodes(meRecipients, meMsg, extraAttrs, undefined, !!otherRecipients.length),
                createParticipantNodes(otherRecipients, message, extraAttrs)
            ]);
            participants.push(...meNodes);
            participants.push(...otherNodes);
            if (meRecipients.length > 0 || otherRecipients.length > 0) {
                extraAttrs['phash'] = generateParticipantHashV2([...meRecipients, ...otherRecipients]);
            }
            shouldIncludeDeviceIdentity = shouldIncludeDeviceIdentity || s1 || s2;
        }
        if (isRetryResend) {
            const isMe = isOwnDevice(participant.jid);
            let messageToSend = message;
            if (isGroupOrStatus) {
                let groupSenderIdentity;
                if (meLid && (await signalRepository.hasSenderKey({ group: destinationJid, meId: meLid }))) {
                    groupSenderIdentity = meLid;
                }
                else if (await signalRepository.hasSenderKey({ group: destinationJid, meId })) {
                    groupSenderIdentity = meId;
                }
                if (groupSenderIdentity) {
                    try {
                        const skdm = await signalRepository.getSenderKeyDistributionMessage({
                            group: destinationJid,
                            meId: groupSenderIdentity
                        });
                        messageToSend = {
                            ...message,
                            senderKeyDistributionMessage: {
                                groupId: destinationJid,
                                axolotlSenderKeyDistributionMessage: skdm
                            }
                        };
                    }
                    catch (err) {
                        logger.warn({ err, jid: destinationJid }, 'failed to build SKDM for retry, sending without it');
                    }
                }
            }
            const encodedMessageToSend = isMe
                ? encodeWAMessage({
                    deviceSentMessage: {
                        destinationJid,
                        message: messageToSend
                    }
                })
                : encodeWAMessage(messageToSend);
            await assertSessions([participant.jid]);
            const { type, ciphertext: encryptedContent } = await signalRepository.encryptMessage({
                data: encodedMessageToSend,
                jid: participant.jid
            });
            binaryNodeContent.push({
                tag: 'enc',
                attrs: {
                    v: '2',
                    type,
                    count: (participant.count || 0).toString()
                },
                content: encryptedContent
            });
        }
        if (participants.length) {
            if (additionalAttributes?.['category'] === 'peer') {
                const peerNode = participants[0]?.content?.[0];
                if (peerNode) {
                    binaryNodeContent.push(peerNode); // push only enc
                }
            }
            else {
                binaryNodeContent.push({
                    tag: 'participants',
                    attrs: {},
                    content: participants
                });
            }
        }
        const stanza = {
            tag: 'message',
            attrs: {
                id: msgId,
                to: destinationJid,
                type: getMessageType(innerMessage),
                ...(additionalAttributes || {})
            },
            content: binaryNodeContent
        };
        // if the participant to send to is explicitly specified (generally retry recp)
        // ensure the message is only sent to that person
        // if a retry receipt is sent to everyone -- it'll fail decryption for everyone else who received the msg
        if (participant) {
            if (isJidGroup(destinationJid)) {
                stanza.attrs.to = destinationJid;
                stanza.attrs.participant = participant.jid;
            }
            else if (isOwnDevice(participant.jid)) {
                stanza.attrs.to = participant.jid;
                stanza.attrs.recipient = destinationJid;
            }
            else {
                stanza.attrs.to = participant.jid;
            }
        }
        else {
            stanza.attrs.to = destinationJid;
        }
        if (shouldIncludeDeviceIdentity) {
            ;
            stanza.content.push({
                tag: 'device-identity',
                attrs: {},
                content: encodeSignedDeviceIdentity(authState.creds.account, true)
            });
            logger.debug({ jid }, 'adding device identity');
        }
        if (!isNewsletter &&
            !isRetryResend &&
            reportingMessage?.messageContextInfo?.messageSecret &&
            shouldIncludeReportingToken(reportingMessage)) {
            try {
                const encoded = encodeWAMessage(reportingMessage);
                const reportingKey = {
                    id: msgId,
                    fromMe: true,
                    remoteJid: destinationJid,
                    participant: participant?.jid
                };
                const reportingNode = await getMessageReportingToken(encoded, reportingMessage, reportingKey);
                if (reportingNode) {
                    ;
                    stanza.content.push(reportingNode);
                    logger.trace({ jid }, 'added reporting token to message');
                }
            }
            catch (error) {
                logger.warn({ jid, trace: error?.stack }, 'failed to attach reporting token');
            }
        }
        // WA Web never attaches tctoken to peer (AppStateSync) messages — server rejects with 479
        const isPeerMessage = additionalAttributes?.['category'] === 'peer';
        const is1on1Send = !isGroup && !isRetryResend && !isStatus && !isNewsletter && !isPeerMessage;
        // Resolve destination to LID for tctoken storage — matches Signal session key pattern
        const tcTokenJid = is1on1Send ? await resolveTcTokenJid(destinationJid, getLIDForPN) : destinationJid;
        const contactTcTokenData = is1on1Send ? await authState.keys.get('tctoken', [tcTokenJid]) : {};
        const existingTokenEntry = contactTcTokenData[tcTokenJid];
        let tcTokenBuffer = existingTokenEntry?.token;
        // Treat expired tokens the same as missing — clear from cache
        let clearedTokenEntry = null;
        if (tcTokenBuffer?.length && isTcTokenExpired(existingTokenEntry?.timestamp)) {
            logger.debug({ jid: destinationJid, timestamp: existingTokenEntry?.timestamp }, 'tctoken expired, clearing');
            tcTokenBuffer = undefined;
            // Preserve senderTimestamp so the fire-and-forget issuance dedupe survives cleanup.
            clearedTokenEntry = existingTokenEntry?.senderTimestamp !== undefined
                ? { token: Buffer.alloc(0), senderTimestamp: existingTokenEntry.senderTimestamp }
                : null;
        }
        if (tcTokenBuffer?.length && sock.serverProps.privacyTokenOn1to1) {
            ;
            stanza.content.push({
                tag: 'tctoken',
                attrs: {},
                content: tcTokenBuffer
            });
        }
        let alreadyHasBizNode = false;
        if (additionalNodes && additionalNodes.length > 0) {
            ;
            stanza.content.push(...additionalNodes);
            alreadyHasBizNode = !addBizAttributes &&
                additionalNodes.some(node => node.tag === 'biz');
        }
        const bizNode = addBizAttributes
            ? getBizBinaryNode(innerMessage)
            : alreadyHasBizNode ? undefined : getBizNodeForMessage(innerMessage);
        if (bizNode) {
            stanza.content.push(bizNode);
        }
        logger.debug({ msgId }, `sending message to ${participants.length} devices`);
        if (awaitServerAck) {
            await sendWithServerAck(stanza);
        }
        else {
            await sendNode(stanza);
        }
        // Register the messageSecret at send time so an msmsg reply can be decrypted even if
        // it arrives before our own message echo comes back.
        if (message.messageContextInfo?.messageSecret) {
            setBotMessageSecret(msgId, message.messageContextInfo.messageSecret, destinationJid);
        }
        // Phase 2: Only key storage mutations inside transaction
        await authState.keys.transaction(async () => {
            if (isGroupOrStatus && !isRetryResend && senderKeyMap) {
                await authState.keys.set({ 'sender-key-memory': { [jid]: senderKeyMap } });
            }
            if (clearedTokenEntry) {
                try {
                    await authState.keys.set({ tctoken: { [tcTokenJid]: clearedTokenEntry } });
                }
                catch (err) {
                    logger.debug({ jid: destinationJid, err: err?.message }, 'failed to persist tctoken expiry cleanup');
                }
            }
            // Fire-and-forget: issue our token to the contact AFTER message send.
            // WA Web skips protocol messages and PSA/bot contacts (TcTokenChatAction: isRegularUser)
            const isProtocolMsg = !!innerMessage?.protocolMessage;
            const isBotOrPSA = destinationJid === PSA_WID || isJidBot(destinationJid) || isJidMetaAI(destinationJid);
            if (is1on1Send &&
                !isProtocolMsg &&
                !isBotOrPSA &&
                shouldSendNewTcToken(existingTokenEntry?.senderTimestamp) &&
                !inFlightTcTokenIssuance.has(tcTokenJid)) {
                inFlightTcTokenIssuance.add(tcTokenJid);
                const issueTimestamp = unixTimestampSeconds();
                const getPNForLID = signalRepository.lidMapping.getPNForLID.bind(signalRepository.lidMapping);
                resolveIssuanceJid(destinationJid, sock.serverProps.lidTrustedTokenIssueToLid, getLIDForPN, getPNForLID)
                    .then(issueJid => issuePrivacyTokens([issueJid], issueTimestamp))
                    .then(async (result) => {
                    await storeTcTokensFromIqResult({
                        result,
                        fallbackJid: tcTokenJid,
                        keys: authState.keys,
                        getLIDForPN
                    });
                    const currentData = await authState.keys.get('tctoken', [tcTokenJid]);
                    const currentEntry = currentData[tcTokenJid];
                    const indexWrite = await buildMergedTcTokenIndexWrite(authState.keys, [tcTokenJid]);
                    await authState.keys.set({
                        tctoken: {
                            [tcTokenJid]: {
                                token: Buffer.alloc(0),
                                ...currentEntry,
                                senderTimestamp: issueTimestamp
                            },
                            ...indexWrite
                        }
                    });
                })
                    .catch(err => {
                    logger.debug({ jid: destinationJid, err: err?.message }, 'fire-and-forget tctoken issuance failed');
                })
                    .finally(() => {
                    inFlightTcTokenIssuance.delete(tcTokenJid);
                });
            }
            // Add message to retry cache if enabled
            if (messageRetryManager && !participant) {
                messageRetryManager.addRecentMessage(destinationJid, msgId, message);
            }
        }, meId);
        return msgId;
    };
    const relayMessage = async (jid, message, options = {}) => {
        const msgId = options.messageId || generateMessageIDV2(authState.creds.me?.id);
        const relay = () => relayMessageInternal(jid, message, { ...options, messageId: msgId });
        try {
            return await (isJidGroup(jid) || isJidStatusBroadcast(jid) ? groupRelayMutex.mutex(jid, relay) : relay());
        }
        catch (err) {
            const reaction = normalizeMessageContent(message)?.reactionMessage;
            if (options.awaitServerAck || ((isJidNewsletter(jid) || isJidStatusBroadcast(jid)) && reaction)) {
                throw err;
            }
            logger.error({ jid, msgId, err: err?.message }, 'relayMessage failed');
            return msgId;
        }
    };
    /** Keeps a scheduled message you sent, so the post notification can show it and it can be unscheduled */
    const rememberScheduledMessage = async (key, scheduled, scheduledTimestamp) => {
        const pending = {
            key: { remoteJid: key.remoteJid, fromMe: true, id: key.id, participant: key.participant },
            encIv: Buffer.from(scheduled.encIv).toString('base64'),
            encPayload: Buffer.from(scheduled.encPayload).toString('base64'),
            outerMessageSecret: Buffer.from(scheduled.messageSecret).toString('base64'),
            revealKey: Buffer.from(scheduled.revealKey).toString('base64'),
            scheduledTimestamp
        };
        try {
            await scheduledMessageCache.set(pendingScheduledMessageCacheKey(scheduled.revealKeyId), pending);
            await scheduledMessageCache.set(sentScheduledMessageCacheKey(key.remoteJid, key.id), scheduled.revealKeyId);
        }
        catch (error) {
            await forgetScheduledMessage(key, scheduled.revealKeyId).catch(err =>
                logger.warn({ err, key }, 'could not clear an incomplete scheduled message'));
            throw new Boom('Scheduled message could not be stored', { statusCode: 500, cause: error });
        }
    };
    const forgetScheduledMessage = async (key, revealKeyId) => {
        await scheduledMessageCache.del(pendingScheduledMessageCacheKey(revealKeyId));
        await scheduledMessageCache.del(sentScheduledMessageCacheKey(key.remoteJid, key.id));
    };
    /**
     * Cancels a message you scheduled with this socket, before it is posted.
     * Like WAWebScheduledMsgUnscheduleDirectSend: a MESSAGE_UNSCHEDULE protocol message with edit="7"
     * and `<meta type="scheduled_message"><key rkid/></meta>`
     */
    const unscheduleMessage = async (jid, key) => {
        if (!key.id) {
            throw new Boom('The scheduled message key needs an id', { statusCode: 400 });
        }
        const revealKeyId = await scheduledMessageCache.get(sentScheduledMessageCacheKey(jid, key.id));
        if (!revealKeyId) {
            throw new Boom('No scheduled message from this socket has this key', { statusCode: 404 });
        }
        // once posted, the record is gone and the message can only be deleted
        if (!(await scheduledMessageCache.get(pendingScheduledMessageCacheKey(revealKeyId)))) {
            await scheduledMessageCache.del(sentScheduledMessageCacheKey(jid, key.id));
            throw new Boom('This scheduled message was already posted or unscheduled', { statusCode: 404 });
        }
        const target = {
            remoteJid: jid,
            fromMe: true,
            id: key.id,
            ...(key.participant ? { participant: key.participant } : {})
        };
        await relayMessage(jid, { protocolMessage: { key: target, type: proto.Message.ProtocolMessage.Type.MESSAGE_UNSCHEDULE } }, {
            messageId: generateMessageIDV2(authState.creds.me?.id),
            awaitServerAck: true,
            additionalAttributes: { edit: '7' },
            additionalNodes: [buildScheduledMessageMetaNode(revealKeyId)]
        });
        await forgetScheduledMessage(target, revealKeyId);
        ev.emit('messages.update', [
            { key: target, update: { message: null, messageStubType: proto.WebMessageInfo.StubType.REVOKE } }
        ]);
    };
    const getMessageType = (message) => {
        if (!message)
            return 'text';
        if (message.reactionMessage || message.encReactionMessage) {
            return 'reaction';
        }
        if (message.pollCreationMessage ||
            message.pollCreationMessageV2 ||
            message.pollCreationMessageV3 ||
            message.pollCreationMessageV5 ||
            message.pollCreationMessageV6 ||
            message.pollUpdateMessage) {
            return 'poll';
        }
        if (message.eventMessage) {
            return 'event';
        }
        if (getMediaType(message) !== '') {
            return 'media';
        }
        return 'text';
    };
    const getMediaType = (message) => {
        if (message.imageMessage) {
            return 'image';
        }
        else if (message.videoMessage) {
            return message.videoMessage.gifPlayback ? 'gif' : 'video';
        }
        else if (message.stickerMessage) {
            return message.stickerMessage.isLottie ? '1p_sticker' : message.stickerMessage.isAvatar ? 'avatar_sticker' : 'sticker';
        }
        else if (message.audioMessage) {
            return message.audioMessage.ptt ? 'ptt' : 'audio';
        }
        else if (message.albumMessage) {
            return 'collection';
        }
        else if (message.contactMessage) {
            return 'vcard';
        }
        else if (message.documentMessage) {
            return 'document';
        }
        else if (message.contactsArrayMessage) {
            return 'contact_array';
        }
        else if (message.liveLocationMessage) {
            return 'livelocation';
        }
        else if (message.stickerPackMessage) {
            return 'sticker_pack';
        }
        else if (message.listMessage) {
            return 'list';
        }
        else if (message.listResponseMessage) {
            return 'list_response';
        }
        else if (message.buttonsResponseMessage) {
            return 'buttons_response';
        }
        else if (message.orderMessage) {
            return 'order';
        }
        else if (message.productMessage) {
            return 'product';
        }
        else if (message.interactiveResponseMessage) {
            return 'native_flow_response';
        }
        else if (message.extendedTextMessage?.matchedText || message.groupInviteMessage) {
            return 'url';
        }
        // Lia@Note 02-02-26 --- Add more message type here
        else if ((message.extendedTextMessage?.text || message.conversation || '').includes('://wa.me/c/')) {
            return 'cataloglink';
        }
        else if ((message.extendedTextMessage?.text || message.conversation || '').includes('://wa.me/p/')) {
            return 'productlink';
        }
        return '';
    };
    const issuePrivacyTokens = async (jids, timestamp) => {
        const t = (timestamp ?? unixTimestampSeconds()).toString();
        const result = await query({
            tag: 'iq',
            attrs: {
                to: S_WHATSAPP_NET,
                type: 'set',
                xmlns: 'privacy'
            },
            content: [
                {
                    tag: 'tokens',
                    attrs: {},
                    content: jids.map(jid => ({
                        tag: 'token',
                        attrs: {
                            jid: jidNormalizedUser(jid),
                            t,
                            type: 'trusted_contact'
                        }
                    }))
                }
            ]
        });
        return result;
    };
    const waUploadToServer = getWAUploadToServer(config, refreshMediaConn);
    const waitForMsgMediaUpdate = bindWaitForEvent(ev, 'messages.media-update');
    const updateMediaMessage = async (message) => {
        const content = assertMediaContent(message.message);
        const mediaKey = content.mediaKey;
        const meId = authState.creds.me.id;
        const node = encryptMediaRetryRequest(message.key, mediaKey, meId);
        let error = undefined;
        await Promise.all([
            sendNode(node),
            waitForMsgMediaUpdate(async (update) => {
                const result = update.find(c => c.key.id === message.key.id);
                if (result) {
                    if (result.error) {
                        error = result.error;
                    }
                    else {
                        try {
                            const media = decryptMediaRetryData(result.media, mediaKey, result.key.id);
                            if (media.result !== proto.MediaRetryNotification.ResultType.SUCCESS) {
                                const resultStr = proto.MediaRetryNotification.ResultType[media.result];
                                throw new Boom(`Media re-upload failed by device (${resultStr})`, {
                                    data: media,
                                    statusCode: getStatusCodeForMediaRetry(media.result) || 404
                                });
                            }
                            if (!media.directPath) {
                                throw new Boom('Media re-upload returned no directPath', { statusCode: 502 });
                            }
                            const url = getUrlFromDirectPath(media.directPath, mediaHost);
                            content.directPath = media.directPath;
                            if (content !== normalizeMessageContent(message.message)?.stickerPackMessage) {
                                content.url = url;
                            }
                            logger.debug({ directPath: media.directPath, key: result.key }, 'media update successful');
                        }
                        catch (err) {
                            error = err;
                        }
                    }
                    return true;
                }
            })
        ]);
        if (error) {
            throw error;
        }
        ev.emit('messages.update', [{ key: message.key, update: { message: message.message } }]);
        return message;
    };
    const mediaDownloadOptions = (options) => ({ host: mediaHost, agent: config.fetchAgent, ...options });
    registerSocketEndHandler(() => {
        ended = true;
        if (!config.userDevicesCache && userDevicesCache.close) {
            userDevicesCache.close();
        }
        mediaConn = undefined;
        newsletterServerIds.clear();
        if (!config.scheduledMessageCache) {
            scheduledMessageCache.close();
        }
        if (messageRetryManager) {
            messageRetryManager.clear();
        }
    });
    return {
        ...sock,
        userDevicesCache,
        devicesMutex,
        issuePrivacyTokens,
        assertSessions,
        relayMessage,
        sendReceipt,
        sendReceipts,
        readMessages,
        refreshMediaConn,
        // Function (not getter) so the spread in chats.ts preserves the live closure binding.
        getMediaHost: () => mediaHost,
        downloadContentFromMessage: (message, type, options) => downloadContentFromMessage(message, type, mediaDownloadOptions(options)),
        downloadMediaMessage: (message, type, options) => downloadMediaMessage(message, type, mediaDownloadOptions(options), {
            logger, reuploadRequest: updateMediaMessage
        }),
        scheduledMessageCache,
        unscheduleMessage,
        rememberNewsletterServerId: (jid, id, serverId) => newsletterServerIds.set(newsletterAckKey(jid, id), serverId),
        waUploadToServer,
        fetchPrivacySettings,
        sendPeerDataOperationMessage,
        createParticipantNodes,
        getUSyncDevices,
        messageRetryManager,
        updateMemberLabel,
        updateMediaMessage,
        // Lia@Changes 30-01-26 --- Add support for modifying additionalNodes and additionalAttributes using "options" in sendMessage()
        sendMessage: async (jid, content, options = {}) => {
            const userJid = authState.creds.me.id;
            let scheduledTimestamp;
            if (options.scheduledTimestamp !== undefined) {
                const time = options.scheduledTimestamp;
                scheduledTimestamp = Math.floor(time instanceof Date ? time.getTime() / 1000 : time);
                if (!Number.isSafeInteger(scheduledTimestamp) || scheduledTimestamp <= unixTimestampSeconds()) {
                    throw new Boom('scheduledTimestamp must be a future Date or unix timestamp in seconds', { statusCode: 400 });
                }
                if (typeof jid !== 'string' || !(isPnUser(jid) || isLidUser(jid) || isJidGroup(jid)) || isJidBot(jid) || isJidMetaAI(jid)) {
                    throw new Boom('Messages can only be scheduled in individual chats and groups', { statusCode: 400 });
                }
                if (content.edit || content.delete || content.album || content.albumParentKey || content.groupStatus ||
                    content.disappearingMessagesInChat !== undefined || options.broadcast) {
                    throw new Boom('Edits, deletes, albums, status posts and settings cannot be scheduled', { statusCode: 400 });
                }
            }
            // Lia@Changes 13-03-26 --- Add status mentions!
            if (Array.isArray(jid)) {
                const { delayMs = 1500 } = options;
                const allUsers = new Set();
                const fullMsg = await generateWAMessage('status@broadcast', content, {
                    logger,
                    userJid,
                    upload: waUploadToServer,
                    mediaCache: config.mediaCache,
                    options: config.options,
                    ...options,
                    messageId: generateMessageIDV2(userJid)
                });
                for (const id of jid) {
                    if (isJidGroup(id)) {
                        try {
                            const groupData = (cachedGroupMetadata ? await cachedGroupMetadata(id) : null) || await groupMetadata(id);
                            for (const participant of groupData.participants) {
                                if (allUsers.has(participant.id))
                                    continue;
                                allUsers.add(participant.id);
                            }
                        }
                        catch (error) {
                            logger.error(`Error getting metadata group from ${id}: ${error}`);
                        }
                    }
                    else if (!allUsers.has(id)) {
                        allUsers.add(id);
                    }
                }
                await relayMessage('status@broadcast', fullMsg.message, {
                    messageId: fullMsg.key.id,
                    statusJidList: Array.from(allUsers),
                    additionalNodes: [
                        {
                            tag: 'meta',
                            attrs: {},
                            content: [
                                {
                                    tag: 'mentioned_users',
                                    attrs: {},
                                    content: jid.map(id => ({
                                        tag: 'to',
                                        attrs: { jid: id },
                                        content: undefined
                                    }))
                                }
                            ]
                        }
                    ]
                });
                if (config.emitOwnEvents) {
                    setImmediate(() => emitOwnUpsert(fullMsg));
                }
                for (const id of jid) {
                    const isGroup = isJidGroup(id);
                    const sendType = isGroup ? 'groupStatusMentionMessage' : 'statusMentionMessage';
                    const mentionMsg = generateWAMessageFromContent(id, {
                        messageContextInfo: {
                            messageSecret: randomBytes(32)
                        },
                        [sendType]: {
                            message: {
                                protocolMessage: {
                                    key: fullMsg.key,
                                    type: 25
                                }
                            }
                        }
                    }, {
                        userJid
                    });
                    await relayMessage(id, mentionMsg.message, {
                        additionalNodes: [
                            {
                                tag: 'meta',
                                attrs: isGroup ?
                                    { is_group_status_mention: 'true' } :
                                    { is_status_mention: 'true' },
                                content: undefined
                            }
                        ]
                    });
                    if (config.emitOwnEvents) {
                        process.nextTick(() => emitOwnUpsert(mentionMsg));
                    }
                    await delay(delayMs);
                }
                return fullMsg;
            }
            else if ('disappearingMessagesInChat' in content && isJidGroup(jid)) {
                const { disappearingMessagesInChat } = content;
                const value = typeof disappearingMessagesInChat === 'boolean'
                    ? disappearingMessagesInChat
                        ? WA_DEFAULT_EPHEMERAL
                        : 0
                    : disappearingMessagesInChat;
                await groupToggleEphemeral(jid, value);
            }
            else {
                const fullMsg = await generateWAMessage(jid, content, {
                    logger,
                    userJid,
                    getUrlInfo: text => getUrlInfo(text, {
                        thumbnailWidth: linkPreviewImageThumbnailWidth,
                        fetchOpts: {
                            timeout: 3000,
                            ...(httpRequestOptions || {})
                        },
                        logger,
                        uploadImage: generateHighQualityLinkPreview ? waUploadToServer : undefined
                    }),
                    //TODO: CACHE
                    getProfilePicUrl: sock.profilePictureUrl,
                    getCallLink: sock.createCallLink,
                    upload: waUploadToServer,
                    mediaCache: config.mediaCache,
                    options: config.options,
                    ...options,
                    messageId: generateMessageIDV2(userJid)
                });
                const isNewsletter = isJidNewsletter(jid);
                const isEventMsg = 'event' in content && !!content.event;
                const isDeleteMsg = 'delete' in content && !!content.delete;
                const isEditMsg = 'edit' in content && !!content.edit;
                const isPinMsg = 'pin' in content && !!content.pin;
                const isKeepMsg = 'keep' in content && !!content.keep;
                const isPollMsg = 'poll' in content && !!content.poll;
                const isQuizMsg = 'poll' in content && !!content.poll.pollType;
                const isAiMsg = 'ai' in content && !!content.ai;
                const isNeedBizAttrs = 'secureMetaServiceLabel' in content && !!content.secureMetaServiceLabel;
                const additionalAttributes = { ...options.additionalAttributes };
                const additionalNodes = [...(options.additionalNodes ?? [])];
                // required for delete
                if (isDeleteMsg || isKeepMsg) {
                    // if the chat is a group, and I am not the author, then delete the message as an admin
                    if (isJidGroup(content.delete?.remoteJid) && !content.delete?.fromMe) {
                        additionalAttributes.edit = '8';
                    }
                    else {
                        additionalAttributes.edit = '7';
                    }
                }
                else if (isEditMsg) {
                    additionalAttributes.edit = isNewsletter ? '3' : '1';
                }
                else if (isPinMsg) {
                    additionalAttributes.edit = '2';
                }
                else if (isPollMsg) {
                    if (!isNewsletter && isQuizMsg) {
                        throw new Boom('Quiz are only allowed for newsletter', { statusCode: 400 });
                    }
                    additionalNodes.push({
                        tag: 'meta',
                        attrs: {
                            // Lia@Note 08-02-26 --- Still a hypothesis regarding PollResult ༎ຶ⁠‿⁠༎ຶ
                            polltype: isQuizMsg ? 'quiz_creation' : 'creation',
                            contenttype: isPollMsg && isNewsletter ? 'text' : undefined
                        },
                        content: undefined
                    });
                }
                else if (isEventMsg) {
                    additionalNodes.push({
                        tag: 'meta',
                        attrs: {
                            event_type: 'creation'
                        },
                        content: undefined
                    });
                }
                // Lia@Changes 30-01-26 --- Add support for AI label in message when "ai" is true, but works only in private chat
                else if (isAiMsg) {
                    if (!(isPnUser(jid) || isLidUser(jid))) {
                        throw new Boom('AI icon on message are only allowed in private chat', { statusCode: 400 });
                    }
                    if ('messageContextInfo' in fullMsg.message && !!fullMsg.message.messageContextInfo) {
                        fullMsg.message.messageContextInfo.supportPayload = BIZ_BOT_SUPPORT_PAYLOAD;
                    }
                    ;
                    additionalNodes.push({
                        tag: 'bot',
                        attrs: {
                            biz_bot: '1'
                        },
                        content: undefined
                    });
                    delete content.ai;
                }
                let scheduled;
                let encMediaType;
                if (scheduledTimestamp) {
                    const reason = getUnschedulableReason(fullMsg.message);
                    if (reason) {
                        throw new Boom(`This message cannot be scheduled: ${reason}`, { statusCode: 400 });
                    }
                    scheduled = encryptScheduledMessage(fullMsg.message);
                    additionalAttributes.type = getMessageType(fullMsg.message);
                    encMediaType = getEncMediaType(fullMsg.message);
                    additionalNodes.push(buildScheduledMessageMetaNode(scheduled.revealKeyId, {
                        scheduledTimestamp,
                        revealKey: scheduled.revealKey
                    }));
                    fullMsg.message = scheduled.wrapped;
                    await rememberScheduledMessage(fullMsg.key, scheduled, scheduledTimestamp);
                }
                try {
                    await relayMessage(jid, fullMsg.message, {
                        messageId: fullMsg.key.id,
                        useCachedGroupMetadata: options.useCachedGroupMetadata,
                        addBizAttributes: isNeedBizAttrs,
                        statusJidList: options.statusJidList,
                        statusPrivacy: options.statusPrivacy,
                        additionalAttributes,
                        additionalNodes,
                        newsletterMessage: isNewsletter ? fullMsg : undefined,
                        awaitServerAck: !!scheduled,
                        encMediaType
                    });
                }
                catch (error) {
                    const statusCode = error?.output?.statusCode;
                    if (scheduled && statusCode !== DisconnectReason.timedOut && statusCode !== DisconnectReason.connectionClosed) {
                        await forgetScheduledMessage(fullMsg.key, scheduled.revealKeyId).catch(err =>
                            logger.warn({ err, key: fullMsg.key }, 'could not clear a rejected scheduled message'));
                    }
                    if (scheduled && statusCode === SCHEDULED_MESSAGE_LIMIT_NACK_CODE) {
                        throw new Boom('This chat already has as many scheduled messages as WhatsApp allows', { statusCode });
                    }
                    throw error;
                }
                if (config.emitOwnEvents && !scheduled) {
                    setImmediate(() => emitOwnUpsert(fullMsg));
                }
                // Lia@Changes 31-01-26 --- Add support for album messages
                // Lia@Note 06-02-26 --- Refactored to reduce high RSS usage (⁠╥⁠﹏⁠╥⁠)
                if ('album' in content) {
                    const { delayMs = 1500 } = options;
                    for (const albumMedia of content.album) {
                        const albumMsg = await generateWAMessage(jid, albumMedia, {
                            logger,
                            userJid,
                            upload: waUploadToServer,
                            mediaCache: config.mediaCache,
                            options: config.options,
                            ...options,
                            messageId: generateMessageIDV2(userJid)
                        });
                        if (!hasValidAlbumMedia(normalizeMessageContent(albumMsg.message))) {
                            throw new Boom('Invalid message type for album', { statusCode: 400 });
                        }
                        albumMsg.message.messageContextInfo ||= {};
                        albumMsg.message.messageContextInfo.messageAssociation = {
                            parentMessageKey: fullMsg.key,
                            associationType: AssociationType.MEDIA_ALBUM
                        };
                        await relayMessage(jid, albumMsg.message, {
                            messageId: albumMsg.key.id,
                            useCachedGroupMetadata: options.useCachedGroupMetadata,
                            addBizAttributes: isNeedBizAttrs,
                            statusJidList: options.statusJidList,
                            statusPrivacy: options.statusPrivacy,
                            additionalAttributes,
                            additionalNodes
                        });
                        if (config.emitOwnEvents) {
                            process.nextTick(() => emitOwnUpsert(albumMsg));
                        }
                        await delay(delayMs);
                    }
                }
                return fullMsg;
            }
        },
        // Lia@Changes 08-09-26 --- Add "groupStatus" socket method to post a status/story into a group
        // Lia@Note 08-09-26 --- Content: { text, background|color } | { media, caption, background } | { image|video|audio, caption }
        async groupStatus(jid, content = {}, options = {}) {
            const { background, color, media, caption, ...rest } = content;
            const sendOptions = { ...options };
            if (background) {
                sendOptions.backgroundColor = background;
            }
            if (color) {
                sendOptions.textColorArgb = color;
            }
            if (media && !rest.image && !rest.video && !rest.audio && !rest.sticker) {
                const mediaType = getMediaTypeForGroupStatus(media);
                if (!mediaType || !['image', 'video', 'audio'].includes(mediaType)) {
                    throw new Boom('Invalid media type for group status, expected image, video or audio', { statusCode: 400 });
                }
                rest[mediaType] = typeof media === 'string'
                    ? { url: media }
                    : media;
                if (mediaType === 'audio' && rest.ptt === undefined) {
                    rest.ptt = true;
                }
            }
            if (caption !== undefined && (rest.image || rest.video || rest.audio)) {
                rest.caption = caption;
            }
            return this.sendMessage(jid, { ...rest, groupStatus: true }, sendOptions);
        },
        /**
         * Sends an audio/sound sticker to a chat or WhatsApp channel (newsletter).
         * Supports:
         * 1) Quoted sound sticker: m.quoted or message object containing stickerMessage & audioMessage
         * 2) Buffers: { sticker: Buffer, audio: Buffer, isAnimated?: boolean }
         */
        sendAudioSticker: async (jid, content, options = {}) => {
            const userJid = authState.creds.me.id;
            const isNewsletter = isJidNewsletter(jid);

            const downloadMedia = async (msg, type) => {
                if (Buffer.isBuffer(msg) || msg instanceof Uint8Array) {
                    return Buffer.from(msg);
                }
                const stream = await downloadContentFromMessage(msg, type, mediaDownloadOptions());
                const chunks = [];
                for await (const chunk of stream) {
                    chunks.push(chunk);
                }
                return Buffer.concat(chunks);
            };

            const stc = content?.message?.stickerMessage || content?.msg || content?.stickerMessage || content?.sticker;
            const aud = stc?.audioMessage || content?.audioMessage || content?.stickerAudio || content?.audio;

            if (!stc || !aud) {
                throw new Boom('Must provide both sticker and audio for sound sticker', { statusCode: 400 });
            }

            let stickerBuffer;
            let audioBuffer;
            let isAnimated = false;
            let audioMimetype = 'audio/ogg; codecs=opus';
            let audioPtt = true;

            if (Buffer.isBuffer(stc) || stc instanceof Uint8Array) {
                stickerBuffer = Buffer.from(stc);
            } else {
                stickerBuffer = await downloadMedia(stc, 'sticker');
                isAnimated = Boolean(stc.isAnimated);
            }

            if (Buffer.isBuffer(aud) || aud instanceof Uint8Array) {
                audioBuffer = Buffer.from(aud);
            } else {
                audioBuffer = await downloadMedia(aud, 'audio');
                audioMimetype = aud.mimetype || audioMimetype;
                audioPtt = aud.ptt ?? audioPtt;
            }

            if (typeof content?.isAnimated === 'boolean') {
                isAnimated = content.isAnimated;
            }

            if (isNewsletter) {
                const [sMed, aMed] = await Promise.all([
                    prepareWAMessageMedia({ sticker: stickerBuffer }, { upload: waUploadToServer, jid, ...options }),
                    prepareWAMessageMedia({ audio: audioBuffer, mimetype: content.mimetype || audioMimetype, ptt: content.ptt ?? audioPtt }, { upload: waUploadToServer, jid, ...options })
                ]);

                if (isAnimated && sMed.stickerMessage) {
                    sMed.stickerMessage.isAnimated = true;
                }
                if (sMed.stickerMessage && aMed.audioMessage) {
                    sMed.stickerMessage.audioMessage = aMed.audioMessage;
                }

                const msg = generateWAMessageFromContent(jid, { stickerMessage: sMed.stickerMessage }, {
                    userJid,
                    ...options,
                    messageId: options.messageId || generateMessageIDV2(userJid)
                });
                await relayMessage(jid, msg.message, {
                    messageId: msg.key.id,
                    useCachedGroupMetadata: options.useCachedGroupMetadata,
                    additionalAttributes: options.additionalAttributes,
                    additionalNodes: options.additionalNodes
                });
                return msg;
            } else {
                const fullMsg = await generateWAMessage(jid, {
                    sticker: stickerBuffer,
                    stickerAudio: audioBuffer,
                    stickerAudioMimetype: content.mimetype || audioMimetype,
                    isAnimated,
                    ...options
                }, {
                    logger,
                    userJid,
                    upload: waUploadToServer,
                    mediaCache: config.mediaCache,
                    options: config.options,
                    ...options,
                    messageId: generateMessageIDV2(userJid)
                });
                await relayMessage(jid, fullMsg.message, {
                    messageId: fullMsg.key.id,
                    useCachedGroupMetadata: options.useCachedGroupMetadata,
                    additionalAttributes: options.additionalAttributes,
                    additionalNodes: options.additionalNodes
                });
                return fullMsg;
            }
        },
        sendSoundSticker(jid, content, options = {}) {
            return this.sendAudioSticker(jid, content, options);
        }
    };
};
//# sourceMappingURL=messages-send.js.map
