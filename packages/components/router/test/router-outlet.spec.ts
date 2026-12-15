import expect = require('expect');
import { After, Suite, Test } from '@tsdi/unit';
import { Application, ApplicationContext } from '@tsdi/core';
import { DOCUMENT } from '@tsdi/common';
import { Component, ComponentRef, ComponentsModule, OnInit } from '@tsdi/components';
import { Module } from '@tsdi/ioc';
import { HtmlTemplateModule } from '@tsdi/components/html';
import { JSDOM } from 'jsdom';
import { Router, RouterLinkDirective, RouterModule, RouterOutlet } from '../src';

@Component({ selector: 'test-home', template: '<p>Home page</p>' })
class HomePage {}

@Component({
    selector: 'test-user',
    template: '<p>User {{id}}</p>'
})
class UserPage {
    constructor(private router: Router) {}
    get id(): string { return this.router.params['id'] || ''; }
}

let secureCreated = 0;

@Component({ selector: 'test-secure', template: '<p class="secure-page">Secure page</p>' })
class SecurePage {
    constructor() { secureCreated++; }
}

@Component({ selector: 'test-page-a', template: '<p class="page-a">Page A</p>' })
class PageA {}

@Component({ selector: 'test-page-b', template: '<p class="page-b">Page B</p>' })
class PageB {}

let reuseCreated = 0;
@Component({ selector: 'test-reuse', template: '<p class="reuse-page">Reuse</p>' })
class ReusePage {
    constructor() { reuseCreated++; }
}

@Component({ selector: 'test-not-found', template: '<p class="not-found">404</p>' })
class NotFoundPage {}

@Component({
    selector: 'router-outlet-test-host',
    imports: [RouterOutlet, RouterLinkDirective, HomePage, UserPage, PageA, PageB],
    template: '<section class="router-host"><router-outlet></router-outlet><a class="to-user" [routerLink]="[\'/users\', 7]">User</a></section>'
})
class RouterHost {
    constructor(private router: Router) {}
    get url(): string { return this.router.url; }
}

@Component({
    selector: 'test-router-shell',
    imports: [RouterOutlet, SecurePage, PageA, PageB],
    template: '<router-outlet></router-outlet>'
})
class RouterShell implements OnInit {
    constructor(private router: Router) { }
    onInit(): Promise<void> {
        return this.router.navigateByUrl('/secure').then(() => undefined);
    }
}

@Component({
    selector: 'test-layout',
    imports: [RouterOutlet],
    template: '<section class="layout"><header>Layout</header><router-outlet></router-outlet></section>'
})
class LayoutPage {}

@Component({
    selector: 'test-nested-host',
    imports: [RouterOutlet, LayoutPage, PageA, PageB, NotFoundPage],
    template: '<router-outlet></router-outlet>'
})
class NestedHost {}

@Module({
    declarations: [HomePage, UserPage],
    exports: [HomePage, UserPage]
})
class RouterPagesModule {}

const ROUTES = [
    { path: '', component: HomePage },
    { path: 'users/:id', component: UserPage }
];

async function flush(): Promise<void> {
    for (let index = 0; index < 40; index++) {
        await Promise.resolve();
    }
}

@Suite('router outlet and link')
export class RouterOutletTest {
    ctx!: ApplicationContext;

    @After()
    async clean() {
        await this.ctx?.close();
        if (global.gc) global.gc();
    }

