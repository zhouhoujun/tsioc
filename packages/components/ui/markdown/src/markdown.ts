import { Attribute, Component } from '@tsdi/components';

/** Renderer-neutral Markdown token used by native tables/code surfaces. */
export interface MarkdownToken {
    text: string;
    tone?: string;
    /** Link/table cells keep the target so DOM hosts can render an anchor. */
    href?: string;
    image?: { src: string; alt?: string };
}

export interface MarkdownTableCell {
    tokens: MarkdownToken[];
    align?: string;
}

/**
 * Semantic table shell shared by DOM hosts. The terminal renderer can consume
 * the same cell model and paint its own grid; no host-specific markup lives in
 * agent-ui.
 */
@Component({
    selector: 'markdown-table, ui-markdown-table',
    template: `
    <div class="markdown-table">
        <table role="table" aria-label="{{ariaLabel || null}}"
            aria-rowcount="{{rows.length + 1}}" aria-colcount="{{header.length}}">
            <thead>
                <tr class="markdown-row markdown-head">
                    <th scope="col" class="markdown-cell align-{{cell.align || 'left'}}" v-for="cell in header"><span class="markdown-token-group" v-for="token in cell.tokens"><a v-if="token.href" class="markdown-token markdown-token-link" data-tone="{{token.tone}}" [attr.href]="token.href" target="_blank" rel="noopener noreferrer">{{token.text}}</a><span v-else class="markdown-token" data-tone="{{token.tone}}">{{token.text}}</span></span></th>
                </tr>
            </thead>
            <tbody>
                <tr class="markdown-row" v-for="row in rows">
                    <td class="markdown-cell align-{{cell.align || 'left'}}" v-for="cell in row"><span class="markdown-token-group" v-for="token in cell.tokens"><a v-if="token.href" class="markdown-token markdown-token-link" data-tone="{{token.tone}}" [attr.href]="token.href" target="_blank" rel="noopener noreferrer">{{token.text}}</a><span v-else class="markdown-token" data-tone="{{token.tone}}">{{token.text}}</span></span></td>
                </tr>
            </tbody>
        </table>
    </div>`
})
export class MarkdownTableComponent {
    @Attribute() header: MarkdownTableCell[] = [];
    @Attribute() rows: MarkdownTableCell[][] = [];
    @Attribute() ariaLabel = '';
}

/** Semantic code shell; hosts own the surrounding language/copy chrome. */
@Component({
    selector: 'markdown-code, ui-markdown-code',
    template: `
    <pre class="markdown-code"><code><span class="markdown-code-line" v-for="line in lines"><span class="markdown-code-token" data-tone="{{token.tone}}" v-for="token in line">{{token.text}}</span></span></code></pre>`
})
export class MarkdownCodeComponent {
    @Attribute() lines: MarkdownToken[][] = [];
}
