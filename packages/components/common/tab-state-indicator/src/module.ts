import { Module } from '@tsdi/ioc';
import { TabStateIndicatorComponent } from './tab-state-indicator';

@Module({
    declarations: [TabStateIndicatorComponent],
    exports: [TabStateIndicatorComponent]
})
export class TabStateIndicatorModule {}
