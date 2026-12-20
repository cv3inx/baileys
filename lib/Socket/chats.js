import NodeCache from '@cacheable/node-cache';
import { Boom } from '@hapi/boom';
import { randomUUID } from 'crypto';
import { LRUCache } from 'lru-cache';
import { proto } from '../../WAProto/index.js';
import { DEFAULT_CACHE_TTLS, HISTORY_SYNC_PAUSED_TIMEOUT_MS, PROCESSABLE_HISTORY_TYPES } from '../Defaults/index.js';
import { ALL_WA_PATCH_NAMES, QueryIds } from '../Types/index.js';
import { SyncState } from '../Types/State.js';
import { chatModificationToAppPatch, decodePatches, decodeSyncdSnapshot, encodeSyncdPatch, ensureLTHashStateVersion, extractSyncdPatches, generateProfilePicture, getHistoryMsg, isAppStateSyncIrrecoverable, isAssignmentMutation, isMissingKeyError, MAX_SYNC_ATTEMPTS, newLTHashState, processSyncAction } from '../Utils/index.js';
import { agentIdOf, applyAssignments, assignedAgent, assignedChats, chatJid, describeAgent, emitAssignmentUpdate, missingAfterSnapshot } from '../Utils/chat-assignment.js';
import { makeKeyedMutex, makeMutex } from '../Utils/make-mutex.js';
import processMessage from '../Utils/process-message.js';
import { isUsernameKey, normalizeUsername, validateUsername } from '../Utils/username.js';
import { buildTcTokenFromJid } from '../Utils/tc-token-utils.js';
import { assertNodeErrorFree, getBinaryNodeChild, getBinaryNodeChildren, isHostedLidUser, isHostedPnUser, isLidUser, isPnUser, jidDecode, jidNormalizedUser, reduceBinaryNodeToDictionary, S_WHATSAPP_NET } from '../WABinary/index.js';
import { USyncQuery, USyncUser } from '../WAUSync/index.js';
import { executeWMexQuery } from './mex.js';
import { makeSocket } from './socket.js';
const UPDATE_TEXT_STATUS_QUERY_ID = '9152604461510864';
const TEXT_STATUS_DURATION_INFINITE = -1;
export const buildProfilePictureQueryContent = (type, tcTokenContent) => {
    const picture = { tag: 'picture', attrs: { type, query: 'url' } };
    if (tcTokenContent?.length) {
        picture.content = tcTokenContent;
    }
    return [picture];
};
export const makeChatsSocket = (config) => {
    const { logger, markOnlineOnConnect, fireInitQueries, appStateMacVerification, shouldIgnoreJid, shouldSyncHistoryMessage, getMessage } = config;
    const sock = makeSocket(config);
    const { ev, ws, authState, generateMessageTag, sendNode, query, signalRepository, onUnexpectedError, sendUnifiedSession, registerSocketEndHandler } = sock;
    const getLIDForPN = signalRepository.lidMapping.getLIDForPN.bind(signalRepository.lidMapping);
    let privacySettings;
    /** Server-assigned AB props for protocol behavior. */
    const serverProps = {
        /** AB prop 10518: gate tctoken on 1:1 messages. Default true (safe: avoids 463). */
        privacyTokenOn1to1: true,
        /** AB prop 9666: gate tctoken on profile picture IQs. WA Web default: true. */
        profilePicPrivacyToken: true,
        /** AB prop 14303: issue tctokens to LID instead of PN. WA Web default: false. */
        lidTrustedTokenIssueToLid: false
    };
    let syncState = SyncState.Connecting;
    // These public socket mutexes also accept the legacy callback-only call.
    const socketMutexOptions = { warnOnUnkeyed: false };
    /** this mutex ensures that messages are processed in order */
    const messageMutex = makeKeyedMutex(socketMutexOptions);
    /** this mutex ensures that receipts are processed in order */
    const receiptMutex = makeKeyedMutex(socketMutexOptions);
    /** this mutex ensures that app state patches are processed in order */
    const appStatePatchMutex = makeKeyedMutex(socketMutexOptions);
    /** this mutex ensures that notifications are processed in order */
    const notificationMutex = makeMutex();
    // Timeout for AwaitingInitialSync state
    let awaitingSyncTimeout;
    // In-memory history sync completion tracking (resets on reconnection)
    const historySyncStatus = {
        initialBootstrapComplete: false,
        recentSyncComplete: false
    };
    let historySyncPausedTimeout;
    // Collections blocked on missing app state sync keys (mirrors WA Web's "Blocked" state).
    // When a key arrives via APP_STATE_SYNC_KEY_SHARE, these are re-synced.
    const blockedCollections = new Set();
    const placeholderResendCache = config.placeholderResendCache ||
        new NodeCache({
            stdTTL: DEFAULT_CACHE_TTLS.MSG_RETRY, // 1 hour
            useClones: false
        });
    /** helper function to fetch the given app state sync key */
    const getAppStateSyncKey = async (keyId) => {
        const { [keyId]: key } = await authState.keys.get('app-state-sync-key', [keyId]);
        return key;
    };
    const fetchPrivacySettings = async (force = false) => {
        if (!privacySettings || force) {
            try {
                const { content } = await query({
                    tag: 'iq',
                    attrs: {
                        xmlns: 'privacy',
                        to: S_WHATSAPP_NET,
                        type: 'get'
                    },
                    content: [{ tag: 'privacy', attrs: {} }]
                });
                privacySettings = reduceBinaryNodeToDictionary(content?.[0], 'category');
            } catch (error) {
                logger?.error?.({ error }, 'Error fetching privacy settings, falling back to default');
                return { readreceipts: 'all' };
            }
        }
        return privacySettings;
    };
    /** helper function to run a privacy IQ query */
    const privacyQuery = async (name, value) => {
        await query({
            tag: 'iq',
            attrs: {
                xmlns: 'privacy',
                to: S_WHATSAPP_NET,
                type: 'set'
            },
            content: [
                {
                    tag: 'privacy',
                    attrs: {},
                    content: [
                        {
                            tag: 'category',
                            attrs: { name, value }
                        }
                    ]
                }
            ]
        });
    };
    const updateMessagesPrivacy = async (value) => {
        await privacyQuery('messages', value);
    };
    const updateCallPrivacy = async (value) => {
        await privacyQuery('calladd', value);
    };
    const updateLastSeenPrivacy = async (value) => {
        await privacyQuery('last', value);
    };
    const updateOnlinePrivacy = async (value) => {
        await privacyQuery('online', value);
    };
    const updateProfilePicturePrivacy = async (value) => {
        await privacyQuery('profile', value);
    };
    const updateStatusPrivacy = async (value) => {
        await privacyQuery('status', value);
    };
    const updateReadReceiptsPrivacy = async (value) => {
        await privacyQuery('readreceipts', value);
    };
    const updateGroupsAddPrivacy = async (value) => {
        await privacyQuery('groupadd', value);
    };
    const updateDefaultDisappearingMode = async (duration) => {
        await query({
            tag: 'iq',
            attrs: {
                xmlns: 'disappearing_mode',
                to: S_WHATSAPP_NET,
                type: 'set'
            },
            content: [
                {
                    tag: 'disappearing_mode',
                    attrs: {
                        duration: duration.toString()
                    }
                }
            ]
        });
    };
    const getBotListV2 = async () => {
        const resp = await query({
            tag: 'iq',
            attrs: {
                xmlns: 'bot',
                to: S_WHATSAPP_NET,
                type: 'get'
            },
            content: [
                {
                    tag: 'bot',
                    attrs: {
                        v: '2'
                    }
                }
            ]
        });
        const botNode = getBinaryNodeChild(resp, 'bot');
        const botList = [];
        for (const section of getBinaryNodeChildren(botNode, 'section')) {
            if (section.attrs.type === 'all') {
                for (const bot of getBinaryNodeChildren(section, 'bot')) {
                    botList.push({
                        jid: bot.attrs.jid,
                        personaId: bot.attrs['persona_id']
                    });
                }
            }
        }
        return botList;
    };
    const fetchStatus = async (...jids) => {
        const usyncQuery = new USyncQuery().withStatusProtocol();
        for (const jid of jids) {
            usyncQuery.withUser(new USyncUser().withId(jid));
        }
        const result = await sock.executeUSyncQuery(usyncQuery);
        if (result) {
            return result.list;
        }
    };
    const fetchDisappearingDuration = async (...jids) => {
        const usyncQuery = new USyncQuery().withDisappearingModeProtocol();
        for (const jid of jids) {
            usyncQuery.withUser(new USyncUser().withId(jid));
        }
        const result = await sock.executeUSyncQuery(usyncQuery);
        if (result) {
            return result.list;
        }
    };
    // Lia@Note 06-02-26 --- Quick helper only. This function exists solely for faster lookup with caching.
    const findUserId = async (pnLid) => {
        const normalizedJid = jidNormalizedUser(pnLid);
        const userId = {
            lid: undefined,
            phoneNumber: undefined
        };
        if (isPnUser(normalizedJid) || isHostedPnUser(normalizedJid)) {
            userId.phoneNumber = normalizedJid;
            userId.lid = jidNormalizedUser((await signalRepository.lidMapping.getLIDsForPNs([normalizedJid]))?.[0]?.lid);
        }
        else if (isLidUser(normalizedJid) || isHostedLidUser(normalizedJid)) {
            userId.lid = normalizedJid;
            userId.phoneNumber = jidNormalizedUser((await signalRepository.lidMapping.getPNsForLIDs([normalizedJid]))?.[0]?.pn);
        }
        else {
            throw new Boom('Invalid id input to find user ids', { statusCode: 400 });
        }
        return userId;
    };
    /** update the profile picture for yourself or a group */
    const updateProfilePicture = async (jid, content, dimensions) => {
        let targetJid;
        if (!jid) {
            throw new Boom('Illegal no-jid profile update. Please specify either your ID or the ID of the chat you wish to update');
        }
        if (jidNormalizedUser(jid) !== jidNormalizedUser(authState.creds.me.id)) {
            targetJid = jidNormalizedUser(jid); // in case it is someone other than us
        }
        else {
            targetJid = undefined;
        }
        const { img } = await generateProfilePicture(content, dimensions);
        await query({
            tag: 'iq',
            attrs: {
                to: S_WHATSAPP_NET,
                type: 'set',
                xmlns: 'w:profile:picture',
                ...(targetJid ? { target: targetJid } : {})
            },
            content: [
                {
                    tag: 'picture',
                    attrs: { type: 'image' },
                    content: img
                }
            ]
        });
    };
    /** remove the profile picture for yourself or a group */
    const removeProfilePicture = async (jid) => {
        let targetJid;
        if (!jid) {
            throw new Boom('Illegal no-jid profile update. Please specify either your ID or the ID of the chat you wish to update');
        }
        if (jidNormalizedUser(jid) !== jidNormalizedUser(authState.creds.me.id)) {
            targetJid = jidNormalizedUser(jid); // in case it is someone other than us
        }
        else {
            targetJid = undefined;
        }
        await query({
            tag: 'iq',
            attrs: {
                to: S_WHATSAPP_NET,
                type: 'set',
                xmlns: 'w:profile:picture',
                ...(targetJid ? { target: targetJid } : {})
            }
        });
    };
    /** update the profile status (About) for yourself */
    const updateProfileStatus = async (status) => {
        const text = status === '' ? null : status;
        const ephemeralDurationSec = text === null ? 0 : TEXT_STATUS_DURATION_INFINITE;
        const result = await executeWMexQuery({
            input: {
                text,
                ephemeral_duration_sec: ephemeralDurationSec
            }
        }, UPDATE_TEXT_STATUS_QUERY_ID, 'xwa2_update_text_status', query, generateMessageTag);
        if (result?.result !== 'SUCCESS') {
            throw new Boom('Failed to update profile status', { statusCode: 400, data: result });
        }
    };
    const updateProfileName = async (name) => {
        await chatModify({ pushNameSetting: name }, '');
    };
    // WA Web sends one session id with the availability checks and the set that follows them
    // (WAWebUsernameCreationActionLogger.getSessionId)
    const usernameSessionId = randomUUID();
    const assertValidUsername = (username) => {
        const error = validateUsername(username);
        if (error) {
            throw new Boom(`Invalid username: ${error}`, { statusCode: 400, data: { error } });
        }
    };
    const updateMeUsername = (username) => {
        if (authState.creds.me && authState.creds.me.username !== (username ?? undefined)) {
            ev.emit('creds.update', { me: { ...authState.creds.me, username: username ?? undefined } });
        }
    };
    /** serializes username reads and changes, so a stale read never overwrites `creds.me.username` */
    const usernameMutex = makeMutex();
    /** fetch your own username, its state and its username key */
    const getUsername = () => usernameMutex.mutex(fetchOwnUsername);
    /**
     * Applies your username from an account sync notification, after any username read or change
     * already in flight, so their older answer cannot overwrite it.
     * @internal
     */
    const applySyncedOwnUsername = (username) => usernameMutex.mutex(() => updateMeUsername(username));
    const fetchOwnUsername = async () => {
        try {
            const result = await executeWMexQuery({}, QueryIds.USERNAME_ACCOUNT_GET, 'xwa2_username_get', query, generateMessageTag);
            const info = result?.username_info;
            const username = info?.username ? normalizeUsername(info.username) : null;
            updateMeUsername(username);
            return {
                username,
                state: info?.state === 'ACTIVE' || info?.state === 'RESERVED' ? info.state : null,
                key: info?.pin || null
            };
        }
        catch (error) {
            // no username set (WAWebMexGetUsernameJob)
            if (error instanceof Boom && error.output.statusCode === 404) {
                updateMeUsername(null);
                return { username: null, state: null, key: null };
            }
            throw error;
        }
    };
    const sendSetUsername = async (variables) => {
        const result = await executeWMexQuery(variables, QueryIds.USERNAME_ACCOUNT_SET, 'xwa2_username_set', query, generateMessageTag);
        if (result?.result !== 'SUCCESS') {
            throw new Boom('Failed to set username', { statusCode: 400, data: result });
        }
    };
    /** set or change your own username. Throws a Boom with a `UsernameErrorCode` status when WhatsApp refuses it */
    const setUsername = async (username, legacyOptions) => {
        if (legacyOptions !== undefined) {
            return usernameMutex.mutex(() => sock.setUsername(username, legacyOptions));
        }
        username = normalizeUsername(username);
        assertValidUsername(username);
        await usernameMutex.mutex(async () => {
            const { state } = await fetchOwnUsername();
            await sendSetUsername({
                input: username,
                reserved: state === 'RESERVED',
                session_id: usernameSessionId,
                source: 'USER_INPUT'
            });
            updateMeUsername(username);
        });
    };
    /** remove your own username */
    const removeUsername = () => usernameMutex.mutex(async () => {
        // an empty variables object removes the username (WAWebMexSetUsernameJob)
        await sendSetUsername({});
        updateMeUsername(null);
    });
    /** check whether a username can be taken, with suggestions from WhatsApp when it cannot */
    const checkUsernameAvailability = async (username) => {
        username = normalizeUsername(username);
        assertValidUsername(username);
        const result = await executeWMexQuery({ input: username, session_id: usernameSessionId, source: 'USER_INPUT' }, QueryIds.USERNAME_ACCOUNT_CHECK, 'xwa2_username_check', query, generateMessageTag);
        return {
            available: result?.result === 'SUCCESS',
            suggestions: result?.suggestions ?? []
        };
    };
    const sendSetUsernameKey = async (variables) => {
        const result = await executeWMexQuery(variables, QueryIds.USERNAME_KEY_SET, 'xwa2_username_pin_set', query, generateMessageTag);
        if (result?.result !== 'SUCCESS') {
            throw new Boom('Failed to set username key', { statusCode: 400, data: result });
        }
    };
    /** set the username key (PIN) people must enter to start a chat with you by username */
    const setUsernameKey = async (key) => {
        if (!isUsernameKey(key)) {
            throw new Boom('Invalid username key, expected 4 digits or 6 uppercase letters and digits', {
                statusCode: 400
            });
        }
        await usernameMutex.mutex(() => sendSetUsernameKey({ pin: key }));
    };
    /** remove the username key, so anyone with your username can start a chat with you */
    const removeUsernameKey = async () => {
        // an empty variables object removes the key (WAWebMexSetUsernameKeyJob)
        await usernameMutex.mutex(() => sendSetUsernameKey({}));
    };
    // last username emitted per user, so a username repeated on every message is emitted once
    const knownUsernames = new LRUCache({ max: 5_000 });
    /** emit `contacts.update` for usernames learned from WhatsApp, the way WA Web updates its contact records */
    const learnUsernames = (updates) => {
        const contacts = [];
        for (const update of updates) {
            if (!update.id || update.username === undefined || update.username === '')
                continue;
            const id = jidNormalizedUser(update.id);
            const username = update.username === null ? null : normalizeUsername(update.username);
            if (!id || shouldIgnoreJid(id) || knownUsernames.get(id) === (username ?? ''))
                continue;
            knownUsernames.set(id, username ?? '');
            // a removed username is sent as an explicit `undefined`, which Object.assign and spreads apply
            contacts.push({ id, username: username ?? undefined });
        }
        if (contacts.length) {
            ev.emit('contacts.update', contacts);
        }
    };
    /** fetch the usernames of users. `null` means the user has no username */
    const fetchUsernames = async (...jids) => {
        if (!jids.length) {
            return [];
        }
        const usyncQuery = new USyncQuery().withUsernameProtocol();
        for (const jid of jids) {
            usyncQuery.withUser(new USyncUser().withId(jid));
        }
        const result = await sock.executeUSyncQuery(usyncQuery);
        const usernames = (result?.list ?? []).map(({ id, username }) => ({
            id,
            // an empty <username> means the user has none (WAWebHandleUsernameSync)
            username: typeof username === 'string' ? username : null
        }));
        learnUsernames(usernames);
        return usernames;
    };
    /**
     * find the account behind a username, as WA Web does when you search for one (WAWebQueryExistsJob).
     * Pass the username key when the account has one
     */
    const resolveUsername = async (username, { key } = {}) => {
        username = normalizeUsername(username);
        const result = await query({
            tag: 'iq',
            attrs: { to: S_WHATSAPP_NET, type: 'get', xmlns: 'usync' },
            content: [
                {
                    tag: 'usync',
                    attrs: { context: 'interactive', mode: 'query', sid: generateMessageTag(), last: 'true', index: '0' },
                    content: [
                        { tag: 'query', attrs: {}, content: [{ tag: 'contact', attrs: { addressing_mode: 'lid' } }] },
                        {
                            tag: 'list',
                            attrs: {},
                            content: [
                                {
                                    tag: 'user',
                                    attrs: {},
                                    content: [{ tag: 'contact', attrs: { username, ...(key ? { pin: key } : {}) } }]
                                }
                            ]
                        }
                    ]
                }
            ]
        });
        const list = getBinaryNodeChildren(getBinaryNodeChild(getBinaryNodeChild(result, 'usync'), 'list'), 'user');
        const contact = getBinaryNodeChild(list[0], 'contact');
        if (list.length !== 1 || !contact) {
            return null;
        }
        assertNodeErrorFree(contact);
        if (contact.attrs.type === 'out') {
            return null;
        }
        // the server leaves out the jid when the username key is missing or wrong
        if (!list[0].attrs.jid) {
            return { keyRequired: true };
        }
        const lid = jidNormalizedUser(list[0].attrs.jid);
        const resolved = contact.attrs.username ? normalizeUsername(contact.attrs.username) : username;
        if (!isLidUser(lid)) {
            return null;
        }
        if (!shouldIgnoreJid(lid) && knownUsernames.get(lid) !== resolved) {
            knownUsernames.set(lid, resolved);
            ev.emit('contacts.upsert', [{ id: lid, username: resolved }]);
        }
        return { lid, username: resolved };
    };
    const fetchBlocklist = async () => {
        const result = await query({
            tag: 'iq',
            attrs: {
                xmlns: 'blocklist',
                to: S_WHATSAPP_NET,
                type: 'get'
            }
        });
        if (!result) {
            throw new Boom('Blocklist request timed out', { statusCode: 408 });
        }
        const items = getBinaryNodeChildren(getBinaryNodeChild(result, 'list'), 'item');
        // blocked accounts can carry their username (WASmaxInBlocklistsUsernameMixin)
        learnUsernames(items.map(({ attrs }) => ({ id: attrs.jid, username: attrs.username })));
        const blocklist = items.map(n => n.attrs.jid).filter(Boolean);
        // the IQ returns the whole list, so WA Web replaces its stored blocklist with it
        ev.emit('blocklist.set', { blocklist });
        return blocklist;
    };
    const updateBlockStatus = async (jid, action) => {
        const normalizedJid = jidNormalizedUser(jid);
        let lid;
        let pn_jid;
        if (isLidUser(normalizedJid) || isHostedLidUser(normalizedJid)) {
            lid = normalizedJid;
            if (action === 'block') {
                const pn = (await findUserId(normalizedJid)).phoneNumber;
                if (!pn) {
                    throw new Boom(`Unable to resolve PN JID for LID: ${jid}`, { statusCode: 400 });
                }
                pn_jid = jidNormalizedUser(pn);
            }
        }
        else if (isPnUser(normalizedJid) || isHostedPnUser(normalizedJid)) {
            const mapped = (await findUserId(normalizedJid)).lid;
            if (!mapped) {
                throw new Boom(`Unable to resolve LID for PN JID: ${jid}`, { statusCode: 400 });
            }
            lid = mapped;
            if (action === 'block') {
                pn_jid = jidNormalizedUser(normalizedJid);
            }
        }
        else {
            throw new Boom(`Invalid jid: ${jid}`, { statusCode: 400 });
        }
        const itemAttrs = {
            action,
            jid: lid
        };
        if (action === 'block') {
            if (!pn_jid) {
                throw new Boom(`pn_jid required for block: ${jid}`, { statusCode: 400 });
            }
            itemAttrs.pn_jid = pn_jid;
        }
        await query({
            tag: 'iq',
            attrs: {
                xmlns: 'blocklist',
                to: S_WHATSAPP_NET,
                type: 'set'
            },
            content: [
                {
                    tag: 'item',
                    attrs: itemAttrs
                }
            ]
        });
    };
    const getBusinessProfile = async (jid) => {
        const results = await query({
            tag: 'iq',
            attrs: {
                to: 's.whatsapp.net',
                xmlns: 'w:biz',
                type: 'get'
            },
            content: [
                {
                    tag: 'business_profile',
                    attrs: { v: '244' },
                    content: [
                        {
                            tag: 'profile',
                            attrs: { jid }
                        }
                    ]
                }
            ]
        });
        const profileNode = getBinaryNodeChild(results, 'business_profile');
        const profiles = getBinaryNodeChild(profileNode, 'profile');
        if (profiles) {
            const address = getBinaryNodeChild(profiles, 'address');
            const description = getBinaryNodeChild(profiles, 'description');
            const website = getBinaryNodeChild(profiles, 'website');
            const email = getBinaryNodeChild(profiles, 'email');
            const category = getBinaryNodeChild(getBinaryNodeChild(profiles, 'categories'), 'category');
            const businessHours = getBinaryNodeChild(profiles, 'business_hours');
            const businessHoursConfig = businessHours
                ? getBinaryNodeChildren(businessHours, 'business_hours_config')
                : undefined;
            const websiteStr = website?.content?.toString();
            return {
                wid: profiles.attrs?.jid,
                address: address?.content?.toString(),
                description: description?.content?.toString() || '',
                website: websiteStr ? [websiteStr] : [],
                email: email?.content?.toString(),
                category: category?.content?.toString(),
                business_hours: {
                    timezone: businessHours?.attrs?.timezone,
                    business_config: businessHoursConfig?.map(({ attrs }) => attrs)
                }
            };
        }
    };
    const cleanDirtyBits = async (type, fromTimestamp) => {
        logger.info({ fromTimestamp }, 'clean dirty bits ' + type);
        await sendNode({
            tag: 'iq',
            attrs: {
                to: S_WHATSAPP_NET,
                type: 'set',
                xmlns: 'urn:xmpp:whatsapp:dirty',
                id: generateMessageTag()
            },
            content: [
                {
                    tag: 'clean',
                    attrs: {
                        type,
                        ...(fromTimestamp ? { timestamp: fromTimestamp.toString() } : null)
                    }
                }
            ]
        });
    };
    const newAppStateChunkHandler = (isInitialSync) => {
        return {
            onMutation(mutation) {
                processSyncAction(mutation, ev, authState.creds.me, isInitialSync ? { accountSettings: authState.creds.accountSettings } : undefined, logger);
            }
        };
    };
    const resyncAppState = ev.createBufferedFunction(async (collections, isInitialSync, requireAssignments = false) => {
        const appStateSyncKeyCache = new Map();
        const getCachedAppStateSyncKey = async (keyId) => {
            if (appStateSyncKeyCache.has(keyId)) {
                return appStateSyncKeyCache.get(keyId) ?? undefined;
            }
            const key = await getAppStateSyncKey(keyId);
            appStateSyncKeyCache.set(keyId, key ?? null);
            return key;
        };
        // we use this to determine which events to fire
        // otherwise when we resync from scratch -- all notifications will fire
        const initialVersionMap = {};
        const globalMutationMap = new Map();
        const assignmentUpdates = [];
        let directoryBeforeSnapshot;
        let rebuiltDirectory;
        let regularState;
        let rebuildBaseVersion;
        await authState.keys.transaction(async () => {
            const collectionsToHandle = new Set(collections);
            // in case something goes wrong -- ensure we don't enter a loop that cannot be exited from
            const attemptsMap = {};
            // collections that failed and need a full snapshot on retry
            // mirrors WA Web's ErrorFatal -> force snapshot behavior
            const forceSnapshotCollections = new Set();
            // keep executing till all collections are done
            // sometimes a single patch request will not return all the patches (God knows why)
            // so we fetch till they're all done (this is determined by the "has_more_patches" flag)
            while (collectionsToHandle.size) {
                const states = {};
                const nodes = [];
                for (const name of collectionsToHandle) {
                    const result = await authState.keys.get('app-state-sync-version', [name]);
                    let state = result[name];
                    if (state) {
                        state = ensureLTHashStateVersion(state);
                        if (typeof initialVersionMap[name] === 'undefined') {
                            initialVersionMap[name] = state.version;
                        }
                    }
                    else {
                        state = newLTHashState();
                    }
                    if (name === 'regular' && requireAssignments && !state.chatAssignments?.complete) {
                        rebuildBaseVersion ??= state.version;
                        state = regularState ?? newLTHashState();
                    }
                    states[name] = state;
                    const shouldForceSnapshot = forceSnapshotCollections.has(name);
                    if (shouldForceSnapshot) {
                        forceSnapshotCollections.delete(name);
                    }
                    logger.info(`resyncing ${name} from v${state.version}${shouldForceSnapshot ? ' (forcing snapshot)' : ''}`);
                    nodes.push({
                        tag: 'collection',
                        attrs: {
                            name,
                            version: state.version.toString(),
                            // return snapshot if syncing from scratch or forcing after a failed attempt
                            return_snapshot: (shouldForceSnapshot || !state.version).toString()
                        }
                    });
                }
                const result = await query({
                    tag: 'iq',
                    attrs: {
                        to: S_WHATSAPP_NET,
                        xmlns: 'w:sync:app:state',
                        type: 'set'
                    },
                    content: [
                        {
                            tag: 'sync',
                            attrs: {},
                            content: nodes
                        }
                    ]
                });
                // extract from binary node
                const decoded = await extractSyncdPatches(result, config?.options);
                for (const name of collectionsToHandle) {
                    try {
                        const page = decoded[name];
                        if (!page) {
                            throw new Boom('Missing app-state collection in sync response', { statusCode: 502 });
                        }
                        const { patches, hasMorePatches, snapshot } = page;
                        const isRegular = name === 'regular';
                        const rebuilding = isRegular && rebuildBaseVersion !== undefined;
                        let state = states[name];
                        const beforeVersion = state.version;
                        const previous = state.chatAssignments;
                        const pageAssignments = [];
                        const mutations = {};
                        const collect = isRegular ? (mutation, fresh) => pageAssignments.push({ mutation, fresh }) : undefined;
                        if (snapshot) {
                            const result = await decodeSyncdSnapshot(name, snapshot, getCachedAppStateSyncKey, initialVersionMap[name],
                                rebuilding || appStateMacVerification.snapshot, logger, collect, rebuilding);
                            state = result.state;
                            Object.assign(mutations, result.mutationMap);
                        }
                        if (patches.length) {
                            const result = await decodePatches(name, patches, state, getCachedAppStateSyncKey, config.options,
                                initialVersionMap[name], logger, rebuilding || appStateMacVerification.patch, collect, rebuilding);
                            state = result.state;
                            Object.assign(mutations, result.mutationMap);
                        }
                        if (hasMorePatches && state.version <= beforeVersion) {
                            throw new Boom('App-state pagination did not advance', { statusCode: 502 });
                        }
                        if (rebuilding && !hasMorePatches && state.version < rebuildBaseVersion) {
                            throw new Boom('Incomplete regular app-state sync', { statusCode: 409 });
                        }
                        let directory;
                        if (isRegular && (snapshot || patches.length || rebuilding || !beforeVersion || previous?.startedFromZero)) {
                            const { agents, chats, updates } = await applyAssignments(snapshot ? undefined : previous,
                                pageAssignments.map(({ mutation }) => mutation), signalRepository.lidMapping, authState.creds.me,
                                pageAssignments.filter(({ fresh }) => !fresh).length);
                            const complete = !!snapshot || !!previous?.complete || !beforeVersion || !!previous?.startedFromZero;
                            directory = { agents, chats, complete: complete && !hasMorePatches, startedFromZero: complete && hasMorePatches };
                            state = { ...state, chatAssignments: directory };
                            if (snapshot) {
                                directoryBeforeSnapshot ??= previous;
                                assignmentUpdates.length = 0;
                            }
                            assignmentUpdates.push(...updates);
                        }
                        if (!rebuilding || !hasMorePatches) {
                            if (snapshot || patches.length || directory) {
                                await authState.keys.set({ 'app-state-sync-version': { [name]: state } });
                            }
                        }
                        for (const [key, mutation] of Object.entries(mutations)) {
                            if (!isRegular || !isAssignmentMutation(mutation)) {
                                globalMutationMap.delete(key);
                                globalMutationMap.set(key, mutation);
                            }
                        }
                        if (isRegular) {
                            regularState = state;
                            if (!hasMorePatches) {
                                rebuiltDirectory = state.chatAssignments;
                            }
                        }
                        if (hasMorePatches) {
                            logger.info(`${name} has more patches...`);
                        }
                        else {
                            // collection is done with sync
                            collectionsToHandle.delete(name);
                        }
                    }
                    catch (error) {
                        attemptsMap[name] = (attemptsMap[name] || 0) + 1;
                        const logData = {
                            name,
                            attempt: attemptsMap[name],
                            version: states[name].version,
                            statusCode: error.output?.statusCode,
                            errorType: error.name,
                            error: error.stack
                        };
                        if (isMissingKeyError(error) && attemptsMap[name] >= MAX_SYNC_ATTEMPTS) {
                            // WA Web treats missing keys as "Blocked" — park the collection
                            // until the key arrives via APP_STATE_SYNC_KEY_SHARE.
                            logger.warn(logData, `${name} blocked on missing key from v${states[name].version}, parking after ${attemptsMap[name]} attempts`);
                            blockedCollections.add(name);
                            collectionsToHandle.delete(name);
                        }
                        else if (isMissingKeyError(error)) {
                            // Retry with a snapshot which may use a different key.
                            logger.info(logData, `${name} blocked on missing key from v${states[name].version}, retrying with snapshot`);
                            forceSnapshotCollections.add(name);
                        }
                        else if (isAppStateSyncIrrecoverable(error, attemptsMap[name])) {
                            logger.warn(logData, `failed to sync ${name} from v${states[name].version}, giving up`);
                            collectionsToHandle.delete(name);
                        }
                        else {
                            logger.info(logData, `failed to sync ${name} from v${states[name].version}, forcing snapshot retry`);
                            // force a full snapshot on retry to recover from
                            // corrupted local state (e.g. LTHash MAC mismatch)
                            forceSnapshotCollections.add(name);
                        }
                    }
                }
            }
        }, authState?.creds?.me?.id || 'resync-app-state');
        const { onMutation } = newAppStateChunkHandler(isInitialSync);
        for (const mutation of globalMutationMap.values()) {
            onMutation(mutation);
        }
        if (rebuildBaseVersion === undefined || rebuiltDirectory?.complete) {
            const dropped = directoryBeforeSnapshot
                ? await missingAfterSnapshot(directoryBeforeSnapshot, regularState?.chatAssignments, assignmentUpdates, signalRepository.lidMapping, authState.creds.me)
                : [];
            for (const update of [...dropped, ...assignmentUpdates]) {
                emitAssignmentUpdate(ev, update);
            }
        }
        return rebuiltDirectory;
    });
    /**
     * fetch the profile picture of a user/group
     * type = "preview" for a low res picture
     * type = "image for the high res picture"
     */
    const profilePictureUrl = async (jid, type = 'image', timeoutMs = 5000, shouldIncludeTcToken = true) => {
        // WA Web only includes tctoken for user JIDs (not groups/newsletters)
        // and never for own profile pic (Chat model for self has no tcToken).
        // Including tctoken for own JID causes the server to never respond.
        const normalizedJid = jidNormalizedUser(jid);
        const isUserJid = isPnUser(normalizedJid) || isLidUser(normalizedJid);
        const me = authState.creds.me;
        const isSelf = me && (normalizedJid === jidNormalizedUser(me.id) || (me.lid && normalizedJid === jidNormalizedUser(me.lid)));
        let tcTokenContent;
        if (shouldIncludeTcToken && serverProps.profilePicPrivacyToken && isUserJid && !isSelf) {
            tcTokenContent = await buildTcTokenFromJid({
                authState,
                jid: normalizedJid,
                getLIDForPN
            });
        }
        jid = jidNormalizedUser(jid);
        const result = await query({
            tag: 'iq',
            attrs: {
                target: jid,
                to: S_WHATSAPP_NET,
                type: 'get',
                xmlns: 'w:profile:picture'
            },
            content: buildProfilePictureQueryContent(type, tcTokenContent)
        }, timeoutMs);
        const child = getBinaryNodeChild(result, 'picture');
        return child?.attrs?.url;
    };
    const createCallLink = async (type, event, timeoutMs) => {
        const result = await query({
            tag: 'call',
            attrs: {
                id: generateMessageTag(),
                to: '@call'
            },
            content: [
                {
                    tag: 'link_create',
                    attrs: { media: type },
                    content: event ? [{ tag: 'event', attrs: { start_time: String(event.startTime) } }] : undefined
                }
            ]
        }, timeoutMs);
        const child = getBinaryNodeChild(result, 'link_create');
        return child?.attrs?.token;
    };
    const sendPresenceUpdate = async (type, toJid) => {
        const me = authState.creds.me;
        // `me` is absent until pairing completes, and a presence update is one of the first things a
        // host sends on connect. Reading me.name off undefined throws a TypeError out of an async
        // path most callers do not await, which is an unhandled rejection and a dead process.
        if (!me) {
            logger.warn({ type }, 'not authenticated yet, ignoring presence update request...');
            return;
        }
        const isAvailableType = type === 'available';
        if (isAvailableType || type === 'unavailable') {
            if (!me.name) {
                logger.warn('no name present, ignoring presence update request...');
                return;
            }
            ev.emit('connection.update', { isOnline: isAvailableType });
            if (isAvailableType) {
                void sendUnifiedSession();
            }
            await sendNode({
                tag: 'presence',
                attrs: {
                    name: me.name.replace(/@/g, ''),
                    type
                }
            });
        }
        else {
            // Every chatstate type needs a target. jidDecode returns undefined for a missing or
            // malformed jid, and destructuring that throws - so a caller that forgot the second
            // argument gets a clear refusal instead of a crash on a shared host.
            if (!toJid) {
                logger.warn({ type }, 'no jid given for chatstate presence update, ignoring...');
                return;
            }
            const decoded = jidDecode(toJid);
            if (!decoded) {
                logger.warn({ type, toJid }, 'could not decode jid for chatstate presence update, ignoring...');
                return;
            }
            const { server } = decoded;
            const isLid = server === 'lid';
            await sendNode({
                tag: 'chatstate',
                attrs: {
                    from: isLid ? me.lid : me.id,
                    to: toJid
                },
                content: [
                    {
                        tag: type === 'recording' ? 'composing' : type,
                        attrs: type === 'recording' ? { media: 'audio' } : {}
                    }
                ]
            });
        }
    };
    /**
     * @param toJid the jid to subscribe to
     * @param tcToken token for subscription, use if present
     */
    const presenceSubscribe = async (toJid) => {
        // Only include tctoken for user JIDs — groups/newsletters don't use tctokens
        const normalizedToJid = jidNormalizedUser(toJid);
        const isUserJid = isPnUser(normalizedToJid) || isLidUser(normalizedToJid);
        const tcTokenContent = isUserJid
            ? await buildTcTokenFromJid({ authState, jid: normalizedToJid, getLIDForPN })
            : undefined;
        return sendNode({
            tag: 'presence',
            attrs: {
                to: toJid,
                id: generateMessageTag(),
                type: 'subscribe'
            },
            content: tcTokenContent
        });
    };
    const handlePresenceUpdate = ({ tag, attrs, content }) => {
        let presence;
        const jid = attrs.from;
        const participant = attrs.participant || attrs.from;
        if (shouldIgnoreJid(jid) && jid !== S_WHATSAPP_NET) {
            return;
        }
        if (tag === 'presence') {
            presence = {
                lastKnownPresence: attrs.type === 'unavailable' ? 'unavailable' : 'available',
                lastSeen: attrs.last && attrs.last !== 'deny' ? +attrs.last : undefined,
                groupOnlineCount: attrs.count ? +attrs.count : undefined
            };
        }
        else if (Array.isArray(content)) {
            const [firstChild] = content;
            let type = firstChild.tag;
            if (type === 'paused') {
                type = 'available';
            }
            if (firstChild.attrs?.media === 'audio') {
                type = 'recording';
            }
            presence = { lastKnownPresence: type };
        }
        else {
            logger.error({ tag, attrs, content }, 'recv invalid presence node');
        }
        if (presence) {
            ev.emit('presence.update', { id: jid, presences: { [participant]: presence } });
        }
    };
    const appPatch = async (patchCreate) => {
        const name = patchCreate.type;
        const assignment = name === 'regular' && isAssignmentMutation(patchCreate);
        const myAppStateKeyId = authState.creds.myAppStateKeyId;
        if (!myAppStateKeyId) {
            throw new Boom('App state key not present!', { statusCode: 400 });
        }
        let initial;
        let encodeResult;
        let assignmentUpdates;
        await appStatePatchMutex.exclusive(async () => {
            await authState.keys.transaction(async () => {
                logger.debug({ patch: patchCreate }, 'applying app patch');
                await resyncAppState([name], false, assignment);
                const { [name]: currentSyncVersion } = await authState.keys.get('app-state-sync-version', [name]);
                initial = currentSyncVersion ? ensureLTHashStateVersion(currentSyncVersion) : newLTHashState();
                if (assignment && !initial.chatAssignments?.complete) {
                    throw new Boom('Business chat assignments are not synchronized', { statusCode: 409 });
                }
                encodeResult = await encodeSyncdPatch(patchCreate, myAppStateKeyId, initial, getAppStateSyncKey);
                const { patch, state } = encodeResult;
                const node = {
                    tag: 'iq',
                    attrs: {
                        to: S_WHATSAPP_NET,
                        type: 'set',
                        xmlns: 'w:sync:app:state'
                    },
                    content: [
                        {
                            tag: 'sync',
                            attrs: {},
                            content: [
                                {
                                    tag: 'collection',
                                    attrs: {
                                        name,
                                        version: (state.version - 1).toString(),
                                        return_snapshot: 'false'
                                    },
                                    content: [
                                        {
                                            tag: 'patch',
                                            attrs: {},
                                            content: proto.SyncdPatch.encode(patch).finish()
                                        }
                                    ]
                                }
                            ]
                        }
                    ]
                };
                if (!await query(node)) {
                    throw new Boom('App-state patch acknowledgement timed out', { statusCode: 408 });
                }
                if (assignment) {
                    const { agents, chats, updates } = await applyAssignments(initial.chatAssignments, [{
                        index: patchCreate.index,
                        operation: patchCreate.operation,
                        syncAction: { value: patchCreate.syncAction }
                    }], signalRepository.lidMapping, authState.creds.me);
                    state.chatAssignments = { agents, chats, complete: true };
                    assignmentUpdates = updates;
                }
                await authState.keys.set({ 'app-state-sync-version': { [name]: state } });
            }, authState?.creds?.me?.id || 'app-patch');
        });
        if (config.emitOwnEvents) {
            if (assignment) {
                for (const update of assignmentUpdates ?? []) {
                    emitAssignmentUpdate(ev, update);
                }
                return;
            }
            const { onMutation } = newAppStateChunkHandler(false);
            const { mutationMap } = await decodePatches(name, [{ ...encodeResult.patch, version: { version: encodeResult.state.version } }], initial, getAppStateSyncKey, config.options, undefined, logger);
            for (const key in mutationMap) {
                onMutation(mutationMap[key]);
            }
        }
    };
    /** fetch AB props */
    const fetchProps = async () => {
        const resultNode = await query({
            tag: 'iq',
            attrs: {
                to: S_WHATSAPP_NET,
                xmlns: 'abt',
                type: 'get'
            },
            content: [
                {
                    tag: 'props',
                    attrs: {
                        protocol: '1',
                        ...(authState?.creds?.lastPropHash ? { hash: authState.creds.lastPropHash } : {})
                    }
                }
            ]
        });
        const propsNode = getBinaryNodeChild(resultNode, 'props');
        let props = {};
        if (propsNode) {
            if (propsNode.attrs?.hash) {
                // on some clients, the hash is returning as undefined
                authState.creds.lastPropHash = propsNode?.attrs?.hash;
                ev.emit('creds.update', authState.creds);
            }
            props = reduceBinaryNodeToDictionary(propsNode, 'prop');
        }
        // Extract protocol-relevant AB props (only the ones we need)
        const privacyTokenProp = props['10518'] ?? props['privacy_token_sending_on_all_1_on_1_messages'];
        if (privacyTokenProp !== undefined) {
            serverProps.privacyTokenOn1to1 = privacyTokenProp === 'true' || privacyTokenProp === '1';
        }
        const profilePicProp = props['9666'] ?? props['profile_scraping_privacy_token_in_photo_iq'];
        if (profilePicProp !== undefined) {
            serverProps.profilePicPrivacyToken = profilePicProp === 'true' || profilePicProp === '1';
        }
        const lidIssueProp = props['14303'] ?? props['lid_trusted_token_issue_to_lid'];
        if (lidIssueProp !== undefined) {
            serverProps.lidTrustedTokenIssueToLid = lidIssueProp === 'true' || lidIssueProp === '1';
        }
        logger.debug({ serverProps }, 'fetched props');
        return props;
    };
    /**
     * modify a chat -- mark unread, read etc.
     * lastMessages must be sorted in reverse chronologically
     * requires the last messages till the last message received; required for archive & unread
     */
    const chatModify = (mod, jid) => {
        const patch = chatModificationToAppPatch(mod, jid);
        return appPatch(patch);
    };
    const readAssignments = () => appStatePatchMutex.exclusive(async () => {
        const { regular } = await authState.keys.get('app-state-sync-version', ['regular']);
        const directory = regular?.chatAssignments?.complete
            ? regular.chatAssignments
            : await resyncAppState(['regular'], false, true);
        if (!directory?.complete) {
            throw new Boom('Business chat assignments are not synchronized', { statusCode: 409 });
        }
        return directory;
    });
    const getAgents = async () => (await readAssignments()).agents.map(agent => describeAgent(agent, authState.creds.me));
    const requireChat = (jid) => {
        const chat = typeof jid === 'string' && chatJid(jid);
        if (!chat) {
            throw new Boom('Invalid chat JID', { statusCode: 400 });
        }
        return chat;
    };
    const getChatAssignment = async (jid) => {
        const chat = requireChat(jid);
        const { agents, chats } = await readAssignments();
        const agentId = await assignedAgent(chats, chat, signalRepository.lidMapping);
        const agent = agents.find(entry => entry.id === agentId);
        return agent && describeAgent(agent, authState.creds.me);
    };
    const getAssignedChats = async (agent) => {
        const id = agentIdOf(agent);
        const { agents, chats } = await readAssignments();
        return agents.some(entry => entry.id === id) ? assignedChats(chats, id, signalRepository.lidMapping) : [];
    };
    const setChatAssignment = async (jid, agentId) => {
        const chat = requireChat(jid);
        const lid = isPnUser(chat) ? await getLIDForPN(chat, { useUSync: false }) : undefined;
        return chatModify({ chatAssignment: { agentId } }, lid ? jidNormalizedUser(lid) : chat);
    };
    const assignChat = (jid, agent) => setChatAssignment(jid, agentIdOf(agent));
    const unassignChat = jid => setChatAssignment(jid, '');
    /**
     * Enable/Disable link preview privacy, not related to baileys link preview generation
     */
    const updateDisableLinkPreviewsPrivacy = (isPreviewsDisabled) => {
        return chatModify({
            disableLinkPreviews: { isPreviewsDisabled }
        }, '');
    };
    /**
     * Star or Unstar a message
     */
    const star = (jid, messages, star) => {
        return chatModify({
            star: {
                messages,
                star
            }
        }, jid);
    };
    /**
     * Add or Edit Contact
     */
    const addOrEditContact = (jid, contact) => {
        return chatModify({
            contact
        }, jid);
    };
    /**
     * Remove Contact
     */
    const removeContact = (jid) => {
        return chatModify({
            contact: null
        }, jid);
    };
    /**
     * Adds label
     */
    const addLabel = (jid, labels) => {
        return chatModify({
            addLabel: {
                ...labels
            }
        }, jid);
    };
    /**
     * Adds label for the chats
     */
    const addChatLabel = (jid, labelId) => {
        return chatModify({
            addChatLabel: {
                labelId
            }
        }, jid);
    };
    /**
     * Removes label for the chat
     */
    const removeChatLabel = (jid, labelId) => {
        return chatModify({
            removeChatLabel: {
                labelId
            }
        }, jid);
    };
    /**
     * Adds label for the message
     */
    const addMessageLabel = (jid, messageId, labelId) => {
        return chatModify({
            addMessageLabel: {
                messageId,
                labelId
            }
        }, jid);
    };
    /**
     * Removes label for the message
     */
    const removeMessageLabel = (jid, messageId, labelId) => {
        return chatModify({
            removeMessageLabel: {
                messageId,
                labelId
            }
        }, jid);
    };
    /**
     * Add or Edit Quick Reply
     */
    const addOrEditQuickReply = (quickReply) => {
        return chatModify({
            quickReply
        }, '');
    };
    /**
     * Remove Quick Reply
     */
    const removeQuickReply = (timestamp) => {
        return chatModify({
            quickReply: { timestamp, deleted: true }
        }, '');
    };
    /**
     * queries need to be fired on connection open
     * help ensure parity with WA Web
     * */
    const executeInitQueries = async () => {
        await Promise.all([fetchProps(), fetchBlocklist(), fetchPrivacySettings()]);
    };
    const upsertMessage = ev.createBufferedFunction(async (msg, type) => {
        ev.emit('messages.upsert', { messages: [msg], type });
        if (!!msg.pushName) {
            let jid = msg.key.fromMe ? authState.creds.me.id : msg.key.participant || msg.key.remoteJid;
            jid = jidNormalizedUser(jid);
            if (!msg.key.fromMe) {
                ev.emit('contacts.update', [{ id: jid, notify: msg.pushName, verifiedName: msg.verifiedBizName }]);
            }
            // update our pushname too
            if (msg.key.fromMe && msg.pushName && authState.creds.me?.name !== msg.pushName) {
                ev.emit('creds.update', { me: { ...authState.creds.me, name: msg.pushName } });
            }
        }
        const historyMsg = getHistoryMsg(msg.message);
        const shouldProcessHistoryMsg = !!historyMsg && msg.key.fromMe &&
            PROCESSABLE_HISTORY_TYPES.includes(historyMsg.syncType) && shouldSyncHistoryMessage(historyMsg);
        if (historyMsg && shouldProcessHistoryMsg) {
            const syncType = historyMsg.syncType;
            // INITIAL_BOOTSTRAP — fire immediately, no progress check (same as WA Web K function)
            if (syncType === proto.HistorySync.HistorySyncType.INITIAL_BOOTSTRAP &&
                !historySyncStatus.initialBootstrapComplete) {
                historySyncStatus.initialBootstrapComplete = true;
                ev.emit('messaging-history.status', {
                    syncType,
                    status: 'complete',
                    explicit: true
                });
            }
            // RECENT with progress === 100 — explicit completion
            if (syncType === proto.HistorySync.HistorySyncType.RECENT &&
                historyMsg.progress === 100 &&
                !historySyncStatus.recentSyncComplete) {
                historySyncStatus.recentSyncComplete = true;
                clearTimeout(historySyncPausedTimeout);
                historySyncPausedTimeout = undefined;
                ev.emit('messaging-history.status', {
                    syncType,
                    status: 'complete',
                    explicit: true
                });
            }
            // Reset 120s paused timeout on any RECENT chunk (like WA Web's handleChunkProgress)
            if (syncType === proto.HistorySync.HistorySyncType.RECENT && !historySyncStatus.recentSyncComplete) {
                clearTimeout(historySyncPausedTimeout);
                historySyncPausedTimeout = setTimeout(() => {
                    if (!historySyncStatus.recentSyncComplete) {
                        historySyncStatus.recentSyncComplete = true;
                        ev.emit('messaging-history.status', {
                            syncType: proto.HistorySync.HistorySyncType.RECENT,
                            status: 'paused',
                            explicit: false
                        });
                    }
                    historySyncPausedTimeout = undefined;
                }, HISTORY_SYNC_PAUSED_TIMEOUT_MS);
            }
        }
        // State machine: decide on sync and flush
        if (historyMsg && syncState === SyncState.AwaitingInitialSync) {
            if (awaitingSyncTimeout) {
                clearTimeout(awaitingSyncTimeout);
                awaitingSyncTimeout = undefined;
            }
            if (shouldProcessHistoryMsg) {
                syncState = SyncState.Syncing;
                logger.info('Transitioned to Syncing state');
                // Let doAppStateSync handle the final flush after it's done
            }
            else {
                syncState = SyncState.Online;
                logger.info('History sync skipped, transitioning to Online state and flushing buffer');
                ev.flush();
            }
        }
        const initialHistory = shouldProcessHistoryMsg && syncState === SyncState.Syncing;
        try {
            if (initialHistory) {
                logger.info('Synchronizing app state before applying initial history');
                await resyncAppState(ALL_WA_PATCH_NAMES, true);
            }
        }
        catch (error) {
            onUnexpectedError(error, 'initial app-state sync');
        }
        try {
            await processMessage(msg, {
                signalRepository,
                shouldProcessHistoryMsg,
                placeholderResendCache,
                ev,
                creds: authState.creds,
                keyStore: authState.keys,
                logger,
                options: { agent: config.fetchAgent, ...config.options },
                getMessage
            });
        }
        finally {
            if (initialHistory && syncState === SyncState.Syncing) {
                syncState = SyncState.Online;
                ev.flush();
                ev.emit('creds.update', { accountSyncCounter: (authState.creds.accountSyncCounter || 0) + 1 });
            }
        }
    });
    ws.on('CB:presence', handlePresenceUpdate);
    ws.on('CB:chatstate', handlePresenceUpdate);
    ws.on('CB:ib,,dirty', async (node) => {
        const { attrs } = getBinaryNodeChild(node, 'dirty');
        const type = attrs.type;
        switch (type) {
            case 'account_sync':
                if (attrs.timestamp) {
                    let { lastAccountSyncTimestamp } = authState.creds;
                    if (lastAccountSyncTimestamp) {
                        await cleanDirtyBits('account_sync', lastAccountSyncTimestamp);
                    }
                    lastAccountSyncTimestamp = +attrs.timestamp;
                    ev.emit('creds.update', { lastAccountSyncTimestamp });
                }
                break;
            case 'groups':
                // handled in groups.ts
                break;
            default:
                logger.info({ node }, 'received unknown sync');
                break;
        }
    });
    ev.on('connection.update', ({ connection, receivedPendingNotifications }) => {
        if (connection === 'close') {
            blockedCollections.clear();
            clearTimeout(historySyncPausedTimeout);
            historySyncPausedTimeout = undefined;
        }
        if (connection === 'open') {
            if (fireInitQueries) {
                executeInitQueries().catch(error => onUnexpectedError(error, 'init queries'));
            }
            sendPresenceUpdate(markOnlineOnConnect ? 'available' : 'unavailable').catch(error => onUnexpectedError(error, 'presence update requests'));
        }
        if (!receivedPendingNotifications || syncState !== SyncState.Connecting) {
            return;
        }
        historySyncStatus.initialBootstrapComplete = false;
        historySyncStatus.recentSyncComplete = false;
        clearTimeout(historySyncPausedTimeout);
        historySyncPausedTimeout = undefined;
        syncState = SyncState.AwaitingInitialSync;
        logger.info('Connection is now AwaitingInitialSync, buffering events');
        ev.buffer();
        const willSyncHistory = PROCESSABLE_HISTORY_TYPES.some(syncType => shouldSyncHistoryMessage({ syncType }));
        if (!willSyncHistory) {
            logger.info('History sync is disabled by config, not waiting for notification. Transitioning to Online.');
            syncState = SyncState.Online;
            setTimeout(() => ev.flush(), 0);
            return;
        }
        // On reconnection (accountSyncCounter > 0), the server does not push
        // history sync notifications — the device already has its data.
        // Skip the 20s wait and go online immediately.
        if (authState.creds.accountSyncCounter > 0) {
            logger.info('Reconnection with existing sync data, skipping history sync wait. Transitioning to Online.');
            syncState = SyncState.Online;
            setTimeout(() => ev.flush(), 0);
            return;
        }
        logger.info('First connection, awaiting history sync notification with a 20s timeout.');
        if (awaitingSyncTimeout) {
            clearTimeout(awaitingSyncTimeout);
        }
        awaitingSyncTimeout = setTimeout(() => {
            if (syncState === SyncState.AwaitingInitialSync) {
                logger.warn('Timeout in AwaitingInitialSync, forcing state to Online and flushing buffer');
                syncState = SyncState.Online;
                ev.flush();
                // Increment so subsequent reconnections skip the 20s wait.
                // Late-arriving history is still processed via processMessage
                // regardless of the state machine phase.
                const accountSyncCounter = (authState.creds.accountSyncCounter || 0) + 1;
                ev.emit('creds.update', { accountSyncCounter });
            }
        }, 20000);
    });
    // When an app state sync key arrives (myAppStateKeyId is set) and there are
    // collections blocked on a missing key, trigger a re-sync for just those collections.
    // This mirrors WA Web's Blocked → retry-on-key-arrival behavior.
    ev.on('creds.update', ({ myAppStateKeyId }) => {
        if (!myAppStateKeyId || blockedCollections.size === 0) {
            return;
        }
        const collections = [...blockedCollections];
        blockedCollections.clear();
        logger.info({ collections }, 'app state sync key arrived, re-syncing blocked collections');
        resyncAppState(collections, syncState === SyncState.Syncing).catch(error => onUnexpectedError(error, 'blocked collections resync'));
    });
    ev.on('lid-mapping.update', async ({ lid, pn }) => {
        try {
            await signalRepository.lidMapping.storeLIDPNMappings([{ lid, pn }]);
        }
        catch (error) {
            logger.warn({ lid, pn, error }, 'Failed to store LID-PN mapping');
        }
    });
    registerSocketEndHandler(() => {
        if (awaitingSyncTimeout) {
            clearTimeout(awaitingSyncTimeout);
            awaitingSyncTimeout = undefined;
        }
        if (!config.placeholderResendCache && placeholderResendCache.close) {
            placeholderResendCache.close();
        }
        syncState = SyncState.Connecting;
        knownUsernames.clear();
        privacySettings = undefined;
    });
    return {
        ...sock,
        findUserId,
        serverProps,
        createCallLink,
        getBotListV2,
        messageMutex,
        receiptMutex,
        appStatePatchMutex,
        notificationMutex,
        fetchPrivacySettings,
        upsertMessage,
        appPatch,
        sendPresenceUpdate,
        presenceSubscribe,
        profilePictureUrl,
        fetchBlocklist,
        fetchStatus,
        fetchDisappearingDuration,
        updateProfilePicture,
        removeProfilePicture,
        updateProfileStatus,
        updateProfileName,
        getUsername,
        applySyncedOwnUsername,
        setUsername,
        removeUsername,
        checkUsernameAvailability,
        setUsernameKey,
        removeUsernameKey,
        fetchUsernames,
        resolveUsername,
        learnUsernames,
        updateBlockStatus,
        updateDisableLinkPreviewsPrivacy,
        updateCallPrivacy,
        updateMessagesPrivacy,
        updateLastSeenPrivacy,
        updateOnlinePrivacy,
        updateProfilePicturePrivacy,
        updateStatusPrivacy,
        updateReadReceiptsPrivacy,
        updateGroupsAddPrivacy,
        updateDefaultDisappearingMode,
        getBusinessProfile,
        resyncAppState,
        chatModify,
        getAgents,
        getChatAssignment,
        getAssignedChats,
        assignChat,
        unassignChat,
        cleanDirtyBits,
        addOrEditContact,
        removeContact,
        placeholderResendCache,
        addLabel,
        addChatLabel,
        removeChatLabel,
        addMessageLabel,
        removeMessageLabel,
        star,
        addOrEditQuickReply,
        removeQuickReply
    };
};
//# sourceMappingURL=chats.js.map
