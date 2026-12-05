import { Module } from '@tsdi/ioc';
import { LoaderComponent } from './loader';

@Module({
    declarations: [LoaderComponent],
    exports: [LoaderComponent]
})
export class LoaderModule {}
