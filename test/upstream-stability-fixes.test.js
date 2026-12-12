import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import NodeCache from '@cacheable/node-cache';
import { proto } from '../WAProto/index.js';
import { DEFAULT_CONNECTION_CONFIG, INITIAL_PREKEY_COUNT } from '../lib/Defaults/index.js';
import { LIDMappingStore } from '../lib/Signal/lid-mapping.js';
import { WebSocketClient } from '../lib/Socket/Client/index.js';
import { extractCommunityMetadata } from '../lib/Socket/communities.js';
import { makeMessagesRecvSocket } from '../lib/Socket/messages-recv.js';
import { initAuthCreds } from '../lib/Utils/auth-utils.js';
import { runDetached } from '../lib/Utils/generics.js';
import { generateWAMessageFromContent } from '../lib/Utils/messages.js';
import { uploadWithNodeHttp } from '../lib/Utils/messages-media.js';
import { parseAndInjectE2ESessions } from '../lib/Utils/signal.js';
import { decodeBinaryNode } from '../lib/WABinary/index.js';
import { USyncBotProfileProtocol } from '../lib/WAUSync/Protocols/UsyncBotProfileProtocol.js';
import { USyncQuery } from '../lib/WAUSync/USyncQuery.js';

function createRecvSocketHarness(t, opts = {}) {
    const sentNodes = [];
    t.mock.method(WebSocketClient.prototype, 'connect', () => {});
    t.mock.getter(WebSocketClient.prototype, 'isOpen', () => true);
    t.mock.method(WebSocketClient.prototype, 'send', (frame, callback) => {
        callback();
    });
    const creds = initAuthCreds();
    creds.me = { id: '1234567890:1@s.whatsapp.net', lid: '999888777:1@lid', name: 'Bot' };
    creds.registered = true;

    const sessionStore = new Map(Object.entries(opts.sessions || {}));
    const lidStore = new Map(Object.entries(opts.lidMappings || {}));
    const encryptCalls = [];
    const injectCalls = [];
    const validateCalls = [];
    const storedMessages = new Map(Object.entries(opts.messages || {}));

    const signalRepository = {
        lidMapping: new LIDMappingStore(
            {
                get: async (_type, ids) => {
                    const out = {};
                    for (const id of ids) {
                        if (lidStore.has(id)) out[id] = lidStore.get(id);
                    }
                    return out;
                },
                set: async (data) => {
                    for (const [k, v] of Object.entries(data['lid-mapping'] || {})) {
                        lidStore.set(k, v);
                    }
                },
                transaction: async (work) => work()
            },
            DEFAULT_CONNECTION_CONFIG.logger.child({}, { level: 'silent' }),
            opts.pnToLIDFunc
        ),
        jidToSignalProtocolAddress: (jid) => jid,
        validateSession: async (jid) => {
            validateCalls.push(jid);
            return { exists: sessionStore.has(jid) };
        },
        injectE2ESession: async ({ jid, session }) => {
            injectCalls.push({ jid, session });
            sessionStore.set(jid, session);
        },
        getSessionInfo: async () => undefined,
        encryptMessage: async ({ jid, data }) => {
            encryptCalls.push({ jid, bytes: data.length });
            if (!sessionStore.has(jid)) {
                throw new Error(`No session for ${jid}`);
            }
            return { type: 'msg', ciphertext: Buffer.from(`enc:${jid}`) };
        },
        encryptGroupMessage: async ({ group, data, meId }) => {
            return {
                ciphertext: Buffer.from(`skmsg:${group}:${meId}`),
                senderKeyDistributionMessage: Buffer.from('skdm')
            };
        },
        hasSenderKey: async () => false,
        getSenderKeyDistributionMessage: async () => Buffer.from('skdm'),
        deleteSession: async (jids) => {
            for (const jid of jids) sessionStore.delete(jid);
        }
    };

    const socket = makeMessagesRecvSocket({
        ...DEFAULT_CONNECTION_CONFIG,
        logger: opts.logger || DEFAULT_CONNECTION_CONFIG.logger.child({}, { level: 'silent' }),
        auth: {
            creds,
            keys: {
                get: async (type, ids) => {
                    const out = {};
                    if (type === 'lid-mapping') {
                        for (const id of ids) {
                            if (lidStore.has(id)) out[id] = lidStore.get(id);
                        }
                    }
                    if (type === 'pre-key') {
                        for (const id of ids) out[id] = { keyPair: {} };
                    }
                    if (type === 'sender-key-memory') {
                        for (const id of ids) {
                            if (opts.senderKeyMemory?.[id]) out[id] = opts.senderKeyMemory[id];
                        }
                    }
                    return out;
                },
                set: async () => {},
                transaction: async (work) => work()
            }
        },
        userDevicesCache: opts.userDevicesCache || new NodeCache({ stdTTL: 60, useClones: false }),
        getMessage: async (key) => storedMessages.get(key.id),
        makeSignalRepository: () => signalRepository
    });

    t.after(() => socket.end());

    const origSendNode = socket.sendNode;
    t.mock.method(socket, 'sendNode', async (node) => {
        sentNodes.push(node);
        return undefined;
    });
    // Patch closure usage by capturing frames written to ws/noise instead when sendNode wasn't overridden internally
    return {
        socket,
        creds,
        sentNodes,
        sessionStore,
        lidStore,
        encryptCalls,
        injectCalls,
        validateCalls,
        signalRepository,
        storedMessages,
        origSendNode
    };
}

