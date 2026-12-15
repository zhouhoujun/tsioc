import type { AgentConsoleSettingsSkill } from './AgentConsoleSettingsIntegrations';

export interface AgentConsoleSettingsSkillRow {
    id: string;
    summary: string;
    lines: string[];
    inspect: () => Promise<void>;
}

interface SkillViewState {
    settingsSkills: AgentConsoleSettingsSkill[];
    settingsSkillDetail: { id: string; lines: string[] } | null;
    settingsPageSkillInspectAction?: (skill: AgentConsoleSettingsSkill) => Promise<{ id: string; lines: string[] } | null>;
}

/** Web settings page: skill card rows with inline detail expansion. */
export function settingsSkillRows(state: SkillViewState): AgentConsoleSettingsSkillRow[] {
    const expanded = state.settingsSkillDetail;
    return (state.settingsSkills || []).map(skill => ({
        id: skill.id,
        summary: skill.summary,
        lines: expanded?.id === skill.id ? expanded.lines : [],
        inspect: () => inspectSettingsSkill(state, skill)
    }));
}

export async function inspectSettingsSkill(state: SkillViewState, skill: AgentConsoleSettingsSkill): Promise<void> {
    if (state.settingsSkillDetail?.id === skill.id) {
        state.settingsSkillDetail = null;
        return;
    }
    const detail = await state.settingsPageSkillInspectAction?.(skill);
    state.settingsSkillDetail = detail ?? null;
}
