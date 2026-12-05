import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { syncAgentWebTheme } from '../web-console/theme-sync';

@Suite('web custom theme sync')
export class WebThemeSyncTest {
    private document() {
        const { JSDOM } = require('jsdom');
        return new JSDOM('<!DOCTYPE html><html><head><meta name="theme-color" content="#000"></head><body><div id="root"></div></body></html>').window.document as Document;
    }

    @Test('applies custom theme anchors and clears them for built-ins')
    customAnchors() {
        const doc = this.document();
        const root = doc.getElementById('root');
        const name = syncAgentWebTheme(doc, root, 'ocean', {
            bg: '#001122', fg: '#ddeeff', accent: '#33aaff', danger: '#ff5566'
        });
        expect(name).toEqual('ocean');
        expect(root?.getAttribute('data-theme')).toEqual('ocean');
        expect(doc.documentElement.getAttribute('data-agent-theme')).toEqual('ocean');
        const style = doc.documentElement.style;
        expect(style.getPropertyValue('--agent-web-bg')).toEqual('#001122');
        expect(style.getPropertyValue('--agent-web-accent')).toEqual('#33aaff');
        expect(style.getPropertyValue('--agent-web-danger')).toEqual('#ff5566');
        expect(doc.querySelector('meta[name="theme-color"]')?.getAttribute('content')).toEqual('#001122');

        syncAgentWebTheme(doc, root, 'dark');
        expect(root?.getAttribute('data-theme')).toEqual('dark');
        expect(style.getPropertyValue('--agent-web-bg')).toEqual('');
    }

    @Test('falls back to dark for an unknown theme without anchors')
    unknown() {
        const doc = this.document();
        expect(syncAgentWebTheme(doc, doc.getElementById('root'), 'missing')).toEqual('dark');
    }
}
