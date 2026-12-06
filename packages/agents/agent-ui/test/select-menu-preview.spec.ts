import { InMemoryCommandExecutionControl } from '@tsdi/agent';
import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { AgentConsoleSessionState } from '../src';
import { cancelSelectMenu, confirmSelectMenu, moveSelectMenu } from '../src/AgentConsoleSelectMenuState';

@Suite('select menu live preview')
export class SelectMenuPreviewTest {
    private open() {
        const state = new AgentConsoleSessionState(new InMemoryCommandExecutionControl());
        const previews: string[] = [];
        const undos: string[] = [];
        state.openSelectMenu('Theme', [
            { label: 'dark', value: 'dark' },
            { label: 'light', value: 'light' },
            { label: 'ocean', value: 'ocean' }
        ], 0, undefined, 'theme', value => {
            previews.push(value);
            return () => undos.push(value);
        });
        return { state, previews, undos };
    }

    @Test('previews the highlighted option and undoes it on cancel')
    async cancel() {
        const { state, previews, undos } = this.open();
        expect(previews).toEqual(['dark']);
        moveSelectMenu(state, 1);
        expect(previews).toEqual(['dark', 'light']);
        expect(undos).toEqual(['dark']);
        await cancelSelectMenu(state);
        expect(undos).toEqual(['dark', 'light']);
        expect(state.selectMenu).toEqual(undefined);
    }

    @Test('confirming reverts the preview before the caller applies the choice')
    async confirm() {
        const { state, undos } = this.open();
        moveSelectMenu(state, 2);
        const value = await confirmSelectMenu(state, 'ocean');
        expect(value).toEqual('ocean');
        expect(undos).toEqual(['dark', 'ocean']);
    }

    @Test('filtering previews the new first row')
    async filtering() {
        const { state, previews } = this.open();
        state.focusLayers.handleMenuInput('', 'li');
        expect(state.selectMenu?.selectedIndex).toEqual(0);
        expect(previews[previews.length - 1]).toEqual('light');
    }
}
