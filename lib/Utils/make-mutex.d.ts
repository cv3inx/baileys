export function makeMutex(): {
    mutex(code: any): any;
};
export function makeKeyedMutex<Key = string>(options?: { warnOnUnkeyed?: boolean }): {
    mutex<T>(key: Key, task: () => T | Promise<T>): Promise<T>;
    /** @deprecated Use exclusive(task). */
    mutex<T>(task: () => T | Promise<T>): Promise<T>;
    exclusive<T>(task: () => T | Promise<T>): Promise<T>;
};
//# sourceMappingURL=make-mutex.d.ts.map
