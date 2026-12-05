import { Module } from '@tsdi/ioc';
import { AnimatedNumberComponent } from './animated-number';

@Module({
    declarations: [AnimatedNumberComponent],
    exports: [AnimatedNumberComponent]
})
export class AnimatedNumberModule {}
