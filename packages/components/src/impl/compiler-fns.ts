import { Exception, isString, remove } from '@tsdi/ioc';
import { CompilerOptions } from '../template/compiler';
import { DIRECTIVES, BINDINGS, NodeType, RAttr, RElement, RNode, RText, COMPONENTDEF, CUSTOM_ELEMENTS, LOCAL_REFS, TEMPLATE_FACTORY, PROJECTION_NODES } from '../renderer/Node';
import { isComponentViewContent } from './component-view-content';
import { isStructuralContainer } from './structural-container';
import { ComponentDef } from '../refs/component';
import { DirectiveDef, DirectiveType, Factoriable } from '../refs/directive';
import { NodeInjector } from '../refs/injector';
import { Renderer } from '../renderer/Renderer';
import { Bindings, NodeFactory } from '../refs/template';
import { ReactiveEffect } from '../effect';
import { getReactiveProxy, reactive } from '../reactive';
import { EventEmitter } from '../EventEmitter';
import { Subscription } from 'rxjs';
import { createTemplateRef } from './template';
import { TEMPLATE_SCOPE_PARENT } from './template';
import { registerProjectionOutlet } from './projection';
import { trackRenderTask } from './render-tasks';
import { beginDeferredRenderWork, endDeferredRenderWork } from './deferred-render';
import { BaseIfDirective, VIfDirective, VElseIfDirective, VElseDirective, setupIfChain } from '../directives/if.dir';
import { SwitchDirective, CaseDirective, DefaultDirective, registerSwitchDirective, findSwitchDirective } from '../directives/switch-case.dir';


export type Rendering<T extends RNode> = (renderer: Renderer, effect: ReactiveEffect, injector: NodeInjector, context: any) => T | null;

export interface RendererOptions {
    templateTag?: string;
    delimiter: RegExp;
    textFactory: (node: RText, options: CompilerOptions) => Rendering<RText>;
    elementFactory: (node: RElement, renderer: Renderer, options: CompilerOptions, rendererOptions: RendererOptions) => Rendering<RElement>;
    attributeFactory: (attr: RAttr) => (element: RElement, renderer: Renderer) => void;
    componentFactory: (node: RElement, renderer: Renderer, componentDef: ComponentDef, attrs: RAttr[], bindings: any[], delimiter: RegExp, options: CompilerOptions, rendererOptions: RendererOptions) => Rendering<RElement>,
    templateFactory: (node: RElement, renderer: Renderer, attrs: RAttr[], bindings: any[], options: CompilerOptions, rendererOptions: RendererOptions) => Rendering<RElement>,
    bindDirective: (element: RElement, directive: DirectiveDef, attrs: RAttr[], effect: ReactiveEffect, injector: NodeInjector, context: any, delimiter: RegExp) => void,
}

type CompiledExpression = {
    evaluate(scope: any, injector: NodeInjector): any;
};

function resolveNodeTagName(node: RElement): string {
    return ((node as any).localName || node.tagName || '') as string;
}

const XHTML_NAMESPACE = 'http://www.w3.org/1999/xhtml';

function resolveNodeNamespace(node: RElement): string | undefined {
    const namespace = (node as unknown as { namespaceURI?: string }).namespaceURI;
    return namespace && namespace !== XHTML_NAMESPACE ? namespace : undefined;
}

const outputSubscriptions = new WeakMap<object, Map<string, Subscription>>();
const outputSubscriptionCleanup = new WeakSet<object>();
const compiledExpressionCache = new Map<string, CompiledExpression>();
/** AOT-compiled template expressions keyed by their source text. */
const precompiledExpressions = new Map<string, (scope: any) => any>();
const simplePathPartsCache = new Map<string, string[] | null>();
const simplePathExpression = /^[_$a-zA-Z][_$a-zA-Z0-9]*(?:\.[_$a-zA-Z][_$a-zA-Z0-9]*)*$/;
// Root-level structural directives have no parent to insert their v-container
// into; remember the replacement so the root node list can be rewritten.
const rootStructuralContainers = new WeakMap<RNode, RNode>();

export function resolveRootStructuralContainer(node: RNode): RNode {
    let current = node;
    let replacement = rootStructuralContainers.get(current);
    while (replacement) {
        current = replacement;
        replacement = rootStructuralContainers.get(current);
    }
    return current;
}

function extractLocalRefs(attrs: RAttr[]): string[] {
    return (attrs || [])
        .map(attr => attr?.name || '')
        .filter(name => name.startsWith('#'))
        .map(name => name.slice(1))
        .filter(Boolean);
}

function assignLocalRefs(node: RNode, attrs: RAttr[], injector?: NodeInjector): void {
    const localRefs = extractLocalRefs(attrs);
    if (!localRefs.length) {
        return;
    }
    node[LOCAL_REFS] = localRefs;
    injector?.registerLocalRefs(node, localRefs);
}

function replaceOutputSubscription(target: object, key: string, emitter: EventEmitter<any>, handler: any, injector: NodeInjector): void {
    let subscriptions = outputSubscriptions.get(target);
    if (!subscriptions) {
        subscriptions = new Map<string, Subscription>();
        outputSubscriptions.set(target, subscriptions);
    }
    subscriptions.get(key)?.unsubscribe();
    subscriptions.set(key, emitter.subscribe(handler));

    if (outputSubscriptionCleanup.has(target)) {
        return;
    }
    outputSubscriptionCleanup.add(target);
    injector.onDestroy(() => {
        const current = outputSubscriptions.get(target);
        current?.forEach(subscription => subscription.unsubscribe());
        current?.clear();
        outputSubscriptions.delete(target);
        outputSubscriptionCleanup.delete(target);
    });
}

/**
 * 将模板节点编译为 factory function
 * @param nodes 模板节点
 * @param options 编译选项
 * @param compileNodeToFactory 节点编译函数
 * @returns factory function
 */
export function compileToFactory<C>(
    nodes: RNode[],
    renderer: Renderer,
    options: CompilerOptions,
    rendererOptions: RendererOptions
): NodeFactory<C> {
    // 编译节点为创建函数
    const compiledNodes = nodes.map(node =>
        compileNodeToFactory(node, renderer, options, rendererOptions)
    );

    // 返回工厂函数
    return (renderer: Renderer, injector: NodeInjector, context: C, effect: ReactiveEffect) => {
        // 执行编译好的节点创建函数
        const rootNodes: RNode[] = [];
        compiledNodes.forEach(createNode => {
            const node = createNode(renderer, effect, injector, context);
            if (node) {
                rootNodes.push(node);
            }
        });

        return rootNodes;
    };
}

/**
 * 编译文本节点为工厂函数
 * @param node 文本节点
 * @returns 文本节点工厂函数
 */
export function compileTextToFactory(node: RText): Rendering<RText> {
    const text = node.textContent || '';
    const bindings = node[BINDINGS] || [];

    // 如果没有绑定，直接返回静态文本节点创建函数
    if (!bindings.length) {
        return (renderer: Renderer) => {
            return renderer.createText(text);
        };
    }

    // 有绑定的文本节点，返回包含绑定逻辑的工厂函数
    return (renderer: Renderer, effect: ReactiveEffect, injector: NodeInjector, context: any) => {
        const textNode = renderer.createText(text);

        // 应用绑定
        bindings.forEach(binding => {
            const unbinding = binding(textNode, context, effect, injector);
            unbinding && injector.onDestroy(unbinding);
        });

        return textNode;
    };
}

/**
 * 编译元素节点为工厂函数
 * @param node 元素节点
 * @param options 编译选项
 * @param compileNodeToFactory 节点编译函数
 * @param compileAttributeToFactory 属性编译函数
 * @param compileComponentToFactory 组件编译函数
 * @param compileTemplateToFactory 模板编译函数
 * @param applyDirectiveToElement 指令应用函数
 * @param templateTag 模板标签
 * @returns 元素节点工厂函数
 */
export function compileElementToFactory(
    node: RElement,
    renderer: Renderer,
    options: CompilerOptions,
    rendererOptions: RendererOptions
): Rendering<RElement> {
    const tagName = resolveNodeTagName(node);
    const namespace = resolveNodeNamespace(node);
    const attrs = renderer.getAttributes(node);
    const bindings = node[BINDINGS] || [];
    const directives = node[DIRECTIVES] || [];

    // 检查是否是组件
    const componentDef = node[COMPONENTDEF];
    if (componentDef) {
        return rendererOptions.componentFactory(node, renderer, componentDef, attrs, bindings, rendererOptions.delimiter, options, rendererOptions);
    }

    // 检查是否是模板标签
    if (tagName === (rendererOptions.templateTag || '')) {
        return  rendererOptions.templateFactory(node, renderer, attrs, bindings, options, rendererOptions);
    }

    // Projection outlet: <v-content> / <ng-content> renders projected nodes.
    const lowerTag = String(tagName || '').toLowerCase();
    if (lowerTag === 'v-content' || lowerTag === 'ng-content') {
        return (renderer: Renderer, effect: ReactiveEffect, injector: NodeInjector) => {
            const outlet = renderer.createElement('v-content');
            if (typeof (renderer as any).setStyle === 'function') {
                try {
                    (renderer as any).setStyle(outlet, 'display', 'contents');
                } catch {
                    // Renderers without style support can keep the wrapper.
                }
            }
            const payload: any = injector.getPayload?.();
            const host: any = payload?.nativeElement ?? payload;
            registerProjectionOutlet(host, outlet, attrs, renderer);
            return outlet;
        };
    }

    // 检查是否有结构指令（v-for, v-if等）
    const hasStructuralDirective = directives.some(d => 
        d.dirType === DirectiveType.Iterable || d.dirType === DirectiveType.Conditional
    );

    // 编译子节点（如果没有结构指令）
    const childFactories: Array<(renderer: Renderer, effect: ReactiveEffect, injector: NodeInjector, context: any) => RNode | null> = [];
    if (node.childNodes && !hasStructuralDirective) {
        for (const child of node.childNodes) {
            const childFactory = compileNodeToFactory(child, renderer, options, rendererOptions);
            childFactories.push(childFactory);
        }
    }

    // 编译属性
    const compiledAttrs = attrs.map(attr => rendererOptions.attributeFactory(attr));

    // 返回元素工厂函数
    return (renderer: Renderer, effect: ReactiveEffect, injector: NodeInjector, context: any) => {
        // 创建元素
        const element = renderer.createElement(tagName, namespace);
        assignLocalRefs(element, attrs, injector);
        // Copy nodeType from original node to preserve ElementContainer flag (only for virtual DOM)
        try {
            element.nodeType = node.nodeType;
        } catch {
            // Real DOM nodes have read-only nodeType, skip
        }

        // 应用属性
        compiledAttrs.forEach(applyAttr => {
            applyAttr(element, renderer);
        });

        // 创建并添加子节点
        childFactories.forEach(createChild => {
            const child = createChild(renderer, effect, injector, context);
            if (child) {
                renderer.appendChild(element, child);
            }
        });

        // 应用指令（在子节点添加后）
        directives.forEach(dirDef => {
            rendererOptions.bindDirective(element, dirDef, attrs, effect, injector, context, rendererOptions.delimiter);
        });

        // 延迟绑定执行到微任务，确保元素已被添加到父节点
        // 这样 target.parentNode 在绑定执行时会被正确设置
        if (bindings.length > 0) {
            const deferredBindings = [...bindings];
            beginDeferredRenderWork();
            Promise.resolve().then(() => {
                try {
                    deferredBindings.forEach(binding => {
                        const unbinding = binding(element, context, effect, injector);
                        unbinding && injector.onDestroy(unbinding);
                    });
                } finally {
                    endDeferredRenderWork();
                }
            });
        }

        return element;
    };
}


