import { Module } from '@tsdi/ioc';
import { TooltipModule } from '../../tooltip/src/module';
import { TruncatedTextComponent } from './truncated-text';

@Module({
    imports: [TooltipModule],
    declarations: [TruncatedTextComponent],
    exports: [TruncatedTextComponent]
})
export class TruncatedTextModule {}
