/**
 * @file @tsdi/agent-ui/console — console-platform entry point.
 *
 * This file exports console-specific code only.
 * Base code is available via @tsdi/agent-ui (main entry).
 */
export * from './ConsoleAgentSessionState';
import * as voiceHandlers from '../src/VoiceHandlers';
import { installVoiceHandlers } from '../src/VoiceLoader';
installVoiceHandlers(voiceHandlers);
export * from './run-agent-ui';
export * from './run-agent-console';
