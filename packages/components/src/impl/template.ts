import { Exception } from '@tsdi/ioc';
import { NodeFactory, TemplateRef } from '../refs/template';
import { EmbeddedViewRef } from '../refs/view';
import { ElementRef } from '../refs/element';
import { NodeInjector } from '../refs/injector';
import { DirectiveDef } from '../refs/directive';
import { ComponentDef } from '../refs/component';
import { NodeType, RNode, RText, RElement, RAttr, RComment, BINDINGS, DIRECTIVES, COMPONENTDEF, CUSTOM_ELEMENTS, LOCAL_REFS } from '../renderer/Node';
import { ReactiveScope, noReact, ReactiveEffect } from '../effect';
import { Renderer } from '../renderer/Renderer';
import { createEmbeddedViewRef } from './view';
import { ViewQueryIndex, lookupQueryIndex, runWithQueryIndex } from './query-index';
import { isReactive, reactive } from '../reactive';
import { isStructuralContainer } from './structural-container';
import { isComponentViewContent } from './component-view-content';

const CLONED_ATTRS = Symbol('__clone_attrs');

export const TEMPLATE_SCOPE_PARENT = Symbol('__template_scope_parent');

/**
 * Template ref implement.
 *
 * @export
 * @class TemplateRefImpl
 * @implements {TemplateRef<C>}
 * @template C
 */
class TemplateRefImpl<C = any> implements TemplateRef<C> {

    [noReact] = true;

    private _rootNodesFactory?: NodeFactory<C>;
    private _rootNodes?: RNode[];
    get rootNodes(): RNode[] {
        return this._rootNodes ?? [];
    }
    /**
     * Creates an instance of TemplateRefImpl.
     * @param {RNode[]} rootNodes
     * @param {ElementRef} elementRef
     * @param {InvocationContext} context
     * @memberof TemplateRefImpl
     */
    constructor(
        rootNodes: RNode[] | NodeFactory<C>,
        readonly elementRef: ElementRef,
        private options?: {
            directives?: Map<RNode, DirectiveDef<any>[]>;
            components?: Map<RNode, ComponentDef>;
            injector?: NodeInjector;
            context?: any
        }
    ) {
        if (typeof rootNodes === 'function') {
            this._rootNodesFactory = rootNodes;
        } else {
            this._rootNodes = rootNodes;
        }
    }

    /**
     * Instantiates an embedded view based on this template,
     * and attaches it to the view container.
     * @param context The data-binding context of the embedded view, as declared
     * in the `<template>` usage.
     * @param injector NodeInjector to be used within the embedded view.
     * @returns The new embedded view object.
     */
    createEmbeddedView(context?: C, injector?: NodeInjector, effect?: ReactiveEffect, options?: { queryRoot?: boolean; queryEnabled?: boolean }): EmbeddedViewRef<C> {
        injector = injector || this.options?.injector;
        if (!injector) throw new Exception('NodeInjector is required');

        const renderer = injector.get(Renderer);
        effect = effect || injector.get(ReactiveEffect);

        let resolvedContext = context;
        if (context) {
            if (this.options?.context) {
                if (typeof context === 'object' && context !== null) {
                    const parentContext = this.options.context;
                    if (parentContext && context !== parentContext) {
                        // Copy property descriptors, not values: v-for row
                        // contexts expose $count/$last as non-enumerable
                        // accessors over a shared reactive meta object. A plain
                        // Object.assign would drop them (or freeze their value).
                        resolvedContext = Object.create(Object.getPrototypeOf(context));
                        Reflect.ownKeys(context).forEach(key => {
                            const descriptor = Object.getOwnPropertyDescriptor(context, key);
                            if (descriptor) {
                                Object.defineProperty(resolvedContext, key, descriptor);
                            }
                        });
                        Object.defineProperty(resolvedContext, TEMPLATE_SCOPE_PARENT, {
                            value: parentContext,
                            configurable: true,
                            enumerable: false,
                            writable: true
                        });
                        Object.setPrototypeOf(resolvedContext, parentContext);
                    }
                } else {
                    resolvedContext = this.options.context;
                }
            }
        } else {
            resolvedContext = this.options?.context ?? {};
        }

        // 响应式处理上下文
        context = isReactive(resolvedContext) ? resolvedContext : reactive(resolvedContext, effect);

        // Every embedded view owns a dependency scope. Bindings register their
        // functions through it, so destroy() can remove exactly those functions
        // instead of leaving dead work in the effect dependency map.
        const scope = effect.createScope();

        // Query index belongs to this view. Nested views created while this
        // view's bindings run mount themselves under it through the reactive run.
        const parentIndex = options?.queryRoot ? undefined : lookupQueryIndex(this.elementRef?.nativeElement as RNode);
        const queryEnabled = !!options?.queryEnabled || !!parentIndex;
        const queryIndex = queryEnabled ? new ViewQueryIndex(parentIndex) : undefined;

        // 默认处理抽象节点
        let rootNodes: RNode[];
        if (this._rootNodesFactory) {
            rootNodes = runWithQueryIndex(queryIndex,
                () => scope.run(() => this._rootNodesFactory!(renderer, injector, context as C, effect)));
        } else {
            rootNodes = this.rootNodes.map(n => this.clone(n, renderer));
        }

        // Index this view before bindings create nested views, so nested nodes
        // are owned by their own index and never double-counted here.
        queryIndex?.rebuild(rootNodes, injector);

        if (!this._rootNodesFactory) {
            runWithQueryIndex(queryIndex, () => scope.run(
                () => rootNodes.forEach(node => this.bindings(node, context!, effect, injector))
            ));
        }
        queryIndex?.refreshTypes();
        parentIndex?.mount(queryIndex!);

        // 创建嵌入式视图
        const embeddedView = createEmbeddedViewRef(rootNodes, context!, injector, effect, scope, queryIndex);

        return embeddedView;
    }

