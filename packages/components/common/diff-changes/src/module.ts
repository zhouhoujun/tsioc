import { Module } from '@tsdi/ioc';
import { DiffChangesComponent } from './diff-changes';

@Module({
    declarations: [DiffChangesComponent],
    exports: [DiffChangesComponent]
})
export class DiffChangesModule {}
