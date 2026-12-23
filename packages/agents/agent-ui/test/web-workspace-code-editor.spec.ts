import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import {
    WebCodeEditorComponent,
    resolveWebCodeLanguage
} from '../web/workspace-code-editor';

@Suite('web workspace code editor')
export class WebWorkspaceCodeEditorTest {
    @Test('infers editor language from file paths')
    language() {
        expect(resolveWebCodeLanguage('/ws/src/app.ts')).toEqual({ language: 'typescript', label: 'TypeScript' });
        expect(resolveWebCodeLanguage('/ws/src/view.tsx').language).toEqual('typescript');
        expect(resolveWebCodeLanguage('/ws/index.js').language).toEqual('javascript');
        expect(resolveWebCodeLanguage('/ws/package.JSON').language).toEqual('json');
        expect(resolveWebCodeLanguage('/ws/style.css').language).toEqual('css');
        expect(resolveWebCodeLanguage('/ws/index.html').language).toEqual('html');
        expect(resolveWebCodeLanguage('/ws/icon.svg').language).toEqual('xml');
        expect(resolveWebCodeLanguage('/ws/README.md')).toEqual({ language: 'markdown', label: 'Markdown' });
        expect(resolveWebCodeLanguage('/ws/notes.markdown').language).toEqual('markdown');
        expect(resolveWebCodeLanguage('/ws/page.mdx').language).toEqual('markdown');
        expect(resolveWebCodeLanguage('/ws/run.sh').language).toEqual('shell');
        expect(resolveWebCodeLanguage('/ws/script.py').language).toEqual('python');
        expect(resolveWebCodeLanguage('/ws/README')).toEqual({ language: 'text', label: 'Plain text' });
    }

    @Test('pushes external value into the mounted document without loops')
    sync() {
        const dispatches: any[] = [];
        const fakeView: any = {
            state: {
                doc: { toString: () => 'before', length: 6 },
                selection: { main: { anchor: 3, head: 3 } }
            },
            dispatch(change: any) {
                dispatches.push(change);
                const next = change.changes.insert;
                fakeView.state.doc = { toString: () => next, length: next.length };
            },
            destroy() {
                dispatches.push('destroy');
            }
        };
        const component = new WebCodeEditorComponent();
        component.value = 'before';
        // No editor yet: the pending value is used when the runtime mounts.
        expect(component.value).toEqual('before');
        (component as any).view = fakeView;
        component.value = 'before';
        expect(dispatches.length).toEqual(0);
        component.value = 'after';
        expect(dispatches.length).toEqual(1);
        expect(dispatches[0].changes).toEqual({ from: 0, to: 6, insert: 'after' });
        expect(dispatches[0].selection).toEqual({ anchor: 3, head: 3 });
        component.onDestroy();
        expect((component as any).view).toEqual(undefined);
        expect(dispatches[dispatches.length - 1]).toEqual('destroy');
        const count = dispatches.length;
        component.value = 'ignored';
        expect(dispatches.length).toEqual(count);
    }
}
