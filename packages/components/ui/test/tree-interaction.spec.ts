import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import {
    TREE_TYPEAHEAD_TIMEOUT,
    TreeTypeahead
} from '../common/tree-interaction';
import {
    normalizeTreeMovePaths,
    normalizeTreePath,
    resolveTreePath,
    treeAncestorPaths,
    treeBasename,
    treeJoin,
    treeParentPath,
    treePathContains
} from '../common/file-tree-interaction';

@Suite('common tree/file interaction primitives')
export class TreeInteractionTest {
    @Test('type-ahead buffers prefixes, cycles repeats, skips disabled rows and resets')
    async typeahead() {
        const items = [
            { id: 'alpha', label: 'Alpha', disabled: false },
            { id: 'beta', label: 'Beta', disabled: false },
            { id: 'bolt', label: 'Bolt', disabled: true },
            { id: 'bravo', label: 'Bravo', disabled: false },
            { id: 'gamma', label: 'Gamma', disabled: false }
        ];
        const typeahead = new TreeTypeahead();
        const resolve = (current: number, key: string, now: number) => typeahead.resolve({
            items,
            current,
            key,
            label: item => item.label,
            disabled: item => item.disabled,
            now
        });
        expect(resolve(0, 'b', 1000)?.id).toEqual('beta');
        expect(resolve(1, 'b', 1050)?.id).toEqual('bravo');
        expect(resolve(3, 'g', 1100)?.id).toEqual('gamma');
        expect(resolve(4, 'a', 1150)?.id).toEqual('gamma');
        expect(resolve(4, 'z', 1200)).toEqual(undefined);

        const prefixItems = [{ label: 'README' }, { label: 'extra' }];
        const prefix = new TreeTypeahead();
        expect(prefix.resolve({ items: prefixItems, current: 0, key: 'r', label: item => item.label, now: 1000 })?.label)
            .toEqual('README');
        expect(prefix.resolve({ items: prefixItems, current: 0, key: 'e', label: item => item.label, now: 1050 })?.label)
            .toEqual('README');
        expect(prefix.resolve({
            items: prefixItems, current: 0, key: 'e', label: item => item.label, now: 1050 + TREE_TYPEAHEAD_TIMEOUT + 1
        })?.label).toEqual('extra');

        const reset = new TreeTypeahead();
        expect(reset.resolve({ items: prefixItems, current: 0, key: 'r', label: item => item.label, now: 1000 })?.label)
            .toEqual('README');
        reset.reset();
        expect(reset.resolve({ items: prefixItems, current: 0, key: 'e', label: item => item.label, now: 1001 })?.label)
            .toEqual('extra');
    }

    @Test('normalizes paths and dedupes nested move sources in selection order')
    async fileTreePaths() {
        expect(normalizeTreePath('src\\app.ts')).toEqual('src/app.ts');
        expect(resolveTreePath('/ws/', 'src/app.ts')).toEqual('/ws/src/app.ts');
        expect(resolveTreePath('/ws', '/other/app.ts')).toEqual('/other/app.ts');
        expect(resolveTreePath('/ws', '')).toEqual('/ws');
        expect(treeParentPath('/ws/src/app.ts')).toEqual('/ws/src');
        expect(treeParentPath('/file')).toEqual('/');
        expect(treePathContains('/ws/src', '/ws/src')).toEqual(true);
        expect(treePathContains('/ws/src', '/ws/src/app.ts')).toEqual(true);
        expect(treePathContains('/ws/src', '/ws/src2')).toEqual(false);
        expect(treeAncestorPaths('/ws', 'src/deep/app.ts')).toEqual(['/ws/src', '/ws/src/deep']);
        expect(normalizeTreeMovePaths('/ws', ['/ws/src', 'src/app.ts', '/ws/a.ts', '/ws/src/app.ts']))
            .toEqual(['/ws/src', '/ws/a.ts']);
        expect(treeBasename('/ws/src/')).toEqual('src');
        expect(treeJoin('/ws/src', 'app.ts')).toEqual('/ws/src/app.ts');
    }
}
