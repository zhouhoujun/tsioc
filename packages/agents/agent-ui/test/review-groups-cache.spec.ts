import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { resolveReviewGroups } from '../src/AgentConsoleReviewNavigation';

/**
 * The Web review panel reads `reviewFileSections` from many bindings. Parsing
 * the whole diff per read turned a 1200-row review into multi-second work, so
 * the projection is memoized by its exact inputs.
 */
@Suite('review group projection cache')
export class ReviewGroupCacheTest {
    @Test('reuses the parsed groups until the diff or workers change')
    reusesGroups() {
        let parses = 0;
        const state: any = {
            reviewDiff: 'diff --git a/a.ts b/a.ts',
            reviewTask: undefined,
            reviewWorkers: [],
            stringifyReviewContent: (value: any) => String(value ?? ''),
            parseUnifiedDiffSections: (text: string) => {
                parses += 1;
                return [{ path: 'a.ts', lines: [`line:${text.length}`], additions: 1, deletions: 0 }];
            }
        };

        const first = resolveReviewGroups(state);
        const second = resolveReviewGroups(state);
        expect(parses).toBe(1);
        expect(second).toBe(first);
        expect(second[0].sections[0].path).toBe('a.ts');

        state.reviewDiff = 'diff --git a/b.ts b/b.ts';
        const third = resolveReviewGroups(state);
        expect(parses).toBe(2);
        expect(third).not.toBe(first);
        expect(third[0].sections[0].path).toBe('a.ts');
    }
}
