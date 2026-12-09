import { Module } from '@tsdi/ioc';
import { ProgressCircleComponent } from './progress-circle';

@Module({
    declarations: [ProgressCircleComponent],
    exports: [ProgressCircleComponent]
})
export class ProgressCircleModule {}
