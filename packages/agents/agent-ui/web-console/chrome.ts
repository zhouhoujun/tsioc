import { AfterViewInit, Attribute, Component, EventEmitter, NoReactive, OnDestroy, OnInit, ViewChild, unwrapReactive } from '@tsdi/components';
import { DOCUMENT } from '@tsdi/common';
import { Inject, Optional } from '@tsdi/ioc';
import { ToastService } from '@tsdi/components/ui/toast';
import type { AgentConsoleMessageImage, AgentConsoleSessionState } from '@tsdi/agent-ui';
import { formatAgentUiNotice } from '@tsdi/agent-ui';
import type { ThemeAnchors } from '@tsdi/components/ui/theme-tokens';
import { isAgentConsoleThemeName, resolveAgentConsoleTheme } from '../src/AgentConsoleTheme';
import { isAgentConsoleSuggestionMenu } from '@tsdi/agent-ui';
import { isAgentConsoleTextEntryTarget, resolveAgentConsoleFocusKey } from '../src/AgentConsoleFocusKeys';
import { routeAgentConsoleMenuKey } from '../src/AgentConsoleMenuKeys';
import { writeAgentWebClipboard } from '../web/session-copy';
import { AgentWebImageViewerComponent } from './image-viewer';
import { AgentWebAttachmentIntakeComponent } from './attachments';
import { AgentWebOverlayAnchorsComponent } from './anchors';

const THEME_COLORS: Record<string, string> = {
    dark: '#0f0f0f', light: '#ffffff', solarized: '#002b36', graphite: '#101010', 'high-contrast': '#000000'
};

const CUSTOM_THEME_VARS = [
    '--agent-web-bg', '--agent-web-panel', '--agent-web-panel-raised', '--agent-web-border',
    '--agent-web-text', '--agent-web-muted', '--agent-web-accent', '--agent-web-focus',
    '--agent-web-danger', '--agent-web-strong'
];

interface AttentionSnapshot {
    approvals: number;
    questions: number;
    status: string;
}

interface BrowserNotificationConstructor {
    permission?: string;
    requestPermission?(): Promise<string>;
    new (title: string, options?: { body?: string; tag?: string }): { close?(): void };
}

/**
 * Browser-console chrome component.
 *
 * One @Component owns the entire browser adapter layer: it renders the
 * reusable image viewer / attachment intake / overlay anchors components and
 * runs the browser-side theme, modal-key, clipboard, composer-focus,
 * attention-notification and detail-line behaviors. Shared product UI stays in
 * `agent-ui/src` so console and web renderers reuse it.
 */
@Component({
    selector: 'agent-web-console-chrome',
    imports: [AgentWebImageViewerComponent, AgentWebAttachmentIntakeComponent, AgentWebOverlayAnchorsComponent],
    template: `
    <div class="agent-web-console-chrome">
        {{attentionTick()}}
        <agent-image-viewer :label="imageLabel" @closeAction="onImageClosed"></agent-image-viewer>
        <agent-web-attachment-intake :document="document" :mount="mount" :state="state" @notifyAction="notify"></agent-web-attachment-intake>
        <agent-web-overlay-anchors :document="document" :root="root" :container="mount"></agent-web-overlay-anchors>
    </div>
    `
})
export class AgentWebConsoleChromeComponent implements OnInit, AfterViewInit, OnDestroy {
    @Attribute() @NoReactive() document?: Document;
    @Attribute() @NoReactive() mount: HTMLElement | null = null;
    @Attribute() @NoReactive() root: Element | null = null;
    @Attribute() state?: AgentConsoleSessionState;
    @Attribute() @NoReactive() preference?: MediaQueryList | null;
    @Attribute() pinnedDetailLines?: number | null;
    @Attribute() getThemeName?: () => string | undefined;
    @Attribute() notifyHandler?: (message: string) => void;
    @Attribute() @NoReactive() notification?: BrowserNotificationConstructor | null;
    @Attribute() @NoReactive() resolveFollower?: () => { wheel(deltaY: number): void; page(direction: 1 | -1): boolean; atTop: boolean } | null;
    @Attribute() @NoReactive() requestOlderMessages?: () => void;
    @Attribute() closeAction = new EventEmitter<void>();

