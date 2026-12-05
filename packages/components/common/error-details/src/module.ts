import { Module } from '@tsdi/ioc';
import { CollapsibleModule } from '../../collapsible/src/module';
import { ErrorDetailsComponent } from './error-details';

@Module({
    imports: [CollapsibleModule],
    declarations: [ErrorDetailsComponent],
    exports: [ErrorDetailsComponent]
})
export class ErrorDetailsModule {}
