import { Module } from '@tsdi/ioc';
import { HoverCardComponent } from './hover-card';

@Module({
    declarations: [HoverCardComponent],
    exports: [HoverCardComponent]
})
export class HoverCardModule {}
