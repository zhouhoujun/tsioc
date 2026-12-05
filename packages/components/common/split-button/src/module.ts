import { Module } from '@tsdi/ioc';
import { IconModule } from '../../icon';
import { SplitButtonComponent } from './split-button';

@Module({
    imports: [IconModule],
    declarations: [SplitButtonComponent],
    exports: [SplitButtonComponent]
})
export class SplitButtonModule {}
