import { Module } from '@tsdi/ioc';
import { IconModule } from '../../icon';
import { ChipComponent } from './chip';

@Module({
    imports: [IconModule],
    declarations: [ChipComponent],
    exports: [ChipComponent]
})
export class ChipModule {}
