import { Module } from '@tsdi/ioc';
import { TruncatedTextComponent } from './truncated-text';

@Module({
    declarations: [TruncatedTextComponent],
    exports: [TruncatedTextComponent]
})
export class TruncatedTextModule {}
