import { createDecorator, AnnotationType, noPointcut, getModuleType, ActionType, token, Injector } from '@tsdi/ioc';
import { ComponentFactory, ComponentOptions, ComponentRef } from '../refs/component';
import { Attribute, AttributeMetadata } from './atteribute';
import { DIRECTIVES } from './directive';
import { ComponentDef } from '../refs/component';
import { registerPrecompiledExpressions } from '../impl/compiler-fns';
import { DirectiveType, Factoriable, factoryKey } from '../refs/directive';
import { Computed, ComputedMetadata } from './computed';
import { ViewChild, ViewChildMetadata, ViewChildren, ViewChildrenMetadata, ContentChild, ContentChildMetadata, ContentChildren, ContentChildrenMetadata } from './query';



export const COMPONENTS = token<ComponentDef[]>('COMPONENTS');

export type ComponentDecorator = (options: Partial<ComponentDef>) => ClassDecorator;


export const Component: ComponentDecorator = createDecorator<Partial<ComponentDef>>('Component', {
    actionType: ActionType.declaration | ActionType.component,
    appendProps: (metadata) => {
        metadata.static = false;
    },
    def: {
        class: (ctx) => {
            const typeRef = ctx.classRef;
            (typeRef.type as AnnotationType)[noPointcut] = true;
            typeRef.assignAnnotation(ctx.define.metadata);
            const def = typeRef.getAnnotation<ComponentDef>() as ComponentDef & Factoriable;
            registerPrecompiledExpressions(def.expressions);
            def.dirType = DirectiveType.Component;
            if (!def.selector) def.selector = typeRef.className;
            const metadata = ctx.define.metadata;
            if (metadata.providers) {
                def.providers.push(...metadata.providers);
            }
            if (metadata.imports) def.imports = getModuleType(metadata.imports);
            // def.states = typeRef.getDefines(State).map(d => d as StateMetadata);
            def.attributes = typeRef.getDefines(Attribute).map(d => d.metadata as AttributeMetadata);
            def.computeds = typeRef.getDefines(Computed).map(d => d.metadata as ComputedMetadata);
            def.viewChilds = typeRef.getDefines(ViewChild).map(d => d.metadata as ViewChildMetadata);
            def.viewChildrens = typeRef.getDefines(ViewChildren).map(d => d.metadata as ViewChildrenMetadata);
            def.contentChilds = typeRef.getDefines(ContentChild).map(d => d.metadata as ContentChildMetadata);
            def.contentChildrens = typeRef.getDefines(ContentChildren).map(d => d.metadata as ContentChildrenMetadata);

            if (dir$.test(def.selector)) {
                const selectors = def.selector.split(',');
                const dirSelector = selectors.filter(r => dir$.test(r)).join(',');
                const compSelector = selectors.filter(r => !dir$.test(r)).join(',');
                if (dirSelector) {
                    def.exportProviders.push({ provide: DIRECTIVES, useValue: { ...def, selector: dirSelector }, multi: true });
                }
                if (compSelector) {
                    def.exportProviders.push({ provide: COMPONENTS, useValue: { ...def, selector: compSelector }, multi: true });
                }
            } else {
                def.exportProviders.push({ provide: COMPONENTS, useValue: def, multi: true });
            }

            if (!def[factoryKey]) {
                def[factoryKey] = (ctx: Injector, options: ComponentOptions) => {
                    const factory = ctx.get(ComponentFactory);
                    return factory.create(typeRef.type, { ...options, injector: ctx });
                }
            }
        }
    },
    factory: (injector) => {
        return injector.get(ComponentFactory)
    }
})

const dir$ = /\[\w+\]/;