    private bindings(node: RNode, context: C, effect: ReactiveEffect, injector: NodeInjector): void {

        const bindings = node[BINDINGS];
        if (bindings?.length) {
            bindings.forEach(binding => {
                const unbinding = binding(node, context, effect, injector);
                unbinding && injector.onDestroy(unbinding);
            });
        }

        if (node.childNodes?.length && !isStructuralContainer(node)) {
            // Snapshot before iterating: binding factories (e.g. IF-BRANCH) insert anchor
            // views into childNodes while running, which would shift indices and cause
            // the same node to be re-processed while later siblings get skipped.
            // Array.from handles both array (console renderer) and NodeList (DOM renderer) childNodes.
            //
            // ElementContainer (v-container) is a structural-directive anchor: its childNodes
            // are owned by the directive's embedded views (created & bound via createEmbeddedView).
            // Descending into them here would bind the same node a second time (e.g. a v-if branch
            // element gets its @click listener registered twice -> toggle fires twice).
            Array.from(node.childNodes as ArrayLike<RNode>).forEach(n => {
                // A component can render its own view into `node` synchronously
                // while its bindings run (AOT/precompiled templates do not await
                // compilation). Those nodes are bound with the component
                // instance by the component view, so the parent must not walk
                // into them with its own scope.
                if (!isComponentViewContent(n)) {
                    this.bindings(n, context, effect, injector)
                }
            });
        }


    }

    private clone(node: RNode, renderer: Renderer) {
        const cloned = this.cloneNode(node, renderer);
        cloned[BINDINGS] = node[BINDINGS]?.slice(0);
        cloned[DIRECTIVES] = node[DIRECTIVES]?.slice(0);
        cloned[CUSTOM_ELEMENTS] = node[CUSTOM_ELEMENTS]?.slice(0);
        cloned[COMPONENTDEF] = node[COMPONENTDEF];
        const localRefs = node[LOCAL_REFS]?.slice(0);
        if (localRefs?.length) {
            cloned[LOCAL_REFS] = localRefs;
        }
        if (node.childNodes?.length) {
            node.childNodes.forEach(n => {
                cloned.appendChild(this.clone(n, renderer));
            });
        }
        return cloned;
    }


    private cloneNode(node: RNode, renderer: Renderer): RNode {
        if (node.nodeType === NodeType.Text) {
            return renderer.createText((node as RText).textContent || '');
        } else if (node.nodeType === NodeType.Comment) {
            return renderer.createComment((node as RComment).textContent || '');
        }
        return this.cloneElementWithAttributes(node as RElement, renderer);
    }

    /**
     * 深度克隆元素及其所有属性
     */
    private cloneElementWithAttributes(element: RElement, renderer: Renderer): RElement {
        const tagName = element.tagName
        const namespace = (element as unknown as { namespaceURI?: string }).namespaceURI;
        const clonedElement = renderer.createElement(
            tagName,
            namespace && namespace !== 'http://www.w3.org/1999/xhtml' ? namespace : undefined
        );
        try {
            clonedElement.nodeType = element.nodeType;
        } catch {
            // Real DOM nodes have read-only nodeType, skip
        }

        // Template nodes are immutable after compilation and reused by every
        // embedded view, so the parsed attribute list is cached per node
        // instead of re-reading DOM attributes on every clone.
        let attributes = (element as any)[CLONED_ATTRS];
        if (!attributes) {
            attributes = renderer.getAttributes(element);
            try {
                Object.defineProperty(element, CLONED_ATTRS, {
                    value: attributes,
                    configurable: true,
                    enumerable: false
                });
            } catch {
                // Frozen/read-only nodes keep the uncached path.
            }
        }
        const localRefs: string[] = [];
        if (attributes?.length) {
            attributes.forEach((attr: RAttr) => {
                if (!attr?.name) {
                    return;
                }
                if (attr.name.startsWith('#') && attr.name.length > 1) {
                    localRefs.push(attr.name.slice(1));
                }
                renderer.setAttribute(clonedElement, attr.name, attr.value, attr.namespace);
            });
        }
        if (localRefs.length) {
            clonedElement[LOCAL_REFS] = localRefs;
        }

        return clonedElement;
    }
}

export function createTemplateRef<C = any>(
    rootNodes: RNode[] | NodeFactory<C>,
    elementRef: ElementRef,
    options?: {
        context?: any;
        injector?: NodeInjector
    }): TemplateRef<C> {
    return new TemplateRefImpl<C>(rootNodes, elementRef, options);
}