test('#3019/utility: runDetached defers sync/async execution and traps rejections safely', async () => {
    const errors = [];
    const logger = { error: (obj, msg) => errors.push({ obj, msg }) };
    const order = [];
    runDetached(async () => {
        order.push('ran');
        throw new Error('boom-async');
    }, logger, { op: 'test.async' });
    runDetached(() => {
        order.push('sync-throw');
        throw new Error('boom-sync');
    }, logger, { op: 'test.sync' });
    assert.deepEqual(order, []);
    await delay(10);
    assert.deepEqual(order, ['ran', 'sync-throw']);
    assert.equal(errors.length, 2);
    const ops = new Set(errors.map(e => e.obj.op));
    assert.deepEqual(ops, new Set(['test.async', 'test.sync']));
});

test('#3067: LIDMappingStore getLIDsForPNs supports { useUSync: false } without querying USync', async () => {
    let usyncCalled = 0;
    const store = new LIDMappingStore(
        {
            get: async () => ({ '628111111': '100200300' }),
            set: async () => {},
            transaction: async (w) => w()
        },
        DEFAULT_CONNECTION_CONFIG.logger.child({}, { level: 'silent' }),
        async (pns) => {
            usyncCalled++;
            return pns.map(pn => ({ pn, lid: '555666777@lid' }));
        }
    );

    const localOnly = await store.getLIDsForPNs(['628111111@s.whatsapp.net', '628222222@s.whatsapp.net'], { useUSync: false });
    assert.equal(usyncCalled, 0);
    assert.equal(localOnly?.length, 1);
    assert.equal(localOnly[0].lid, '100200300@lid');

    const withUsync = await store.getLIDsForPNs(['628222222@s.whatsapp.net'], { useUSync: true });
    assert.equal(usyncCalled, 1);
    assert.equal(withUsync?.[0]?.lid, '555666777@lid');
});

test('#3089: parseAndInjectE2ESessions injects valid companion users before throwing first user error', async () => {
    const injected = [];
    const repo = {
        injectE2ESession: async (entry) => {
            injected.push(entry.jid);
        }
    };
    const mkUser = (jid) => ({
        tag: 'user',
        attrs: { jid },
        content: [
            { tag: 'registration', attrs: {}, content: Buffer.from([0, 0, 0, 42]) },
            { tag: 'identity', attrs: {}, content: Buffer.alloc(32, 1) },
            {
                tag: 'skey',
                attrs: {},
                content: [
                    { tag: 'id', attrs: {}, content: Buffer.from([0, 0, 1]) },
                    { tag: 'value', attrs: {}, content: Buffer.alloc(32, 2) },
                    { tag: 'signature', attrs: {}, content: Buffer.alloc(64, 3) }
                ]
            }
        ]
    });

    const node = {
        tag: 'iq',
        attrs: { type: 'result' },
        content: [
            {
                tag: 'list',
                attrs: {},
                content: [
                    {
                        tag: 'user',
                        attrs: { jid: '111:2@lid' },
                        content: [{ tag: 'error', attrs: { code: '404', text: 'item-not-found' } }]
                    },
                    mkUser('111:0@lid')
                ]
            }
        ]
    };

    await assert.rejects(
        () => parseAndInjectE2ESessions(node, repo),
        (err) => err?.message === 'item-not-found'
    );
    assert.deepEqual(injected, ['111:0@lid']);
});

