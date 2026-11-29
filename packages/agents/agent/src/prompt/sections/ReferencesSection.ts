import { Injectable } from '@tsdi/ioc';
import { PromptSection, PromptSectionContext } from '../PromptSection';

/**
 * Advertises named external directories with a description. Hidden references
 * stay out of instructions (they remain usable when the user names them).
 */
@Injectable()
export class ReferencesSection extends PromptSection {
    name(): string { return 'references'; }
    priority = 45;

    render(context: PromptSectionContext): string {
        const references = context.extra?.references as Record<string, { path?: string; description?: string; hidden?: boolean; error?: string }> | undefined;
        const entries = Object.entries(references || {})
            .filter(([, reference]) => !!reference?.description && reference.hidden !== true && !!reference.path);
        if (!entries.length) {
            return '';
        }
        return [
            '## References',
            'Named external directories (outside the workspace). Read files with `read_file` using `ref://<alias>/<path>`; external-directory permissions still apply.',
            ...entries.map(([alias, reference]) => `- ${alias} (${reference.path}): ${reference.description}${reference.error ? ' [unavailable]' : ''}`)
        ].join('\n');
    }
}
