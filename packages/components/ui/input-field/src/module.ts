import { Module } from '@tsdi/ioc';
import { InputFieldComponent } from './input-field';

@Module({
    declarations: [InputFieldComponent],
    exports: [InputFieldComponent]
})
export class InputFieldModule {}
