import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { DEFAULT_OVERLAY_POLICY, resolveOverlayPolicy } from '../src';
import { PopoverComponent } from '../popover';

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
