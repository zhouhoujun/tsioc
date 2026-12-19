import { Module } from '@tsdi/ioc';
import { SplitterComponent } from './splitter';

@Module({
    declarations: [SplitterComponent],
    exports: [SplitterComponent]
})
export class SplitterModule {}
