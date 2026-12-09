import { Module } from '@tsdi/ioc';
import { LineCommentComponent } from './line-comment';
import { LineCommentEditorComponent } from './line-comment-editor';

@Module({
    declarations: [LineCommentComponent, LineCommentEditorComponent],
    exports: [LineCommentComponent, LineCommentEditorComponent]
})
export class LineCommentModule {}