/**
 * 编译单个节点为工厂函数
 * @param node 节点
 * @param options 编译选项
 * @param compileTextToFactory 文本节点编译函数
 * @param compileElementToFactory 元素节点编译函数
 * @returns 节点工厂函数
 */
function compileNodeToFactory(
    node: RNode,
    renderer: Renderer,
    options: CompilerOptions,
    rendererOptions: RendererOptions
): Rendering<RNode> {
    if (node.nodeType === NodeType.Text || node.nodeType === NodeType.Comment) {
        return rendererOptions.textFactory(node as RText, options);
    } else {
        return rendererOptions.elementFactory(node as RElement, renderer, options, rendererOptions);
    }
}

/**
 * 编译属性为应用函数
 * @param attr 属性
 * @returns 属性应用函数
 */
export function compileAttributeToFactory(attr: RAttr): (element: RElement, renderer: Renderer) => void {
    const { name, value, namespace } = attr;

    // 静态属性直接返回设置函数
    return (element: RElement, renderer: Renderer) => {
        renderer.setAttribute(element, name, value, namespace);
    };
}

/**
 * 编译组件为工厂函数
 * @param node 元素节点
 * @param componentDef 组件定义
 * @param attrs 属性列表
 * @param bindings 绑定列表
 * @returns 组件工厂函数
 */
export function compileComponentToFactory(
    node: RElement,
    renderer: Renderer,
    componentDef: ComponentDef,
    attrs: RAttr[],
    bindings: any[],
    delimiter: RegExp,
    options: CompilerOptions,
    rendererOptions: RendererOptions
): Rendering<RElement> {
    const compiledAttrs = attrs
        .filter(({ name, value }) =>
            !name.startsWith('@')
            && !name.startsWith(':')
            && !name.startsWith('[')
            && !name.startsWith('v-')
            && !hasDelimiter(value, delimiter))
        .map(attr => compileAttributeToFactory(attr));
    const tagName = resolveNodeTagName(node);
    const namespace = resolveNodeNamespace(node);
    const directives = node[DIRECTIVES] || [];
    const hostBindingCount = attrs.filter(({ name, value }) =>
        name.startsWith('@')
        || name.startsWith(':')
        || name === 'v-model'
        || hasDelimiter(value, delimiter)
    ).length;

    // 编译组件元素内部投影内容（<component> ...content... </component>）。
    const contentFactories: Array<(renderer: Renderer, effect: ReactiveEffect, injector: NodeInjector, context: any) => RNode | null> = [];
    if (node.childNodes?.length) {
        for (const child of node.childNodes) {
            const childFactory = compileNodeToFactory(child, renderer, options, rendererOptions);
            if (childFactory) {
                contentFactories.push(childFactory);
            }
        }
    }

    return (renderer: Renderer, effect: ReactiveEffect, injector: NodeInjector, context: any) => {
        // 创建元素
        const element = renderer.createElement(tagName, namespace);
        assignLocalRefs(element, attrs, injector);
        try {
            element.nodeType = node.nodeType;
        } catch {
            // Real DOM nodes have read-only nodeType, skip
        }

        // 应用属性
        compiledAttrs.forEach(applyAttr => {
            applyAttr(element, renderer);
        });

        // 创建组件实例
        const elementRef = injector.getElementRef(element);
        const componentRef = (componentDef as Factoriable).ƿfac?.(injector, { elementRef });

        if (!componentRef) return element;

        // 处理静态属性
        attrs.forEach(({ name, value }) => {
            if (!name.startsWith('@') && !name.startsWith(':') && !name.startsWith('[') && !name.startsWith('v-')) {
                const inputDef = findComponentAttributeDef(componentRef.def?.attributes || [], name);
                if (inputDef) {
                    componentRef.instance[inputDef.propertyKey] = value;
                }
            }
        });

        // 附加组件到环境
        injector.attachComponent(componentRef);

        // 创建投影内容节点，通过 PROJECTION_NODES 暴露给组件读取。
        if (contentFactories.length) {
            const contentNodes: RNode[] = [];
            contentFactories.forEach(createChild => {
                const child = createChild(renderer, effect, injector, context);
                if (child) {
                    contentNodes.push(child);
                }
            });
            if (contentNodes.length) {
                (element as any)[PROJECTION_NODES] = contentNodes;
            }
        }

        attrs.forEach(({ name, value }) => {
            processComponentAttribute(componentRef, name, value, context, effect, injector, delimiter);
        });

        directives.forEach(dirDef => {
            applyDirectiveToElementWithSelectors(element, dirDef, attrs, effect, injector, context, delimiter);
        });

        // 渲染组件
        trackRenderTask(injector, componentRef.render());

        if (hostBindingCount > 0) {
            const hostBindings = bindings.slice(0, hostBindingCount);
            Promise.resolve().then(() => {
                hostBindings.forEach(binding => {
                    const unbinding = binding(element, context, effect, injector);
                    unbinding && injector.onDestroy(unbinding);
                });
            });
        }

        return element;
    };
}

/**
 * 编译模板为工厂函数
 * @param node 模板节点
 * @param attrs 属性列表
 * @param bindings 绑定列表
 * @param options 编译选项
 * @param compileNodeToFactory 节点编译函数
 * @returns 模板工厂函数
 */
export function compileTemplateToFactory(
    node: RElement,
    renderer: Renderer,
    attrs: RAttr[],
    bindings: any[],
    options: CompilerOptions,
    rendererOptions: RendererOptions
): (renderer: Renderer, effect: ReactiveEffect, injector: NodeInjector, context: any) => RElement | null {
    const compiledAttrs = attrs.map(attr => compileAttributeToFactory(attr));
    const tagName = resolveNodeTagName(node);
    const namespace = resolveNodeNamespace(node);
    const childNodes = node.childNodes || [];
    const childFactories: Array<(renderer: Renderer, effect: ReactiveEffect, injector: NodeInjector, context: any) => RNode | null> = [];

    // 编译子节点
    for (const child of childNodes) {
        const childFactory = compileNodeToFactory(child, renderer, options, rendererOptions);
        childFactories.push(childFactory);
    }

    return (renderer: Renderer, effect: ReactiveEffect, injector: NodeInjector, context: any) => {
        // 创建元素
        const element = renderer.createElement(tagName, namespace);
        assignLocalRefs(element, attrs, injector);
        try {
            element.nodeType = NodeType.Template;
        } catch {
            // Real DOM nodes have read-only nodeType, skip
        }

        // 应用属性
        compiledAttrs.forEach(applyAttr => {
            applyAttr(element, renderer);
        });

        // 将模板子树保存为 factory，避免在宿主视图中提前实例化
        element[TEMPLATE_FACTORY] = (renderer: Renderer, injector: NodeInjector, factoryContext: any, factoryEffect: ReactiveEffect) => {
            const createdNodes: RNode[] = [];
            childFactories.forEach(createChild => {
                const child = createChild(renderer, factoryEffect, injector, factoryContext);
                if (child) {
                    createdNodes.push(child);
                }
            });
            return createdNodes;
        };

        const elementRef = injector.getElementRef(element);
        injector.attachTemplate(createTemplateRef(element[TEMPLATE_FACTORY], elementRef, {
            injector,
            context
        }));

        // 应用绑定
        bindings.forEach(binding => {
            const unbinding = binding(element, null, effect, injector);
            unbinding && injector.onDestroy(unbinding);
        });

        return element;
    };
}

/**
 * 应用指令到元素
 * @param element 元素
 * @param directive 指令定义
 * @param attrs 属性列表
 * @param effect 响应式效果
 * @param injector 环境上下文
 * @param context 上下文
 * @param processDirectiveAttributes 指令属性处理函数
 */
export function applyDirectiveToElement(
    element: RElement,
    directive: DirectiveDef,
    attrs: RAttr[],
    effect: ReactiveEffect,
    injector: NodeInjector,
    context: any,
    delimiter: RegExp
): void {
    const elementRef = injector.getElementRef(element);
    const directiveRef = (directive as Factoriable).ƿfac?.(injector, { elementRef, context });
    if (!directiveRef) return;

    // 附加指令到环境
    injector.attachDirective(directiveRef);

    const instance = directiveRef.instance;

    // 注册 SwitchDirective 到 switchChains
    if (instance instanceof SwitchDirective) {
        registerSwitchDirective(instance, element);
    }

    // 处理指令属性
    processDirectiveAttributes(directiveRef, directive, [], attrs, context, effect, injector, delimiter);

    // 初始化指令
    if (instance.onInit) {
        instance.onInit();
    }
}

