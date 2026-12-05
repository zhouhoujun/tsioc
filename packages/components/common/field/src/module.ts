import { Module } from '@tsdi/ioc';
import { TooltipModule } from '../../tooltip/src/module';
import { FieldComponent } from './field';

@Module({
    imports: [TooltipModule],
    declarations: [FieldComponent],
    exports: [FieldComponent]
})
export class FieldModule {}
