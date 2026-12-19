import { Module } from '@tsdi/ioc';
import { IconModule } from '../../icon';
import { TransferComponent } from './transfer';

@Module({
    imports: [IconModule],
    declarations: [TransferComponent],
    exports: [TransferComponent]
})
export class TransferModule {}