function applyDirectiveToElementWithSelectors(
    element: RElement,
    directive: DirectiveDef,
    attrs: RAttr[],
    effect: ReactiveEffect,
    injector: NodeInjector,
    context: any,
    delimiter: RegExp
): void {
    const elementRef = injector.getElementRef(element);
    const directiveRef = (directive as Factoriable).ƿfac?.(injector, { elementRef, context });

    if (!directiveRef) return;

    injector.attachDirective(directiveRef);

    const instance = directiveRef.instance;

    if (instance instanceof SwitchDirective) {
        registerSwitchDirective(instance, element);
    }

    processDirectiveAttributes(
        directiveRef,
        directive,
        directive.selector.split(',').map(sel => sel.replace(/^\[|\]$/g, '').trim()).filter(Boolean),
        attrs,
        context,
        effect,
        injector,
        delimiter
    );

    if (instance.onInit) {
        instance.onInit();
    }
}


/**
 * 遍历节点创建绑定工厂
 * @param nodes 节点列表
 * @param renderer 渲染器
 * @param delimiter 分隔符正则表达式
 */
export function walkNodesForBindings<C>(
    nodes: RNode[],
    renderer: Renderer,
    delimiter: RegExp
): void {
    for (const node of nodes) {
        node[BINDINGS] = [];
        if (node.nodeType === NodeType.Text || node.nodeType === NodeType.Comment) {
            // 创建文本节点的绑定工厂
            bindingText(node as RText, (node as RText).textContent, renderer, delimiter);
        } else {
            // 创建元素节点的绑定工厂
            bindingElement(node as RElement, renderer, delimiter);
        }
    }
}


/**
 * 生成节点绑定
 * @param nodes 节点列表
 * @param directives 指令定义列表
 * @param components 组件定义列表
 * @param renderer 渲染器
 * @param delimiter 分隔符正则表达式
 * @param walkNodesForBindings 节点遍历函数
 */
export function bindNodesWithDefinitions<C>(
    nodes: RNode[],
    directives: DirectiveDef[],
    components: ComponentDef[],
    renderer: Renderer,
    delimiter: RegExp,
    nodesForBindings: ((nodes: RNode[], renderer: Renderer, delimiter: RegExp) => void) = walkNodesForBindings<C>,
    customElements: DirectiveDef[] = []
): void {
    const rootNodes = nodes;
    const seenComponents = new Map<string, ComponentDef>();

    // 收集组件和指令
    components.forEach(cdef => {
        const selector = cdef.selector;
        if (!selector) {
            return;
        }
        const seen = seenComponents.get(selector);
        if (seen) {
            if (seen.type === cdef.type) {
                return;
            }
            throw new Exception(`has dup component selector: ${selector}`);
        }
        seenComponents.set(selector, cdef);
        const nodes = renderer.querySelectorAll(rootNodes, cdef.selector);
        nodes?.forEach(n => {
            if (n[COMPONENTDEF]) {
                if (n[COMPONENTDEF]?.type === cdef.type) {
                    return;
                }
                throw new Exception(`has dup component selector: ${cdef.selector}`);
            }
            n[COMPONENTDEF] = cdef;
        });
    });

    directives.forEach(r => {
        const nodes = findDirectiveNodes(rootNodes, r, renderer);
        nodes?.forEach(n => {
            if (n[COMPONENTDEF]?.type === r.type) {
                return;
            }
            const dirs = n[DIRECTIVES];
            if (dirs) {
                dirs.push(r);
            } else {
                n[DIRECTIVES] = [r];
            }
        });
    });

    // 收集自定义元素指令
    customElements.forEach(cdef => {
        const nodes = renderer.querySelectorAll(rootNodes, cdef.selector);
        nodes?.forEach(n => {
            if (n[COMPONENTDEF]?.type === cdef.type) {
                return;
            }
            const custs = n[CUSTOM_ELEMENTS];
            if (custs) {
                custs.push(cdef);
            } else {
                n[CUSTOM_ELEMENTS] = [cdef];
            }
        });
    });

    // 为每个节点创建绑定工厂
    nodesForBindings(nodes, renderer, delimiter);
}

export function generateNodeBindings<C>(
    nodes: RNode[],
    directives: DirectiveDef[],
    components: ComponentDef[],
    renderer: Renderer,
    delimiter: RegExp,
    nodesForBindings: ((nodes: RNode[], renderer: Renderer, delimiter: RegExp) => void) = walkNodesForBindings<C>,
    customElements: DirectiveDef[] = []
): void {
    bindNodesWithDefinitions(nodes, directives, components, renderer, delimiter, nodesForBindings, customElements);

    // Root-level v-if/v-for replace themselves with a container anchor.
    for (let i = 0; i < nodes.length; i++) {
        nodes[i] = resolveRootStructuralContainer(nodes[i]);
    }
}

function findDirectiveNodes(rootNodes: RNode[], directive: DirectiveDef, renderer: Renderer): RNode[] | null {
    const found = new Set(renderer.querySelectorAll(rootNodes, directive.selector) || []);
    const selectorNames = directive.selector
        .split(',')
        .map(selector => selector.trim())
        .filter(selector => selector.startsWith('[') && selector.endsWith(']'))
        .map(selector => selector.slice(1, -1));
    if (!selectorNames.length) return found.size ? [...found] : null;

    const visit = (node: RNode): void => {
        if (node.nodeType === NodeType.Element || node.nodeType === NodeType.Template) {
            const attrs = renderer.getAttributes(node);
            if (attrs.some(attr => matchesSelectorName(attr.name, selectorNames))) found.add(node);
        }
        node.childNodes?.forEach(visit);
    };
    rootNodes.forEach(visit);
    return found.size ? [...found] : null;
}


/**
 * 添加绑定到节点
 * @param node 节点
 * @param factory 绑定工厂函数
 */
export function binding(node: RNode, factory: Bindings) {
    node[BINDINGS]?.push(factory);
}

/**
 * 匹配分隔符表达式
 * @param expr 表达式字符串
 * @param delimiter 分隔符正则表达式
 * @returns 匹配结果数组
 */
export function matchDelimiter(expr: string, delimiter: RegExp): RegExpExecArray[] | null {
    const matches = expr.matchAll(createStableDelimiter(delimiter));
    if (!matches) return null;
    return Array.from(matches);
}

export function hasDelimiter(expr: string, delimiter: RegExp): boolean {
    if (!expr) {
        return false;
    }
    const tester = createStableDelimiter(delimiter);
    tester.lastIndex = 0;
    return tester.test(expr);
}

const stableDelimiterCache = new WeakMap<RegExp, RegExp>();

function createStableDelimiter(delimiter: RegExp): RegExp {
    let stable = stableDelimiterCache.get(delimiter);
    if (!stable) {
        const flags = delimiter.flags.includes('g')
            ? delimiter.flags
            : `${delimiter.flags}g`;
        stable = new RegExp(delimiter.source, flags);
        stableDelimiterCache.set(delimiter, stable);
    }
    stable.lastIndex = 0;
    return stable;
}

/**
 * 创建文本节点的绑定工厂
 * @param node 文本节点
 * @param expr 表达式
 * @param renderer 渲染器
 * @param delimiter 分隔符正则表达式
 */
export function bindingText(node: RText, expr: string | null, renderer: Renderer, delimiter: RegExp): void {
    if (!expr) {
        return;
    }

    const matches = matchDelimiter(expr, delimiter);
    if (!matches?.length) return;

    binding(node, (target: RNode, context: any, effect, injector: NodeInjector) => {
        if (injector.destroyed) return;
        const textNode = target as RText;
        evaluateDelimiterExpression(expr, context, effect, matches, (updatedText) => {
            textNode.textContent = updatedText;
        }, injector, delimiter);

        return () => {
            textNode.textContent = expr;
        }
    });

    const attrs = renderer.getAttributes(node);
    if (attrs?.length) {
        bindingAtrrbutes(node, attrs, renderer, delimiter);
    }
}

/**
 * 创建模板节点的绑定工厂
 * @param element 元素节点
 * @param renderer 渲染器
 * @param delimiter 分隔符正则表达式
 */
export function bindingTemplate(element: RElement, renderer: Renderer, delimiter: RegExp): void {
    const childNodes = element.childNodes;
    element.childNodes = [];
    binding(element, (target: RNode, context: any, effect: ReactiveEffect<any>, injector: NodeInjector) => {
        if (injector.destroyed) return;
        const el = target as RElement;
        const elementRef = injector.getElementRef(el);
        const templateFactory = (el as any)[TEMPLATE_FACTORY] as NodeFactory<any> | undefined;
        let ctx: any;

        if (el.hasAttribute(':templateOutletContext')) {
            ctx = reactive({}, effect);
            const expr = el.getAttribute(':templateOutletContext')!;
            effect.run(() => {
                const value = evaluateExpression(expr, context, injector, delimiter);
                Object.assign(ctx, value);
            })
        } else {
            const attrs = renderer.getAttributes(el);
            const vals = attrs.filter(r => r.name.startsWith(':')).map(r => [r.name.slice(1), r.value]);

            if (vals.length) {
                ctx = reactive({}, effect);
                effect.run(() => {
                    vals.forEach(([name, expr]) => {
                        const value = evaluateExpression(expr, context, injector, delimiter);
                        ctx[name] = value;
                    });
                })
            } else {
                ctx = undefined;
            }
        }

        const templateRef = createTemplateRef(templateFactory || childNodes, elementRef, { injector, context: ctx })

        if (templateRef) {
            injector.attachTemplate(templateRef);
        }
    });
}

/**
 * 创建元素节点的绑定工厂
 * @param element 元素节点
 * @param renderer 渲染器
 * @param delimiter 分隔符正则表达式
 */
