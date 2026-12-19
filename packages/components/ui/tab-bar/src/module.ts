import { Module } from '@tsdi/ioc';
import { IconModule } from '../../icon';
import { TabBarComponent } from './tab-bar';
import { TabContextMenuComponent } from './tab-context-menu';
import { InlineInputModule } from '../../inline-input/src/module';
import { TabStateIndicatorModule } from '../../tab-state-indicator/src/module';

/**
 * Complex component entry point (`@tsdi/components/ui/tab-bar`). Hosts
 * that only paint the strip import this module; panes use `tabs`.
 */
@Module({
    imports: [IconModule, InlineInputModule, TabStateIndicatorModule],
    declarations: [TabBarComponent, TabContextMenuComponent],
    exports: [TabBarComponent, TabContextMenuComponent]
})
export class TabBarModule {}
