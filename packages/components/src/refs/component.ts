import { Abstract, ClassRef, AbstractType, InvocationFactory, InvocationOptions, AbstractInvocation, ProvdierOf } from '@tsdi/ioc';
import { CompilerOptions, TemplateCompiler, TemplateCompilerOptions } from '../template/compiler';
import { EmbeddedViewRef } from './view';
import { DirectiveDef, factoryKey } from './directive';
import { NodeInjector } from './injector';
import { ElementRef } from './element';
import { Renderer } from '../renderer/Renderer';
import { noReact } from '../effect';
import { RNode } from '../renderer/Node';
import { TemplateFactory } from './template';
import { ViewChildMetadata, ViewChildrenMetadata } from '../decorators/query';
import type { ContentChildMetadata, ContentChildrenMetadata } from '../decorators/query';


export interface ComponentDef<T = any> extends Omit<DirectiveDef<T>, typeof factoryKey> {
    template?: any;
    templateUrl?: string;
    /** Renderer-neutral template IR emitted by the AOT compiler (JSON). */
    templateIR?: string;
    /** Build-time binding instructions for simple templates (object or legacy JSON). */
    templatePlan?: string | import('../template/plan').TemplatePlan;
    /** AOT-compiled template expressions keyed by their source text. */
    expressions?: Record<string, (ctx: any) => any>;
    ƿFac?: (ctx: NodeInjector, options: ComponentOptions) => ComponentRef<T>;
    ƿtempFac?: TemplateFactory<T>;
    viewChilds?: ViewChildMetadata[];
    viewChildrens?: ViewChildrenMetadata[];
    contentChilds?: ContentChildMetadata[];
    contentChildrens?: ContentChildrenMetadata[];
}

/**
 * ComponentRef.
 */
@Abstract()
export abstract class ComponentRef<T> extends AbstractInvocation<T, ComponentOptions, NodeInjector> {

    [noReact] = true;

    /**
     * Component definition metadata.
     */
    abstract get def(): ComponentDef<T>;

    /**
     * The host view defined by the template
     * for this component instance.
     */
    abstract get elementRef(): ElementRef;

    /**
     * The host view defined by the template
     * for this component instance.
     */
    abstract get hostView(): EmbeddedViewRef<T>;

    /**
     * render component.
     *
     * @abstract
     * @memberof ComponentRef
     */
    abstract render(): Promise<void>;
}

/**
 * Component options.
 */
export interface ComponentOptions extends TemplateCompilerOptions, InvocationOptions {
    compiler?: ProvdierOf<TemplateCompiler>;
    renderer?: ProvdierOf<Renderer>;
    host?: RNode;
    scheduler?: (fn: Function) => void;
    elementRef?: ElementRef;
}



/**
 * ComponentRef factory.
 */
@Abstract()
export abstract class ComponentFactory<TOpts extends ComponentOptions = ComponentOptions> implements InvocationFactory<TOpts> {
    /**
     * create ReflectiveRef of target type
     * @param type target type or target type def.
     * @param option target type invoke option {@link ComponentOptions}
     * @returns instance of {@link ComponentRef}
     */
    abstract create<T>(type: AbstractType<T> | ClassRef<T> | ComponentDef<T>, option?: TOpts): ComponentRef<T>;

}