export function bindingElement<C>(
    element: RElement,
    renderer: Renderer,
    delimiter: RegExp
): void {
    const attrs = renderer.getAttributes(element);
    const dirs = element[DIRECTIVES];

    // 结构指令宿主本身的事件/属性绑定也需要保留在模板节点上，
    // 否则像 <button v-for ... @click="..."> 这类场景在嵌入视图里不会生效。
    bindingAtrrbutes(element, attrs, renderer, delimiter);

    if (element.childNodes.length > 0) {
        walkNodesForBindings(element.childNodes, renderer, delimiter);
    }

    // 处理组件和指令
    const componentDef = element[COMPONENTDEF];
    if (componentDef) {
        bindingComponentFactory(element, componentDef, attrs, renderer, delimiter);
    }

    if (dirs && dirs.length) {
        // Sort directives by priority (higher priority first)
        dirs.sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));
        element[DIRECTIVES] = dirs;
        dirs.forEach(dirDef => {
            bindingDirectiveFactory(element, dirDef, attrs, renderer, delimiter);
        });
    }

    if (element.nodeType === NodeType.Template) {
        bindingTemplate(element, renderer, delimiter)
    }
}

/**
 * 创建属性绑定工厂
 * @param element 元素节点
 * @param attrs 属性列表
 * @param renderer 渲染器
 * @param delimiter 分隔符正则表达式
 */
export function bindingAtrrbutes(element: RNode, attrs: RAttr[], renderer: Renderer, delimiter: RegExp) {
    // 创建属性绑定工厂
    attrs.forEach(({ name, value }) => {
        if (name.startsWith('@')) {
            // 事件绑定工厂
            bindingEvent(element, name, value, renderer, delimiter);
        } else if (name.startsWith(':') || (name.startsWith('[') && name.endsWith(']'))) {
            // 属性绑定工厂
            bindingProperty(element, name, value, renderer, delimiter);
        } else if (name === 'v-model') {
            createModelBindingFactory(element, value, renderer, delimiter);
        } else if (hasDelimiter(value, delimiter)) {
            // 插值表达式绑定工厂
            bindingInterpolationFactory(element, name, value, renderer, delimiter);
        }
    });
}

/**
 * 创建事件绑定工厂
 * @param element 元素节点
 * @param attrName 属性名
 * @param expr 表达式
 * @param renderer 渲染器
 * @param delimiter 分隔符正则表达式
 */
export function bindingEvent(element: RNode, attrName: string, expr: string, renderer: Renderer, delimiter: RegExp): void {
    const eventName = attrName.substring(1);

    binding(element, (target, context, effect, injector) => {
        if (injector.destroyed) return;
        const el = target as RElement;
        const handler = parseEventExpression(expr, context, effect, injector, delimiter);
        el.addEventListener(eventName, handler);

        return () => {
            el.removeEventListener?.(eventName, handler);
        }
    });
}

/**
 * 创建属性绑定工厂
 * @param element 元素节点
 * @param attrName 属性名
 * @param expr 表达式
 * @param renderer 渲染器
 * @param delimiter 分隔符正则表达式
 */
export function bindingProperty(element: RNode, attrName: string, expr: string, renderer: Renderer, delimiter: RegExp): void {
    const rawName = attrName.startsWith('[') ? attrName.slice(1, -1) : attrName.substring(1);
    // `[attr.x]` / `:attr.x` bind a real markup attribute (titles, aria state,
    // data hooks); the unprefixed form keeps writing element properties.
    const attributeBinding = rawName.startsWith('attr.');
    const propName = attributeBinding ? rawName.substring('attr.'.length) : rawName;
    binding(element, (target: RNode, context: any, effect: ReactiveEffect<any>, injector: NodeInjector) => {
        if (injector.destroyed) return;
        const el = target as RElement;
        // `style`/`class` are owned by their dedicated directives. Native DOM
        // elements do not expose the console renderer's `setProperty`, so fall
        // back to the active Renderer for properties such as `value`,
        // `checked`, `selected` and `disabled`.
        if (!attributeBinding && (propName === 'style' || propName === 'class')) {
            return;
        }
        effect.run(() => {
            const attValue = evaluateExpression(expr, context, injector, delimiter);
            if (attributeBinding) {
                if (attValue === null || attValue === undefined) {
                    renderer.removeAttribute(el, propName);
                } else {
                    renderer.setAttribute(el, propName, String(attValue));
                }
                return;
            }
            if (typeof el.setProperty === 'function') {
                el.setProperty(propName, attValue);
            } else {
                renderer.setProperty(el, propName, attValue);
            }
        });
        return () => renderer.removeAttribute(el, propName);
    });
}

/**
 * 创建插值表达式绑定工厂
 * @param element 元素节点
 * @param attrName 属性名
 * @param expr 表达式
 * @param renderer 渲染器
 * @param delimiter 分隔符正则表达式
 */
export function bindingInterpolationFactory(element: RNode, attrName: string, expr: string, renderer: Renderer, delimiter: RegExp): void {
    if (!expr) {
        return;
    }

    const matches = matchDelimiter(expr, delimiter);
    if (!matches?.length) return;

    binding(element, (target: RNode, context: any, effect: ReactiveEffect<any>, injector: NodeInjector) => {
        if (injector.destroyed) return;
        const el = target as RElement;
        const writeValue = (name: string, value: string) => {
            // `value` 插值绑定（如 `value="{{input}}"`）须写入控件的实时属性：
            // 真实 DOM 的 textarea/input 一旦被用户输入，setAttribute('value', ...)
            // 只改默认值、不改实时值，导致 submit 后清空/恢复草稿不生效；TUI 的
            // ConsoleElement 没有 `value` 属性，仍走 setAttribute 落 attributes map
            // （renderToLines 以 getAttribute('value') 读取）。
            const elAny = el as unknown as { value?: unknown };
            if (name === 'value' && 'value' in elAny && typeof elAny.value === 'string') {
                (el as unknown as { value: string }).value = value;
                return;
            }
            el.setAttribute(name, value);
        };
        evaluateDelimiterExpression(expr, context, effect, matches, (updatedText) => {
            writeValue(attrName, updatedText);
        }, injector, delimiter);

        return () => writeValue(attrName, expr); // 恢复原始值
    });
}

/**
 * 创建双向绑定工厂
 * @param element 元素节点
 * @param prop 属性名
 * @param renderer 渲染器
 * @param delimiter 分隔符正则表达式
 */
export function createModelBindingFactory(element: RNode, prop: string, renderer: Renderer, delimiter: RegExp): void {
    binding(element, (target: RNode, context: any, effect: ReactiveEffect<any>, injector: NodeInjector) => {
        const el = target as RElement;
        const inputHandler = () => {
            context[prop] = el.getAttribute('value');
        };
        el.addEventListener('input', inputHandler);
        effect.run(() => {
            el.setAttribute('value', context[prop]);
        });

        return () => {
            const el = target as RElement;
            el.removeAttribute('value');
            el.removeEventListener?.('input', inputHandler);
        }
    });
}

/** Bind a projected subtree in the declaring view's context. */
function bindProjectedTree(node: RNode, context: any, effect: ReactiveEffect<any>, injector: NodeInjector): void {
    const bindings = node[BINDINGS];
    if (bindings?.length) {
        bindings.forEach(bindingFn => {
            const unbinding = bindingFn(node, context, effect, injector);
            unbinding && injector.onDestroy(unbinding);
        });
    }
    if (node.childNodes?.length && !isStructuralContainer(node)) {
        Array.from(node.childNodes as ArrayLike<RNode>)
            .filter(child => !isComponentViewContent(child))
            .forEach(child => bindProjectedTree(child, context, effect, injector));
    }
}

/**
 * 创建组件绑定工厂
 * @param element 元素节点
 * @param componentDef 组件定义
 * @param attrs 属性列表
 * @param renderer 渲染器
 * @param delimiter 分隔符正则表达式
 */
export function bindingComponentFactory(element: RElement, componentDef: ComponentDef, attrs: RAttr[], renderer: Renderer, delimiter: RegExp): void {
    binding(element, (target: RNode, context: any, effect: ReactiveEffect<any>, injector: NodeInjector) => {
        if (injector.destroyed) return;
        const el = target as RElement;
        const elementRef = injector.getElementRef(el);
        // Embedded-view clones keep their projected children as real DOM
        // children. Bind them in the parent context, detach them from the host
        // and expose them through PROJECTION_NODES so the component's
        // <v-content> outlets can place them. Without this the children render
        // inline and every outlet stays empty (v-for rows).
        if (!(el as any)[PROJECTION_NODES] && el.childNodes?.length) {
            // Bind clones in the declaring view first (structural directives may
            // replace their template with v-containers), then hand every node
            // currently owned by the host to the component's projection outlets.
            Array.from(el.childNodes as ArrayLike<RNode>).forEach(node => bindProjectedTree(node, context, effect, injector));
            const projected = Array.from(el.childNodes as ArrayLike<RNode>);
            projected.forEach(node => {
                try {
                    renderer.removeChild(el, node);
                } catch {
                    // Already detached by a structural directive binding.
                }
            });
            (el as any)[PROJECTION_NODES] = projected;
        }
        const componentRef = (componentDef as Factoriable).ƿfac?.(injector, { elementRef });

        if (componentRef) {
            injector.attachComponent(componentRef);

            // 处理组件属性绑定
            attrs.forEach(({ name, value }) => {
                processComponentAttribute(componentRef, name, value, context, effect, injector, delimiter);
            });

            trackRenderTask(injector, componentRef.render());
        }
    });
}

/**
 * 创建指令绑定工厂
 * @param element 元素节点
 * @param directiveDef 指令定义
 * @param attrs 属性列表
 * @param renderer 渲染器
 * @param delimiter 分隔符正则表达式
 */
