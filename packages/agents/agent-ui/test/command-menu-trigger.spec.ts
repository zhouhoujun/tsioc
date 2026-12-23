import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { getInputTokenRange, resolveInputSuggestions } from '../src/Suggestions';

@Suite('slash command menu trigger')
export class CommandMenuTriggerTest {

    @Test('the command menu only triggers when the slash token starts the input')
    slashTokenMustStartInput() {
        // A line-start command resolves its token.
        expect(getInputTokenRange('/time', 5)?.token).toEqual('/time');
        expect(getInputTokenRange('/', 1)?.token).toEqual('/');
        // A `/`-word later in the message (e.g. a path) must not resolve.
        expect(getInputTokenRange('check /tmp/foo', 14)).toBeUndefined();
        expect(getInputTokenRange('see /tmp', 8)).toBeUndefined();
        // Mentions may still appear anywhere in the message.
        expect(getInputTokenRange('see @model', 10)?.token).toEqual('@model');
    }

    @Test('a path-like slash word does not open the command palette')
    pathWordNoCommandPalette() {
        const commands = ['/help', '/status', '/timeline'];
        expect(resolveInputSuggestions('check /tmp/foo', 14, commands)).toEqual([]);
        // A real command still opens the palette.
        expect(resolveInputSuggestions('/tim', 4, commands).map(o => o.value)).toContain('/timeline');
    }
}
