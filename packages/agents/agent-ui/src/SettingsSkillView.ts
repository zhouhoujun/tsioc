import type { SettingsSkill } from './SettingsIntegrations';

export interface SettingsSkillRow {
    id: string;
    summary: string;
    lines: string[];
    inspect: () => Promise<void>;
}

interface SkillViewState {
    settingsSkills: SettingsSkill[];
    settingsSkillDetail: { id: string; lines: string[] } | null;
    settingsPageSkillInspectAction?: (skill: SettingsSkill) => Promise<{ id: string; lines: string[] } | null>;
}

/** Web settings page: skill card rows with inline detail expansion. */
export function settingsSkillRows(state: SkillViewState): SettingsSkillRow[] {
    const expanded = state.settingsSkillDetail;
    return (state.settingsSkills || []).map(skill => ({
        id: skill.id,
        summary: skill.summary,
        lines: expanded?.id === skill.id ? expanded.lines : [],
        inspect: () => inspectSettingsSkill(state, skill)
    }));
}

export async function inspectSettingsSkill(state: SkillViewState, skill: SettingsSkill): Promise<void> {
    if (state.settingsSkillDetail?.id === skill.id) {
        state.settingsSkillDetail = null;
        return;
    }
    const detail = await state.settingsPageSkillInspectAction?.(skill);
    state.settingsSkillDetail = detail ?? null;
}
