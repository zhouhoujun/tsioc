import { Module } from '@tsdi/ioc';
import { IconModule } from '../../icon';
import { SelectComponent } from './select';

@Module({
    imports: [IconModule],
    declarations: [SelectComponent],
    exports: [SelectComponent]
})
export class SelectModule {}
