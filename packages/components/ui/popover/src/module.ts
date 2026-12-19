import { Module } from '@tsdi/ioc';
import { IconModule } from '../../icon';
import { PopoverComponent } from './popover';

@Module({
    imports: [IconModule],
    declarations: [PopoverComponent],
    exports: [PopoverComponent]
})
export class PopoverModule {}
