import { Module } from '@tsdi/ioc';
import { IconModule } from '../../icon';
import { DialogComponent } from './dialog';

/**
 * Complex component entry point (`@tsdi/components/ui/dialog`): the shared
 * modal shell. Basic components stay in the root index.
 */
@Module({
    imports: [IconModule],
    declarations: [DialogComponent],
    exports: [DialogComponent]
})
export class DialogModule {}
