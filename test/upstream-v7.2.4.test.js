import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile, unlink } from 'node:fs/promises';
import { Agent, createServer } from 'node:http';
import { setImmediate } from 'node:timers/promises';
import test from 'node:test';
import makeWASocket, {
    DEFAULT_CONNECTION_CONFIG, decodeBinaryNode, downloadEncryptedContent, encryptedStream,
    generateWAMessageContent, generateWAMessageFromContent, getAggregateResponsesInEventMessage,
    getBinaryNodeChild, getMediaKeys, initAuthCreds, LabelColor, makeEventBuffer,
    proto, toBuffer, useSqliteAuthState
} from '../lib/index.js';
import { WebSocketClient } from '../lib/Socket/Client/index.js';
import { getBizNodeForMessage } from '../lib/Utils/interactive-messages.js';

const logger = DEFAULT_CONNECTION_CONFIG.logger.child({}, { level: 'silent' });

function makeOfflineSocket(t, getReply, initialKeys = {}, configureCreds = () => {}) {
    const sent = [];
    const keys = structuredClone(initialKeys);
    const creds = initAuthCreds();
    creds.me = { id: '123:1@s.whatsapp.net', lid: '321:1@lid', name: 'Test' };
    creds.registered = true;
    configureCreds(creds);
    t.mock.method(WebSocketClient.prototype, 'connect', () => {});
    t.mock.getter(WebSocketClient.prototype, 'isOpen', () => true);
    let firstFrame = true;
    t.mock.method(WebSocketClient.prototype, 'send', function (frame, callback) {
        const offset = firstFrame ? 7 : 3;
        firstFrame = false;
        const send = async () => {
            const node = await decodeBinaryNode(frame.subarray(offset));
            sent.push(node);
            const reply = getReply(node);
            if (reply) {
                this.emit(`TAG:${node.attrs.id}`, reply);
            }
        };
        send().then(() => callback(), callback);
    });
    const socket = makeWASocket({
        logger,
        defaultQueryTimeoutMs: 250,
        auth: {
            creds,
            keys: {
                async get(type, ids) {
                    return Object.fromEntries(ids.filter(id => keys[type]?.[id] != null).map(id => [id, keys[type][id]]));
                },
                async set(data) {
                    for (const [type, rows] of Object.entries(data)) {
                        Object.assign(keys[type] ??= {}, rows);
                    }
                }
            }
        },
        cachedGroupMetadata: async () => ({ participants: [], addressingMode: 'lid' }),
        makeSignalRepository: () => ({
            lidMapping: { getLIDForPN: async () => null, getPNForLID: async () => null },
            encryptGroupMessage: async () => ({
                ciphertext: Buffer.from('fixture'),
                senderKeyDistributionMessage: Buffer.alloc(0)
            })
        })
    });
    t.after(() => socket.end());
    return { socket, sent };
}

test('legacy socket mutex calls keep exclusive ordering without a deprecation warning', async t => {
    const { socket } = makeOfflineSocket(t, () => undefined);
    const emitWarning = t.mock.method(process, 'emitWarning', () => {});
    for (const mutex of [socket.messageMutex, socket.receiptMutex, socket.appStatePatchMutex]) {
        const order = [];
        let release;
        const pending = new Promise(resolve => { release = resolve; });
        const active = mutex.mutex('first-key', async () => {
            await pending;
            order.push('active');
        });
        const legacy = mutex.mutex(() => order.push('legacy'));
        const next = mutex.mutex('second-key', () => order.push('next'));

        await setImmediate();
        const orderWhileBlocked = order.slice();
        release();
        await Promise.all([active, legacy, next]);
        assert.deepEqual(orderWhileBlocked, []);
        assert.deepEqual(order, ['active', 'legacy', 'next']);
    }
    assert.equal(emitWarning.mock.calls.some(call => call.arguments[1]?.code === 'BAILEYS_UNKEYED_MUTEX'), false);
});

test('scheduled sends wait for an ack and publish their own message on the post notification', async t => {
    const jid = '7001@g.us';
    const { socket, sent } = makeOfflineSocket(t, node => node.tag === 'message' ? {
        tag: 'ack', attrs: { from: jid, id: node.attrs.id, class: 'message' }
    } : undefined);
    const displayed = [];
    socket.ev.on('messages.upsert', ({ messages }) => displayed.push(...messages));
    const outgoing = await socket.sendMessage(jid, { text: 'After lunch' }, {
        scheduledTimestamp: new Date(Date.now() + 60_000)
    });
    assert.ok(outgoing.message.conditionalRevealMessage);
    assert.equal(displayed.length, 0);
    const stanza = sent.find(node => node.attrs.id === outgoing.key.id);
    const keyId = getBinaryNodeChild(getBinaryNodeChild(stanza, 'meta'), 'key').attrs.rkid;
    await socket.ws.listeners('CB:notification')[0]({
        tag: 'notification', attrs: { type: 'mex', from: 's.whatsapp.net', id: 'post' },
        content: [{
            tag: 'update', attrs: { op_name: 'NotificationScheduledMessagePost' },
            content: Buffer.from(JSON.stringify({
                data: { xwa2_notify_scheduled_message_post: { rkid: keyId, status: 'SUCCESS' } }
            }))
        }]
    });
    assert.equal(displayed.length, 1);
    assert.equal(displayed[0].key.id, outgoing.key.id);
    assert.equal(displayed[0].message.extendedTextMessage.text, 'After lunch');
    await assert.rejects(socket.unscheduleMessage(jid, outgoing.key), error => error.output?.statusCode === 404);
});