    @ViewChild(AgentWebImageViewerComponent) @NoReactive() private viewer?: AgentWebImageViewerComponent;
    @ViewChild(AgentWebAttachmentIntakeComponent) @NoReactive() private attachments?: AgentWebAttachmentIntakeComponent;
    @ViewChild(AgentWebOverlayAnchorsComponent) @NoReactive() private anchors?: AgentWebOverlayAnchorsComponent;

    @NoReactive() private themeObserver?: MutationObserver;
    @NoReactive() private themeListener?: () => void;
    @NoReactive() private modernPreference = false;
    @NoReactive() private keyListener?: (event: KeyboardEvent) => void;
    @NoReactive() private copyListener?: (event: MouseEvent) => void;
    @NoReactive() private focusListener?: (event: Event) => void;
    @NoReactive() private detailListener?: () => void;
    @NoReactive() private attentionReady = false;
    @NoReactive() private gestureListener?: () => void;
    @NoReactive() private previousAttention: AttentionSnapshot | null = null;
    @NoReactive() private documentRoot?: Document;

    constructor(
        @Optional() @Inject(DOCUMENT) private readonly injectedDocument?: Document,
        @Optional() @Inject(ToastService) private readonly toast?: ToastService | null
    ) {}

    @NoReactive()
    get indicatorElement(): HTMLButtonElement | null {
        return unwrapReactive(this.anchors?.indicatorElement) ?? null;
    }

    get imageLabel(): string {
        const state = this.state as any;
        void state?.localeRevision;
        const translator = state?.translator;
        const text = typeof translator?.translate === 'function' ? translator.translate('agent.message.closeImage') : '';
        return String(text || '').trim() || 'Close image';
    }

    openImage(image: AgentConsoleMessageImage): void {
        this.viewer?.openImage(image);
    }

    pickAttachment(): void {
        this.attachments?.pick();
    }

    notify(message: string): void {
        this.notifyHandler?.(message);
    }

    onImageClosed(): void {
        this.closeAction.emit();
    }

    /** Template binding: tracks attention fields and emits hidden-page notifications. */
    attentionTick(): string {
        const state = this.state as any;
        const snapshot: AttentionSnapshot = {
            approvals: Number(state?.pendingApprovals?.length || 0),
            questions: Number(state?.pendingQuestionQueue?.length || 0),
            status: String(state?.status || '')
        };
        this.applyAttention(snapshot);
        return '';
    }

    onInit(): void {
        const doc = this.resolveDocument();
        if (!doc) return;
        this.documentRoot = doc;
        this.setupAttention(doc);
        this.setupTheme(doc);
        this.setupModalKeys(doc);
        this.setupClipboard(doc);
        this.setupDetailLines(doc);
    }

    onAfterViewInit(): void {
        const doc = this.resolveDocument();
        const root = this.resolveRoot();
        if (!doc || !root) return;
        const focus = (): void => {
            const view = doc.defaultView as (Window & typeof globalThis) | null | undefined;
            if (view?.matchMedia?.('(pointer: fine)')?.matches === false) return;
            (root.querySelector?.('textarea.agent-input') as HTMLTextAreaElement | null)?.focus?.();
        };
        focus();
        this.focusListener = (event: Event) => {
            const target = event.target as Element | null;
            if (!target?.closest?.('.input-attachment, .input-stop')) return;
            Promise.resolve().then(focus);
        };
        root.addEventListener?.('click', this.focusListener);
    }

    protected resolveDocument(): Document | undefined {
        return (unwrapReactive(this.document) ?? unwrapReactive(this.injectedDocument)
            ?? (globalThis as { document?: Document }).document) as Document | undefined;
    }

