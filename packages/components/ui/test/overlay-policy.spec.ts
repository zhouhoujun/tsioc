import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { DEFAULT_OVERLAY_POLICY, resolveOverlayPolicy } from '../common';
import { PopoverComponent } from '../popover';
import { DialogComponent } from '../dialog';
import { DrawerComponent } from '../drawer';
import { TooltipComponent } from '../tooltip';

@Suite('common overlay policy')
export class OverlayPolicyTest {
    @Test('defaults, explicit overrides and policy precedence are deterministic')
    resolves() {
        expect(resolveOverlayPolicy()).toEqual(DEFAULT_OVERLAY_POLICY);
        const merged = resolveOverlayPolicy(
            { portal: true, focusTrap: false },
            { portal: false, outside: true, scrollLock: false }
        );
        expect(merged.portal).toEqual(true);
        expect(merged.focusTrap).toEqual(false);
        expect(merged.outside).toEqual(true);
        expect(merged.scrollLock).toEqual(false);
        expect(merged.restoreFocus).toEqual(true);
    }

    @Test('dialog and drawer consume the same policy contract')
    dialogAndDrawerPolicy() {
        const dialog = new DialogComponent();
        dialog.policy = { exitMotion: true, backdrop: false, focusTrap: false, scrollLock: false };
        expect(dialog.overlayPolicy.exitMotion).toEqual(true);
        expect(dialog.overlayPolicy.backdrop).toEqual(false);
        expect(dialog.overlayPolicy.focusTrap).toEqual(false);
        expect(dialog.overlayPolicy.scrollLock).toEqual(false);
        expect(dialog.overlayPolicy.restoreFocus).toEqual(true);

        const drawer = new DrawerComponent();
        drawer.policy = { backdrop: false, restoreFocus: false, focusTrap: false };
        expect(drawer.overlayPolicy.backdrop).toEqual(false);
        expect(drawer.overlayPolicy.restoreFocus).toEqual(false);
        expect(drawer.overlayPolicy.focusTrap).toEqual(false);
        expect(drawer.overlayPolicy.scrollLock).toEqual(true);

        const tooltip = new TooltipComponent();
        tooltip.policy = { portal: true };
        expect(tooltip.overlayPolicy.portal).toEqual(true);
        tooltip.policy = { portal: false };
        expect(tooltip.overlayPolicy.portal).toEqual(false);
    }

    @Test('popover consumes a single policy object')
    popoverPolicy() {
        const popover = new PopoverComponent();
        popover.policy = {
            portal: true,
            outside: true,
            focusTrap: false,
            scrollLock: false,
            restoreFocus: false
        };
        expect(popover.overlayPolicy.portal).toEqual(true);
        expect(popover.overlayPolicy.outside).toEqual(true);
        expect(popover.overlayPolicy.focusTrap).toEqual(false);
        expect(popover.overlayPolicy.scrollLock).toEqual(false);
        expect(popover.overlayPolicy.restoreFocus).toEqual(false);
        expect(popover.overlayPolicy.backdrop).toEqual(true);
    }
}
