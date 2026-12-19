import type { UsernameUpdate } from '../Types/Username.js';
import type { WAMessageKey } from '../Types/Message.js';

export function validateUsername(username: string): string | undefined;
export function normalizeUsername(username: string): string;
export function isUsernameKey(key: string): boolean;
export function getMessageKeyUsernames(key: WAMessageKey): UsernameUpdate[];
export function getGroupMetadataUsernames(metadata: any): UsernameUpdate[];
