import { Module } from '@tsdi/ioc';
import { IconModule } from '../../icon';
import { CollapsibleComponent } from './collapsible';

@Module({
    imports: [IconModule],
    declarations: [CollapsibleComponent],
    exports: [CollapsibleComponent]
})
export class CollapsibleModule {}