    @Test('renders the active outlet and navigates through routerLink')
    async outletAndLink() {
        const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
        this.ctx = await Application.run(RouterHost, {
            deps: [HtmlTemplateModule, ComponentsModule, RouterModule.forRoot(ROUTES, '/')],
            providers: [{ provide: DOCUMENT, useValue: dom.window.document }]
        });
        const ref = this.ctx.runners.getRef(RouterHost) as ComponentRef<RouterHost>;
        await ref.render();
        await flush();
        const root = ref.hostView.rootNodes[0] as Element;
        expect(root.textContent).toContain('Home page');

        const link = root.querySelector('.to-user') as HTMLElement;
        link.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, button: 0 }));
        await flush();
        expect(root.textContent).toContain('User 7');
        expect(ref.instance.url).toEqual('/users/7');

        await this.ctx.get(Router).navigateByUrl('/users/8');
        await flush();
        expect(root.textContent).toContain('User 8');
        dom.window.close();
    }

    @Test('does not instantiate a guarded page before the guard allows navigation')
    async guardedPageIsNotCreatedBeforeActivation() {
        secureCreated = 0;
        let allowed = false;
        const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
        this.ctx = await Application.run(RouterShell, {
            deps: [
                HtmlTemplateModule,
                ComponentsModule,
                RouterModule.forRoot([
                    { path: 'secure', component: SecurePage, canActivate: [() => allowed] }
                ], '/secure')
            ],
            providers: [{ provide: DOCUMENT, useValue: dom.window.document }]
        });
        const ref = this.ctx.runners.getRef(RouterShell) as ComponentRef<RouterShell>;
        await ref.render();
        await flush();
        const root = ref.hostView.rootNodes[0] as Element;
        expect(secureCreated).toBe(0);
        expect(root.textContent).not.toContain('Secure page');

        allowed = true;
        expect(await this.ctx.get(Router).navigateByUrl('/secure')).toBe(true);
        await flush();
        expect(secureCreated).toBeGreaterThan(0);
        expect(root.textContent).toContain('Secure page');
        dom.window.close();
    }

    @Test('does not instantiate lazily loaded pages when the parent guard rejects')
    async lazyParentGuardBlocksOutletActivation() {
        secureCreated = 0;
        let allowed = false;
        const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
        this.ctx = await Application.run(RouterShell, {
            deps: [
                HtmlTemplateModule,
                ComponentsModule,
                RouterModule.forRoot([
                    {
                        path: '',
                        canActivate: [() => allowed],
                        loadChildren: async () => [{ path: 'secure', component: SecurePage }]
                    }
                ], '/secure')
            ],
            providers: [{ provide: DOCUMENT, useValue: dom.window.document }]
        });
        const ref = this.ctx.runners.getRef(RouterShell) as ComponentRef<RouterShell>;
        await ref.render();
        await flush();
        const root = ref.hostView.rootNodes[0] as Element;
        expect(secureCreated).toBe(0);
        expect(root.textContent).not.toContain('Secure page');

        allowed = true;
        expect(await this.ctx.get(Router).navigateByUrl('/secure')).toBe(true);
        await flush();
        expect(secureCreated).toBeGreaterThan(0);
        expect(root.textContent).toContain('Secure page');
        dom.window.close();
    }

    @Test('replaces the outlet component when the leaf route changes')
    async leafRouteChangeReplacesComponent() {
        const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
        this.ctx = await Application.run(RouterHost, {
            deps: [
                HtmlTemplateModule,
                ComponentsModule,
                RouterModule.forRoot([
                    { path: 'a', component: PageA },
                    { path: 'b', component: PageB }
                ], '/a')
            ],
            providers: [{ provide: DOCUMENT, useValue: dom.window.document }]
        });
        const ref = this.ctx.runners.getRef(RouterHost) as ComponentRef<RouterHost>;
        await ref.render();
        await flush();
        const root = ref.hostView.rootNodes[0] as Element;
        expect(root.querySelector('.page-a')).toBeTruthy();

        expect(await this.ctx.get(Router).navigateByUrl('/b')).toBe(true);
        await flush();
        expect(root.querySelector('.page-b')).toBeTruthy();
        expect(root.querySelector('.page-a')).toBeNull();
        dom.window.close();
    }

    @Test('reuses a route component when only non-identity params change')
    async reusesComponentForSecondaryParam() {
        reuseCreated = 0;
        const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
        this.ctx = await Application.run(RouterHost, {
            deps: [
                HtmlTemplateModule,
                ComponentsModule,
                RouterModule.forRoot([
                    { path: 'reuse/:projectId/:id', component: ReusePage, data: { reuseParams: ['id'] } }
                ], '/reuse/a/1')
            ],
            providers: [{ provide: DOCUMENT, useValue: dom.window.document }]
        });
        const ref = this.ctx.runners.getRef(RouterHost) as ComponentRef<RouterHost>;
        await ref.render();
        await flush();
        const initialCreated = reuseCreated;
        expect(initialCreated).toBeGreaterThan(0);
        const router = this.ctx.get(Router);
        expect(await router.navigateByUrl('/reuse/b/1')).toBe(true);
        await flush();
        expect(reuseCreated).toEqual(initialCreated);
        expect(router.params['projectId']).toEqual('b');
        expect(await router.navigateByUrl('/reuse/b/2')).toBe(true);
        await flush();
        expect(reuseCreated).toBeGreaterThan(initialCreated);
        dom.window.close();
    }

    @Test('routes unknown URLs to the wildcard NotFound component')
    async wildcardNotFound() {
        const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
        this.ctx = await Application.run(NestedHost, {
            deps: [
                HtmlTemplateModule,
                ComponentsModule,
                RouterModule.forRoot([
                    {
                        path: '',
                        component: LayoutPage,
                        children: [
                            { path: 'a', component: PageA },
                            { path: 'b', component: PageB },
                            { path: '**', component: NotFoundPage }
                        ]
                    }
                ], '/a')
            ],
            providers: [{ provide: DOCUMENT, useValue: dom.window.document }]
        });
        const ref = this.ctx.runners.getRef(NestedHost) as ComponentRef<NestedHost>;
        await ref.render();
        await flush();
        const root = ref.hostView.rootNodes[0] as Element;
        expect(root.querySelector('.page-a')).toBeTruthy();

        expect(await this.ctx.get(Router).navigateByUrl('/does/not/exist')).toBe(true);
        await flush();
        expect(root.querySelector('.layout')).toBeTruthy();
        expect(root.querySelector('.not-found')).toBeTruthy();
        expect(root.querySelector('.page-a')).toBeNull();

        expect(await this.ctx.get(Router).navigateByUrl('/a')).toBe(true);
        await flush();
        expect(root.querySelector('.page-a')).toBeTruthy();
        expect(root.querySelector('.not-found')).toBeNull();
        dom.window.close();
    }

    @Test('falls through a lazy parent to the top-level wildcard route')
    async topLevelWildcardAfterLazyRoutes() {
        const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
        this.ctx = await Application.run(NestedHost, {
            deps: [
                HtmlTemplateModule,
                ComponentsModule,
                RouterModule.forRoot([
                    {
                        path: '',
                        loadChildren: async () => [{ path: 'a', component: PageA }]
                    },
                    { path: '**', component: NotFoundPage }
                ], '/a')
            ],
            providers: [{ provide: DOCUMENT, useValue: dom.window.document }]
        });
        const ref = this.ctx.runners.getRef(NestedHost) as ComponentRef<NestedHost>;
        await ref.render();
        await flush();
        const root = ref.hostView.rootNodes[0] as Element;
        // Lazy child config is resolved by the first navigation.
        expect(await this.ctx.get(Router).navigateByUrl('/a')).toBe(true);
        await flush();
        expect(root.querySelector('.page-a')).toBeTruthy();

        expect(await this.ctx.get(Router).navigateByUrl('/missing')).toBe(true);
        await flush();
        expect(root.querySelector('.not-found')).toBeTruthy();
        expect(root.querySelector('.page-a')).toBeNull();
        dom.window.close();
    }

    @Test('renders child routes through the nested router outlet')
    async nestedOutletRendersChildRoute() {
        const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
        this.ctx = await Application.run(NestedHost, {
            deps: [
                HtmlTemplateModule,
                ComponentsModule,
                RouterModule.forRoot([
                    {
                        path: '',
                        component: LayoutPage,
                        children: [
                            { path: 'a', component: PageA },
                            { path: 'b', component: PageB }
                        ]
                    }
                ], '/a')
            ],
            providers: [{ provide: DOCUMENT, useValue: dom.window.document }]
        });
        const ref = this.ctx.runners.getRef(NestedHost) as ComponentRef<NestedHost>;
        await ref.render();
        await flush();
        const root = ref.hostView.rootNodes[0] as Element;
        console.log('NESTED-HTML', root.outerHTML.slice(0, 1200));
        expect(root.querySelector('.layout')).toBeTruthy();
        expect(root.querySelector('.page-a')).toBeTruthy();

        expect(await this.ctx.get(Router).navigateByUrl('/b')).toBe(true);
        await flush();
        expect(root.querySelector('.layout')).toBeTruthy();
        expect(root.querySelector('.page-b')).toBeTruthy();
        expect(root.querySelector('.page-a')).toBeNull();
        dom.window.close();
    }
}
