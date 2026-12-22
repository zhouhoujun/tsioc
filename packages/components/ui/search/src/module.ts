import { Module } from '@tsdi/ioc';
import { IconModule } from '../../icon';
import { SearchComponent } from './search';

@Module({
    imports: [IconModule],
    declarations: [SearchComponent],
    exports: [SearchComponent]
})
export class SearchModule {}