export function bindingDirectiveFactory(element: RElement, directiveDef: DirectiveDef, attrs: RAttr[], renderer: Renderer, delimiter: RegExp, templateNodes?: RNode[]): void {
    const selectors = directiveDef.selector.split(',').map(sel => sel.replace(/^\[|\]$/g, ''));

    switch (directiveDef.dirType) {
        case DirectiveType.Conditional:
            // 处理条件指令组（v-if, v-else-if, v-else, *if, *else-if, *else, v-show, *show, v-case, *case）
            // v-switch and v-case are structural directives that create containers
            if (directiveDef.selector.includes('v-switch') || directiveDef.selector.includes('*switch')) {
                // v-switch is not a structural directive - it just provides the switch value
                bindingDirective(element, directiveDef, selectors, attrs, renderer, delimiter);
            } else if (directiveDef.selector.includes('v-case') || directiveDef.selector.includes('*case')) {
                // v-case is a structural directive that creates a container
                processConditionalBinding(element, directiveDef, selectors, attrs, renderer, delimiter, templateNodes);
            } else {
                processConditionalBinding(element, directiveDef, selectors, attrs, renderer, delimiter, templateNodes);
            }
            break;

        case DirectiveType.Iterable:
            // 处理列表指令（v-for, *for）
            processIterableBinding(element, directiveDef, selectors, attrs, renderer, delimiter, templateNodes);
            break;

        default:
            bindingDirective(element, directiveDef, selectors, attrs, renderer, delimiter);
            break;
    }
}

/**
 * 处理组件属性
 * @param componentRef 组件引用
 * @param attrName 属性名
 * @param expr 表达式
 * @param context 上下文
 * @param effect 响应式效果
 * @param injector 环境上下文
 * @param delimiter 分隔符正则表达式
 */
export function processComponentAttribute(componentRef: any, attrName: string, expr: string, context: any, effect: ReactiveEffect<any>, injector: NodeInjector, delimiter: RegExp): void {
    const attributes = componentRef.def?.attributes || [];

    if (attrName.startsWith('@')) {
        const eventName = attrName.substring(1);
        const inputDef = findComponentAttributeDef(attributes, eventName);
        if (inputDef) {
            effect.run(() => {
                const handler = evaluateExpression(expr, context, injector, delimiter);
                // Callback inputs belong to the parent expression context: a
                // regular method passed to a child must keep the parent
                // component proxy as `this` so state writes stay reactive.
                const boundHandler = typeof handler === 'function' ? handler.bind(context) : handler;
                if (componentRef.instance[inputDef.propertyKey] instanceof EventEmitter) {
                    replaceOutputSubscription(
                        componentRef.instance,
                        `component:${inputDef.propertyKey}:${eventName}`,
                        componentRef.instance[inputDef.propertyKey],
                        boundHandler,
                        injector
                    );
                } else if (!componentRef.instance[inputDef.propertyKey]) {
                    componentRef.instance[inputDef.propertyKey] = boundHandler;
                }
            });
        }
    } else if (attrName.startsWith(':') || (attrName.startsWith('[') && attrName.endsWith(']'))) {
        // `:prop` and `[prop]` bind the same component input, so shared
        // components accept the native-style `[disabled]` / `[checked]`
        // syntax alongside the colon form.
        const propName = attrName.startsWith('[') ? attrName.slice(1, -1) : attrName.substring(1);
        const inputDef = findComponentAttributeDef(attributes, propName);
        if (inputDef) {
            effect.run(() => {
                const attValue = evaluateExpression(expr, context, injector, delimiter);
                componentRef.instance[inputDef.propertyKey] = attValue;
            });
        }
    } else {
        const inputDef = findComponentAttributeDef(attributes, attrName);
        if (inputDef) {
            componentRef.instance[inputDef.propertyKey] = expr;
        }
    }
}

function findComponentAttributeDef(attributes: any[], name: string): any {
    const normalized = name.toLowerCase();
    return attributes.find((attr: any) => {
        const alias = attr.alias == null ? '' : String(attr.alias);
        const key = attr.propertyKey == null ? '' : String(attr.propertyKey);
        return alias.toLowerCase() === normalized || key.toLowerCase() === normalized;
    });
}

/**
 * 创建指令绑定工厂
 * @param node 节点
 * @param dirDef 指令定义
 * @param selectors 选择器列表
 * @param attrs 属性列表
 * @param renderer 渲染器
 * @param delimiter 分隔符正则表达式
 * @param templateNodes 模板节点列表
 * @param parentNode 父节点引用
 */
export function bindingDirective(node: RNode, dirDef: DirectiveDef, selectors: string[], attrs: RAttr[], renderer: Renderer, delimiter: RegExp, templateNodes?: RNode[], parentNode?: RNode | null) {
    binding(node, (target: RNode, context: any, effect: ReactiveEffect<any>, injector: NodeInjector) => {
        if (injector.destroyed) {
            return;
        }
        const elementRef = injector.getElementRef(target);
        const templateRef = templateNodes ? createTemplateRef(templateNodes, elementRef, { injector, context }) : undefined;
        if (templateRef) injector.attachTemplate(templateRef);

        const viewContainerRef = injector.getViewContainerRef(target);
        const options: any = { templateRef, elementRef, viewContainerRef };

        // 对于结构指令，确保使用正确的父节点引用
        // 如果 target.parentNode 为空（子节点还未添加），使用编译时捕获的 parentNode
        // 但如果 parentNode 是 AST 节点，需要从 injector 获取正确的渲染时父节点
        let effectiveParent = target.parentNode || parentNode;

        // 尝试从 injector 获取已注册的父节点（渲染时的元素）
        if (!effectiveParent || (parentNode && effectiveParent === parentNode)) {
            const renderedParent = injector.getParentNode?.(target);
            if (renderedParent) {
                effectiveParent = renderedParent;
            }
        }

        if (effectiveParent) {
            injector.setParentNode(target, effectiveParent);
        }

        const directiveRef = (dirDef as Factoriable).ƿfac?.(injector, options);

        if (directiveRef && directiveRef.instance) {
            injector.attachDirective(directiveRef);
            const instance = directiveRef.instance as any;
            
            // Set essential properties first
            if (instance.injector === undefined) {
                instance.injector = injector;
            }
            if (instance.viewContainer === undefined && viewContainerRef) {
                instance.viewContainer = viewContainerRef;
            }
            if (instance.context === undefined) {
                instance.context = context;
            }
            
            // For structural directives, set template before processing attributes
            if (instance.template === undefined && templateRef) {
                instance.template = templateRef;
            }
            
            // Setup if chain for conditional directives
            if (dirDef.dirType === DirectiveType.Conditional && instance instanceof BaseIfDirective) {
                setupIfChain(instance, effectiveParent ?? null);
            }

            // Setup switch directive
            // v-switch is not a structural directive - register on the element itself
            if (instance instanceof SwitchDirective) {
                registerSwitchDirective(instance, target);
            }

            // Setup case/default directive - find switch directive in onInit instead of here
            // because switch might not be registered yet due to element traversal order
            if (instance instanceof CaseDirective || instance instanceof DefaultDirective) {
                (instance as any).parentNode = effectiveParent ?? null;
                (instance as any)._switchLookupNode = effectiveParent ?? null;
                // Switch lookup and registration will happen in onInit
            }
            
            // Process directive attributes (this may trigger for/if setters)
            processDirectiveAttributes(directiveRef, dirDef, selectors, attrs, context, effect, injector, delimiter);

            // Initialize directive
            if (instance.onInit) {
                instance.onInit();
            }
        }

        return () => {
            // 清理指令引用
            const directives = target[DIRECTIVES];
            remove(directives, dirDef);
        }
    });
}

/**
 * 处理条件指令组
 * @param el 元素节点
 * @param dirDef 指令定义
 * @param selectors 选择器列表
 * @param attrs 属性列表
 * @param renderer 渲染器
 * @param delimiter 分隔符正则表达式
 */
export function processConditionalBinding(el: RNode, dirDef: DirectiveDef, selectors: string[], attrs: RAttr[], renderer: Renderer, delimiter: RegExp, templateNodes?: RNode[]): void {
    const parent = renderer.parentNode(el);
    const container = createContainer(renderer, dirDef.selector, parent ?? undefined);
    container[BINDINGS] = [];

    if (parent) {
        renderer.insertBefore(parent, container, el);
        renderer.removeChild(parent, el);
    } else {
        rootStructuralContainers.set(el, container);
    }

    selectors.forEach(selector => {
        renderer.removeAttribute(el, selector);
    });

    // Keep el's subtree as template content (mirroring processIterableBinding):
    // moving it out would bind nested conditionals eagerly regardless of this directive's visibility.
    bindingDirective(container, dirDef, selectors, attrs, renderer, delimiter, templateNodes ?? [el], parent);
}

/**
 * 处理列表指令
 * @param el 元素节点
 * @param dirDef 指令定义
 * @param selectors 选择器列表
 * @param attrs 属性列表
 * @param renderer 渲染器
 * @param delimiter 分隔符正则表达式
 */
export function processIterableBinding(el: RNode, dirDef: DirectiveDef, selectors: string[], attrs: RAttr[], renderer: Renderer, delimiter: RegExp, templateNodes?: RNode[]): void {
    const parent = renderer.parentNode(el);
    const container = createContainer(renderer, dirDef.selector, parent ?? undefined);
    container[BINDINGS] = [];

    if (parent) {
        renderer.insertBefore(parent, container, el);
        renderer.removeChild(parent, el);
    } else {
        rootStructuralContainers.set(el, container);
    }

    selectors.forEach(selector => {
        renderer.removeAttribute(container, selector);
    });

    // Child bindings were already created by bindingElement; re-walking here would
    // reset node[BINDINGS] and wipe nested structural containers' binding factories.
    bindingDirective(container, dirDef, selectors, attrs, renderer, delimiter, templateNodes ?? [el], parent);
}

/**
 * 处理指令属性
 * @param directiveRef 指令引用
 * @param directiveDef 指令定义
 * @param selectors 选择器列表
 * @param attrs 属性列表
 * @param context 上下文
 * @param effect 响应式效果
 * @param injector 环境上下文
 * @param delimiter 分隔符正则表达式
 */
