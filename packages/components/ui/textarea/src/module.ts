import { Module } from '@tsdi/ioc';
import { TextareaComponent } from './textarea';

@Module({
    declarations: [TextareaComponent],
    exports: [TextareaComponent]
})
export class TextareaModule {}
