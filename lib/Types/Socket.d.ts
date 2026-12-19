import type { proto } from '../../WAProto/index.js';
import type { MediaDownloadOptions } from '../Utils/messages-media.js';

export interface CacheStore {
    get<T = any>(key: string): T | undefined | Promise<T | undefined>;
    set<T = any>(key: string, value: T): unknown;
    del(key: string): unknown;
}

export interface SocketConfig {
    scheduledMessageCache?: CacheStore;
    syncFullHistory?: boolean;
    shouldSyncHistoryMessage?: (message: proto.Message.IHistorySyncNotification) => boolean;
    fetchAgent?: MediaDownloadOptions['agent'];
    [option: string]: any;
}
