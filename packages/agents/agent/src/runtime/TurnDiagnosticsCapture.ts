import type { AgentMessage } from './AgentMessage';
import type { AgentTurnDiagnostics } from './AgentEvents';
import type { PromptCacheRuntimeMetadata } from '../model/ModelProviderOptions';
import type { ModelResponse } from '../model/ModelResponse';
import type { TurnRecoveryState } from './TurnRecoveryState';
import { hadPriorClarification, isClarificationAssistantMessage } from './ClarificationFollowUp';

export function createTurnDiagnostics(): AgentTurnDiagnostics {
    return {
        emptyResponseRetryCount: 0,
        followUpRecoveryCount: 0,
        followUpContextRewritten: false,
        finalAssistantWasClarification: false,
        repeatedClarificationDetected: false,
        compactionCount: 0,
        totalTokenSavings: 0,
        compressionRatio: undefined,
        compactionLevel: undefined
    };
}

export function createTurnRecovery(): TurnRecoveryState {
    return {
        loopPending: false,
        loopInjections: 0,
        repairPending: false,
        repairInjections: 0,
        consecutiveFalsifications: 0,
        totalFalsifications: 0,
        falsifiedEvidence: [],
        attemptHistory: [],
        repeatAttempts: 0,
        writeHints: [],
        editedFiles: [],
        repairHints: [],
        repairRecipes: [],
        terminated: false,
        terminationMessage: ''
    };
}

export function capturePromptCacheDiagnostics(diagnostics: AgentTurnDiagnostics | undefined, response: ModelResponse): void {
    if (!diagnostics) {
        return;
    }
    const promptCache = response.metadata?.promptCache;
    if (promptCache) {
        diagnostics.promptCache = promptCache as PromptCacheRuntimeMetadata;
    }
}

export function captureAssistantDiagnostics(
    diagnostics: AgentTurnDiagnostics | undefined,
    message: AgentMessage,
    messages: AgentMessage[],
    currentUserMessageId: string
): void {
    if (!diagnostics) {
        return;
    }
    diagnostics.finalAssistantWasClarification = isClarificationAssistantMessage(message.content);
    diagnostics.repeatedClarificationDetected = diagnostics.finalAssistantWasClarification
        && hadPriorClarification(messages, currentUserMessageId);
}
