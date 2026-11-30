import { AppRpcError } from '../contracts/AppRpc';
import { requireSessionId } from './request-helpers';

interface AudioRpcHost {
    audio?: any;
    audioStatesBySession: Map<string, any>;
    ensureSessionAccess(sessionId: string, context: any): Promise<void>;
}

export async function getAudioStatus(host: AudioRpcHost, params: any, context: any): Promise<any> {
    if (!host.audio) {
        return { available: false, missing: ['streaming STT adapter', 'streaming TTS adapter'], active: false };
    }
    const sessionId = typeof params?.sessionId === 'string' && params.sessionId.trim()
        ? params.sessionId.trim()
        : undefined;
    if (sessionId) {
        await host.ensureSessionAccess(sessionId, context);
    }
    const state = sessionId ? host.audioStatesBySession.get(sessionId) : undefined;
    return {
        available: host.audio.isAvailable,
        missing: host.audio.missingComponents,
        active: state?.active ?? false,
        processing: state?.processing ?? false,
        bufferedBytes: state?.bufferedBytes ?? 0
    };
}

export async function startAudioSession(host: AudioRpcHost, params: any, context: any): Promise<any> {
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context);
    if (!host.audio) {
        return { sessionId, ok: false, error: 'audio unavailable: missing streaming STT and TTS adapters' };
    }
    const state = host.audioStatesBySession.get(sessionId) ?? host.audio.createSessionState();
    const format = typeof params?.format === 'string' ? params.format : undefined;
    if (format && !['pcm16k', 'wav', 'webm'].includes(format)) {
        throw new AppRpcError(-32602, `Invalid params: unsupported audio format '${format}'`);
    }
    const result = host.audio.startSession(state, format);
    if (result.ok) {
        host.audioStatesBySession.set(sessionId, state);
    }
    return { sessionId, ...result, available: host.audio.isAvailable };
}

export async function feedAudioChunk(host: AudioRpcHost, params: any, context: any): Promise<any> {
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context);
    const state = host.audioStatesBySession.get(sessionId);
    if (!state) {
        return { sessionId, ok: false, error: 'no active audio session; call audio.start first' };
    }
    const chunk = requireAudioChunk(params?.chunk);
    const accepted = host.audio?.feedAudio(state, chunk, {}, sessionId) ?? false;
    return { sessionId, ok: accepted, bufferedBytes: state.bufferedBytes };
}

export async function endAudioSession(host: AudioRpcHost, params: any, context: any): Promise<any> {
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context);
    const state = host.audioStatesBySession.get(sessionId);
    if (!state) {
        return { sessionId, ok: false, error: 'no active audio session; call audio.start first' };
    }
    let transcribed: string | undefined;
    let reply: string | undefined;
    let error: string | undefined;
    const audioChunks: string[] = [];
    let audioBytes = 0;
    let audioTruncated = false;
    await host.audio?.endSession(state, {
        onTranscribed: (text: string) => { transcribed = text; },
        onReply: (text: string) => { reply = text; },
        onAudioChunk: (chunk: Uint8Array) => {
            if (audioBytes + chunk.byteLength > host.audio.maxResponseAudioBytes) {
                audioTruncated = true;
                return;
            }
            audioBytes += chunk.byteLength;
            audioChunks.push(Buffer.from(chunk).toString('base64'));
        },
        onError: (err: Error) => { error = err.message; }
    }, sessionId);
    host.audioStatesBySession.delete(sessionId);
    return {
        sessionId,
        ok: !error,
        transcribed,
        reply,
        error,
        audio: audioChunks.length || audioTruncated ? {
            format: host.audio?.outputFormat,
            chunks: audioChunks,
            totalBytes: audioBytes,
            truncated: audioTruncated
        } : undefined
    };
}

export async function cancelAudioSession(host: AudioRpcHost, params: any, context: any): Promise<any> {
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context);
    const state = host.audioStatesBySession.get(sessionId);
    if (state) {
        await host.audio?.cancelSession(state);
        host.audioStatesBySession.delete(sessionId);
    }
    return { sessionId, ok: true, cancelled: !!state };
}

function requireAudioChunk(value: unknown): Uint8Array {
    if (typeof value !== 'string' || !value) {
        throw new AppRpcError(-32602, 'Invalid params: chunk must be a non-empty base64 string');
    }
    return Buffer.from(value, 'base64');
}
