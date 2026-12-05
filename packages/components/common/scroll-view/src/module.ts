import { Module } from '@tsdi/ioc';
import { ScrollViewComponent } from './scroll-view';

@Module({
    declarations: [ScrollViewComponent],
    exports: [ScrollViewComponent]
})
export class ScrollViewModule {}
