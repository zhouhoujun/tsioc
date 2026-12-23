import { Attribute, ComponentRef, Directive, Renderer, TemplateCompiler, ViewContainerRef, noReact } from '@tsdi/components';
import { Type } from '@tsdi/ioc';
import type { RenderedMessageItem } from './MessageRenderers';
import { AgentSessionState } from './AgentSessionState';

interface MessageTemplateInstance {
    item?: RenderedMessageItem;
    state?: AgentSessionState;
}

/** Instantiates the component selected by the semantic message renderer route. */
@Directive({ selector: '[agentConsoleMessageOutlet]' })
export class MessageOutletDirective {
    [noReact] = true;

    private componentRef?: ComponentRef<MessageTemplateInstance>;
    private componentType?: Type<MessageTemplateInstance>;
    private creating = false;
    private pendingItem?: RenderedMessageItem;

    constructor(
        private viewContainer: ViewContainerRef,
        private state: AgentSessionState
    ) {}

    get component(): ComponentRef<MessageTemplateInstance> | undefined {
        return this.componentRef;
    }

    /**
     * The cached component ref, only while its own injector is alive.
     *
     * `NodeInjector.detachNodes` destroys a component's host view without
     * notifying this directive, and `ComponentRef.instance` lazily resolves
     * through its (now destroyed) injector, throwing
     * `NodeInjector has already been destroyed.` A dead ref must be rebuilt.
     */
    private get liveComponentRef(): ComponentRef<MessageTemplateInstance> | undefined {
        const ref = this.componentRef;
        return ref && !ref.injector.destroyed ? ref : undefined;
    }

    @Attribute()
    set agentConsoleMessageOutlet(item: RenderedMessageItem | undefined) {
        if (this.viewContainer.injector.destroyed) {
            return;
        }
        this.pendingItem = item;
        if (!item?.component) {
            if (this.creating) {
                return;
            }
            this.clear();
            return;
        }
        const componentType = item.component as Type<MessageTemplateInstance>;
        if (!this.liveComponentRef || this.componentType !== componentType) {
            if (this.creating) {
                return;
            }
            this.clear();
            const injector = this.viewContainer.injector;
            const compiler = injector.get(TemplateCompiler, null);
            if (!injector.get(Renderer, null) && !(compiler as { renderer?: Renderer } | null)?.renderer) {
                return;
            }
            this.componentType = componentType;
            this.creating = true;
            try {
                this.componentRef = this.viewContainer.createComponent(componentType, {
                    inputs: { state: this.state, item },
                    onError: () => {
                        if (!this.viewContainer.injector.destroyed) {
                            this.clear();
                        }
                    }
                });
            } finally {
                this.creating = false;
            }
        }
        const latestItem = this.pendingItem;
        const live = this.liveComponentRef;
        if (live && latestItem?.component === this.componentType && live.instance.item !== latestItem) {
            live.instance.item = latestItem;
        }
    }

    onDestroy(): void {
        this.clear();
    }

    private clear(): void {
        this.componentRef?.destroy();
        this.viewContainer.clear();
        this.componentRef = undefined;
        this.componentType = undefined;
        this.pendingItem = undefined;
    }
}
