export type SqliteAuthStateDriver = 'better-sqlite3' | 'node:sqlite';

type SqliteValue = string | number | bigint | Uint8Array | null;
interface SqliteStatement {
    get(...params: SqliteValue[]): unknown;
    run(...params: SqliteValue[]): unknown;
    iterate(...params: SqliteValue[]): Iterable<unknown>;
}
export interface NodeSqliteDatabase {
    readonly isTransaction?: boolean;
    exec(sql: string): unknown;
    prepare(sql: string): SqliteStatement;
    close(): unknown;
}
export type UseSqliteAuthStateOptions =
    | { dbPath: string; driver?: SqliteAuthStateDriver; database?: undefined }
    | { database: NodeSqliteDatabase; dbPath?: string; driver?: SqliteAuthStateDriver };

export function useSqliteAuthState(options: UseSqliteAuthStateOptions): Promise<{
    state: {
        creds: any;
        keys: {
            get<T = any>(type: string, ids: string[]): Promise<Record<string, T>>;
            set(data: Record<string, Record<string, any> | undefined>): Promise<void>;
            clear(): Promise<void>;
            list<T = any>(type: string): AsyncIterable<[string, T]>;
            listIds(type: string): AsyncIterable<string>;
        };
    };
    saveCreds: () => Promise<void>;
    close: () => void;
}>;
