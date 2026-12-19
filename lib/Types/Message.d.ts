export { proto as WAProto };
export const AssociationType: typeof proto.MessageAssociation.AssociationType;
export const ButtonHeaderType: typeof proto.Message.ButtonsMessage.HeaderType;
export const ButtonType: typeof proto.Message.ButtonsMessage.Button.Type;
export const CarouselCardType: typeof proto.Message.InteractiveMessage.CarouselMessage.CarouselCardType;
export const ListType: typeof proto.Message.ListMessage.ListType;
export const ProtocolType: typeof proto.Message.ProtocolMessage.Type;
export const WAMessageStubType: typeof proto.WebMessageInfo.StubType;
export const WAMessageStatus: typeof proto.WebMessageInfo.Status;
export const WAMessageAddressingMode: any;
import { proto } from '../../WAProto/index.js';
import type { Readable } from 'node:stream';
export type WAMediaUpload = Buffer | { stream: Readable } | { url: URL | string };
export type WALocationMessage = proto.Message.ILocationMessage;
export type WAMessage = proto.IWebMessageInfo;
export type WAMessageKey = proto.IMessageKey & { server_id?: string; remoteJidAlt?: string; participantAlt?: string };
export type StickerPackSticker = { data: WAMediaUpload; emojis?: string[]; accessibilityLabel?: string };
export type StickerPackOptions = {
    name: string;
    publisher: string;
    cover: WAMediaUpload;
    stickers: StickerPackSticker[];
    description?: string;
    packId?: string;
};
export type MessageUpsertType = 'append' | 'notify';
export interface SendMessageOptions {
    /** A future Date or Unix timestamp in seconds. For direct and group text, photos and videos. */
    scheduledTimestamp?: Date | number;
    quoted?: WAMessage;
    [option: string]: unknown;
}
