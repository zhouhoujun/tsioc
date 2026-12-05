import { Module } from '@tsdi/ioc';
import { FileIconComponent } from './file-icon';

@Module({
    declarations: [FileIconComponent],
    exports: [FileIconComponent]
})
export class FileIconModule {}
