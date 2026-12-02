/** Backward-compatible browser entry point. */
import './framework-entry';

/**
 * Browser bundle entry.
 *
 * The shell is the only eager code; Home/Settings/Session pages load their own
 * route chunks (the console graph is never part of the initial payload).
 */
function fail(error: unknown): void {
    const mount = document.getElementById('agent-console');
    if (mount) {
        mount.textContent = `Console failed to start: ${error instanceof Error ? error.message : String(error)}`;
    }
}

if (typeof document !== 'undefined' && document.getElementById('agent-console')) {
    void import('./shell-boot').then(module => module.runAgentWebShell()).catch(fail);
}