    protected resolveRoot(): Element | null {
        const doc = this.resolveDocument();
        return (unwrapReactive(this.root) ?? doc?.querySelector?.('.agent-console') ?? null) as Element | null;
    }

    protected resolveMount(): HTMLElement | null {
        const doc = this.resolveDocument();
        return (unwrapReactive(this.mount) ?? doc?.getElementById?.('agent-console') ?? null) as HTMLElement | null;
    }

    // ----- theme sync -----

    protected setupTheme(doc: Document): void {
        const preference = unwrapReactive(this.preference) ?? doc.defaultView?.matchMedia?.('(prefers-color-scheme: light)');
        this.preference = preference ?? undefined;
        this.themeListener = () => {
            const state = this.state;
            if (!state) return;
            state.systemColorScheme = preference?.matches ? 'light' : 'dark';
            if (this.getThemeName?.() === 'system') {
                state.setTheme(resolveAgentConsoleTheme('system', state.systemColorScheme));
            }
            this.syncTheme(doc);
        };
        const Observer = doc.defaultView?.MutationObserver;
        const root = this.resolveRoot();
        if (root && Observer) {
            this.themeObserver = new Observer(() => this.syncTheme(doc));
            this.themeObserver.observe(root, { attributes: true, subtree: true, attributeFilter: ['data-theme-preference', 'style', 'class'] });
        }
        this.modernPreference = typeof preference?.addEventListener === 'function';
        if (this.modernPreference) preference?.addEventListener('change', this.themeListener);
        else preference?.addListener?.(this.themeListener);
        this.themeListener();
    }

    protected syncTheme(doc: Document): void {
        const state = this.state;
        if (!state) return;
        const name = this.getThemeName?.();
        this.applyTheme(doc, this.resolveRoot(), name, name ? state.customThemeAnchors?.[name] : undefined, state.systemColorScheme);
    }

    protected applyTheme(doc: Document, root: Element | null | undefined, themeName?: string,
        anchors?: ThemeAnchors, systemScheme: 'light' | 'dark' = 'dark'): string {
        const requested = String(themeName || 'dark');
        const known = isAgentConsoleThemeName(requested);
        const name = known || (requested && anchors) ? requested : 'dark';
        const palette = name === 'system' ? systemScheme : name;
        if (root?.getAttribute('data-theme') !== palette) root?.setAttribute('data-theme', palette);
        doc.documentElement?.setAttribute('data-agent-theme', name);
        if (name === 'system') doc.documentElement.setAttribute('data-agent-system-scheme', systemScheme);
        else doc.documentElement.removeAttribute('data-agent-system-scheme');
        const customAnchors = known ? undefined : anchors;
        this.applyCustomAnchors(doc, customAnchors);
        doc.querySelector('meta[name="theme-color"]')?.setAttribute(
            'content', customAnchors?.bg || THEME_COLORS[palette] || THEME_COLORS.dark
        );
        const html = doc.documentElement as unknown as { style?: { colorScheme?: string } };
        if (html.style) html.style.colorScheme = palette === 'light' ? 'light' : 'dark';
        return name;
    }

    protected applyCustomAnchors(doc: Document, anchors?: ThemeAnchors): void {
        const style = (doc.documentElement as any)?.style as CSSStyleDeclaration | undefined;
        if (!style) return;
        for (const name of CUSTOM_THEME_VARS) style.removeProperty(name);
        if (!anchors) return;
        const mix = (left: string, right: string, percent: number) => `color-mix(in srgb, ${left} ${percent}%, ${right})`;
        style.setProperty('--agent-web-bg', anchors.bg);
        style.setProperty('--agent-web-panel', mix(anchors.bg, anchors.fg, 94));
        style.setProperty('--agent-web-panel-raised', mix(anchors.bg, anchors.fg, 90));
        style.setProperty('--agent-web-border', mix(anchors.bg, anchors.fg, 70));
        style.setProperty('--agent-web-text', anchors.fg);
        style.setProperty('--agent-web-muted', mix(anchors.fg, anchors.bg, 62));
        style.setProperty('--agent-web-accent', anchors.accent);
        style.setProperty('--agent-web-focus', anchors.accent);
        style.setProperty('--agent-web-danger', anchors.danger || '#e07a7a');
        style.setProperty('--agent-web-strong', anchors.fg);
    }