export function processDirectiveAttributes(directiveRef: any, directiveDef: DirectiveDef, selectors: string[], attrs: RAttr[], context: any, effect: ReactiveEffect<any>, injector: NodeInjector, delimiter: RegExp): void {
    const attributes = directiveDef.attributes ?? [];
    if (!attributes?.length) return;

    const directiveInstance = directiveRef.instance;

    attributes.forEach(a => {
        const name = a.alias ?? a.propertyKey;
        const propertyKey = a.propertyKey;
        const matchNames = toMatchNames(name);
        const attr = findMatchingAttribute(attrs, matchNames);
        if (!attr) {
            if (directiveDef.dirType === DirectiveType.Conditional && a.propertyKey === 'context') {
                directiveInstance[propertyKey] = context;
            }
            return;
        }

        if (attr.name.startsWith('@')) {
            effect.run(() => {
                const handler = evaluateExpression(attr.value, context, injector, delimiter);
                if (directiveInstance[propertyKey] instanceof EventEmitter) {
                    replaceOutputSubscription(
                        directiveInstance,
                        `directive:${propertyKey}:${attr.name}`,
                        directiveInstance[propertyKey],
                        handler,
                        injector
                    );
                } else if (!directiveInstance[propertyKey]) {
                    directiveInstance[propertyKey] = handler;
                }
            });
        } else if (attr.name.startsWith(':') || (attr.name.startsWith('[') && attr.name.endsWith(']'))) {
            if (isString(attr.value)) {
                effect.run(() => {
                    const attValue = evaluateExpression(attr.value, context, injector, delimiter);
                    directiveInstance[propertyKey] = attValue;
                });
            } else {
                directiveInstance[propertyKey] = attr.value;
            }
        } else if (matchesSelectorName(attr.name, selectors)) {
            if (isString(attr.value)) {
                if (propertyKey === 'templateOutlet' && isSimpleReferenceExpression(attr.value)) {
                    directiveInstance[propertyKey] = attr.value;
                    return;
                }
                if (directiveDef.dirType === DirectiveType.Iterable) {
                    evaluateIterableExpression(directiveInstance, propertyKey, attr.value, context, effect, injector, delimiter);
                } else if (shouldEvaluateDirectiveAttribute(attr.name, directiveDef.dirType)) {
                    const attrValue = attr.value;
                    const applyValue = () => {
                        effect.run(() => {
                            const attValue = evaluateExpression(attrValue, context, injector, delimiter);
                            directiveInstance[propertyKey] = attValue;
                        });
                    };
                    if (shouldDeferSelectorExpression(attrValue, context, injector)) {
                        Promise.resolve().then(applyValue);
                    } else {
                        applyValue();
                    }
                } else {
                    directiveInstance[propertyKey] = attr.value;
                }
            } else {
                directiveInstance[propertyKey] = attr.value;
            }
        } else if (isPlainDirectiveAttribute(attr.name, name)) {
            // Plain @Attribute-style directive properties such as `trackBy`.
            // A plain attribute may still contain interpolation (`name="{{x}}"`);
            // without this branch the directive receives the literal braces and
            // renders nothing (common with dynamic icons).
            const matches = isString(attr.value) ? matchDelimiter(attr.value, delimiter) : null;
            if (matches?.length) {
                evaluateDelimiterExpression(
                    attr.value,
                    context,
                    effect,
                    matches,
                    value => { directiveInstance[propertyKey] = value; },
                    injector,
                    delimiter
                );
            } else {
                directiveInstance[propertyKey] = attr.value;
            }
        }
    });
}

function isPlainDirectiveAttribute(attrName: string, name: string): boolean {
    const normalized = String(attrName).toLowerCase();
    return normalized === String(name).toLowerCase()
        || normalized === camelToKebab(String(name)).toLowerCase();
}

/** Plain custom-directive attributes are literals; only explicit framework syntax is executable. */
export function shouldEvaluateDirectiveAttribute(name: string, dirType?: DirectiveType): boolean {
    return name.startsWith('v-')
        || name.startsWith('*')
        || (name.startsWith('[') && name.endsWith(']'))
        || dirType === DirectiveType.Conditional
        || dirType === DirectiveType.Iterable;
}

/**
 * 使用环境上下文评估分隔符表达式
 * @param text 文本内容
 * @param context 上下文
 * @param effect 响应式效果
 * @param matches 匹配结果
 * @param update 更新函数
 * @param injector 环境上下文
 * @param delimiter 分隔符正则表达式
 */
export function evaluateDelimiterExpression(text: string, context: any, effect: ReactiveEffect<any>, matches: RegExpExecArray[], update: (text: string) => void, injector: NodeInjector, delimiter: RegExp): void {
    const segments: (string | { expr: string })[] = [];
    let lastIndex = 0;

    matches.forEach(match => {
        if (match.index > lastIndex) {
            segments.push(text.slice(lastIndex, match.index));
        }
        segments.push({ expr: match[1].trim() });
        lastIndex = match.index! + match[0].length;
    });
    if (lastIndex < text.length) {
        segments.push(text.slice(lastIndex));
    }

    // One binding per text node: every expression is evaluated in the same
    // effect pass, and the node is written exactly once.
    effect.run(() => {
        const updatedText = segments.map(segment =>
            typeof segment === 'string'
                ? segment
                : evaluateExpression(segment.expr, context, injector, delimiter)
        ).join('');
        update(updatedText);
    });
}

/**
 * 使用环境上下文评估表达式
 * @param expr 表达式
 * @param context 上下文
 * @param injector 环境上下文
 * @param delimiter 分隔符正则表达式
 * @returns 评估结果
 */
export function evaluateExpression(expr: string, context: any, injector: NodeInjector, delimiter: RegExp): any {
    const trimmed = expr.trim();
    const simpleResolved = resolveSimpleExpressionValue(trimmed, context, injector);
    if (simpleResolved !== unresolvedExpressionBinding) {
        return simpleResolved;
    }
    try {
        return getCompiledExpression(trimmed).evaluate(context, injector);
    } catch (e) {
        if (!shouldRetryExpressionWithScope(e)) {
            console.error(`Error evaluating expression: ${expr}`, e);
            return '';
        }
    }

    try {
        return getCompiledExpression(trimmed).evaluate(createExpressionScope(context, injector), injector);
    } catch (e) {
        console.error(`Error evaluating expression: ${expr}`, e);
        return '';
    }
}

function shouldRetryExpressionWithScope(error: any): boolean {
    return !!error && (error instanceof ReferenceError || error.name === 'ReferenceError');
}

const funcCallRegex = /^\s*([_$a-zA-Z\w.]+)\s*\(\s*(.*?)\s*\)\s*$/;
/**
 * 使用环境上下文解析事件表达式
 * @param expr 表达式
 * @param context 上下文
 * @param effect 响应式效果
 * @param injector 环境上下文
 * @param delimiter 分隔符正则表达式
 * @returns 事件监听器
 */
export function parseEventExpression(expr: string, context: any, effect: ReactiveEffect, injector: NodeInjector, delimiter: RegExp): EventListener {
    const match = expr.match(funcCallRegex);

    if (!match) {
        const propPath = expr.trim().split('.');
        return effect.run(() => {
            const resolved = resolvePath(context, propPath);
            const handler = resolved.value;
            return handler.bind(resolveEventOwner(context, resolved, propPath.join('.'), effect));
        });
    }

    const [, funcPath, argsStr] = match;
    const funcParts = funcPath.split('.');

    return effect.run(() => {
        const resolved = resolvePath(context, funcParts);
        const func = resolved.value;
        if (typeof func !== 'function') {
            throw new Error(`Event handler ${funcPath} is not a function`);
        }
        const owner = resolveEventOwner(context, resolved, funcPath, effect);

        return (event: Event) => {
            // Arguments must be evaluated when the event fires: v-for reuses a
            // view and mutates its context, so binding-time `item.id` values
            // would keep dispatching the first item after the list changes.
            const args = parseArguments(argsStr, context, injector, delimiter);
            const resolvedArgs = args.map(arg => {
                if (arg === '$event') return event;
                if (typeof arg === 'string') {
                    return arg.split('.').reduce((obj, prop) => obj && obj[prop], context) ?? arg;
                }
                return arg;
            });
            return func.apply(owner, resolvedArgs);
        };
    });
}

/**
 * Embedded views (v-for/v-if) receive a scope object as their binding context.
 * A component method reached through that scope must run with the component
 * instance (reactive proxy) as `this`; otherwise internal writes land on the
 * scope object and never trigger a re-render. Walk both the explicit template
 * scope chain and the prototype chain introduced by v-for contexts.
 */
function resolveEventOwner(
    context: any,
    resolved: { owner: any; value: any },
    funcPath: string,
    effect?: ReactiveEffect
): any {
    const owner = resolved.owner ?? context;
    const memberOf = (target: any): any => funcPath.split('.').reduce(
        (value, key) => value == null ? undefined : value[key],
        target
    );
    const candidates: any[] = [];
    let current: any = context;
    const seen = new Set<any>();
    while (current && typeof current === 'object' && !seen.has(current)) {
        seen.add(current);
        const parent = current[TEMPLATE_SCOPE_PARENT];
        if (!parent) break;
        candidates.push(parent);
        current = parent;
    }
    current = context && typeof context === 'object' ? Object.getPrototypeOf(context) : null;
    while (current && current !== Object.prototype && !seen.has(current)) {
        seen.add(current);
        candidates.push(current);
        current = Object.getPrototypeOf(current);
    }
    // Prefer the deepest matching candidate: nested v-for scopes inherit the
    // component method through their prototypes, and the component instance is
    // reached last (before its class prototype, which is skipped).
    let resolvedCandidate: any;
    for (const candidate of candidates) {
        // A class prototype also owns the method; binding there would create a
        // shared, non-reactive state. Instances do not own `constructor`.
        if (Object.prototype.hasOwnProperty.call(candidate, 'constructor')) {
            continue;
        }
        if (memberOf(candidate) === resolved.value) {
            resolvedCandidate = candidate;
        }
    }
    if (resolvedCandidate) {
        return getReactiveProxy(resolvedCandidate, effect) ?? resolvedCandidate;
    }
    // Item-local handlers (for example `item.action`) keep their owner.
    return getReactiveProxy(owner, effect) ?? owner;
}

