export interface BinaryNode {
    tag: string;
    attrs: Record<string, string>;
    content?: string | Uint8Array | BinaryNode[];
}
