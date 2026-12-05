import { Module } from '@tsdi/ioc';
import { TextShimmerComponent } from './text-shimmer';

@Module({
    declarations: [TextShimmerComponent],
    exports: [TextShimmerComponent]
})
export class TextShimmerModule {}
