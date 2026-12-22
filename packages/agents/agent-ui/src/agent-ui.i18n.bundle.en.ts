import type { TranslationBundle } from '@tsdi/i18n';
import { AGENT_UI_NOTICE_EN } from './agent-ui.i18n.notice.en';
import { AGENT_UI_ERROR_EN } from './agent-ui.i18n.error';
import { AGENT_UI_TOOL_LABELS_EN } from './agent-ui.i18n.tools';
import { AGENT_UI_HINT_EN, AGENT_UI_MENU_EN } from './agent-ui.i18n.menu';
import { AGENT_UI_PANEL_EN } from './agent-ui.i18n.panel';
import { AGENT_UI_APPROVAL_EN } from './agent-ui.i18n.approval';
import { AGENT_UI_DIAG_EN } from './agent-ui.i18n.diagnostics';
import { AGENT_UI_TRANSCRIPT_EN } from './agent-ui.i18n.transcript';
import { AGENT_UI_EN_FOLLOW_UP_ONLY_TERMS, AGENT_UI_SESSION_CLOSING_MESSAGES } from './agent-ui.i18n.constants';

export const agentUiEnglish: TranslationBundle = {
    locale: 'en',
    messages: {
        agent: {
            web: {
                loading: 'Loading…', retry: 'Retry', home: 'Home', searchSessions: 'Search sessions', newSession: 'New session', closeTab: 'Close tab', closeOthers: 'Close other tabs', closeRight: 'Close tabs to the right', noClosedTabs: 'No recently closed tabs.',
                context: 'Context', contextUsed: 'Used context', contextAddedOverTime: 'Added over time', contextAdded: 'Added', contextTotal: 'Total', contextCache: 'Cache', contextCacheHit: 'Cache hit', contextRaw: 'Raw', contextSession: 'Session', contextSetupRules: 'Setup & rules', contextShell: 'Shell', contextThinking: 'Thinking', contextMessages: 'Messages', contextFiles: 'Files', contextImages: 'Images', contextTools: 'Tools', contextToolCatalog: 'Tool catalog', contextAgentsDoc: 'AGENTS.md (project)', contextSystem: 'System', contextEmpty: 'No context usage recorded yet.', contextEstimated: 'Estimated from visible session data', contextDownload: 'Download context report', contextPeak: 'peak',
                extensions: 'Extensions', extensionsMcp: 'MCP', extensionsPlugins: 'Plugins', extensionsSkills: 'Skills',
                contextCompaction: 'Checkpoint', contextSubagents: 'Subagents', contextCodeMode: 'Code Mode', contextNotices: 'Notices', contextSkills: 'Skills', contextMcp: 'MCP instructions', contextAgentsGlobal: 'AGENTS.md (global)', contextUnattributed: 'Unattributed', contextCumulative: 'Cumulative growth', contextCacheHitRate: 'Cache hit rate', contextMisses: '{count} misses', contextLastCache: 'last {percent}', contextOverLimit: 'Over limit', contextCacheScopeCompaction: 'since compaction', contextCacheScopeSession: 'full session', contextCacheRequests: '{count} requests', contextCacheHelpHeader: 'Share of input tokens served from cache ({scope} · {requests})', contextCacheRead: '{tokens} read', contextCacheFresh: '{tokens} fresh', contextCacheWrite: '{tokens} write', contextCacheLast: 'Last request: {percent}', contextCacheLastMiss: 'Last request: {percent} · {count} misses (<50%)', contextReconcileMismatch: 'Estimates exceed model total by {pct}%. Showing unscaled counts.', contextReconcileDrift: 'Breakdown scaled down {pct}% to match provider prompt total (cross-model tokenizer drift).', contextShowMore: 'Show {count} more', contextUnattributedNote: 'Includes tokenizer variance, unpersisted request-time additions (tool schemas or ephemeral plugin context hooks), and any unmeasured media.',
                contextBreakdown: 'Context Breakdown', contextBreakdownNote: 'Approximate breakdown of input tokens. "Other" includes tool definitions and overhead.', contextMap: 'Context Map', contextMapNote: 'Proportional share of context sources', contextBreakdownSystem: 'System', contextBreakdownUser: 'User', contextBreakdownAssistant: 'Assistant', contextBreakdownTool: 'Tool Calls', contextBreakdownOther: 'Other',
                contextStatSession: 'Session', contextStatMessages: 'Messages', contextStatProvider: 'Provider', contextStatModel: 'Model', contextStatLimit: 'Context Limit', contextStatTotalTokens: 'Total Tokens', contextStatUsage: 'Usage', contextStatInputTokens: 'Input Tokens', contextStatOutputTokens: 'Output Tokens', contextStatReasoningTokens: 'Reasoning Tokens', contextStatCacheTokens: 'Cache Tokens (read/write)', contextStatUserMessages: 'User Messages', contextStatAssistantMessages: 'Assistant Messages', contextStatTotalCost: 'Total Cost', contextStatSessionCreated: 'Session Created', contextStatLastActivity: 'Last Activity',
                contextSystemPrompt: 'System prompt', contextSystemPromptNote: 'Latest system-role message recorded in this session', contextSystemPromptEmpty: 'No system-role message is recorded in this session.', contextRawMessages: 'Raw messages', contextViewRaw: 'View raw message',
                goalActive: 'Following goal', goalPaused: 'Goal paused', goalReached: 'Goal reached', goalStatusActive: 'Active', goalStatusPaused: 'Paused', goalStatusFinished: 'Finished', goalPause: 'Pause', goalResume: 'Resume', goalClear: 'Clear', goalDismiss: 'Dismiss', goalPopover: 'Goal details',
                usageMenuLabel: 'Session usage', usageMenuTokens: 'Tokens', usageMenuCost: 'Cost', usageMenuContext: 'Context used', usageMenuView: 'View context usage',
                tabsToRail: 'Move session tabs to the left rail', tabsToTop: 'Move session tabs to the top', resizeTabRail: 'Resize session tabs',
                sessions: 'Sessions', projects: 'Projects', project: 'project', manageSessions: 'Manage sessions', addProject: 'Add project', openWorkspace: 'Open', removeWorkspace: 'Remove', addWorkspace: 'Add', workspacePathPlaceholder: 'Absolute directory path', noWorkspaces: 'No workspace roots are configured. Start serve with --allow-workspace.', folderSearchPlaceholder: 'Search folders', recentWorkspaces: 'Workspace roots', noSubfolders: 'No subfolders.', parentFolder: 'Parent folder', selectFolder: 'Select folder', pin: 'Pin', unpin: 'Unpin', archive: 'Archive', unarchive: 'Unarchive', archived: 'Archived', showArchived: 'Show archived', hideArchived: 'Hide archived', allProjects: 'All projects', settings: 'Settings', teams: 'Teams', automations: 'Automations', jumpToMessage: 'Jump to message', previousMessage: 'Previous message', nextMessage: 'Next message', inSession: 'in {title}', noAutomations: 'No automations yet', automationsHint: 'Create one with New automation or ask the agent to schedule a prompt; scheduled jobs run in the gateway.', pause: 'Pause', resume: 'Resume', runNow: 'Run now', recover: 'Recover', confirmCancel: 'Confirm cancel', openSession: 'Open session', paused: 'paused', runs: '{count} runs', nextRun: 'next {time}', lastRun: 'last {time}', automationSearchPlaceholder: 'Search automations', automationNoMatches: 'No automations match this search.', automationActive: 'Active', automationFailed: 'Needs attention', automationName: 'Name', automationNamePlaceholder: 'Optional name shown in the list', automationPrompt: 'Prompt', automationSchedule: 'Schedule', automationTiming: 'Timing', automationSession: 'Session', automationFailure: 'Last error', automationCreated: 'created {time}', automationFailures: '{count} failures', automationRawCron: 'cron {expr}', automationRawInterval: 'interval {value}', automationRawOnce: 'once at {time}', automationNew: 'New automation', automationKindOnce: 'Once', automationKindInterval: 'Repeating interval', automationKindCron: 'Cron schedule', automationCreateDelay: 'Minutes from now', automationCreateInterval: 'Every N minutes', automationCreateCron: 'Cron expression', automationCreateCronPlaceholder: '0 9 * * *', automationCreatePromptPlaceholder: 'Prompt to run in the selected session', automationCreateAction: 'Create automation', automationCreating: 'Creating…', automationEdit: 'Edit', automationEditTitle: 'Edit automation', automationSaveAction: 'Save changes', automationSaving: 'Saving…', automationCreateNoSession: 'Choose a session for this automation.', automationCreatePromptRequired: 'Enter a prompt to run on schedule.', automationCreateCronRequired: 'Enter a cron expression.', automationCreateMinutesInvalid: 'Enter a positive number of minutes.',
                searchPlaceholder: 'Search sessions', noSessions: 'No sessions match this view.', today: 'Today', yesterday: 'Yesterday',
                previous7Days: 'Previous 7 days', older: 'Older', session: 'session', sessionsCount: 'sessions', searchShortcut: 'Ctrl K to search',
                refresh: 'Refresh', teamSendTitle: 'Send to another session', teamSendChoose: 'Choose a session…', teamSendPlaceholder: 'Message text', teamSendWake: 'Wake the target', teamSendAction: 'Send', teamSending: 'Sending…', teamLoadMore: 'Load older messages ({loaded} / {total})', teamLoadingMore: 'Loading…', teamSendEmptyDraft: 'Type a message first.', teamSendChooseHint: 'Choose a session first.', teamSent: 'Sent to {title}.', teamSentWake: 'Sent to {title} and started a turn.', messagesScanned: '{messages} messages · {sessions} sessions scanned', noTeamMessages: 'No cross-session messages yet.', teamSearchPlaceholder: 'Search messages or sessions', teamNoMatches: 'No cross-session messages match this search.', teamFrom: 'from {title}', teamGroupCount: '{count} messages', teamGroupCountOne: '1 message',
                lessThanMinute: '<1m', minutesAgo: '{count}m', hoursAgo: '{count}h', daysAgo: '{count}d', lastActive: 'Last active {time}',
                pinned: 'pinned', blocked: 'needs attention', approvals: 'approvals', approvalBadge: '{count} approvals', help: 'Help',
                tabRunning: 'Working', tabUnread: 'Unread',
                expandDiff: 'Expand diff', collapseDiff: 'Collapse diff',
                sessionInfo: 'Session information', sidebarClose: 'Close session information',
                sidebarTodos: 'Todos', sidebarFiles: 'Context files', sidebarMcp: 'MCP', sidebarLimits: 'Context limit',
                sidebarNoTodos: 'No todos', sidebarNoFiles: 'No context files', sidebarNoMcp: 'No MCP tools', sidebarNoLimit: 'Context limit unavailable',
                sidebarToolsActive: '{active}/{total} tools active', sidebarTokens: '{used} / {limit} tokens',
                sidebarTodo_pending: 'Pending', sidebarTodo_in_progress: 'In progress', sidebarTodo_completed: 'Done', sidebarTodo_cancelled: 'Cancelled', sidebarTodo_failed: 'Failed',
                sessionActions: 'Session actions', copyLink: 'Copy link', copiedLink: 'Session link copied',
                copySessionId: 'Session ID', copySessionTitle: 'Session title', copyProjectId: 'Project ID',
                copySessionIdCommand: 'Copy Session ID', copyProjectIdCommand: 'Copy Project ID',
                copiedSessionId: 'Session ID copied', copiedSessionTitle: 'Session title copied', copiedProjectId: 'Project ID copied',
                copyFailed: 'Could not copy — copy manually: {value}',
                review: 'Review changes', reviewComment: 'File comment', reviewCommentPlaceholder: 'Leave a review comment…', reviewApprove: 'Approve', reviewReject: 'Reject', reviewClear: 'Clear', reviewAddComment: 'Add comment', reviewDeleteComment: 'Delete comment', reviewCancelComment: 'Cancel', reviewFilterFiles: 'Filter files', reviewNoMatches: 'No matching files.', reviewPreviousFile: 'Previous file', reviewNextFile: 'Next file', reviewToggleSidebar: 'Toggle file list', reviewShowAllLines: 'Show all lines', reviewHideNonDiffLines: 'Hide unchanged lines', reviewUnifiedDiff: 'Unified diff', reviewSplitDiff: 'Split diff', reviewLineCommentAt: 'Comment on line {line}', reviewJumpToLine: 'Jump to line {line}', reviewCommentCount: '{count} comments', reviewCommentErrorLoad: 'Review comments could not be loaded.', reviewCommentErrorSave: 'The review comment could not be saved.', reviewCommentErrorDelete: 'The review comment could not be deleted.', reviewCommentErrorUnavailable: 'Review comments are unavailable in this host.', reviewCommentErrorInvalid: 'Enter a comment for a valid line range.', reviewGitChanges: 'Git changes', reviewFoldedContext: '{count} unmodified lines', diff: 'View diff', share: 'Share session', sessionSettings: 'Session settings',
                workspaceFiles: 'Workspace files', workbenchTabs: 'Workbench tabs', workbenchAdd: 'New workbench tab', openFileView: 'Open file', terminal: 'Terminal', terminalPlaceholder: 'Run a workspace command…', terminalRun: 'Run', terminalRunning: 'Running…', terminalClear: 'Clear', terminalEmpty: 'No commands yet.', terminalExit: 'exit {code}', terminalTimedOut: 'timed out', terminalConnecting: 'Connecting…', terminalConnected: 'Connected', terminalDisconnected: 'Disconnected', terminalConnectionFailed: 'Connection failed', terminalReconnect: 'Reconnect', terminalSshUnavailable: 'Web SSH is not available in this browser.', filterFilesPlaceholder: 'Filter files…', clearFilter: 'Clear filter', filterNoMatches: 'No files match this filter.', showMore: 'Show {count} more', itemActions: 'Actions', deleteConfirmPrompt: 'Move {name} to trash?', resizePanel: 'Resize side panel', workspaceError: 'Workspace error', binaryFile: 'Binary file — preview unavailable.', collapseHunk: 'Collapse hunk', expandHunk: 'Expand hunk', truncatedFile: 'Preview truncated.',
                workspaceEditorHint: 'Ctrl+S save · Esc cancel',
                exportSession: 'Export session', exportedSession: 'Exported {name}', undoTurn: 'Undo turn', redoTurn: 'Redo turn', forkSession: 'Fork session', edit: 'Edit', save: 'Save', cancel: 'Cancel', symbols: 'Symbols', filesTab: 'Files', openFiles: 'Open files', closeDirtyTabPrompt: 'Close “{name}” without saving?', saveAndClose: 'Save & close', discard: 'Discard', changesTab: 'Changes', trashTab: 'Trash', trashEmpty: 'Trash is empty.', restore: 'Restore', deleteForever: 'Delete forever', confirmDeleteForever: 'Confirm delete', emptyTrash: 'Empty trash', confirmEmptyTrash: 'Confirm empty', movedToTrash: 'Moved {name} to trash', restoredTrash: 'Restored {name}', purgedTrash: 'Deleted {name} permanently', trashEmptied: 'Trash emptied', noGitRepo: 'This workspace is not a git repository.', noChanges: 'No pending changes.', staged: 'Staged', unstaged: 'Unstaged', revertHunk: 'Revert hunk', confirmRevert: 'Confirm revert', stageHunk: 'Stage hunk', unstageHunk: 'Unstage hunk', stageFile: 'Stage file', unstageFile: 'Unstage file', openFile: 'Open', commit: 'Commit', committing: 'Committing…', committed: 'Committed', commitMessagePlaceholder: 'Commit message', untrackedFile: 'Untracked file — no diff yet.', newFile: 'New file', newFolder: 'New folder', folderPathPlaceholder: 'path/to/folder', create: 'Create', rename: 'Rename', renameFailed: 'Could not rename the session tab.', move: 'Move', moveSelected: 'Move selected', selectedItems: '{count} selected', moveSelectedPlaceholder: 'Destination directory', moving: 'Moving…', delete: 'Delete', confirmDelete: 'Confirm delete', filePathPlaceholder: 'path/to/file.ts',
                searchAll: 'Search sessions, messages and commands', searchAllPlaceholder: 'Search sessions, messages, commands…',
                paletteSessions: 'Sessions', paletteMessages: 'Messages', paletteFiles: 'Files', paletteSymbols: 'Symbols', paletteContent: 'Content', paletteCommands: 'Commands',
                noSearchResults: 'No matches. Try another search.', openSessionForCommand: 'Open a session to run this command',
                helpTitle: 'Agent help', helpClose: 'Close help', helpSearch: 'Search sessions, messages and commands',
                helpCommands: 'Open the command menu', helpMentions: 'Reference files and skills', helpSend: 'Send · Shift+Enter for a newline',
                helpInterrupt: 'Interrupt the current turn', helpWorkbench: 'Switch sessions', helpSettings: 'Ctrl P — command palette', noTrustedProjects: 'No trusted project data available', projectDetails: 'Project details', projectSettings: 'Project settings', projectWorkspace: 'Local repository', projectNoChanges: 'No changes', gitBranch: 'Git branch', gitBranchUnavailable: 'Unavailable', gitUnavailable: 'Not a Git workspace', gitChanges: 'changed files', switchProject: 'Switch project', workspaceUnavailable: 'Workspace unavailable', saving: 'Saving…', saved: 'Saved', statusError: 'error', projectName: 'Project name', projectColor: 'Project color', projectIcon: 'Project icon', projectIconPlaceholder: 'Icon name or URL', projectStartup: 'Worktree startup script', projectSettingsScope: 'Saved for this workspace through the gateway'
            },
            turn: {
                understanding: 'Understanding the request',
                preparing: 'Preparing the response',
                reasoning: 'Reasoning',
                working: 'Working',
                running: 'Running',
                toolsRunning: 'Running {count} operations',
                backgroundCommand: 'Running a background command',
                interruptHint: 'esc to interrupt',
                interruptHintSteer: 'esc to interrupt · enter steers',
                backgroundRunning: '{count} background terminal(s) running',
                backgroundView: '/ps to view',
                backgroundStop: '/ps stop to close'
            },
            status: {
                approvalRequired: 'Approval required: {tool} ({id}){extra}'
            },
            command: {
                group: { core: 'core', session: 'session', display: 'display', input: 'input', review: 'review', hooks: 'hooks', delegation: 'delegation', system: 'system' },
                workspace: 'context',
                unknown: 'Unknown command: {command}',
                ambiguous: 'Ambiguous command: {command}  ({matches})',
                label: 'Command',
                status: { running: 'running', completed: 'completed', cancelled: 'cancelled', failed: 'failed' }
            },
            hint: AGENT_UI_HINT_EN,
            menu: { ...AGENT_UI_MENU_EN, panel: AGENT_UI_PANEL_EN, diag: AGENT_UI_DIAG_EN, transcript: AGENT_UI_TRANSCRIPT_EN },
            context: {
                strategy: 'context {strategy}',
                level: 'level {level}',
                summary: 'summary',
                noSummary: 'no summary',
                messages: '{before}→{after} msgs',
                tokens: '{before}→{after} tok',
                saved: '{ratio}% saved',
                retained: '{rate}% retained',
                anchors: '{count} anchors',
                tools: '{count} tools',
                cumulative: 'cum {count} tok'
            },
            timeline: {
                thought: 'Thought · ',
                tool: 'Tool · ',
                command: '$ ',
                plan: 'Plan · ',
                todosTitle: '# Todos',
                'file-change': 'Files · ',
                question: 'Question · ',
                approval: 'Approval · ',
                error: 'Error · ',
                warning: 'Warning · ',
                cancelled: 'Cancelled · ',
                system: 'System · ',
                activity: 'Activity · ',
                event: 'Event · ',
                rawOutput: 'Raw output',
                loadingOutput: 'Loading raw output…',
                truncated: '(truncated)',
                actionRetry: 'Retry',
                actionReview: 'Review',
                workedFor: 'Worked for {duration} · done {time}',
                planSummary: '{total} steps ({completed} done)',
                goalProgress: 'goal: {met}/{total} criteria met'
            },
            mention: { folder: 'folder', file: 'file', skill: 'skill', plugin: 'plugin' },
            approval: AGENT_UI_APPROVAL_EN,
            dashboard: {
                approvals: 'approvals {count}',
                jobs: 'jobs {running}/{total}',
                tasks: 'tasks {active}/{total}',
                tools: 'tools {count}',
                tokens: '{count} tokens',
                contextWindow: '{used} / {window} tokens'
            },
            notice: {
                ...AGENT_UI_NOTICE_EN
            },
            error: {
                ...AGENT_UI_ERROR_EN
            },
            modelError: {
                quota: 'Model request refused: the {provider} account has insufficient balance (model {model}, status {status}). Top up the account or switch model with /model, then retry.',
                auth: 'Model request refused: the API key for {provider} is missing or invalid (model {model}, status {status}). Update the key in settings, then retry.',
                config: 'The model provider "{provider}" is not configured for model {model}. Fix provider/model/baseUrl in settings, then retry.',
                rateLimit: '{provider} is rate limiting this model (status {status}). Retrying shortly; use /model to switch if it keeps happening.',
                capacity: '{provider} reports this model as overloaded (status {status}). Retrying shortly; use /model to switch if it keeps happening.',
                server: '{provider} returned a server error for {model} (status {status}). Usually temporary — retry, or switch model with /model.',
                network: 'Cannot reach {provider} for model {model}. Check the network and baseUrl, then retry.',
                timeout: 'The request to {provider} for model {model} timed out. Retry, or raise timeoutMs in settings.',
                unknown: 'The request to {provider} for model {model} failed (status {status}). Retry, or switch model with /model.'
            },
            message: {
                activitySteps: '{count} steps',
                expand: '… {count} more lines. Click to expand',
                collapse: 'Click to collapse',
                expandAction: 'Click to expand',
                expandEnter: '… {count} more lines. Press Enter to expand',
                collapseEnter: 'Press Enter to collapse',
                copyCode: 'Copy',
                copiedCode: 'Copied',
                copyCodeFailed: 'Copy failed',
                wrapCode: 'Wrap',
                unwrapCode: 'Unwrap',
                removeAttachment: 'Remove attachment',
                attachFile: 'Attach',
                pastedText: '[Pasted ~{lineCount} lines]',
                stopTurn: 'Stop',
                queuedPrompt: 'Queued prompt',
                queuedPrompts: 'Queued prompts',
                editQueuedPrompt: 'Edit queued prompt',
                removeQueuedPrompt: 'Remove queued prompt',
                closeImage: 'Close image',
                copyMessage: 'Copy',
                quoteMessage: 'Quote',
                retryMessage: 'Retry', editMessage: 'Edit', forkMessage: 'Fork from here', undoMessage: 'Undo',
                newBelow: '↓ {count} new',
                jumpToBottom: 'Jump to bottom',
                followUpOnlyTerms: AGENT_UI_EN_FOLLOW_UP_ONLY_TERMS
            },
            session: {
                closing: AGENT_UI_SESSION_CLOSING_MESSAGES.en
            },
            tool: {
                ...AGENT_UI_TOOL_LABELS_EN,
                list_dir: 'Inspect directory', glob_search: 'Search files', content_search: 'Search code',
                read_file: 'Read file', write_file: 'Create file', edit_file: 'Edit file', apply_patch: 'Apply changes',
                mkdir: 'Create directory', todo: 'Update plan', ask_user: 'Waiting for your input',
                coding_task: 'Run implementation task', git_operations: 'Check version control',
                stat: 'Inspect file', watch_files: 'Watch files', move_file: 'Move file', copy_file: 'Copy file',
                delete_file: 'Delete file', web_search: 'Web search', web_extract: 'Fetch web page',
                weather: 'Check weather', location: 'Resolve location', terminal: 'Run command',
                background_task: 'Run background task', schedule: 'Schedule prompt',
                spawn_agent: 'Spawn sub-agent', parallel_spawn: 'Run parallel tasks', orchestrate: 'Orchestrate tasks',
                fan_out: 'Fan out tasks', map_reduce: 'Map-reduce tasks', race: 'Race tasks',
                wait_all: 'Wait for all tasks', wait_any: 'Wait for any task', escalate: 'Escalate to the user',
                tool_search: 'Search tools', tool_inspect: 'Inspect tool', review_diff: 'Review diff',
                'process.start': 'Start process', 'process.poll': 'Poll process', 'process.kill': 'Stop process',
                invoked: 'Running {label}', completed: '{label} completed', failed: '{label} failed', failedWithError: '{label} failed: {error}', skipped: '{label} skipped', skippedWithReason: '{label} skipped: {reason}', gitMissing: 'Git repository not detected. If you want version control, ask the agent to initialize one (git init).', searchUnavailable: 'Web search is not configured; add a search adapter in settings.'
            }
        }
    }
};
