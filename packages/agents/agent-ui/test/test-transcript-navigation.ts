import { AgentSessionState } from '../src/AgentSessionState';
import { DefaultTranscriptNavigationController } from '../src/TranscriptNavigation';

const controllers = new WeakMap<AgentSessionState, DefaultTranscriptNavigationController>();

export function navigationFor(state: AgentSessionState): DefaultTranscriptNavigationController {
    let controller = controllers.get(state);
    if (!controller) {
        controller = new DefaultTranscriptNavigationController(state);
        controllers.set(state, controller);
    }
    return controller;
}
