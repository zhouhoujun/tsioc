import { Module } from '@tsdi/ioc';
import { IconModule } from '../../icon';
import { WorkspaceLayoutComponent } from './workspace-layout';

@Module({
    imports: [IconModule],
    declarations: [WorkspaceLayoutComponent],
    exports: [WorkspaceLayoutComponent]
})
export class WorkspaceLayoutModule {}

/** Short entry-point alias: `@tsdi/components/ui/layout` exports both. */
export const LayoutModule = WorkspaceLayoutModule;