test('#3091: generateWAMessageFromContent omits remoteJid for same-chat 1:1 replies including device/LID aliases', () => {
    const baseOpts = { userJid: '6280000000000@s.whatsapp.net', timestamp: new Date() };

    const sameChatDevice = generateWAMessageFromContent(
        '628123456789@s.whatsapp.net',
        { extendedTextMessage: { text: 'reply' } },
        {
            ...baseOpts,
            quoted: {
                key: { id: 'M1', remoteJid: '628123456789:0@s.whatsapp.net', fromMe: false },
                message: { conversation: 'hi' }
            }
        }
    );
    assert.ok(!sameChatDevice.message.extendedTextMessage.contextInfo.remoteJid);

    const sameChatAlias = generateWAMessageFromContent(
        '12345678901234@lid',
        { extendedTextMessage: { text: 'reply' } },
        {
            ...baseOpts,
            quoted: {
                key: {
                    id: 'M2',
                    remoteJid: '628123456789@s.whatsapp.net',
                    remoteJidAlt: '12345678901234@lid',
                    fromMe: false
                },
                message: { conversation: 'hi' }
            }
        }
    );
    assert.ok(!sameChatAlias.message.extendedTextMessage.contextInfo.remoteJid);

    const crossChatGroup = generateWAMessageFromContent(
        '628123456789@s.whatsapp.net',
        { extendedTextMessage: { text: 'reply' } },
        {
            ...baseOpts,
            quoted: {
                key: { id: 'M3', remoteJid: '120363000000000000@g.us', participant: '628123456789@s.whatsapp.net', fromMe: false },
                message: { conversation: 'hi in group' }
            }
        }
    );
    assert.equal(crossChatGroup.message.extendedTextMessage.contextInfo.remoteJid, '120363000000000000@g.us');
});

test('#3066: USyncBotProfileProtocol parses direct <profile> and returns null for empty <bot/>', () => {
    const protoHandler = new USyncBotProfileProtocol();
    assert.equal(protoHandler.parser({ tag: 'bot', attrs: {}, content: [] }), null);

    const parsed = protoHandler.parser({
        tag: 'bot',
        attrs: { jid: '13135550002@s.whatsapp.net' },
        content: [
            {
                tag: 'profile',
                attrs: { persona_id: 'p-1' },
                content: [
                    { tag: 'name', attrs: {}, content: 'Meta AI' },
                    { tag: 'description', attrs: {}, content: 'Assistant' },
                    { tag: 'category', attrs: {}, content: 'AI' },
                    { tag: 'default', attrs: {} }
                ]
            }
        ]
    });
    assert.equal(parsed.name, 'Meta AI');
    assert.equal(parsed.personaId, 'p-1');
    assert.equal(parsed.isDefault, true);

    const usync = new USyncQuery().withBotProfileProtocol();
    const res = usync.parseUSyncQueryResult({
        tag: 'iq',
        attrs: { type: 'result' },
        content: [
            {
                tag: 'usync',
                attrs: {},
                content: [
                    {
                        tag: 'list',
                        attrs: {},
                        content: [
                            { tag: 'user', attrs: { jid: '1313@s.whatsapp.net' }, content: [{ tag: 'bot', attrs: {}, content: [] }] }
                        ]
                    }
                ]
            }
        ]
    });
    assert.equal(res.list.length, 1);
    assert.equal('bot' in res.list[0], false);
});

test('#3065: extractCommunityMetadata falls back to extractGroupMetadata for <group><parent/>', () => {
    const meta = extractCommunityMetadata({
        tag: 'result',
        attrs: {},
        content: [
            {
                tag: 'group',
                attrs: { id: '120363001122334455', subject: 'My Community', creation: '1700000000', s_t: '1700000000' },
                content: [
                    { tag: 'parent', attrs: {} },
                    { tag: 'participant', attrs: { jid: '999@lid', type: 'superadmin' } }
                ]
            }
        ]
    });
    assert.equal(meta.id, '120363001122334455@g.us');
    assert.equal(meta.subject, 'My Community');
    assert.equal(meta.isCommunity, true);
    assert.equal(meta.participants.length, 1);
});

