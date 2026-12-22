import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { Application } from '@tsdi/core';
import { Injectable } from '@tsdi/ioc';
import { Attribute, Component, ComponentsModule, Directive, QueryList, ViewChild, ViewChildren } from '../src';
import { ConsoleTemplateModule } from '../console/src';

@Component({
    selector: 'inject-child',
    template: `<span>{{label}}</span>`
})
class InjectChild {
    label = 'child';
}

@Directive({ selector: '[probe]' })
class ProbeDirective {
    constructor(public child: InjectChild) { }
}

@Directive({ selector: '[plain]' })
class PlainAttributeDirective {
    @Attribute() mode = '';
}

@Injectable()
class ChildService {
    value = 'service';
}

@Component({
    selector: 'service-child',
    providers: [ChildService],
    template: `<span>service</span>`
})
class ServiceChild { }

@Component({
    selector: 'inject-parent',
    imports: [InjectChild, ProbeDirective, ServiceChild, PlainAttributeDirective],
    template: `<div><inject-child probe></inject-child><service-child #serviceChild></service-child><div plain mode="abc"></div></div>`
})
class InjectParent {
    @ViewChild(ProbeDirective) probe?: ProbeDirective;
    @ViewChild(InjectChild) child?: InjectChild;
    @ViewChild('serviceChild', ChildService) service?: ChildService;
    @ViewChild(PlainAttributeDirective) plainDirective?: PlainAttributeDirective;
}

@Directive({ selector: '[multi-a]' })
class MultiADirective {
    label = 'a';
}

@Directive({ selector: '[multi-b]' })
class MultiBDirective {
    label = 'b';
}

@Component({
    selector: 'multi-directive-host',
    imports: [MultiADirective, MultiBDirective],
    template: `<div class="box" multi-a multi-b></div>`
})
class MultiDirectiveHost {
    @ViewChild(MultiADirective) first?: MultiADirective;
    @ViewChild(MultiBDirective) second?: MultiBDirective;
    @ViewChildren(MultiBDirective) seconds?: QueryList<MultiBDirective>;
}

@Suite('component object resolution')
export class ComponentResolutionTest {
    @Test('type queries resolve the matching directive on an element with several directives')
    async multiDirectiveTypeQuery() {
        const ctx = await Application.run(MultiDirectiveHost, {
            deps: [ConsoleTemplateModule, ComponentsModule]
        });
        try {
            const ref = ctx.runners.getRef(MultiDirectiveHost) as any;
            const host = ref.instance as MultiDirectiveHost;
            expect(host.first).toBeInstanceOf(MultiADirective);
            expect(host.first?.label).toEqual('a');
            expect(host.second).toBeInstanceOf(MultiBDirective);
            expect(host.second?.label).toEqual('b');
            expect(host.seconds?.toArray().includes(host.second!)).toEqual(true);
            expect(host.seconds?.first).toBe(host.second);
        } finally {
            await ctx.close();
        }
    }

    @Test('component type injection yields the instance, not ComponentRef')
    async componentInjection() {
        const ctx = await Application.run(InjectParent, {
            deps: [ConsoleTemplateModule, ComponentsModule]
        });
        try {
            const ref = ctx.runners.getRef(InjectParent) as any;
            const parent = ref.instance as InjectParent;
            expect(parent.probe).toBeDefined();
            expect(parent.child).toBeDefined();
            expect(parent.probe?.child).toBeInstanceOf(InjectChild);
            expect(parent.probe?.child).toBe(parent.child);
            expect(parent.service).toBeInstanceOf(ChildService);
            expect(parent.service?.value).toBe('service');
            expect(parent.plainDirective?.mode).toBe('abc');
        } finally {
            await ctx.close();
        }
    }
}