    // ----- modal key capture -----

    protected setupModalKeys(doc: Document): void {
        const win = doc.defaultView as (Window & typeof globalThis) | null | undefined;
        if (!win?.addEventListener) return;
        this.keyListener = (event: KeyboardEvent) => this.handleKeydown(event);
        win.addEventListener('keydown', this.keyListener, true);
    }

    protected handleKeydown(event: KeyboardEvent): void {
        const state = this.state as any;
        const key = String(event.key || '');
        if (state?.settingsKeybindRecordingId && state?.settingsKeybindCaptureAction?.(event)) return;
        if (state?.projectSettingsOpen) {
            event.preventDefault();
            event.stopPropagation();
            void state.globalKeyInputAction?.(key, {
                ctrlKey: event.ctrlKey, metaKey: event.metaKey, shiftKey: event.shiftKey, altKey: event.altKey
            });
            return;
        }
        if (this.routeFocusKey(state, event)) return;
        if (state?.approvalsFocused && state.pendingApprovals?.length
            && ['a', 'A', 'd', 'D', 'Escape', 'escape'].includes(key)) {
            const focusKey = state.focusLayers?.resolveShortcutKey?.(key);
            if (focusKey) {
                event.preventDefault();
                event.stopPropagation();
                void state.handleFocusKey?.(focusKey, { setFocused() { /* no-op */ } });
                return;
            }
        }
        if (key !== 'Escape' || (!state?.textOverlay && state?.settingsPageOpen !== true && state?.timelineEventInspectorOpen !== true)) return;
        event.preventDefault();
        event.stopPropagation();
        if (state.textOverlay) state.closeTextOverlay?.(true);
        else if (state.settingsPageOpen === true) void state.settingsPageCloseAction?.();
        else if (state.timelineEventInspectorOpen) state.closeTimelineEventInspector?.();
    }

    /** Route keys that belong to console overlays/focus layers. */
    protected routeFocusKey(state: any, event: KeyboardEvent): boolean {
        if (event.defaultPrevented || isAgentConsoleTextEntryTarget(event.target)) {
            return false;
        }
        if (state?.settingsPageOpen === true || state?.settingsCenterOpen === true) {
            return false;
        }
        const key = String(event.key || '');
        if (state?.selectMenu) {
            event.preventDefault();
            event.stopPropagation();
            void routeAgentConsoleMenuKey(state, event, key === 'Enter');
            return true;
        }
        if (!state?.focusLayers?.isAnyFocusActive?.()) {
            return false;
        }
        if (event.ctrlKey || event.metaKey || event.altKey) {
            return false;
        }
        const focusKey = resolveAgentConsoleFocusKey(state.focusLayers, event);
        if (!focusKey) {
            return false;
        }
        if (key.length === 1 || key.startsWith('Arrow')
            || ['PageUp', 'PageDown', 'Home', 'End', 'Enter', 'Escape'].includes(key)) {
            event.preventDefault();
            event.stopPropagation();
        }
        void state.handleFocusKey?.(focusKey, { setFocused() { /* no-op */ } });
        return true;
    }

