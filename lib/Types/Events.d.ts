import type { BusinessAgentUpdate, ChatAssignmentUpdate } from './BusinessAgent.js';
import type { Contact } from './Contact.js';
import type { MessageUpsertType, WAMessage } from './Message.js';

export interface BaileysEventMap {
    'agent.update': BusinessAgentUpdate;
    'chat-assignment.update': ChatAssignmentUpdate;
    'blocklist.set': { blocklist: string[] };
    'blocklist.update': { blocklist: string[]; type: 'add' | 'remove' };
    'contacts.update': Partial<Contact>[];
    'messages.upsert': { messages: WAMessage[]; type: MessageUpsertType; requestId?: string };
}
