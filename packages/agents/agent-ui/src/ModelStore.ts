import { FileAdapter } from '@tsdi/common';
import { Injectable, Optional } from '@tsdi/ioc';
import { PathProvider, resolveDirectory, resolveStoreFile } from './PathProvider';

export interface ModelStoreData {
    favorites: string[];
    recents: string[];
}

@Injectable()
export class ModelStore {
    constructor(@Optional() private fileAdapter?: FileAdapter | null, @Optional() private paths?: PathProvider | null) {}

    async load(workspace: string): Promise<ModelStoreData> {
        if (!workspace || !this.fileAdapter) return { favorites: [], recents: [] };
        try {
            const text = await this.fileAdapter.readText(this.path(workspace));
            const parsed = JSON.parse(text);
            const favorites = this.normalizeNames(parsed?.favorites);
            const recents = this.normalizeNames(parsed?.recents);
            return { favorites, recents };
        } catch {
            return { favorites: [], recents: [] };
        }
    }

    async save(workspace: string, data: ModelStoreData): Promise<void> {
        if (!workspace || !this.fileAdapter) return;
        const directory = this.paths?.dotDirectory(workspace) || resolveDirectory(this.fileAdapter, workspace);
        await this.fileAdapter.mkdir(directory, { recursive: true });
        await this.fileAdapter.writeText(this.path(workspace), JSON.stringify({
            version: 1,
            favorites: this.normalizeNames(data?.favorites),
            recents: this.normalizeNames(data?.recents)
        }, null, 2));
    }

    private normalizeNames(names: unknown): string[] {
        if (!Array.isArray(names)) return [];
        const seen: string[] = [];
        names.forEach((value) => {
            const name = String(value ?? '').trim();
            if (name && !seen.includes(name)) {
                seen.push(name);
            }
        });
        return seen.slice(0, 10);
    }

    private path(workspace: string): string {
        return this.paths?.storeFile(workspace, 'models.json') || resolveStoreFile(this.fileAdapter!, workspace, 'models.json');
    }
}
