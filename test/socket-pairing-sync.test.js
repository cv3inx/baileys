import assert from 'node:assert/strict';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { DEFAULT_CONNECTION_CONFIG } from '../lib/Defaults/index.js';
import { WebSocketClient } from '../lib/Socket/Client/index.js';
import { makeSocket } from '../lib/Socket/socket.js';
import { initAuthCreds } from '../lib/Utils/auth-utils.js';

function offlineSocket(t) {
    const sent = [];
    t.mock.method(WebSocketClient.prototype, 'connect', () => {});
    t.mock.getter(WebSocketClient.prototype, 'isOpen', () => true);
    t.mock.method(WebSocketClient.prototype, 'send', (frame, callback) => {
        sent.push(frame);
        callback();
    });
    const creds = initAuthCreds();
    const socket = makeSocket({
        ...DEFAULT_CONNECTION_CONFIG,
        logger: DEFAULT_CONNECTION_CONFIG.logger.child({}, { level: 'silent' }),
        auth: { creds, keys: { get: async () => ({}), set: async () => {} } },
        makeSignalRepository: () => ({})
    });
    t.after(() => socket.end());
    return { socket, creds, sent };
}

const pairDevice = { tag: 'iq', attrs: { id: 'fixture' }, content: [{
    tag: 'pair-device', attrs: {}, content: ['first', 'second'].map(ref => ({ tag: 'ref', attrs: {}, content: Buffer.from(ref) }))
}] };

test('refresh persists the rotated secret and re-renders the current QR reference', async t => {
    const { socket, creds } = offlineSocket(t);
    const codes = [], updates = [];
    socket.ev.on('connection.update', u => { if (u.qr) codes.push(u.qr); });
    socket.ev.on('creds.update', u => updates.push(u));
    await socket.ws.listeners('CB:iq,type:set,pair-device')[0](pairDevice);
    const original = creds.advSecretKey;
    const refresh = child => socket.ws.emit('CB:notification,type:companion_reg_refresh', {
        tag: 'notification', attrs: {}, content: [{ tag: child, attrs: {} }]
    });
    refresh('irrelevant');
    assert.equal(creds.advSecretKey, original);
    refresh('pair-device-rotate-qr');
    assert.notEqual(creds.advSecretKey, original);
    assert.equal(updates.at(-1).advSecretKey, creds.advSecretKey);
    assert.equal(codes.length, 2);
    assert.equal(codes[1], codes[0].replace(original, creds.advSecretKey));
    creds.registered = true;
    refresh('companion_reg_refresh');
    assert.equal(codes.length, 2);
});

test('a refused pairing code preserves previous credentials and can be retried', async t => {
    const { socket, creds } = offlineSocket(t);
    await socket.ws.listeners('CB:iq,type:set,pair-device')[0](pairDevice);
    creds.pairingCode = 'PREVIOUS';
    const originalSecret = creds.advSecretKey;
    const request = socket.requestPairingCode('15555550123', 'ABCDEFGH');
    socket.ws.emit('CB:notification,type:companion_reg_refresh', {
        attrs: {}, content: [{ tag: 'companion_reg_refresh', attrs: {} }]
    });
    assert.equal(creds.advSecretKey, originalSecret);
    async function reply(content) {
        for (let i = 0; i < 200; i++) {
            const tag = socket.ws.eventNames().find(name => String(name).startsWith('TAG:'));
            if (tag) {
                socket.ws.emit(tag, { tag: 'iq', attrs: {}, content });
                return;
            }
            await delay(10);
        }
        assert.fail('pairing query was not registered');
    }
    await reply([{ tag: 'error', attrs: { code: '429', text: 'rate-overlimit' } }]);
    await assert.rejects(request);
    assert.equal(creds.pairingCode, 'PREVIOUS');
    assert.equal(creds.me, undefined);
    const retry = socket.requestPairingCode('15555550123', 'ABCDEFGH');
    await reply([]);
    assert.equal(await retry, 'ABCDEFGH');
    assert.equal(creds.me.id, '15555550123@s.whatsapp.net');
});

test('offline catch-up requests another batch and stops at the end marker', async t => {
    const { socket, sent } = offlineSocket(t);
    await socket.ws.listeners('CB:ib,,offline_preview')[0]();
    assert.equal(sent.length, 1);
    socket.ws.emit('frame', { attrs: { offline: '1' } });
    socket.ws.emit('frame', { attrs: { offline: '1' } });
    await delay(150);
    assert.equal(sent.length, 2);
    socket.ws.emit('frame', { attrs: { offline: '1' } });
    socket.ws.emit('CB:ib,,offline', { attrs: {}, content: [] });
    await delay(150);
    assert.equal(sent.length, 2);
});