function resolvePath(context: any, path: string[]): { owner: any; value: any } {
    let owner = context;
    let value = context;

    for (let index = 0; index < path.length; index++) {
        const prop = path[index];
        if (value == null) {
            return { owner: value, value: undefined };
        }

        if (index === path.length - 1) {
            const resolvedOwner = Object.prototype.hasOwnProperty.call(value, prop)
                ? value
                : resolveScopeContext(value, prop) ?? (prop in Object(value) ? value : resolvePropertyOwner(value, prop) ?? value);
            return { owner: resolvedOwner, value: resolvedOwner?.[prop] };
        }

        value = value[prop];
        owner = value;
    }

    return { owner, value };
}

function resolvePropertyOwner(target: any, prop: string): any {
    let current = target;
    while (current != null) {
        if (Object.prototype.hasOwnProperty.call(current, prop)) {
            return current;
        }
        current = Object.getPrototypeOf(current);
    }
    return null;
}

function resolveScopeContext(target: any, prop: string): any {
    let current = target?.[TEMPLATE_SCOPE_PARENT];
    while (current != null) {
        if (prop in Object(current)) {
            return current;
        }
        current = current?.[TEMPLATE_SCOPE_PARENT];
    }
    return null;
}

/**
 * 创建容器元素
 * @param renderer 渲染器
 * @param text 文本内容
 * @returns 容器元素
 */
export function createContainer(renderer: Renderer, text?: string, parent?: RNode): RElement {
     const namespace = (parent as unknown as { namespaceURI?: string })?.namespaceURI;
     if (namespace === 'http://www.w3.org/2000/svg') {
         const container = renderer.createElement('g', namespace);
         renderer.setAttribute(container, 'data-v-container', '');
         return container;
     }
     const container = renderer.createElement('v-container');
     try {
         container.nodeType = NodeType.ElementContainer;
     } catch {
         // Real DOM nodes have read-only nodeType, skip
     }
     return container;
 }

const vueForRegex = /^\s*((?:\([^)]+\)|[^)])+)\s+(?:in|of)\s+([^]+)$/;
const angularForRegex = /^\s*let\s+([^ ]+)\s+(?:of|in)\s+([^]+)(?:\s*;\s*([^ ]+)\s+as\s+([^ ]+))?$/;
/**
 * 评估列表指令表达式
 * @param directiveInstance 指令实例
 * @param propertyKey 属性键
 * @param expr 表达式
 * @param context 上下文
 * @param effect 响应式效果
 * @param injector 环境上下文
 * @param delimiter 分隔符正则表达式
 */
function evaluateIterableExpression(directiveInstance: any, propertyKey: string, expr: string, context: any, effect: ReactiveEffect, injector: NodeInjector, delimiter: RegExp): any {
    // 1. Vue风格: item in items
    const vueStyle = expr.match(vueForRegex);
    let itemNames: string[];
    let collectionExpr: string;
    if (vueStyle) {
        collectionExpr = vueStyle[2].trim();
        itemNames = processVueStyleExpression(vueStyle[1]);
        return bindIterableExpression(directiveInstance, propertyKey, itemNames, collectionExpr, context, effect, injector, delimiter);
    }

    // 2. Angular风格: let item of items
    const angularStyle = expr.match(angularForRegex);
    if (angularStyle) {
        collectionExpr = angularStyle[2].trim();
        itemNames = [angularStyle[1].trim()];
        if (angularStyle[3] && angularStyle[4]) {
            itemNames.push(angularStyle[4].trim())
        }
        return bindIterableExpression(directiveInstance, propertyKey, itemNames, collectionExpr, context, effect, injector, delimiter);
    }
}

/**
 * 绑定列表指令表达式
 * @param directiveInstance 指令实例
 * @param propertyKey 属性键
 * @param itemNames 项目名称列表
 * @param collectionExpr 集合表达式
 * @param context 上下文
 * @param effect 响应式效果
 * @param injector 环境上下文
 * @param delimiter 分隔符正则表达式
 */
function bindIterableExpression(directiveInstance: any, propertyKey: string, itemNames: string[], collectionExpr: string, context: any, effect: ReactiveEffect, injector: NodeInjector, delimiter: RegExp) {
    // 设置v-for指令期望的属性（而不是collection）
    effect.untrack(() => {
        directiveInstance.itemNames = itemNames; // 主循环变量（如item）
    });
    // 设置v-for指令期望的属性
    effect.run(() => {
        const collection = evaluateExpression(collectionExpr, context, injector, delimiter);
        effect.untrack(() => {
            directiveInstance[propertyKey] = collection;     // 集合数据
        });
    });
}

const vueInerMatch = /^\(\s*([^,]+)\s*(?:,\s*([^)]+))?\s*\)$/;
/**
 * Vue风格表达式处理
 * @param itemPart 项目部分
 * @returns 项目名称列表
 */
function processVueStyleExpression(itemPart: string): string[] {
    let names: string[];
    if (itemPart.trim().startsWith('(')) {
        // 处理格式如 (item, index) 的情况
        const innerMatch = itemPart.trim().match(vueInerMatch);
        if (innerMatch) {
            names = [innerMatch[1].trim(), innerMatch[2]?.trim() || ''].filter(Boolean);
        } else {
            throw new Exception('iterable expression invaild.');
        }
    } else {
        // 处理格式如 item 的情况
        names = [itemPart.trim()];
    }
    return names;
}

/**
 * 解析管道表达式转换为函数调用
 * @param parts 部分列表
 * @returns 解析结果
 */
function parsePipes(parts: string[]): string[] {
    let result = parts[0];
    const results: string[] = [];
    for (let i = 1; i < parts.length; i++) {
        const pipePart = parts[i];
        const [pipeName, ...params] = splitTopLevel(pipePart, ':').map(p => p.trim()).filter(Boolean);
        if (!pipeName) continue;
        results.push(pipeName)
        result = `pipes['${pipeName}'].transform(${result}${params.length ? ', ' + params.join(', ') : ''})`;
    }
    results.unshift(result);
    return results;
}

/**
 * 解析参数列表，支持字符串、数字、布尔值和变量引用
 * @param argsStr 参数字符串
 * @param context 上下文
 * @param injector 环境上下文
 * @param delimiter 分隔符正则表达式
 * @returns 参数列表
 */
function parseArguments(argsStr: string, context: any, injector: NodeInjector, delimiter: RegExp): any[] {
    if (!argsStr.trim()) return [];

    // 使用状态机解析参数，支持嵌套括号和引号
    const args: any[] = [];
    let currentArg = '';
    let quoteChar: string | null = null;
    let parenDepth = 0;

    for (const char of argsStr) {
        if (quoteChar) {
            if (char === quoteChar) quoteChar = null;
            currentArg += char;
        } else if (char === '(') {
            parenDepth++;
            currentArg += char;
        } else if (char === ')') {
            parenDepth--;
            currentArg += char;
        } else if (char === ',' && parenDepth === 0) {
            args.push(evaluateArg(currentArg.trim(), context, injector, delimiter));
            currentArg = '';
        } else if (char === '"' || char === '\'') {
            quoteChar = char;
            currentArg += char;
        } else {
            currentArg += char;
        }
    }

    if (currentArg.trim()) {
        args.push(evaluateArg(currentArg.trim(), context, injector, delimiter));
    }

    return args;
}

/**
 * 计算参数值 (字符串/数字/布尔值/变量引用)
 * @param arg 参数
 * @param context 上下文
 * @param injector 环境上下文
 * @param delimiter 分隔符正则表达式
 * @returns 参数值
 */
function evaluateArg(arg: string, context: any, injector: NodeInjector, delimiter: RegExp): any {
    if (!arg) return undefined;

    // 字符串字面量
    if ((arg.startsWith('"') && arg.endsWith('"')) || (arg.startsWith('\'') && arg.endsWith('\''))) {
        return arg.slice(1, -1);
    }

    // 数字
    if (!isNaN(Number(arg))) {
        return Number(arg);
    }

    // 布尔值
    if (arg === 'true') return true;
    if (arg === 'false') return false;

    // null/undefined
    if (arg === 'null') return null;
    if (arg === 'undefined') return undefined;

    if (arg == '$event') return arg;

    // 复杂表达式，委托给evaluateExpression处理
    return evaluateExpression(arg, context, injector, delimiter);
}

function splitTopLevel(input: string, separator: '|' | ':'): string[] {
    const parts: string[] = [];
    let current = '';
    let quoteChar: string | null = null;
    let escapeNext = false;
    let parenDepth = 0;
    let braceDepth = 0;
    let bracketDepth = 0;

    for (let index = 0; index < input.length; index++) {
        const char = input[index];
        const prev = input[index - 1];
        const next = input[index + 1];

        if (escapeNext) {
            current += char;
            escapeNext = false;
            continue;
        }

        if (quoteChar) {
            current += char;
            if (char === '\\') {
                escapeNext = true;
            } else if (char === quoteChar) {
                quoteChar = null;
            }
            continue;
        }

        if (char === '"' || char === '\'') {
            quoteChar = char;
            current += char;
            continue;
        }

        if (char === '(') {
            parenDepth++;
            current += char;
            continue;
        }
        if (char === ')') {
            parenDepth--;
            current += char;
            continue;
        }
        if (char === '{') {
            braceDepth++;
            current += char;
            continue;
        }
        if (char === '}') {
            braceDepth--;
            current += char;
            continue;
        }
        if (char === '[') {
            bracketDepth++;
            current += char;
            continue;
        }
        if (char === ']') {
            bracketDepth--;
            current += char;
            continue;
        }

        const isTopLevel = parenDepth === 0 && braceDepth === 0 && bracketDepth === 0;
        const isPipeSeparator = separator === '|'
            && char === '|'
            && prev !== '|'
            && next !== '|';
        const isColonSeparator = separator === ':' && char === ':';

        if (isTopLevel && (isPipeSeparator || isColonSeparator)) {
            parts.push(current);
            current = '';
            continue;
        }

        current += char;
    }

    parts.push(current);
    return parts;
}

