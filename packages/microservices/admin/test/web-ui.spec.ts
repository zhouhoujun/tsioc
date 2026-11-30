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
    });

    it('toggles route methods as a multi-select and keeps canonical order', () => {
        const host: any = {
            editingRoute: { path: '/api/x', service: 'svc', methods: ['GET'] },
            routeErrors: { methods: 'invalid' },
            t: (key: string) => key
        };
        const controller = new AdminRoutesController(host);

        expect(controller.routeMethodOptions).toEqual(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']);
        expect(controller.hasRouteMethod('get')).toBe(true);
        expect(controller.hasRouteMethod('POST')).toBe(false);

        controller.toggleRouteMethod('POST', { target: { checked: true } } as any);
        expect(host.editingRoute.methods).toEqual(['GET', 'POST']);
        expect(host.routeErrors.methods).toBeUndefined();

        controller.toggleRouteMethod('GET', { target: { checked: false } } as any);
        expect(host.editingRoute.methods).toEqual(['POST']);

        controller.toggleRouteMethod('POST', { target: { checked: false } } as any);
        expect(host.editingRoute.methods).toBeUndefined();
    });

    it('ships a multi-select editor, red animated close button and no inline method input', () => {
        const root = path.resolve(__dirname, '../web');
        const shell = fs.readFileSync(path.join(root, 'admin.component.ts'), 'utf8');
        const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

        expect(shell).toContain('ga-method-options');
        expect(shell).toContain('state.toggleRouteMethod');
        expect(shell).not.toContain('data-field="methods"');

        expect(html).toContain('.ga-method-options');
        expect(html).toMatch(/\.ga-icon-btn\s*\{[^}]*color:\s*#dc2626/s);
        expect(html).toMatch(/\.ga-icon-btn\s*\{[^}]*transition:[^}]*transform/s);
        expect(html).toMatch(/\.ga-icon-btn:hover\s*\{[^}]*rotate\(90deg\)/s);
    });
});