test('newsletter reactions use the confirmed post server ID and mark the reaction acknowledged', async t => {
    const jid = '7002@newsletter';
    const { socket, sent } = makeOfflineSocket(t, node => node.attrs.type === 'reaction' ? {
        tag: 'ack', attrs: { from: jid, id: node.attrs.id, class: 'message' }
    } : undefined);
    const original = await socket.sendMessage(jid, { text: 'Post' });
    socket.ws.emit('CB:ack,class:message', {
        tag: 'ack', attrs: { from: jid, id: original.key.id, class: 'message', server_id: '41' }
    });
    const reaction = await socket.sendMessage(jid, { react: { key: original.key, text: '👍' } });
    const stanza = sent.find(node => node.attrs.id === reaction.key.id);
    assert.equal(stanza.attrs.server_id, '41');
    assert.equal(getBinaryNodeChild(stanza, 'reaction').attrs.code, '👍');
    assert.equal(reaction.status, proto.WebMessageInfo.Status.SERVER_ACK);
});

test('Business chat assignments persist on assign and unassign, and full blocklists emit the set event', async t => {
    const keyId = Buffer.from('test-key').toString('base64');
    const jid = '444@lid';
    const { socket } = makeOfflineSocket(t, node => {
        if (node.attrs.xmlns === 'blocklist') {
            return { tag: 'iq', attrs: {}, content: [{
                tag: 'list', attrs: {}, content: [{ tag: 'item', attrs: { jid, username: 'testaccount' } }]
            }] };
        }
        if (node.attrs.xmlns === 'w:sync:app:state') {
            return { tag: 'iq', attrs: {}, content: [{
                tag: 'sync', attrs: {}, content: [{ tag: 'collection', attrs: { name: 'regular' } }]
            }] };
        }
    }, {
        'app-state-sync-key': { [keyId]: { keyData: Buffer.alloc(32, 1) } },
        'app-state-sync-version': { regular: {
            version: 1, hash: Buffer.alloc(128), indexValueMap: {},
            chatAssignments: { complete: true, chats: {}, agents: [{ id: 'a1', name: 'Agent', deviceId: 2, deleted: false }] }
        } }
    }, creds => { creds.myAppStateKeyId = keyId; });
    const blocklistEvent = new Promise(resolve => socket.ev.on('blocklist.set', resolve));
    assert.deepEqual(await socket.fetchBlocklist(), [jid]);
    assert.deepEqual(await blocklistEvent, { blocklist: [jid] });
    const [agent] = await socket.getAgents();
    await socket.assignChat(jid, agent);
    assert.equal((await socket.getChatAssignment(jid)).id, agent.id);
    assert.deepEqual(await socket.getAssignedChats(agent), [jid]);
    await socket.unassignChat(jid);
    assert.equal(await socket.getChatAssignment(jid), undefined);
});

test('fork group status and sound sticker helpers call the normal socket APIs', async t => {
    const { socket } = makeOfflineSocket(t, () => undefined);
    const sendMessage = t.mock.method(socket, 'sendMessage', async (_jid, content) => content);
    assert.deepEqual(await socket.groupStatus('7001@g.us', { text: 'Status' }), { text: 'Status', groupStatus: true });
    assert.equal(sendMessage.mock.calls.length, 1);
    await assert.rejects(socket.sendSoundSticker('7002@newsletter', {}), error => error.output?.statusCode === 400);
});

test('native quick replies and channel quotes use the updated wire format', async () => {
    const content = await generateWAMessageContent({
        replyButtons: { body: 'Pick one', buttons: [{ id: 'yes', text: 'Yes' }] }
    }, {});
    assert.equal(getBinaryNodeChild(getBinaryNodeChild(getBizNodeForMessage(content), 'interactive'), 'native_flow').attrs.name, 'mixed');
    const quoted = { key: { remoteJid: '7002@newsletter', id: 'post' }, message: {
        extendedTextMessage: { text: 'Post', contextInfo: { forwardingScore: 1 } }
    } };
    const reply = generateWAMessageFromContent('7002@newsletter', { conversation: 'Reply' }, { quoted });
    assert.equal(reply.message.extendedTextMessage.contextInfo.participant, '7002@newsletter');
    assert.equal(quoted.message.extendedTextMessage.contextInfo.forwardingScore, 1);
    await assert.rejects(generateWAMessageContent({ buttonsMessage: {} }, {}), error => error.output?.statusCode === 400);
});

