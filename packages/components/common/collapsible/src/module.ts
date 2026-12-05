import { Module } from '@tsdi/ioc';
import { CollapsibleComponent } from './collapsible';

@Module({
    declarations: [CollapsibleComponent],
    exports: [CollapsibleComponent]
})
export class CollapsibleModule {}
