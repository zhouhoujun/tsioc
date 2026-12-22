import { Module } from '@tsdi/ioc';
import { IconModule } from '../../icon';
import { InputComponent } from './input';

@Module({
    imports: [IconModule],
    declarations: [InputComponent],
    exports: [InputComponent]
})
export class InputModule {}
