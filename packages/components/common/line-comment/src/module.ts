import { Module } from '@tsdi/ioc';
import { LineCommentComponent } from './line-comment';

@Module({
    declarations: [LineCommentComponent],
    exports: [LineCommentComponent]
})
export class LineCommentModule {}
