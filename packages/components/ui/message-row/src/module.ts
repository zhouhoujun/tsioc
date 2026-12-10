import { Module } from '@tsdi/ioc';
import { MessageRowComponent } from './message-row';

@Module({
    declarations: [MessageRowComponent],
    exports: [MessageRowComponent]
})
export class MessageRowModule {}
