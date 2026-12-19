import { Module } from '@tsdi/ioc';
import { IconModule } from '../../icon';
import { DynamicFormComponent } from './dynamic-form';
import { DynamicFieldWidgetComponent } from './dynamic-field-widget';

@Module({
    imports: [IconModule],
    declarations: [DynamicFormComponent, DynamicFieldWidgetComponent],
    exports: [DynamicFormComponent, DynamicFieldWidgetComponent]
})
export class DynamicFormModule {}
