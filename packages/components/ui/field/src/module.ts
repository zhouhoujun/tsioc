import { Module } from '@tsdi/ioc';
import { IconModule } from '../../icon';
import { TooltipModule } from '../../tooltip/src/module';
import { FieldComponent } from './field';

@Module({
    imports: [IconModule, TooltipModule],
    declarations: [FieldComponent],
    exports: [FieldComponent]
})
export class FieldModule {}
