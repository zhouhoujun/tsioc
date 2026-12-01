import type { AgentMessage, AgentMessagePart } from '../runtime/AgentMessage';
import type { TypeormAdapter } from '@tsdi/typeorm-adapter';
import { AgentMediaBlobEntity } from './entities-media-blob';

/** Prefix marking a message part whose payload lives in `agent_media_blob`. */
export const MEDIA_BLOB_PREFIX = 'blob:';

function partUrl(part: AgentMessagePart): string | undefined {
    return part?.type === 'image' ? part.imageUrl : part?.type === 'file' ? part.dataUrl : undefined;
}

function withPartUrl(part: AgentMessagePart, url: string): AgentMessagePart {
    return part.type === 'image' ? { ...part, imageUrl: url } : { ...(part as any), dataUrl: url };
}

function isDataUrl(value: unknown): value is string {
    return typeof value === 'string' && /^data:/i.test(value);
}

async function hashMedia(value: string): Promise<string> {
    const subtle = (globalThis as any).crypto?.subtle;
    const encoder = (globalThis as any).TextEncoder;
    if (subtle?.digest && encoder) {
        const digest = await subtle.digest('SHA-256', new encoder().encode(value));
        return Array.from(new Uint8Array(digest)).map(byte => byte.toString(16).padStart(2, '0')).join('');
    }
    // Portable fallback for hosts without WebCrypto.
    let h1 = 0x811c9dc5;
    let h2 = 0x1000193;
    for (let index = 0; index < value.length; index++) {
        const code = value.charCodeAt(index);
        h1 = Math.imul(h1 ^ code, 0x01000193);
        h2 = Math.imul(h2 ^ code, 0x85ebca6b);
    }
    return `fnv-${(h1 >>> 0).toString(16)}${(h2 >>> 0).toString(16)}-${value.length.toString(16)}`;
}

function mediaTypeOf(dataUrl: string): string | undefined {
    return /^data:([^;,]+)/i.exec(dataUrl)?.[1]?.toLowerCase();
}

/** Replace inline media data URLs with content-addressed blob references. */
export async function extractMessageMedia(adapter: TypeormAdapter, message: AgentMessage): Promise<AgentMessage> {
    const parts = message.parts;
    if (!parts?.length) {
        return message;
    }
    let changed = false;
    const next: AgentMessagePart[] = [];
    for (const part of parts) {
        const url = partUrl(part);
        if (isDataUrl(url)) {
            const hash = await hashMedia(url);
            const repository = adapter.getRepository(AgentMediaBlobEntity);
            const existing = await repository.findOne({ where: { hash } as any });
            if (!existing) {
                try {
                    await repository.save(repository.create({
                        hash,
                        mediaType: (part as any).mediaType ?? mediaTypeOf(url) ?? null,
                        data: url,
                        size: url.length,
                        createdAt: Date.now()
                    }));
                } catch {
                    // Another writer may have inserted the same content first.
                }
            }
            next.push(withPartUrl(part, `${MEDIA_BLOB_PREFIX}${hash}`));
            changed = true;
            continue;
        }
        next.push(part);
    }
    return changed ? { ...message, parts: next } : message;
}

/** Restore inline data URLs for message parts that carry blob references. */
export async function hydrateMessageMedia(adapter: TypeormAdapter, message: AgentMessage): Promise<AgentMessage> {
    const parts = message.parts;
    if (!parts?.some(part => (partUrl(part) || '').startsWith(MEDIA_BLOB_PREFIX))) {
        return message;
    }
    const repository = adapter.getRepository(AgentMediaBlobEntity);
    const next: AgentMessagePart[] = [];
    for (const part of parts) {
        const url = partUrl(part);
        if (url?.startsWith(MEDIA_BLOB_PREFIX)) {
            const hash = url.slice(MEDIA_BLOB_PREFIX.length);
            const blob = await repository.findOne({ where: { hash } as any });
            next.push(blob?.data
                ? withPartUrl({ ...(part as any), mediaType: (part as any).mediaType ?? blob.mediaType ?? undefined } as AgentMessagePart, blob.data)
                : part);
            continue;
        }
        next.push(part);
    }
    return { ...message, parts: next };
}

/** Hydrate a page/batch of messages without changing order or non-media fields. */
export async function hydrateMessagesMedia(adapter: TypeormAdapter, messages: AgentMessage[]): Promise<AgentMessage[]> {
    const result: AgentMessage[] = [];
    for (const message of messages) {
        result.push(await hydrateMessageMedia(adapter, message));
    }
    return result;
}
