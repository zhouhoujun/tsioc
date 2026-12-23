import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import {
    AGENT_CONSOLE_COMMAND_DEFINITIONS,
    CONSOLE_COMMAND_GROUP_ORDER
} from '../src/CommandRegistry';
import { buildHelpGroups, buildHelpLines } from '../src/HelpView';

@Suite('/help grouped catalogue')
export class HelpViewTest {
    @Test('lists one row per non-empty command group with a count')
    groups() {
        const groups = buildHelpGroups(undefined, count => `${count} commands`);
        const expected = CONSOLE_COMMAND_GROUP_ORDER.filter(group =>
            AGENT_CONSOLE_COMMAND_DEFINITIONS.some(def => def.group === group && !def.hidden));
        expect(groups.map(group => group.value)).toEqual([...expected.map(group => `group:${group}`), 'routes:all']);
        expect(groups.every(group => /^\d+ commands$/.test(group.description))).toEqual(true);
        expect(groups.find(group => group.value === 'group:core')).toBeTruthy();
        // The route catalogue rides next to command groups with its own count.
        expect(groups[groups.length - 1].label).toEqual('Dialogs');
        expect(groups[groups.length - 1].description).toEqual('21 commands');
    }

    @Test('capitalizes a raw lowercase group translation')
    rawGroupKey() {
        const groups = buildHelpGroups((_key, fallback) => fallback.toLowerCase());
        expect(groups[0].label).toEqual('Core');
    }

    @Test('full help is grouped and omits hidden commands and subcommand rows')
    fullCatalogue() {
        const body = buildHelpLines().join('\n');
        for (const group of ['Core', 'Session', 'Display', 'Input']) {
            expect(body).toContain(group);
        }
        expect(body).toContain('/help');
        expect(body).toContain('/model');
        expect(body).not.toContain('/approve retry');
        expect(body).not.toContain('/keymap set');
    }

    @Test('name matches win over description matches')
    filtersByName() {
        const body = buildHelpLines({ query: 'keymap' }).join('\n');
        expect(body).toContain('/keymap');
        expect(body).toContain('/keymap set');
        expect(body).not.toContain('/reload');
    }

    @Test('falls back to description matches')
    filtersByDescription() {
        const body = buildHelpLines({ query: 'sandbox' }).join('\n');
        expect(body).toContain('/permissions');
    }

    @Test('group filter shows only that group')
    filtersByGroup() {
        const body = buildHelpLines({ group: 'core' }).join('\n');
        expect(body).toContain('Core');
        expect(body).toContain('/model');
        expect(body).not.toContain('Session');
    }

    @Test('unknown query returns no rows')
    noMatches() {
        expect(buildHelpLines({ query: 'no-such-command' })).toEqual([]);
    }
}