test('initial pinned state survives other queued settings and the history defaults', () => {
    const ev = makeEventBuffer(logger);
    const emitted = [];
    ev.on('messaging-history.set', batch => emitted.push(...batch.chats));
    const id = '321@lid';
    const waitForChat = data => data.historySets.chats[id] ? true : undefined;
    ev.buffer();
    ev.emit('chats.update', [{ id, pinned: 50, conditional: waitForChat }]);
    ev.emit('chats.update', [{ id, muteEndTime: 100, conditional: waitForChat }]);
    ev.flush();
    ev.buffer();
    ev.emit('messaging-history.set', { chats: [{ id, pinned: 0 }], messages: [], contacts: [] });
    ev.flush();
    assert.deepEqual(emitted, [{ id, pinned: 50, muteEndTime: 100 }]);
    ev.destroy();
});

test('a recovered message retains its request ID and replaces a buffered placeholder', () => {
    const ev = makeEventBuffer(logger);
    const events = [];
    ev.on('messages.upsert', event => events.push(event));
    const key = { remoteJid: '321@lid', fromMe: false, id: 'recover' };
    ev.buffer();
    ev.emit('messages.upsert', { messages: [{ key, messageStubType: proto.WebMessageInfo.StubType.CIPHERTEXT }], type: 'notify' });
    const recovered = { key, message: { conversation: 'Recovered' } };
    ev.emit('messages.upsert', { messages: [recovered], type: 'notify', requestId: 'phone-reply' });
    ev.flush();
    assert.deepEqual(events, [{ messages: [recovered], type: 'notify', requestId: 'phone-reply' }]);
    ev.destroy();
});

test('native sticker packs use the pack upload direct path', async () => {
    const cover = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAEUlEQVQImWMwcov6D8IMMAYAPIAHRfSRRhwAAAAASUVORK5CYII=', 'base64');
    const data = Buffer.from('UklGRjAAAABXRUJQVlA4ICQAAABQAQCdASoCAAIAAUAmJQBOgCgAAP72E18jsIbsOXXFzZDeAAA=', 'base64');
    const message = await generateWAMessageContent({
        stickerPack: { name: 'Test Pack', publisher: 'Test', cover, stickers: [{ data, emojis: ['👍'] }] }
    }, {
        jid: '444@lid',
        upload: async (_file, { mediaType }) => ({ directPath: `/${mediaType}` })
    });
    assert.equal(message.stickerPackMessage.directPath, '/sticker-pack');
    assert.equal(message.stickerPackMessage.stickers.length, 1);
    assert.equal(message.stickerPackMessage.mediaKey.length, 32);
});

test('partial media download uses a Node agent and returns the rest after startByte', async t => {
    const original = Buffer.from('a test file split across multiple blocks and more chunks');
    const upload = await encryptedStream(original, 'image');
    t.after(() => unlink(upload.encFilePath));
    const encoded = await readFile(upload.encFilePath);
    const server = createServer(async (request, response) => {
        assert.equal(request.headers.range, 'bytes=16-');
        response.writeHead(206);
        response.write(encoded.subarray(16, 20));
        await setImmediate();
        response.end(encoded.subarray(20));
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const agent = new Agent();
    let requests = 0;
    const addRequest = agent.addRequest;
    t.mock.method(agent, 'addRequest', function (...args) {
        requests++;
        return addRequest.apply(this, args);
    });
    t.after(() => {
        agent.destroy();
        server.close();
    });
    const stream = await downloadEncryptedContent(`http://127.0.0.1:${server.address().port}/media`,
        await getMediaKeys(upload.mediaKey, 'image'), { agent, startByte: 33 });
    assert.deepEqual(await toBuffer(stream), original.subarray(33));
    assert.equal(requests, 1);
});

test('SQLite auth supports a caller transaction and persists legacy auth rows', async t => {
    let sqlite;
    try {
        sqlite = await import('node:sqlite');
    }
    catch {
        return t.skip('node:sqlite is unavailable');
    }
    const database = new sqlite.DatabaseSync(':memory:');
    const { state, saveCreds, close } = await useSqliteAuthState({ database });
    t.after(close);
    await saveCreds();
    const key = Buffer.from('fixture');
    await state.keys.set({ session: { original: key } });
    database.exec('BEGIN IMMEDIATE');
    await state.keys.set({ session: { original: null, added: key } });
    assert.deepEqual(await state.keys.get('session', ['original', 'added']), { added: key });
    database.exec('ROLLBACK');
    assert.deepEqual(await state.keys.get('session', ['original', 'added']), { original: key });
});

test('event responses use the protobuf enum and label colors are exported', () => {
    const response = proto.Message.EventResponseMessage.EventResponseType.GOING;
    const result = getAggregateResponsesInEventMessage({
        eventResponses: [{ eventResponseMessageKey: { participant: '321@lid' }, eventResponseMessage: { response } }]
    });
    assert.deepEqual(result[0], { response: 'GOING', responders: ['321@lid'] });
    assert.equal(LabelColor.Color20, 19);
});
