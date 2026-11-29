import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { parseWarmingDuration, resolveWarmingConfig } from '../src/warming-config';

function tempRoot(settings?: any): string {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tsdi-warming-'));
    if (settings !== undefined) {
        fs.writeFileSync(path.join(root, 'settings.json'), JSON.stringify(settings));
    }
    return root;
}

@Suite('warming configuration')
export class WarmingConfigTest {
    @Test('parses duration strings and milliseconds')
    durations() {
        expect(parseWarmingDuration('5 minutes')).toEqual(300_000);
        expect(parseWarmingDuration('90s')).toEqual(90_000);
        expect(parseWarmingDuration('2h')).toEqual(7_200_000);
        expect(parseWarmingDuration('1.5m')).toEqual(90_000);
        expect(parseWarmingDuration('1500')).toEqual(1500);
        expect(parseWarmingDuration(45_000)).toEqual(45_000);
        expect(parseWarmingDuration('auto')).toBeUndefined();
        expect(parseWarmingDuration('soon')).toBeUndefined();
        expect(parseWarmingDuration(0)).toBeUndefined();
    }

    @Test('reads boolean and object settings from the agent root')
    settings() {
        const enabled = tempRoot({ warming: true });
        const disabled = tempRoot({ warming: false });
        const custom = tempRoot({ warming: { prompt: ' keep ', interval: '5 minutes', duration: '1 hour' } });
        const invalid = tempRoot({ warming: 'yes' });
        const malformed = tempRoot();
        try {
            expect(resolveWarmingConfig(enabled)).toEqual({});
            expect(resolveWarmingConfig(disabled)).toBeUndefined();
            expect(resolveWarmingConfig(custom)).toEqual({
                prompt: 'keep',
                intervalMs: 300_000,
                durationMs: 3_600_000
            });
            expect(resolveWarmingConfig(invalid)).toBeUndefined();
            expect(resolveWarmingConfig(malformed)).toBeUndefined();
        } finally {
            for (const root of [enabled, disabled, custom, invalid, malformed]) {
                fs.rmSync(root, { recursive: true, force: true });
            }
        }
    }
}