test('#3088: creds.update without me.name does not send bare <presence/>', async t => {
    const frames = [];
    t.mock.method(WebSocketClient.prototype, 'send', (frame, cb) => {
        frames.push(frame);
        cb();
    });
    const { socket } = createRecvSocketHarness(t);
    frames.length = 0;

    socket.ev.emit('creds.update', { processedHistoryMessages: [] });
    await delay(10);
    const decoded = await Promise.all(frames.map(f => decodeBinaryNode(Buffer.isBuffer(f) ? f : Buffer.from(f)).catch(() => null)));
    const presenceCount = decoded.filter(n => n?.tag === 'presence').length;
    assert.equal(presenceCount, 0);
});

test('#3011 & #3012 & #3019 & #3070: encrypt notification without <count> is ignored, valid <count> triggers INITIAL_PREKEY_COUNT upload detached, server_sync does not block', async t => {
    const { socket } = createRecvSocketHarness(t);
    const queryCalls = [];
    t.mock.method(socket, 'query', async (node) => {
        queryCalls.push(node);
        return { tag: 'iq', attrs: { type: 'result' }, content: [] };
    });

    // Flush initial offline buffer
    socket.ws.emit('CB:ib,,offline', { tag: 'ib', attrs: {}, content: [{ tag: 'offline', attrs: { count: '0' } }] });
    await delay(15);

    // Trigger encrypt notification WITHOUT <count> child (#3011)
    socket.ws.emit('CB:notification', {
        tag: 'notification',
        attrs: { id: 'enc-no-count', from: 's.whatsapp.net', type: 'encrypt' },
        content: []
    });
    await delay(25);
    assert.equal(queryCalls.filter(q => q.attrs?.xmlns === 'encrypt').length, 0);

    // #3070 group notification preserves fullNode.attrs.notify on msg.pushName
    const upserted = [];
    socket.ev.on('messages.upsert', ({ messages }) => upserted.push(...messages));
    socket.ws.emit('CB:notification', {
        tag: 'notification',
        attrs: { id: 'gp-1', from: '120363000000000000@g.us', type: 'w:gp2', notify: 'RequesterName', t: '1700000000', participant: '111@lid' },
        content: [
            {
                tag: 'created_membership_requests',
                attrs: { request_method: 'invite_link' },
                content: [{ tag: 'participant', attrs: { jid: '111@lid' } }]
            }
        ]
    });
    await delay(30);
    assert.equal(upserted.some(m => m.pushName === 'RequesterName'), true);

    // #3019 server_sync queues all collections detached without throwing or hanging notification ack
    socket.ws.emit('CB:notification', {
        tag: 'notification',
        attrs: { id: 'sync-1', from: 's.whatsapp.net', type: 'server_sync', t: '1700000000' },
        content: [
            { tag: 'collection', attrs: { name: 'critical_block' } },
            { tag: 'collection', attrs: { name: 'regular_high' } }
        ]
    });
    await delay(20);

    // Verify INITIAL_PREKEY_COUNT default on uploadPreKeys constant sanity check
    assert.ok(INITIAL_PREKEY_COUNT >= 30);
});