    /** Route a browser wheel event by active surface/dialog. */
    handleWheel(event: WheelEvent): void {
        if (event.deltaY === 0) {
            return;
        }
        const state = this.state as any;
        if (state?.textOverlay) {
            state.scrollTextOverlay(event.deltaY > 0 ? 1 : -1);
            event.preventDefault();
            return;
        }
        const menu = state?.selectMenu;
        if (menu && !isAgentConsoleSuggestionMenu(menu)) {
            state.moveSelectMenu(event.deltaY > 0 ? 1 : -1);
            event.preventDefault();
            return;
        }
        if (state?.messageLayout !== 'viewport') {
            return;
        }
        const follower = this.resolveFollower?.();
        if (!follower) {
            return;
        }
        follower.wheel(event.deltaY);
        if (event.deltaY < 0 && follower.atTop) {
            this.requestOlderMessages?.();
        }
        event.preventDefault();
    }

    /** PageUp/PageDown page the viewport history like the terminal. */
    handleHistoryKey(event: KeyboardEvent): void {
        if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) {
            return;
        }
        if (event.key !== 'PageUp' && event.key !== 'PageDown') {
            return;
        }
        const state = this.state as any;
        if (!state) return;
        if (state.textOverlay || state.selectMenu || state.pendingQuestion || state.approvalsFocused) {
            return;
        }
        if (state.focusLayers?.isAnyFocusActive?.() && !state.messagesFocused) {
            return;
        }
        if (String(state.input || '').trim()) {
            return;
        }
        const follower = this.resolveFollower?.();
        if (!follower) {
            return;
        }
        event.preventDefault();
        follower.page(event.key === 'PageUp' ? -1 : 1);
        if (event.key === 'PageUp' && follower.atTop) {
            this.requestOlderMessages?.();
        }
    }

    // ----- clipboard copy -----

    protected setupClipboard(doc: Document): void {
        const mount = this.resolveMount();
        if (!mount) return;
        this.copyListener = (event: MouseEvent) => {
            const text = doc.defaultView?.getSelection?.()?.toString()?.trim() || '';
            if (!text) return;
            event.preventDefault();
            const locale = String(this.state?.translator?.currentLocale || '').toLowerCase();
            const label = locale.startsWith('zh') ? '已复制' : 'Copied';
            void writeAgentWebClipboard(text, {
                clipboard: doc.defaultView?.navigator?.clipboard ?? null,
                document: doc
            }).then(() => {
                this.toast?.show?.(label, { tone: 'success', durationMs: 1800 });
            });
        };
        mount.addEventListener?.('contextmenu', this.copyListener);
    }

    // ----- detail-line sizing -----

    protected setupDetailLines(doc: Document): void {
        if (this.pinnedDetailLines != null) return;
        const view = doc.defaultView as (Window & typeof globalThis) | null | undefined;
        if (!view) return;
        this.detailListener = () => {
            if (typeof this.state?.setMessageDetailVisibleLines !== 'function') return;
            const height = view.innerHeight || 900;
            this.state.setMessageDetailVisibleLines(Math.max(8, Math.min(24, Math.floor((height - 280) / 22))));
        };
        this.detailListener();
        view.addEventListener?.('resize', this.detailListener);
    }

    // ----- attention notifications -----

    protected setupAttention(doc: Document): void {
        if (this.attentionReady) return;
        this.attentionReady = true;
        const NotificationCtor = this.notificationConstructor(doc);
        if (!NotificationCtor) return;
        const requestPermission = (): void => {
            try {
                if (NotificationCtor.permission === 'default' && typeof NotificationCtor.requestPermission === 'function') {
                    void NotificationCtor.requestPermission().catch(() => undefined);
                }
            } catch {
                // ignore unsupported permission prompts
            }
        };
        this.gestureListener = () => {
            requestPermission();
            doc.removeEventListener?.('pointerdown', this.gestureListener!);
            doc.removeEventListener?.('keydown', this.gestureListener!);
        };
        if (NotificationCtor.permission !== 'granted') {
            doc.addEventListener?.('pointerdown', this.gestureListener, { once: true });
            doc.addEventListener?.('keydown', this.gestureListener, { once: true });
        }
    }

    protected applyAttention(next: AttentionSnapshot): void {
        const previous = this.previousAttention;
        this.previousAttention = next;
        if (!previous) return;
        const state = this.state as any;
        if (next.approvals > previous.approvals) {
            const request: any = state?.pendingApprovals?.[next.approvals - 1];
            const tool = String(request?.toolName || request?.name || request?.command || '').trim();
            this.showNotification(
                this.translate('attentionTitle', 'TSDI Agent'),
                this.translate('attentionApproval', 'Approval needed: {tool}', { tool: tool || 'tool' }),
                'tsdi-approval'
            );
        }
        if (next.questions > previous.questions) {
            const question: any = state?.pendingQuestionQueue?.[next.questions - 1];
            const text = String(question?.question || question?.title || '').trim().slice(0, 160);
            this.showNotification(
                this.translate('attentionTitle', 'TSDI Agent'),
                this.translate('attentionQuestion', 'Question: {question}', { question: text || 'input needed' }),
                'tsdi-question'
            );
        }
        if (previous.status === 'running' && next.status !== 'running' && next.status) {
            const failed = next.status === 'error' || next.status === 'failed';
            const session = String(state?.title || state?.sessionId || '').trim();
            this.showNotification(
                this.translate('attentionTitle', 'TSDI Agent'),
                failed
                    ? this.translate('attentionTurnFailed', 'Turn failed: {session}', { session })
                    : this.translate('attentionTurnDone', 'Turn finished: {session}', { session }),
                'tsdi-turn'
            );
        }
    }

    protected translate(key: string, fallback: string, params?: Record<string, any>): string {
        return formatAgentUiNotice(this.state?.translator, key, params) || fallback;
    }

    protected notificationConstructor(doc: Document): BrowserNotificationConstructor | null {
        return this.notification
            ?? (doc.defaultView as any)?.Notification
            ?? (globalThis as any)?.Notification
            ?? null;
    }

    protected showNotification(title: string, body: string, tag: string): void {
        const doc = this.resolveDocument();
        if (!doc) return;
        const NotificationCtor = this.notificationConstructor(doc);
        if (!NotificationCtor || NotificationCtor.permission !== 'granted') return;
        try {
            if (String(doc.visibilityState || 'visible') === 'visible') return;
            new NotificationCtor(title, { body, tag });
        } catch {
            // Notification construction can throw on insecure origins
        }
    }

    onDestroy(): void {
        const doc = this.resolveDocument();
        const root = this.resolveRoot();
        const mount = this.resolveMount();
        const preference = unwrapReactive(this.preference);
        if (doc) {
            if (this.modernPreference) preference?.removeEventListener('change', this.themeListener!);
            else preference?.removeListener?.(this.themeListener!);
            root?.removeAttribute('data-theme');
            doc.documentElement?.removeAttribute('data-agent-theme');
            doc.documentElement?.removeAttribute('data-agent-system-scheme');
            this.applyCustomAnchors(doc);
            doc.documentElement?.style?.removeProperty('color-scheme');
            if (this.keyListener) (doc.defaultView as any)?.removeEventListener?.('keydown', this.keyListener, true);
            if (this.gestureListener) {
                doc.removeEventListener?.('pointerdown', this.gestureListener);
                doc.removeEventListener?.('keydown', this.gestureListener);
            }
            const view = doc.defaultView as any;
            if (this.detailListener) view?.removeEventListener?.('resize', this.detailListener);
        }
        if (this.copyListener) mount?.removeEventListener?.('contextmenu', this.copyListener);
        if (this.focusListener) root?.removeEventListener?.('click', this.focusListener);
        this.themeObserver?.disconnect();
        this.themeObserver = undefined;
        this.themeListener = undefined;
        this.keyListener = undefined;
        this.copyListener = undefined;
        this.focusListener = undefined;
        this.detailListener = undefined;
        this.gestureListener = undefined;
        this.previousAttention = null;
    }
}