// 保留文件末尾的辅助函数
const attrPrefixes = [':', '@', '*', 'v-', '['];
const unresolvedExpressionBinding = Symbol('__UNRESOLVED_EXPRESSION_BINDING');

/**
 * Register expressions generated by the AOT compiler.
 *
 * Compiled templates carry plain functions that destructure their scope, so
 * bindings no longer need `new Function` (which strict CSP blocks).
 */
export function registerPrecompiledExpressions(expressions?: Record<string, Function>): void {
    if (!expressions) {
        return;
    }
    for (const expr of Object.keys(expressions)) {
        const fn = expressions[expr];
        if (typeof fn === 'function') {
            precompiledExpressions.set(expr, fn as (scope: any) => any);
            // A previous render may have cached the eval-based fallback.
            compiledExpressionCache.delete(expr);
        }
    }
}


function getCompiledExpression(expr: string): CompiledExpression {
    let compiled = compiledExpressionCache.get(expr);
    if (compiled) {
        return compiled;
    }

    const parts = splitTopLevel(expr, '|').map(part => part.trim()).filter(Boolean);
    if (parts.length <= 1) {
        const precompiled = precompiledExpressions.get(expr);
        if (precompiled) {
            compiled = {
                evaluate(scope: any): any {
                    return precompiled(scope);
                }
            };
        } else {
            const body = new Function('ctx', `with(ctx){return ${expr}}`);
            compiled = {
                evaluate(scope: any): any {
                    return body(scope);
                }
            };
        }
    } else {
        const [expression, ...pipeNames] = parsePipes(parts);
        const body = new Function('ctx', 'pipes', `with(ctx){return ${expression}}`);
        compiled = {
            evaluate(scope: any, injector: NodeInjector): any {
                const pipes = pipeNames.reduce((obj, name) => {
                    obj[name] = injector.get(name);
                    return obj;
                }, {} as any);
                return body(scope, pipes);
            }
        };
    }

    compiledExpressionCache.set(expr, compiled);
    return compiled;
}

function createExpressionScope(context: any, injector: NodeInjector): any {
    if (context == null || (typeof context !== 'object' && typeof context !== 'function')) {
        return context;
    }

    const scope = Object.create(context);

    return new Proxy(scope, {
        has(target, prop) {
            if (Reflect.has(target, prop) || findCaseInsensitiveKey(target, prop) !== undefined) {
                return true;
            }
            return resolveMissingExpressionBinding(target, prop, injector) !== unresolvedExpressionBinding;
        },
        get(target, prop, receiver) {
            if (Reflect.has(target, prop)) {
                return Reflect.get(target, prop, receiver);
            }
            const matchedKey = findCaseInsensitiveKey(target, prop);
            if (matchedKey !== undefined) {
                return Reflect.get(target, matchedKey, receiver);
            }
            const resolved = resolveMissingExpressionBinding(target, prop, injector);
            if (resolved !== unresolvedExpressionBinding) {
                return resolved;
            }
            return Reflect.get(target, prop, receiver);
        }
    });
}

function resolveSimpleExpressionValue(expr: string, context: any, injector: NodeInjector): any {
    let parts = simplePathPartsCache.get(expr);
    if (parts === undefined) {
        parts = expr && simplePathExpression.test(expr) ? expr.split('.') : null;
        simplePathPartsCache.set(expr, parts);
    }
    if (!parts) {
        return unresolvedExpressionBinding;
    }

    const root = resolveSimpleExpressionRoot(context, parts[0], injector);
    if (root === unresolvedExpressionBinding) {
        return unresolvedExpressionBinding;
    }

    let current = root;
    for (let index = 1; index < parts.length; index++) {
        if (current == null) {
            return unresolvedExpressionBinding;
        }
        const key = resolvePropertyKey(current, parts[index]);
        if (key === unresolvedExpressionBinding) {
            return unresolvedExpressionBinding;
        }
        current = current[key as keyof typeof current];
    }
    return current;
}

function resolveSimpleExpressionRoot(context: any, prop: string, injector: NodeInjector): any {
    if (context != null && (typeof context === 'object' || typeof context === 'function')) {
        const key = resolvePropertyKey(context, prop);
        if (key !== unresolvedExpressionBinding) {
            return context[key as keyof typeof context];
        }
        const scopedContext = resolveScopeContext(context, prop);
        if (scopedContext != null) {
            const scopedKey = resolvePropertyKey(scopedContext, prop);
            if (scopedKey !== unresolvedExpressionBinding) {
                return scopedContext[scopedKey as keyof typeof scopedContext];
            }
        }
    }
    return resolveLocalRefValue(injector, prop);
}

function resolvePropertyKey(target: any, prop: string): string | symbol {
    if (target == null) {
        return unresolvedExpressionBinding;
    }
    if (Reflect.has(target, prop)) {
        return prop;
    }
    const matchedKey = findCaseInsensitiveKey(target, prop);
    return matchedKey !== undefined ? matchedKey : unresolvedExpressionBinding;
}

function resolveMissingExpressionBinding(target: any, prop: string | symbol, injector: NodeInjector): any {
    if (typeof prop !== 'string') {
        return unresolvedExpressionBinding;
    }

    const localRef = resolveLocalRefValue(injector, prop);
    if (localRef === unresolvedExpressionBinding) {
        return unresolvedExpressionBinding;
    }

    target[prop] = localRef;
    return localRef;
}

function resolveLocalRefValue(injector: NodeInjector, refName: string): any {
    const value = injector.getLocalRefValue(refName);
    return value ?? unresolvedExpressionBinding;
}

function findCaseInsensitiveKey(target: any, prop: string | symbol): string | symbol | undefined {
    if (typeof prop !== 'string') {
        return undefined;
    }
    let current = target;
    while (current && current !== Object.prototype) {
        // String keys only: symbols can never match a string expression.
        // Compare case-insensitively without allocating a lowercase string per
        // key, which used to run on every miss (optional fields, streamed data).
        const keys = Object.getOwnPropertyNames(current);
        for (let i = 0; i < keys.length; i++) {
            const key = keys[i];
            if (key !== prop && equalsIgnoreCase(key, prop)) {
                return key;
            }
        }
        current = Object.getPrototypeOf(current);
    }
    return undefined;
}

function equalsIgnoreCase(left: string, right: string): boolean {
    if (left.length !== right.length) {
        return false;
    }
    for (let i = 0; i < left.length; i++) {
        let a = left.charCodeAt(i);
        let b = right.charCodeAt(i);
        if (a !== b) {
            if (a >= 65 && a <= 90) {
                a += 32;
            }
            if (b >= 65 && b <= 90) {
                b += 32;
            }
            if (a !== b) {
                return false;
            }
        }
    }
    return true;
}

function shouldDeferSelectorExpression(expr: string, context: any, injector: NodeInjector): boolean {
    const trimmed = expr.trim();
    if (!isSimpleReferenceExpression(trimmed)) {
        return false;
    }
    if (hasExpressionPath(context, trimmed)) {
        return false;
    }
    const [head, ...rest] = trimmed.split('.');
    const localRef = resolveLocalRefValue(injector, head);
    if (localRef === unresolvedExpressionBinding) {
        return true;
    }
    return rest.length > 0 ? !hasExpressionPath(localRef, rest.join('.')) : false;
}

function isSimpleReferenceExpression(expr: string): boolean {
    return /^[_$a-zA-Z][_$a-zA-Z0-9.]*$/.test(expr);
}

function hasExpressionPath(scope: any, expr: string): boolean {
    const parts = expr.split('.');
    let current = scope;
    for (const part of parts) {
        if (current == null || !(part in Object(current))) {
            return false;
        }
        current = current[part];
    }
    return true;
}

function normalizeAttributeMatchName(attrName: string): string {
    if (attrName.startsWith('[') && attrName.endsWith(']')) {
        attrName = attrName.slice(1, -1);
    }
    const prefix = attrPrefixes.find(item => attrName.startsWith(item)) || '';
    const name = prefix ? attrName.slice(prefix.length) : attrName;
    return `${prefix}${name.replace(/-/g, '').toLowerCase()}`;
}

function findMatchingAttribute(attrs: RAttr[], matchNames: string[]): RAttr | undefined {
    const exact = attrs.find(attr => matchNames.includes(attr.name));
    if (exact) {
        return exact;
    }
    const normalized = new Set(matchNames.map(normalizeAttributeMatchName));
    return attrs.find(attr => normalized.has(normalizeAttributeMatchName(attr.name)));
}

function matchesSelectorName(attrName: string, selectors: string[]): boolean {
    const bindingName = attrName.startsWith(':')
        ? attrName.slice(1)
        : attrName.startsWith('[') && attrName.endsWith(']')
            ? attrName.slice(1, -1)
            : attrName;
    const normalizedAttrName = normalizeAttributeMatchName(bindingName);
    return selectors.some(selector => normalizeAttributeMatchName(selector) === normalizedAttrName);
}

/**
 * 转换为匹配名称列表
 * @param attrName 属性名
 * @returns 匹配名称列表
 */
export function toMatchNames(attrName: string): string[] {
    const names: string[] = [];
    const kebabName = camelToKebab(attrName);
    if (kebabName !== attrName) {
        names.push(kebabName);
    }
    for (const prefix of attrPrefixes) {
        const suffix = prefix === '[' ? ']' : '';
        names.push(prefix + attrName + suffix);
        names.push(prefix + kebabName + suffix);
    }
    return names;
}

const kebabMach = /([a-z0-9])([A-Z])/g;

/**
 * 驼峰命名转换为短横线命名
 * @param str 字符串
 * @returns 转换后的字符串
 */
export function camelToKebab(str: string): string {
    return str.replace(kebabMach, '$1-$2').toLowerCase();
}