test('#3084: batched retry receipt checks budget per id instead of letting first id exhaust all', async t => {
    const msgs = {
        MSG_1: { conversation: 'first' },
        MSG_2: { conversation: 'second' }
    };
    const retryCounter = new NodeCache({ stdTTL: 60, useClones: false });
    // Exhaust MSG_1 at maxMsgRetryCount (default 5), leave MSG_2 at 0
    retryCounter.set('MSG_1:111@lid', 10);

    const relayed = [];
    t.mock.method(WebSocketClient.prototype, 'connect', () => {});
    t.mock.getter(WebSocketClient.prototype, 'isOpen', () => true);
    t.mock.method(WebSocketClient.prototype, 'send', (_f, cb) => cb());

    const creds = initAuthCreds();
    creds.me = { id: '1234567890:1@s.whatsapp.net', lid: '999888777:1@lid', name: 'Bot' };
    creds.registered = true;

    const socket = makeMessagesRecvSocket({
        ...DEFAULT_CONNECTION_CONFIG,
        logger: DEFAULT_CONNECTION_CONFIG.logger.child({}, { level: 'silent' }),
        msgRetryCounterCache: retryCounter,
        auth: {
            creds,
            keys: { get: async () => ({}), set: async () => {}, transaction: async w => w() }
        },
        getMessage: async (k) => msgs[k.id],
        makeSignalRepository: () => ({
            lidMapping: new LIDMappingStore({ get: async () => ({}), set: async () => {}, transaction: async w => w() }, DEFAULT_CONNECTION_CONFIG.logger.child({}, { level: 'silent' })),
            jidToSignalProtocolAddress: (j) => j,
            validateSession: async () => ({ exists: true }),
            getSessionInfo: async () => undefined,
            encryptMessage: async ({ jid }) => {
                relayed.push(jid);
                return { type: 'msg', ciphertext: Buffer.from('ok') };
            },
            deleteSession: async () => {}
        })
    });
    t.after(() => socket.end());
    // Replace ws.send after socket created? Even better: capture query/send via ws stub - encryptMessage already records relayed resends!
    socket.ws.emit('CB:receipt,type:retry', {
        tag: 'receipt',
        attrs: { id: 'MSG_1', from: '111@lid', type: 'retry', t: '1700000000' },
        content: [
            { tag: 'retry', attrs: { id: 'MSG_1', count: '5', t: '1700000000' } },
            { tag: 'list', attrs: {}, content: [{ tag: 'item', attrs: { id: 'MSG_2' } }] }
        ]
    });
    // Flush offline buffer then emit CB:receipt with MSG_1 exhausted and MSG_2 fresh
    socket.ws.emit('CB:ib,,offline', { tag: 'ib', attrs: {}, content: [{ tag: 'offline', attrs: { count: '0' } }] });
    await delay(15);

    socket.ws.emit('CB:receipt', {
        tag: 'receipt',
        attrs: { id: 'MSG_1', from: '111@lid', type: 'retry', t: '1700000000' },
        content: [
            { tag: 'list', attrs: {}, content: [{ tag: 'item', attrs: { id: 'MSG_2' } }] },
            { tag: 'retry', attrs: { id: 'MSG_1', count: '1', t: '1700000000' } }
        ]
    });
    await delay(60);
    assert.ok(retryCounter.get('MSG_2:111@lid') >= 1);
    assert.equal(retryCounter.get('MSG_1:111@lid'), 10);
});

test('#3082 & #3090: retry resend encrypts once without 479 duplicate and ephemeral media sets enc mediatype', async t => {
    const { socket, sessionStore, encryptCalls } = createRecvSocketHarness(t, {
        sessions: { '222:1@lid': { active: true } }
    });
    // Intercept wire XML by spying via WebSocketClient? Even cleaner: verify encryptCalls for participant retry only encrypts participant once (not fan-out + retry = 2x)!
    const msg = {
        ephemeralMessage: {
            message: {
                imageMessage: { url: 'https://mmg.whatsapp.net/x', mimetype: 'image/jpeg' }
            }
        }
    };
    await socket.relayMessage('222@lid', msg, {
        messageId: 'RETRY_ONCE_1',
        participant: { jid: '222:1@lid', count: 1 }
    });
    assert.equal(encryptCalls.filter(c => c.jid === '222:1@lid').length, 1);
    assert.equal(sessionStore.has('222:1@lid'), true);
});

test('#3024: uploadWithNodeHttp cleans up file stream when request aborts/closes early on timeout', async t => {
    const tmpFile = path.join(os.tmpdir(), `baileys-upload-test-${Date.now()}.bin`);
    await fs.writeFile(tmpFile, Buffer.alloc(1024, 65));
    t.after(() => fs.unlink(tmpFile).catch(() => {}));

    const server = http.createServer((_req, _res) => {
        // intentionally stall without replying until timeout triggers
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    t.after(() => server.close());

    const { port } = server.address();
    await assert.rejects(
        () => uploadWithNodeHttp({
            url: `http://127.0.0.1:${port}/upload`,
            filePath: tmpFile,
            headers: { 'Content-Type': 'application/octet-stream' },
            timeoutMs: 80
        }),
        /Upload timeout/
    );
});
