import expect = require('expect');
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Business components expose "something happened" through EventEmitter
 * attributes. Commands and callbacks belong to the host/state boundary, not to
 * component template inputs.
 */
const COMPONENTS_DIR = join(__dirname, '..', 'src', 'visual', 'components');
const ATTRIBUTE_FIELD = /@Attribute\(\)\s*(?:readonly\s+)?([A-Za-z_$][\w$]*)\s*[!?]?\s*([^;]*);/g;

function callbackActions(): string[] {
    const offenders: string[] = [];
    for (const file of readdirSync(COMPONENTS_DIR).filter(name => name.endsWith('.ts'))) {
        const source = readFileSync(join(COMPONENTS_DIR, file), 'utf8');
        if (!/@Component|@Directive/.test(source)) {
            continue;
        }
        let match: RegExpExecArray | null;
        ATTRIBUTE_FIELD.lastIndex = 0;
        while ((match = ATTRIBUTE_FIELD.exec(source))) {
            const name = match[1];
            if (!/Action$/.test(name)) {
                continue;
            }
            if (!/EventEmitter/.test(match[2])) {
                offenders.push(`${file}: ${name}${match[2].trim().slice(0, 60)}`);
            }
        }
    }
    return offenders;
}

describe('Workflow component event outputs', () => {
    it('exposes event-named attributes as EventEmitter outputs', () => {
        expect(callbackActions()).toEqual([]);
    });
});
