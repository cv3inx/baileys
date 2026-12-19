import type { proto } from '../../WAProto/index.js';
import type { ButtonsHeader, InteractiveMessageOptions, InteractiveResponse, ListOptions, ListSection, NativeFlowButton, NativeFlowResponseOptions, ReplyButtonsOptions, TemplateButton, TemplateOptions } from '../Types/Interactive.js';
import type { WAMediaUpload } from '../Types/Message.js';

type PrepareMedia = (media: { image?: WAMediaUpload; video?: WAMediaUpload; document?: WAMediaUpload; mimetype?: string; fileName?: string }) => Promise<proto.IMessage>;

export function buildNativeFlowButton(button: NativeFlowButton): proto.Message.InteractiveMessage.NativeFlowMessage.INativeFlowButton;
export function buildInteractiveMessage(options: InteractiveMessageOptions, prepareMedia: PrepareMedia, logger?: any): Promise<proto.Message.IInteractiveMessage>;
export function replyButtonsToInteractive(options: ReplyButtonsOptions): InteractiveMessageOptions;
/** @deprecated Send `replyButtons` or `interactive` instead. */
export function buildButtonsMessage(options?: ReplyButtonsOptions, prepareMedia?: PrepareMedia): Promise<never>;
/** @deprecated Send `replyButtons` or `interactive` instead. */
export function buildReplyButtons(buttons?: ReplyButtonsOptions['buttons'], header?: ButtonsHeader): never;
export function buildTemplateMessage(options: TemplateOptions, prepareMedia: PrepareMedia): Promise<proto.Message.ITemplateMessage>;
export function buildListMessage(options: ListOptions): proto.Message.IListMessage;
export function buildTemplateButtons(buttons: TemplateButton[]): proto.IHydratedTemplateButton[];
export function buildListSections(sections: ListSection[]): proto.Message.ListMessage.ISection[];
export function buildNativeFlowResponse(options: NativeFlowResponseOptions): proto.Message.IInteractiveResponseMessage;
export function getNativeFlowName(message?: proto.IMessage | null): string | undefined;
export function getBizNodeForMessage(message?: proto.IMessage | null): import('../WABinary/types.js').BinaryNode | undefined;
export function getInteractiveResponse(message?: proto.IWebMessageInfo | proto.IMessage | null): InteractiveResponse | undefined;
