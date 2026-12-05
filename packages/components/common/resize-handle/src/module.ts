import { Module } from '@tsdi/ioc';
import { ResizeHandleComponent } from './resize-handle';

@Module({
    declarations: [ResizeHandleComponent],
    exports: [ResizeHandleComponent]
})
export class ResizeHandleModule {}
