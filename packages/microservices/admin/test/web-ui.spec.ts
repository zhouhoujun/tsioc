import expect = require('expect');
import * as fs from 'node:fs';
import * as path from 'node:path';
import { adminMessage } from '../web/admin.i18n';
import { AdminRoutesController } from '../web/admin.routes.controller';

describe('admin console UI copy and route methods', () => {
    it('translates overview config-event cards in both locales', () => {
        expect(adminMessage('en', 'card.configEvents')).toBe('Config events');
        expect(adminMessage('zh-CN', 'card.configEvents')).toBe('配置事件');
        expect(adminMessage('en', 'card.configEventsDesc')).toContain('configuration');
        expect(adminMessage('zh-CN', 'card.configEventsDesc')).toContain('配置');
        expect(adminMessage('en', 'card.noConfigEvents')).not.toBe('card.noConfigEvents');
        expect(adminMessage('zh-CN', 'card.noConfigEvents')).not.toBe('card.noConfigEvents');
        expect(adminMessage('en', 'editor.methodsHint')).toContain('one or more');
        expect(adminMessage('zh-CN', 'editor.methodsHint')).toContain('多选');
        expect(adminMessage('en', 'editor.methodsPlaceholder')).not.toBe('editor.methodsPlaceholder');
        expect(adminMessage('zh-CN', 'editor.methodsPlaceholder')).toContain('方法');
    });

    it('selects and removes route methods through the multi-select picker', () => {
        const host: any = {
            editingRoute: { path: '/api/x', service: 'svc', methods: ['GET'] },
            routeErrors: { methods: 'invalid' },
            routeMethodQuery: '',
            t: (key: string) => key
        };
        const controller = new AdminRoutesController(host);

        expect(controller.routeMethodOptions).toEqual(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']);
        expect(controller.routeMethodValues()).toEqual(['GET']);
        expect(controller.routeMethodSelectOptions()).toEqual([
            { label: 'GET', value: 'GET' },
            { label: 'POST', value: 'POST' },
            { label: 'PUT', value: 'PUT' },
            { label: 'PATCH', value: 'PATCH' },
            { label: 'DELETE', value: 'DELETE' },
            { label: 'HEAD', value: 'HEAD' },
            { label: 'OPTIONS', value: 'OPTIONS' }
        ]);

        host.routeMethodQuery = 'p';
        expect(controller.routeMethodSelectOptions()).toEqual([
            { label: 'POST', value: 'POST' },
            { label: 'PUT', value: 'PUT' },
            { label: 'PATCH', value: 'PATCH' },
            { label: 'OPTIONS', value: 'OPTIONS' }
        ]);
        host.routeMethodQuery = '';

        controller.selectRouteMethod('POST');
        expect(host.editingRoute.methods).toEqual(['GET', 'POST']);
        expect(host.routeErrors.methods).toBeUndefined();

        controller.removeRouteMethod('GET');
        expect(host.editingRoute.methods).toEqual(['POST']);
        expect(controller.routeMethodValues()).toEqual(['POST']);

        controller.removeRouteMethod('POST');
        expect(host.editingRoute.methods).toBeUndefined();
    });

    it('uses the shared multi-select autocomplete and keeps the red animated close button', () => {
        const root = path.resolve(__dirname, '../web');
        const shell = fs.readFileSync(path.join(root, 'admin.component.ts'), 'utf8');
        const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

        expect(shell).toContain('<ui-autocomplete');
        expect(shell).toContain(':multiple="true"');
        expect(shell).toContain('state.selectRouteMethod');
        expect(shell).toContain('state.removeRouteMethod');
        expect(shell).not.toContain('ga-method-options');
        expect(shell).not.toContain('data-field="methods"');

        expect(html).toContain('.ga-method-select');
        expect(html).toMatch(/\.ga-icon-btn\s*\{[^}]*color:\s*#dc2626/s);
        expect(html).toMatch(/\.ga-icon-btn\s*\{[^}]*transition:[^}]*transform/s);
        expect(html).toMatch(/\.ga-icon-btn:hover\s*\{[^}]*rotate\(90deg\)/s);
    });
});
