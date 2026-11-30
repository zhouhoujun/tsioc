import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import expect = require('expect');
import { FileWorkflowDefinitionStore } from '../src/rule-store';
import { createGatewayRuleWorkflow } from '../src/rules';

describe('FileWorkflowDefinitionStore', () => {
    let dir: string;
    let file: string;

    beforeEach(async () => {
        dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'tsdi-admin-rules-'));
        file = path.join(dir, 'rules.json');
    });

    afterEach(async () => {
        await fs.promises.rm(dir, { recursive: true, force: true });
    });

    it('persists definitions across store instances', async () => {
        const store = new FileWorkflowDefinitionStore(file);
        const definition = createGatewayRuleWorkflow('en');
        definition.id = 'rule-persisted';
        await store.save(definition);
        await store.flush();

        const reopened = new FileWorkflowDefinitionStore(file);
        const loaded = await reopened.get('rule-persisted');
        expect(loaded?.id).toBe('rule-persisted');
        expect(loaded?.nodes.length).toBe(definition.nodes.length);

        const summaries = await reopened.list();
        expect(summaries.map(item => item.id)).toEqual(['rule-persisted']);
    });

    it('removes and clears definitions on disk', async () => {
        const store = new FileWorkflowDefinitionStore(file);
        const first = createGatewayRuleWorkflow('en');
        first.id = 'first';
        const second = createGatewayRuleWorkflow('en');
        second.id = 'second';
        await store.save(first);
        await store.save(second);
        await store.remove('first');
        await store.flush();

        const reopened = new FileWorkflowDefinitionStore(file);
        expect((await reopened.list()).map(item => item.id)).toEqual(['second']);
        await reopened.clear();
        expect(await reopened.list()).toEqual([]);
    });

    it('ignores an empty store file only when it does not exist', async () => {
        const missing = new FileWorkflowDefinitionStore(path.join(dir, 'missing.json'));
        expect(await missing.list()).toEqual([]);

        await fs.promises.writeFile(file, '{ broken', 'utf-8');
        const broken = new FileWorkflowDefinitionStore(file);
        await expect(broken.list()).rejects.toThrow();
    });
});
