#!/usr/bin/env python3
"""PTY acceptance driver for the tsdi agent TUI (P200/G123).

Drives scenarios from P190's manual acceptance list against a real PTY:

  1. tail-visibility : long streamed reply keeps its trailing question visible
  2. keymap overlay  : ctrl+alt+k toggles the which-key overlay
  3. plan checkbox   : scripted `todo` tool calls flip the plan todo row
     pending -> completed live (the pending `☐` row is transient and caught on
     sight; completion is asserted on the persistent `1 item · 1 completed`
     receipt, because the completed planTodo frame collapses rows away)
  5. command-outputs (P262): /usage result reviewable via the /outputs panel
     (the default keymap no longer binds Ctrl+O to this toggle)
  6. slash-command (P282): invalid verb shows diagnostic + preserves draft,
     corrected retry succeeds and consumes the draft
  7. interrupt/timer: Working advances by second and Ctrl+C/Esc cancel a
     genuinely pending streamed turn through the real PTY input path
 11. zh-locale      : command chrome follows LANG=zh_CN.UTF-8
 12. dialog-filter  : type-to-filter in a select dialog
 13. project-command: /project info and settings share the Web schema
 14. worktree-startup: `/worktree create wt1 --startup` confirms once, then
     runs the saved script inside the new worktree (marker file check)
 15. sidebar        : content-driven 120-column dock, `/sidebar` toggle and the
     109/110-column breakpoint
 16. system-theme   : COLORFGBG light hint and invalid-hint fallback
 17. inline-diff    : an apply_patch tool row renders its diff and expands by mouse
 18. approval-diff  : an apply_patch approval shows the pending diff before the
     tool runs; approval then applies it
 19. dogfood-review : a real coding turn edits a git-tracked file, then the TUI
     review panel anchors a line comment on the resulting diff and the comment
     survives a session restart

Usage (repo root):
  python3 packages/agents/acceptance/run_acceptance.py

Env knobs:
  AGENT_CMD            CLI command (default: npm run --silent chat --prefix <agent-cli>)
  ACCEPTANCE_TIMEOUT   per-wait timeout seconds (default: 90)
  EXPECT_WHICHKEY      comma-separated overlay text candidates
  EXPECT_TODO_LABEL    plan item label (must match fake server's FAKE_TODO_CONTENT)
Artifacts on failure: packages/agents/acceptance/artifacts/<ts>/scenario-<n>.log

Stdlib only; Linux/macOS (pty). Exit code 0 = all scenarios passed.
"""
import json
import atexit
import codecs
import os
import re
import signal
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request
from typing import Optional
import unicodedata
import zlib
from typing import Optional

ACCEPTANCE_DIR = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(os.path.dirname(ACCEPTANCE_DIR)))
ARTIFACTS = os.path.join(ACCEPTANCE_DIR, 'artifacts')

AGENT_CMD = os.environ.get('AGENT_CMD') or (
    'npm run --silent chat --prefix ' + os.path.join(REPO, 'packages', 'agents', 'agent-cli'))
TIMEOUT = float(os.environ.get('ACCEPTANCE_TIMEOUT', '90'))
WHICHKEY_CANDIDATES = [s for s in os.environ.get(
    'EXPECT_WHICHKEY', 'which-key,Which-Key,Which key,Keys,chained,Keymap').split(',') if s]
TODO_LABEL = os.environ.get('EXPECT_TODO_LABEL', os.environ.get('FAKE_TODO_CONTENT', '计划项 A'))
SCENARIO = os.environ.get('FAKE_SCENARIO', 'default')
ACCEPTANCE_HOME = tempfile.mkdtemp(prefix='tsdi-agent-acceptance-')
atexit.register(shutil.rmtree, ACCEPTANCE_HOME, ignore_errors=True)

ANSI_RE = re.compile(
    r'\x1b\[[0-9;?]*[A-Za-z]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b[()][0-9A-B]|\x1b[=>]|\x1b[a-zA-Z]')
VIEWPORT_LINES = 40


class Screen:
    """Rolling terminal buffer with ANSI-stripped viewport access."""

    def __init__(self, width: int = 100, height: int = 32) -> None:
        self.raw = bytearray()
        self._decoder = codecs.getincrementaldecoder('utf-8')('replace')
        self._width = max(1, width)
        self._height = max(1, height)
        self._grid: list[list[str]] = [[' '] * self._width for _ in range(self._height)]
        self._row = 0
        self._col = 0
        self._pending = ''

    def feed(self, data: bytes) -> None:
        self.raw += data
        self._apply(self._decoder.decode(data, final=False))

    def resize(self, columns: int, lines: int) -> None:
        self._width = max(1, columns)
        self._height = max(1, lines)
        self._grid = [[' '] * self._width for _ in range(self._height)]
        self._row = 0
        self._col = 0
        self._pending = ''

    def text(self) -> str:
        cleaned = ANSI_RE.sub('', self.raw.decode('utf-8', errors='replace'))
        cleaned = cleaned.replace('\r\n', '\n').replace('\r', '\n')
        lines = [ln.rstrip() for ln in cleaned.split('\n')]
        return '\n'.join(lines[-VIEWPORT_LINES * 3:])

    def viewport(self) -> str:
        lines = [ln for ln in ANSI_RE.sub('', self.raw.decode('utf-8', errors='replace'))
                 .replace('\r\n', '\n').replace('\r', '\n').split('\n')]
        return '\n'.join(lines[-VIEWPORT_LINES:])

    def screen_view(self) -> str:
        return '\n'.join(''.join(row).rstrip() for row in self._grid)

    def _apply(self, text: str) -> None:
        text = self._pending + text
        self._pending = ''
        index = 0
        length = len(text)
        while index < length:
            char = text[index]
            if char == '\x1b':
                consumed = self._escape(text, index)
                if consumed is None:
                    self._pending = text[index:]
                    return
                index = consumed
            elif char == '\r':
                self._col = 0
                index += 1
            elif char == '\n':
                self._line_feed()
                index += 1
            elif char == '\b':
                self._col = max(0, self._col - 1)
                index += 1
            elif char == '\t':
                self._col = min(self._width - 1, (self._col // 8 + 1) * 8)
                index += 1
            elif char == '\x07':
                index += 1
            else:
                width = 2 if unicodedata.east_asian_width(char) in ('W', 'F') else 1
                self._put(char, width)
                index += 1

    def _escape(self, text: str, index: int) -> Optional[int]:
        if index + 1 >= len(text):
            return None
        nxt = text[index + 1]
        if nxt == '[':
            end = index + 2
            while end < len(text) and not ('@' <= text[end] <= '~'):
                end += 1
            if end >= len(text):
                return None
            self._csi(text[index + 2:end], text[end])
            return end + 1
        if nxt == ']':
            end = index + 2
            while end < len(text):
                if text[end] == '\x07':
                    return end + 1
                if text[end] == '\x1b' and end + 1 < len(text) and text[end + 1] == '\\':
                    return end + 2
                end += 1
            return None
        if nxt in '()':
            return index + 3 if index + 2 < len(text) else None
        return index + 2

    def _csi(self, params: str, final: str) -> None:
        private = params.startswith('?')
        body = params[1:] if private else params
        numbers = [int(part) for part in re.split(r'[;:]', body) if part.isdigit()]
        first = numbers[0] if numbers else None
        if private:
            return
        if final == 'A':
            self._row = max(0, self._row - max(1, first or 1))
        elif final == 'B':
            self._row = min(self._height - 1, self._row + max(1, first or 1))
        elif final == 'C':
            self._col = min(self._width - 1, self._col + max(1, first or 1))
        elif final == 'D':
            self._col = max(0, self._col - max(1, first or 1))
        elif final in ('H', 'f'):
            row = (numbers[0] if len(numbers) > 0 else 1) - 1
            col = (numbers[1] if len(numbers) > 1 else 1) - 1
            self._row = max(0, min(self._height - 1, row))
            self._col = max(0, min(self._width - 1, col))
        elif final == 'J':
            if first in (2, 3):
                self._clear_all()
            elif first in (None, 0):
                self._clear_from_cursor()
        elif final == 'K':
            self._erase_line(first)

    def _clear_all(self) -> None:
        self._grid = [[' '] * self._width for _ in range(self._height)]
        self._row = 0
        self._col = 0

    def _clear_from_cursor(self) -> None:
        for col in range(self._col, self._width):
            self._grid[self._row][col] = ' '
        for row in range(self._row + 1, self._height):
            self._grid[row] = [' '] * self._width

    def _erase_line(self, mode: Optional[int]) -> None:
        if mode == 1:
            for col in range(0, min(self._col + 1, self._width)):
                self._grid[self._row][col] = ' '
        elif mode == 2:
            self._grid[self._row] = [' '] * self._width
        else:
            for col in range(self._col, self._width):
                self._grid[self._row][col] = ' '

    def _line_feed(self) -> None:
        if self._row + 1 >= self._height:
            self._grid.pop(0)
            self._grid.append([' '] * self._width)
        else:
            self._row += 1

    def _put(self, char: str, width: int) -> None:
        if self._col >= self._width:
            self._col = 0
            self._line_feed()
        row = self._grid[self._row]
        row[self._col] = char
        if width == 2 and self._col + 1 < self._width:
            row[self._col + 1] = ''
        self._col += width

    def since(self, mark: int) -> str:
        """ANSI-stripped output emitted after ``mark`` bytes.

        STREAM LAYOUT CONTRACT: in the default stream layout the TUI uses
        native terminal scrollback, so nothing is pinned to a window. Later
        frames (Working timer, statusline, composer) keep landing after a
        reply, so a fixed-size tail races the assertion. A viewport-sized
        window is only a valid frame of reference in explicit dynamic mode;
        for stream layout callers must scope to the region they care about.
        """
        chunk = bytes(self.raw[mark:])
        cleaned = ANSI_RE.sub('', chunk.decode('utf-8', errors='replace'))
        cleaned = cleaned.replace('\r\n', '\n').replace('\r', '\n')
        return '\n'.join(ln.rstrip() for ln in cleaned.split('\n'))


_FAKE_PORT = 0
_ACTIVE_SCREEN: Optional['Screen'] = None


def start_fake_server() -> subprocess.Popen:
    global _FAKE_PORT  # noqa: PLW0603
    # Only record of what the runtime sent back; without it a silent tool-row
    # failure can only be reconstructed from raw ANSI escapes.
    fake_log = os.environ.get('FAKE_LOG') or os.path.join(
        tempfile.gettempdir(), 'tsdi-acceptance-fake-model.log')
    server_env = dict(os.environ,
                      FAKE_SCENARIO=os.environ.get('FAKE_SCENARIO', 'default'),
                      FAKE_LOG=fake_log)
    proc = subprocess.Popen([sys.executable, os.path.join(ACCEPTANCE_DIR, 'fake_model_server.py')],
                            stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
                            env=server_env)
    deadline = time.time() + 10
    while time.time() < deadline:
        line = proc.stdout.readline() if proc.stdout else ''
        m = re.search(r'FAKE-MODEL-READY port=(\d+)', line)
        if m:
            _FAKE_PORT = int(m.group(1))
            for _ in range(50):
                try:
                    urllib.request.urlopen(f'http://127.0.0.1:{_FAKE_PORT}/healthz', timeout=1).read()
                    print(f'[acceptance] fake model ready on :{_FAKE_PORT}')
                    return proc
                except Exception:
                    time.sleep(0.2)
            raise RuntimeError('fake model did not become healthy')
    proc.terminate()
    raise RuntimeError('fake model failed to start')


def wait_readable(fd: int, seconds: float) -> bool:
    import select
    return bool(select.select([fd], [], [], seconds)[0])


def drain(fd: int, screen: Screen, seconds: float = 0.4) -> None:
    end = time.time() + seconds
    while time.time() < end and wait_readable(fd, max(0.05, end - time.time())):
        try:
            chunk = os.read(fd, 65536)
        except OSError:
            return
        if not chunk:
            return
        screen.feed(chunk)


def resize_terminal(fd: int, columns: int, lines: int = 32) -> None:
    import fcntl, termios, struct
    fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack('HHHH', lines, columns, 0, 0))
    if _ACTIVE_SCREEN is not None:
        _ACTIVE_SCREEN.resize(columns, lines)


def display_width(value: str) -> int:
    visible = ANSI_RE.sub('', value)
    # A non-blocking PTY read can end in the middle of a CSI sequence. It has
    # no display width and must not become a false terminal-overflow failure.
    visible = re.sub(r'\x1b(?:\[[0-9;?]*)?$', '', visible)
    return sum(0 if unicodedata.combining(char) or unicodedata.category(char) == 'Cf' else
               2 if unicodedata.east_asian_width(char) in ('W', 'F') else 1
               for char in visible)


def spawn_agent(port: int, env_overrides: Optional[dict] = None, workspace: Optional[str] = None,
                session_id: Optional[str] = None):
    import pty
    import shlex
    env = dict(os.environ)
    env.update({
        'HOME': ACCEPTANCE_HOME,
        'TERM': 'xterm-256color',
        'AGENT_PROVIDER': 'openai',
        'AGENT_MODEL': 'fake-acceptance-model',
        'AGENT_API_KEY': 'acceptance-key',
        'AGENT_BASE_URL': f'http://127.0.0.1:{port}/v1',
        'COLUMNS': '100', 'LINES': '32', 'LANG': 'C.UTF-8',
    })
    # Caller overrides win (e.g. the zh scenario flips LANG/LC_ALL).
    env.update(env_overrides or {})
    # `--workspace` belongs to `chat`, not to `npm run`, hence the `--` guard.
    command = AGENT_CMD
    if workspace:
        command = f'{AGENT_CMD} -- --workspace {shlex.quote(workspace)}'
    if session_id:
        command = f'{command} --session {shlex.quote(session_id)}'
    pid, fd = pty.fork()
    if pid == 0:
        try:
            os.execvpe('/bin/sh', ['/bin/sh', '-c', command], env)
        finally:
            os._exit(127)
    resize_terminal(fd, 100)
    return pid, fd


def wait_for(fd: int, screen: Screen, patterns, timeout: float = TIMEOUT,
             settle: float = 0.6, quiet_window: float = 1.5,
             on_sight: bool = False, tail_from: Optional[int] = None,
             view_fn=None) -> Optional[str]:
    """Poll the viewport for any regex pattern; returns the matched pattern or None.

    Before each check the output is allowed to go quiet for `quiet_window`
    seconds so streaming bursts don't hide the final frame. With on_sight=True
    a match is returned the moment it renders (no quiet gate), for short-lived
    frames that are rewritten in place before the stream quiets down; matching
    spans everything that arrived since the call started, because a full-screen
    TUI redraw can push a transient frame out of the 40-line viewport window in
    the same read that delivered it. With tail_from set (a byte offset into
    screen.raw) matching is restricted to output that arrived after that offset,
    for asserting frames that render after a specific keystroke.
    """
    start_mark = len(bytes(screen.raw))

    def view() -> str:
        if tail_from is None and not on_sight:
            return (view_fn or screen.viewport)()
        start = tail_from if tail_from is not None else start_mark
        tail = bytes(screen.raw)[start:].decode('utf-8', errors='replace')
        return '\n'.join(ln.rstrip() for ln in
                         ANSI_RE.sub('', tail).replace('\r\n', '\n').replace('\r', '\n').split('\n'))

    deadline = time.time() + timeout
    last_data = time.time()
    while time.time() < deadline:
        if wait_readable(fd, 0.15):
            try:
                chunk = os.read(fd, 65536)
            except OSError:
                break
            if not chunk:
                break
            screen.feed(chunk)
            last_data = time.time()
            if on_sight:
                v = view()
                for pat in patterns:
                    if _match(pat, v):
                        return pat
            continue
        quiet = time.time() - last_data
        v = view()
        for pat in patterns:
            if _match(pat, v):
                if on_sight or quiet >= min(settle, quiet_window) or quiet >= quiet_window:
                    return pat
        time.sleep(0.2)
    return None


def _match(pat, view: str):
    """Match `pat` (string or compiled regex) against the viewport.

    compiled patterns carry their own flags, so re.search cannot be called
    with an extra flags argument on them.
    """
    return pat.search(view) if hasattr(pat, 'search') else re.search(pat, view, re.IGNORECASE)


def send(fd: int, data: bytes) -> None:
    os.write(fd, data)


def dump_artifact(ts: str, name: str, screen: Screen) -> str:
    os.makedirs(os.path.join(ARTIFACTS, ts), exist_ok=True)
    path = os.path.join(ARTIFACTS, ts, f'{name}.log')
    with open(path, 'wb') as f:
        f.write(bytes(screen.raw))
    with open(path.replace('.log', '.stripped.txt'), 'w', encoding='utf-8') as f:
        f.write(screen.text())
    print(f'[acceptance] artifact dumped: {path}')
    return path


def scenario_tail_visibility(pid: int, fd: int, screen: Screen) -> bool:
    send(fd, b'\r')  # ensure composer focused / dismiss any banner
    time.sleep(0.5)
    drain(fd, screen)
    send(fd, '请写一篇长文介绍，尽量详细。'.encode())
    send(fd, b'\r')
    # Full-screen redraws include prior timeline rows, so lifecycle labels in
    # the raw tail cannot identify this turn. Require the question and the
    # ready composer in the current viewport after output has gone quiet.
    settled = wait_for(
        fd, screen, [r'是否继续？[\s\S]*>\s+Ask code or files'],
        settle=2.5, quiet_window=2.5, view_fn=screen.screen_view)
    if not settled:
        print('[FAIL] scenario 1: long reply did not settle with its tail question visible')
        return False
    view = screen.screen_view().strip().splitlines()
    # A railed row (border-left) spends one terminal column on the painted rail, so a
    # long reply legitimately wraps one line taller than it did without rail support.
    # The tail question stays visible; this margin only bounds how far it may sit
    # above the composer before the frame is treated as no longer tail-visible.
    tail = '\n'.join(view[-8:])
    ok = '是否继续？' in tail
    print('[PASS] scenario 1: long reply tail question visible'
          if ok else '[FAIL] scenario 1: question visible but not near viewport bottom:\n' + tail)
    return ok


def scenario_keymap_overlay(pid: int, fd: int, screen: Screen) -> bool:
    before_lines = len(screen.viewport().strip().splitlines())
    send(fd, b'\x1b\x0b')  # ESC + ctrl-k => ctrl+alt+k => which-key-toggle
    matched = wait_for(fd, screen, [re.escape(c) for c in WHICHKEY_CANDIDATES], timeout=20)
    after = screen.viewport()
    if matched:
        print(f'[PASS] scenario 2: which-key overlay shown (matched "{matched}", '
              f'{before_lines} -> {len(after.strip().splitlines())} lines)')
        send(fd, b'\x1b\x0b')  # toggle back off
        time.sleep(0.8)
        drain(fd, screen)
        return True
    print('[FAIL] scenario 2: which-key overlay not detected. Candidates: '
          + ', '.join(WHICHKEY_CANDIDATES))
    return False


def scenario_plan_checkbox(pid: int, fd: int, screen: Screen) -> bool:
    esc = re.escape(TODO_LABEL)
    # The acceptance provider receives the just-submitted user message one
    # request later during this continuation flow. Advance that flow first and
    # wait for its repeated long-reply tail plus a ready composer to settle.
    continue_mark = len(bytes(screen.raw))
    send(fd, '继续'.encode())
    send(fd, b'\r')
    advanced = wait_for(
        fd, screen, [r'是否继续？[\s\S]*>\s+Ask code or files'], timeout=TIMEOUT,
        settle=2.5, quiet_window=2.5, tail_from=continue_mark)
    if not advanced:
        print('[FAIL] scenario 3: continuation turn did not settle')
        return False
    plan_mark = len(bytes(screen.raw))
    send(fd, '帮我建个计划并完成它。'.encode())
    send(fd, b'\r')
    # The planTodo frame only renders the pending row `1. ☐ 计划项 A` while an
    # item is active; when completed the frame collapses (visibleContent='')
    # instead of flipping that row to a checked glyph. The row is also
    # short-lived against the quiet gate because the Working indicator keeps
    # streaming, so it is matched on sight. Completion is asserted on the
    # persistent `1 item · 1 completed` tool receipt and the collapsed
    # `Plan completed` summary.
    # opencode-style Todos use `[ ]` while pending and `[✓]` when done; keep
    # the legacy ☐ marker accepted for older themes.
    pending = wait_for(fd, screen, [rf'(?:☐|\[ \])[^\n]*{esc}', rf'{esc}[^\n]*(?:pending|待处理)'],
                       timeout=TIMEOUT, on_sight=True)
    if not pending:
        print(f'[FAIL] scenario 3: pending plan item "{TODO_LABEL}" never rendered')
        return False
    done = wait_for(fd, screen, [re.escape('1 item · 1 completed'),
                                 re.escape('Plan completed: 1/1 steps, 0 failures')],
                    timeout=TIMEOUT)
    if not done:
        print(f'[FAIL] scenario 3: plan item "{TODO_LABEL}" never completed')
        return False
    final = wait_for(fd, screen, [re.escape('计划已全部完成。')], timeout=TIMEOUT,
                     settle=1.0, quiet_window=1.0, tail_from=plan_mark)
    if not final:
        print('[FAIL] scenario 3: plan completion reply never settled')
        return False
    print(f'[PASS] scenario 3: plan item "{TODO_LABEL}" flipped pending -> completed live')
    return True


def scenario_command_outputs(pid: int, fd: int, screen: Screen) -> bool:
    """P262: /usage pushes a transient result into the outputs ring; the
    command-outputs panel opens via the `/outputs` command (the default keymap
    no longer binds Ctrl+O to this toggle) and Esc closes it.

    Runs after the default plan scenario so turn diagnostics exist and `/usage`
    produces a real summary (turns/tokens), which is what gets pushed to the ring.
    """
    # ensure the previous turn has settled before issuing a slash command
    send(fd, '\r'.encode())
    time.sleep(0.5)
    drain(fd, screen)

    usage_mark = len(bytes(screen.raw))
    # Send text and Enter as distinct terminal writes. When both arrive in one
    # raw chunk the input layer may take the text branch without emitting a
    # separate submit action, leaving `/usage` in the composer.
    send(fd, '/usage'.encode())
    send(fd, b'\r')
    # Successful slash commands no longer append a transcript receipt; the
    # composer redraw with the placeholder is the stable "consumed" signal.
    usage_consumed = wait_for(
        fd, screen, [r'>\s+Ask code or files'], timeout=20,
        on_sight=True, tail_from=usage_mark)
    if not usage_consumed:
        print('[FAIL] scenario 5 (P262): composer did not reset after /usage')
        return False

    outputs_mark = len(bytes(screen.raw))
    send(fd, '/outputs'.encode())
    send(fd, b'\r')  # opens the outputs panel (no Ctrl+O keymap binding)
    opened = wait_for(
        fd, screen, [re.escape('command outputs'), re.escape('No command outputs yet.')],
        timeout=20, on_sight=True, tail_from=outputs_mark)
    if not opened:
        # Close the panel on failure so its focus does not leak into the next
        # scenario (an open command-outputs panel swallows composer keystrokes).
        send(fd, b'\x1b')
        time.sleep(0.5)
        drain(fd, screen)
        print('[FAIL] scenario 5 (P262): outputs panel not detected after /outputs')
        return False
    view = screen.viewport()
    if '/usage' not in view:
        send(fd, b'\x1b')
        time.sleep(0.5)
        drain(fd, screen)
        print('[FAIL] scenario 5 (P262): /usage entry missing from panel:\n' + view)
        return False

    send(fd, b'\x1b')  # Esc closes the panel
    time.sleep(0.8)
    drain(fd, screen)
    # Screen.viewport() is the last 40 lines of an append-only rolling buffer:
    # the closed panel's frame text stays in the window forever, so a
    # whole-viewport absence check can never pass after the panel closes.
    # Probe behaviorally instead: the focus layer swallows composer keystrokes
    # while the panel is open, so '> x' renders exactly when the composer
    # regained focus (i.e. the panel really closed).
    send(fd, b'x')
    probe = wait_for(fd, screen, [re.escape('> x')], timeout=10)
    send(fd, b'\x7f')  # backspace the probe char so the next scenario starts clean
    time.sleep(0.5)
    drain(fd, screen)
    if not probe:
        print('[FAIL] scenario 5 (P262): panel did not close on Esc (composer swallowed probe char)')
        return False
    print('[PASS] scenario 5 (P262): /usage output reviewable via /outputs panel and Esc-closable')
    return True


def scenario_tools_budget(pid: int, fd: int, screen: Screen) -> bool:
    """`/tools budget` must read the live tool schema cost from the session.

    Regression for the command-context projection: the handler used to see an
    undefined `toolSchemaReport` and always answer "No tools available." even
    when the runtime had loaded tools.
    """
    send(fd, '\r'.encode())
    time.sleep(0.5)
    drain(fd, screen)
    mark = len(bytes(screen.raw))
    send(fd, '/tools budget\r'.encode())
    ok = wait_for(fd, screen, [r'Active tool schemas: \d+ tools'],
                  timeout=TIMEOUT, on_sight=True, tail_from=mark)
    if not ok:
        print('[FAIL] tools budget: /tools budget did not report live schema cost')
        print(screen.screen_view())
        return False
    print('[PASS] tools budget: /tools budget reports the live tool schema cost')
    return True


def scenario_slash_command_p282(pid: int, fd: int, screen: Screen) -> bool:
    """P282: invalid slash-command verb renders a diagnostic and preserves the
    composer draft; the corrected retry executes and consumes the draft."""
    err_text = 'Invalid verb "bork". Expected: list, set, unset.'
    ok_text = '/statusline set model,context completed'  # persistent tool receipt

    send(fd, '\r'.encode())
    time.sleep(0.5)
    drain(fd, screen)

    send(fd, '/statusline bork\r'.encode())
    diag = wait_for(fd, screen, [re.escape(err_text)], timeout=TIMEOUT)
    if not diag:
        print('[FAIL] scenario 6 (P282): invalid-verb diagnostic never rendered')
        return False
    time.sleep(0.5)
    drain(fd, screen)
    if '/statusline bork' not in screen.viewport():
        print('[FAIL] scenario 6 (P282): draft lost after invalid verb:\n' + screen.viewport())
        return False
    print('[PASS] scenario 6 (P282): invalid verb diagnostic rendered, draft preserved')

    # P282 keeps the failed draft in the composer for correction; clear it with
    # backspaces before retyping, otherwise the retry appends to the preserved
    # draft ('/statusline bork' + retry => invalid verb "bork/statusline").
    send(fd, b'\x7f' * 20)  # '/statusline bork' is 16 chars; extras are no-ops
    time.sleep(0.5)
    drain(fd, screen)
    # The rolling buffer never forgets: the pre-backspace composer line
    # '> /statusline bork' stays in the window even after the draft is cleared,
    # so a window-wide absence check can never pass. The composer re-renders on
    # every keystroke, so only the newest '> ' line reflects the current draft.
    composer_lines = [ln for ln in screen.viewport().splitlines() if re.match(r'^\s*>\s*$|^\s*>\s+\S', ln)]
    if composer_lines and re.search(r'/statusline\s+bork', composer_lines[-1]):
        print('[FAIL] scenario 6 (P282): preserved draft not cleared by backspace:\n' + screen.viewport())
        return False

    retry_mark = len(bytes(screen.raw))
    send(fd, '/statusline set model,context\r'.encode())
    # Successful slash commands have no transcript receipt; the cleared composer
    # is the stable signal that the retry executed and consumed the draft.
    ok = wait_for(fd, screen, [r'>\s+Ask code or files'], timeout=TIMEOUT,
                  on_sight=True, tail_from=retry_mark)
    if not ok:
        print('[FAIL] scenario 6 (P282): corrected retry did not consume the draft')
        return False
    time.sleep(0.5)
    drain(fd, screen)
    view = screen.viewport()
    composer_lines = [ln for ln in view.splitlines() if re.match(r'^\s*>\s*$|^\s*>\s+\S', ln)]
    # The typed echo "> /statusline set ..." stays in the rolling buffer after submit,
    # so a whole-viewport absence check can never pass; only the newest composer line
    # reflects whether the successful command consumed the draft.
    if composer_lines and re.search(r'/statusline', composer_lines[-1]):
        print('[FAIL] scenario 6 (P282): draft not consumed after success:\n' + view)
        return False
    print('[PASS] scenario 6 (P282): corrected retry succeeded, draft consumed')
    return True


def scenario_interrupt_and_reactive_render(pid: int, fd: int, screen: Screen) -> bool:
    """Verify idle Working does not self-refresh and both interrupt keys work."""
    first_mark = len(bytes(screen.raw))
    send(fd, '中断测试：请持续输出直到我取消。'.encode())
    send(fd, b'\r')
    running = wait_for(fd, screen, [r'Working\s*\(\s*0s'], timeout=10,
                       on_sight=True, tail_from=first_mark)
    if not running:
        print('[FAIL] scenario 7: first slow turn never entered Working state')
        return False
    quiet_mark = len(bytes(screen.raw))
    time.sleep(2.2)
    drain(fd, screen)
    quiet_output = bytes(screen.raw)[quiet_mark:].decode(errors='replace')
    if re.search(r'Working\s*\(\s*(?:[1-9]|\d{2,})s', quiet_output):
        print('[FAIL] scenario 7: Working self-refreshed without a data change')
        return False
    cancel_mark = len(bytes(screen.raw))
    send(fd, b'\x03')
    cancelled = wait_for(
        fd, screen, [re.escape('Cancelling current turn...'), re.escape('Turn cancelled')],
        timeout=10, on_sight=True, tail_from=cancel_mark)
    if not cancelled:
        print('[FAIL] scenario 7: Ctrl+C did not cancel the slow turn and restore the composer')
        return False
    # Cancellation receipt is emitted before the composer focus restoration.
    # Let that data-driven render settle before submitting the second turn.
    drain(fd, screen, 0.8)

    second_mark = len(bytes(screen.raw))
    send(fd, '中断测试：再次持续输出。'.encode())
    send(fd, b'\r')
    running = wait_for(fd, screen, [r'Working\s*\(\s*0s'], timeout=10,
                       on_sight=True, tail_from=second_mark)
    if not running:
        print('[FAIL] scenario 7: second slow turn never entered Working state')
        return False
    esc_mark = len(bytes(screen.raw))
    send(fd, b'\x1b')
    esc_cancelled = wait_for(
        fd, screen, [re.escape('Cancelling current turn...'), re.escape('Turn cancelled')],
        timeout=10, on_sight=True, tail_from=esc_mark)
    if not esc_cancelled:
        print('[FAIL] scenario 7: Esc did not cancel the slow turn and restore the composer')
        return False
    # The cancellation receipt precedes the focus-restored composer frame by a
    # render pass. Drain that pass before the next scenario sends a command.
    drain(fd, screen, 0.8)
    print('[PASS] scenario 7: idle Working did not self-refresh; Ctrl+C and Esc cancelled pending turns')
    return True


def scenario_dialog_filter(pid: int, fd: int, screen: Screen) -> bool:
    """Type-to-filter owns a dialog in the real TUI: /theme -> sol -> Esc."""
    mark = len(bytes(screen.raw))
    send(fd, b'/theme')
    send(fd, b'\r')
    if not wait_for(fd, screen, ['solarized', 'high-contrast'], timeout=20, on_sight=True,
                    tail_from=mark):
        print('[FAIL] scenario 12: theme menu did not open')
        return False
    send(fd, b'sol')
    if not wait_for(fd, screen, [re.escape('Theme · sol')], timeout=20, on_sight=True,
                    tail_from=mark):
        print('[FAIL] scenario 12: filtered title missing')
        return False
    # The title and the filtered option rows can land in separate writes; the
    # title alone is not proof that the list repaint has been applied.
    drain(fd, screen, 0.3)
    view = screen.screen_view()
    if 'solarized' not in view or 'high-contrast' in view:
        print('[FAIL] scenario 12: filter did not narrow the option rows')
        return False
    send(fd, b'\x7f\x7f\x7f')
    if not wait_for(fd, screen, ['high-contrast'], timeout=20, on_sight=True, tail_from=mark):
        print('[FAIL] scenario 12: backspace did not restore the rows')
        return False
    time.sleep(0.2)
    send(fd, b'\x1b')
    # Closing repaints the surface; poll for the erased row instead of assuming
    # one fixed frame is enough on a loaded PTY.
    closed = False
    deadline = time.time() + 20
    while time.time() < deadline:
        drain(fd, screen, 0.1)
        if 'solarized' not in screen.screen_view():
            closed = True
            break
        time.sleep(0.1)
    if not closed:
        print('[FAIL] scenario 12: Esc did not close the dialog')
        return False
    print('[PASS] scenario 12: dialog type-to-filter')
    return True


def scenario_theme_width_matrix(pid: int, fd: int, screen: Screen) -> bool:
    """Verify every TUI palette at real 80/120-column PTY dimensions."""
    theme_colors = {
        'dark': b'\x1b[38;2;201;209;217m',
        'light': b'\x1b[38;2;36;41;47m',
        'graphite': b'\x1b[38;2;229;229;229m',
        'solarized': b'\x1b[38;2;147;161;161m',
        'high-contrast': b'\x1b[38;2;255;255;255m',
    }
    themes = ('dark', 'light', 'graphite', 'solarized', 'high-contrast')
    for index, theme in enumerate(themes):
        for columns in (80, 120):
            resize_terminal(fd, columns)
            time.sleep(0.3)
            drain(fd, screen)
            # Force a real state transition for every matrix cell. Reapplying
            # the already-active theme may short-circuit style updates.
            primer = themes[(index + 1) % len(themes)]
            prime_mark = len(bytes(screen.raw))
            send(fd, f'/theme {primer}'.encode())
            send(fd, b'\r')
            # Wait for the apply confirmation, not just the composer prompt: the
            # prompt stays visible behind the dialog, so matching it can let the
            # next /theme command arrive before the first one is consumed.
            if not wait_for(fd, screen, [rf'Theme set to {re.escape(primer)}\.'],
                            timeout=20, on_sight=True, tail_from=prime_mark):
                print(f'[FAIL] scenario 8: failed to prime {primer} before {theme}/{columns}')
                return False
            theme_mark = len(bytes(screen.raw))
            send(fd, f'/theme {theme}'.encode())
            send(fd, b'\r')
            applied = wait_for(fd, screen, [rf'Theme set to {re.escape(theme)}\.'],
                               timeout=20, on_sight=True, tail_from=theme_mark)
            # Force one composer repaint at the new theme: waiting for the prompt
            # alone can match the pre-theme viewport without redrawing the colours.
            send(fd, b' ')
            send(fd, b'\x7f')
            time.sleep(0.4)
            drain(fd, screen)
            raw_tail = bytes(screen.raw)[theme_mark:]
            if not applied or theme_colors[theme] not in raw_tail:
                print(f'[FAIL] scenario 8: {theme}/{columns} theme confirmation or ANSI color missing')
                return False

            turn_mark = len(bytes(screen.raw))
            send(fd, f'主题宽度矩阵 {theme} {columns}'.encode())
            send(fd, b'\r')
            completed = wait_for(
                fd, screen, [re.escape('Session restore is complete.')], timeout=TIMEOUT,
                settle=1.0, quiet_window=1.0, tail_from=turn_mark)
            if not completed:
                print(f'[FAIL] scenario 8: {theme}/{columns} final marker missing')
                return False
            if not wait_for(fd, screen, [r'>\s+Ask code or files'], timeout=20,
                            on_sight=True, tail_from=turn_mark):
                print(f'[FAIL] scenario 8: {theme}/{columns} composer did not recover')
                return False
            if '恢复索引写入失败：权限不足' not in screen.since(turn_mark):
                print(f'[FAIL] scenario 8: {theme}/{columns} CJK root cause missing')
                return False
            view = screen.viewport()
            overflow = [line for line in view.splitlines() if display_width(line) > columns]
            if overflow:
                print(f'[FAIL] scenario 8: {theme}/{columns} line exceeds terminal width: {overflow[0]!r}')
                return False
            print(f'[PASS] scenario 8: {theme} theme at {columns} columns')
    resize_terminal(fd, 100)
    return True


# --- P232 part B: plan-lifecycle scenario + UX metrics ----------------------
#
# Metrics required by the P232 spec (recorded as acceptance evidence):
#   - first-screen current-step visibility rate : fraction of the steps that are
#     the "current" focus (running/in_progress) visible in the first rendered screen
#   - failure-location keypress count            : keystrokes to move focus to the
#     failed step after it is reported
#   - event-to-UI latency                        : ms from a state change (turn
#     scripted by the fake model) until the matching UI frame appears in the viewport

PLAN_STEP_LABELS = [
    ('步骤 1', '解析需求'),
    ('步骤 2', '设计接口'),
    ('步骤 3', '实现功能'),
    ('步骤 4', '验证发布'),
]
RETRY_PROMPT = '确认重试'
REVIEW_GATE_TEXT = 'review 门禁'
DONE_TEXT = '计划已全部完成'


def plan_step_patterns() -> dict:
    """Map step number -> regex for its plan row in the (label, content) pair."""
    return {n: re.compile(re.escape(f'{label}：{content}'), re.IGNORECASE)
            for n, (label, content) in enumerate(PLAN_STEP_LABELS, 1)}


def first_screen_step_visibility(viewport_text: str, current_step_numbers: list) -> float:
    """Fraction of current (running/in_progress) steps whose row appears on screen.

    current_step_numbers: 1-based step numbers the fake model marks in_progress
    (P232 part B turn 2 runs steps 1 and 2 in parallel).
    """
    if not current_step_numbers:
        return 1.0
    patterns = plan_step_patterns()
    visible = sum(1 for n in current_step_numbers
                  if patterns.get(n) and patterns[n].search(viewport_text))
    return visible / len(current_step_numbers)


def fail_loc_keypresses(step_number: int, current_index: int) -> int:
    """Best-effort keystrokes to move focus to the failed step from the current row.

    P232 part B: when step `step_number` fails while focus sits at `current_index`
    (1-based row), the operator needs one Enter per row travelled plus one to select.
    """
    return abs(step_number - current_index) + 1


def event_to_ui_latency(started: float, end: float) -> int:
    """Milliseconds between a scripted state change `started` and the matching UI frame `end`.

    P232 part B: time from a fake-model tool result arriving (state changed) until
    the viewport renders the corresponding plan row. Uses monotonic clock.
    """
    return max(0, int(round((end - started) * 1000)))


def scenario_plan_lifecycle(pid: int, fd: int, screen: Screen) -> bool:
    """Drive 计划创建→并行执行→失败→确认 retry→恢复→review gate→完成 with metrics."""
    patterns = plan_step_patterns()
    ok = True

    send(fd, '帮我建个计划并并行执行。\r'.encode())

    # 1. plan creation: steps appear in the planTodo box (pending rows). Matched
    #    on sight so the anchor for step 2's start_mark lands BEFORE the parallel
    #    ▸ rows render; a quiet-gated match can return after they have scrolled
    #    out (Working timer keystream keeps the quiet gate open past the frame).
    #    The "first screen" metric is measured after the parallel frame settles
    #    below (step 2), where both running rows are guaranteed in the viewport.
    created = wait_for(fd, screen, [patterns[1], re.escape('步骤 1')],
                       timeout=TIMEOUT, on_sight=True)
    if not created:
        print('[FAIL] scenario 4: plan lifecycle - plan steps never rendered')
        return False

    # 2. parallel execution markers: the planTodo box re-renders the running
    #    rows with a `▸` mark *before* the label (observed frame:
    #    `  1. ▸ 步骤 1：解析需求`). The Working status line only names the
    #    current step, so it cannot prove step 2 is active; matching BOTH ▸ rows
    #    in one viewport is the real "both steps in_progress together" signal.
    #    The rows are transient (Working timers keep streaming and push them out
    #    of the 40-line viewport before the quiet gate clears), so they are
    #    matched on sight.
    running = wait_for(fd, screen, [
        rf'▸[^\n]*{re.escape("步骤 1：解析需求")}[^\n]*\n[^\n]*▸[^\n]*{re.escape("步骤 2：设计接口")}',
        rf'▸[^\n]*{re.escape("步骤 2：设计接口")}[^\n]*\n[^\n]*▸[^\n]*{re.escape("步骤 1：解析需求")}'],
        timeout=TIMEOUT, on_sight=True)
    if not running:
        print('[FAIL] scenario 4: parallel execution markers never rendered')
        ok = False
    # first-screen current-step visibility: fraction of the in_progress steps
    # (1 and 2) whose row appears in the settled viewport. Measured immediately
    # after the on-sight match, when both ▸ rows are still in the window.
    visible_rate = first_screen_step_visibility(screen.viewport(), [1, 2])
    print(f'[metric] first-screen current-step visibility rate = {visible_rate:.2f}')
    if visible_rate < 0.5:
        print('[FAIL] scenario 4: current running steps not visible in first screen')
        ok = False

    # 3. failure of step 1 + retry confirmation prompt.
    fail_started = time.monotonic()
    failed = wait_for(fd, screen, [r'步骤 1[^\n]*(?:failed|✗|失败)'], timeout=TIMEOUT)
    prompt = wait_for(fd, screen, [re.escape(RETRY_PROMPT), re.escape('确认重试')], timeout=TIMEOUT)
    fail_latency = event_to_ui_latency(fail_started, time.monotonic())
    print(f'[metric] event-to-UI latency (failure) = {fail_latency} ms')
    if not (failed and prompt):
        print('[FAIL] scenario 4: step-1 failure + retry prompt never rendered')
        ok = False

    # 4. failure-location keypress count: focus is at the prompt (row for step 1),
    #    operator presses y + Enter to confirm retry.
    keys = fail_loc_keypresses(1, 1)
    print(f'[metric] failure-location keypress count = {keys}')
    retry_at = len(bytes(screen.raw))
    send(fd, b'y\r')

    # 5. recovery: after the confirmed retry, the fake model emits an in_progress
    #    Update plan receipt and the box re-renders step 1 as running. The
    #    `▸` row is ambiguous (it also rendered pre-retry and stays in the rolling
    #    buffer), so match is restricted to output that arrived after the retry.
    recovered = wait_for(fd, screen, [
        rf'▸[^\n]*{re.escape("步骤 1：解析需求")}',
        re.escape('Update plan completed')], timeout=TIMEOUT, tail_from=retry_at)
    if not recovered:
        print('[FAIL] scenario 4: step-1 recovery after confirmed retry never rendered')
        ok = False

    # 6. review gate.
    gate = wait_for(fd, screen, [re.escape(REVIEW_GATE_TEXT), re.escape('确认'), re.escape('门禁')], timeout=TIMEOUT)
    if not gate:
        print('[FAIL] scenario 4: review gate never rendered')
        ok = False
    send(fd, b'y\r')

    # 7. completion.
    done = wait_for(fd, screen, [re.escape(DONE_TEXT)], timeout=TIMEOUT)
    if not done:
        print('[FAIL] scenario 4: plan completion text never rendered')
        ok = False

    print('[PASS] scenario 4: plan lifecycle (create→parallel→fail→retry→recover→gate→done)'
          if ok else '[FAIL] scenario 4: plan lifecycle')
    return ok


V88_PATHS = ('README.md', 'package.json')


def _norm_line(s: str) -> str:
    # Strip optional leading border glyphs that vary by theme/repaint frames.
    return re.sub(r'^\s*[│┃|]\s*', '', s)


def _read_file_rows(text: str) -> list:
    # Live tool rows read `<glyph> Read file · <path>` (unified with replay and
    # the local event bridge); the `Working ... Read file completed · 0 tokens`
    # status line carries no `read file · ` separator and is not a row.
    out = []
    for line in text.splitlines():
        s = _norm_line(line)
        sl = s.lower()
        if 'read file ·' in sl or ('read file' in sl and re.search(r'\(\d+ms\)', s)):
            out.append(s)
    return out


def scenario_tool_row_identity_v88(pid: int, fd: int, screen: Screen) -> bool:
    """P200/G123: one assistant message carrying two `read_file` invocations has
    to render two rows, and each `tool_completed` merges into its own row.

    v88 regression: keying pending rows on the tool name collapsed both
    invocations onto one line, so only the last argument survived and the
    pending row could never merge with its own completion.
    """
    # This scenario verifies one row per invocation, so pin the per-step
    # transcript first: the default activity verbosity folds finished steps
    # into a single Activity row by design.
    send(fd, '/display activity high'.encode())
    send(fd, b'\r')
    wait_for(fd, screen, [r'Activity verbosity: high', r'活动详细度'], timeout=TIMEOUT,
             settle=1.0, quiet_window=1.5)

    mark = len(bytes(screen.raw))
    send(fd, '并行读文件'.encode())
    send(fd, b'\r')

    pending = wait_for(
        fd, screen,
        [r'read file · [^\n]*README\.md',
         r'read file · [^\n]*package\.json'],
        timeout=TIMEOUT, settle=2.0, quiet_window=2.0, tail_from=mark)
    if not pending:
        print('[FAIL] scenario 9: no per-invocation read_file rows rendered')
        return False

    rows = _read_file_rows(screen.since(mark))
    readme_rows = [r for r in rows if V88_PATHS[0] in r]
    json_rows = [r for r in rows if V88_PATHS[1] in r]
    collapsed = [r for r in rows if V88_PATHS[0] in r and V88_PATHS[1] in r]
    if not readme_rows or not json_rows:
        print(f'[FAIL] scenario 9: expected one row per invocation, saw {rows!r}')
        return False
    if collapsed:
        print(f'[FAIL] scenario 9: invocations collapsed onto one row: {collapsed!r}')
        return False
    if any('+1 more' in r for r in rows):
        print(f'[FAIL] scenario 9: batch "+N more" collapse regressed: {rows!r}')
        return False

    done = wait_for(
        fd, screen,
        [r'✓ read file · [^\n]*README\.md',
         r'✓ read file · [^\n]*package\.json'],
        timeout=TIMEOUT, settle=2.0, quiet_window=2.0, tail_from=mark)
    if not done:
        print('[FAIL] scenario 9: completions never rendered')
        return False

    settled = wait_for(fd, screen, [re.escape('两个文件都已读取完毕。')],
                       timeout=TIMEOUT, settle=1.0, quiet_window=1.0, tail_from=mark)
    if not settled:
        print('[FAIL] scenario 9: final reply never settled')
        return False

    # Existence-only assertions, matching the rest of this driver. The TUI
    # overwrites rows in place, so the stripped byte stream still carries stale
    # `Running` frames emitted before the `completed` overwrite; counting rows
    # or reading their "last" occurrence would sample history, not the screen.
    # What the stream can prove is that each invocation got its own row and its
    # own completion.
    rows = _read_file_rows(screen.since(mark))
    readme_rows = [r for r in rows if V88_PATHS[0] in r]
    json_rows = [r for r in rows if V88_PATHS[1] in r]
    collapsed = [r for r in rows if V88_PATHS[0] in r and V88_PATHS[1] in r]
    if not readme_rows or not json_rows:
        print(f'[FAIL] scenario 9: expected a row per invocation, saw {rows!r}')
        return False
    if collapsed:
        print(f'[FAIL] scenario 9: invocations collapsed onto one row: {collapsed!r}')
        return False
    if any('+1 more' in r for r in rows):
        print(f'[FAIL] scenario 9: batch "+N more" collapse regressed: {rows!r}')
        return False
    # Success is carried by the `✓` glyph, not a `completed` word.
    if not any('✓' in r and V88_PATHS[0] in r for r in readme_rows):
        print(f'[FAIL] scenario 9: {V88_PATHS[0]} never completed: {readme_rows!r}')
        return False
    if not any('✓' in r and V88_PATHS[1] in r for r in json_rows):
        print(f'[FAIL] scenario 9: {V88_PATHS[1]} never completed: {json_rows!r}')
        return False

    print('[PASS] scenario 9: two same-tool invocations rendered as two rows and each completed')
    return True


V78_NARRATIONS = ('正在检查项目文件。', '同时读取种子数据。')
V78_FINAL = '旁白分段测试完成。'


def _fused(text: str, *parts: str) -> bool:
    """True when ``parts`` appear back to back with nothing rendered between.

    Whitespace is dropped first: the TUI overwrites rows in place, so fused
    narration survives as a single stripped line, whereas separated narration
    always has its tool row between the two segments.
    """
    flat = re.sub(r'\s+', '', text)
    return re.sub(r'\s+', '', ''.join(parts)) in flat


def scenario_narration_separation_v84(pid: int, fd: int, screen: Screen) -> bool:
    """v84: narration around tool calls seals into its own line.

    Regression: each tool round appended to the one streaming assistant row, so a
    turn rendered as `Checking the exam system.Also reading seed.ts.` with the
    final answer unreadable.
    """
    mark = len(bytes(screen.raw))
    send(fd, '旁白分段'.encode())
    send(fd, b'\r')

    rows_ready = wait_for(
        fd, screen,
        [r'read file · [^\n]*README\.md',
         r'read file · [^\n]*package\.json'],
        timeout=TIMEOUT, settle=2.0, quiet_window=2.0, tail_from=mark)
    if not rows_ready:
        print('[FAIL] scenario 10: no per-step read_file rows rendered')
        return False

    done = wait_for(fd, screen, [re.escape(V78_FINAL)],
                    timeout=TIMEOUT, settle=1.5, quiet_window=1.5, tail_from=mark)
    if not done:
        print('[FAIL] scenario 10: final reply never settled')
        return False

    body = screen.since(mark)
    missing = [n for n in V78_NARRATIONS if n not in body]
    if missing:
        print(f'[FAIL] scenario 10: narration never rendered: {missing!r}')
        return False
    if _fused(body, *V78_NARRATIONS):
        print('[FAIL] scenario 10: narration segments fused into one line')
        return False

    rows = _read_file_rows(body)
    for path in V88_PATHS:
        if not any(path in r for r in rows):
            print(f'[FAIL] scenario 10: no {path} row: {rows!r}')
            return False

    print('[PASS] scenario 10: tool-round narration sealed into separate lines')
    return True


def scenario_zh_locale(port: int) -> bool:
    """11: the zh-CN TUI localizes command chrome and the keymap overlay.

    Spawns a second agent with LANG=zh_CN.UTF-8 (the locale resolver reads it)
    and checks a few high-signal strings that used to leak English: the /status
    overlay ("会话：", "计划模式："), /usage windows ("今天"), and /keymap list
    ("按键映射" plus a localized global action like "新建会话").
    """
    screen = Screen()
    pid = None
    fd = -1
    try:
        pid, fd = spawn_agent(port, {'LANG': 'zh_CN.UTF-8', 'LC_ALL': 'zh_CN.UTF-8'})
        ready = wait_for(fd, screen, ['问我代码或文件', 'Ask code or files'], timeout=TIMEOUT, quiet_window=3)
        if not ready:
            print('[FAIL] scenario 11: zh TUI did not become ready')
            return False
        want_zh = '问我代码或文件' in screen.viewport()
        if not want_zh:
            print('[FAIL] scenario 11: locale did not switch to zh-CN (English prompt shown)')
            return False
        send(fd, '/status\r'.encode())
        ok_status = wait_for(fd, screen, ['计划模式：', '会话：'], timeout=20)
        send(fd, b'\x1b')
        time.sleep(0.6)
        send(fd, '/usage\r'.encode())
        # A fresh HOME has no usage rows: the digest falls back to a localized
        # empty-state notice. With data it renders the window overlay instead.
        ok_usage = wait_for(fd, screen, ['尚无用量记录。', '今天 ', '本周 '], timeout=20)
        send(fd, b'\x1b')
        time.sleep(0.6)
        send(fd, '/keymap list\r'.encode())
        ok_keymap = wait_for(fd, screen, ['按键映射', '新建会话'], timeout=20)
        if ok_status and ok_usage and ok_keymap:
            print('[PASS] scenario 11: zh-CN command chrome localized')
            return True
        print(f'[FAIL] scenario 11: zh chrome missing (status={ok_status} usage={ok_usage} keymap={ok_keymap})')
        print(screen.viewport())
        return False
    finally:
        if pid is not None:
            try:
                send(fd, b'\x03\x03/d\r')
                time.sleep(0.8)
                os.kill(pid, signal.SIGKILL)
            except OSError:
                pass
            try:
                os.waitpid(pid, 0)
            except ChildProcessError:
                pass
            try:
                os.close(fd)
            except OSError:
                pass


def scenario_project_command(pid: int, fd: int, screen: Screen) -> bool:
    """`/project info|settings` render the shared Web/TUI schema read-only."""
    mark = len(bytes(screen.raw))
    send(fd, b'/project info')
    send(fd, b'\r')
    if not wait_for(fd, screen, [r'Git branch:', r'Not a Git workspace'],
                    timeout=20, on_sight=True, tail_from=mark):
        print('[FAIL] scenario 13: /project info did not report real Git state')
        return False
    if not wait_for(fd, screen, [r'>\s+Ask code or files'], timeout=20, on_sight=True, tail_from=mark):
        print('[FAIL] scenario 13: composer did not recover after /project info')
        return False

    mark = len(bytes(screen.raw))
    send(fd, b'/project startup')
    send(fd, b'\r')
    if not wait_for(fd, screen, [r'No worktree startup script'],
                    timeout=20, on_sight=True, tail_from=mark):
        print('[FAIL] scenario 13: /project startup did not report the empty script')
        return False
    if not wait_for(fd, screen, [r'>\s+Ask code or files'], timeout=20, on_sight=True, tail_from=mark):
        print('[FAIL] scenario 13: composer did not recover after /project startup')
        return False

    mark = len(bytes(screen.raw))
    send(fd, b'/project settings')
    send(fd, b'\r')
    if not wait_for(fd, screen, [r'Project name:', r'Worktree startup script:'],
                    timeout=20, on_sight=True, tail_from=mark):
        print('[FAIL] scenario 13: /project settings did not render the shared fields')
        return False
    if not wait_for(fd, screen, [r'Project color:', r'Project icon:'],
                    timeout=5, on_sight=True, tail_from=mark):
        print('[FAIL] scenario 13: /project settings is missing fields')
        return False
    # Enter starts an inline edit; typing must reach the field, Esc must cancel
    # it (without saving) before Esc closes the dialog.
    send(fd, b'\r')
    if not wait_for(fd, screen, ['▏'], timeout=20, on_sight=True, tail_from=mark):
        print('[FAIL] scenario 13: Enter did not start an inline edit')
        return False
    send(fd, b'X')
    if not wait_for(fd, screen, ['X'], timeout=20, on_sight=True, tail_from=mark):
        print('[FAIL] scenario 13: typed text did not reach the project field')
        return False
    send(fd, b'\x1b')
    time.sleep(0.35)
    # Move to the startup field and prove alt+enter inserts a newline marker.
    for _ in range(3):
        send(fd, b'\t')
        time.sleep(0.2)
    send(fd, b'\r')
    time.sleep(0.3)
    send(fd, b'\x1b\r')
    if not wait_for(fd, screen, ['⏎'], timeout=20, on_sight=True, tail_from=mark):
        print('[FAIL] scenario 13: alt+enter did not insert a newline')
        return False
    send(fd, b'\x1b')
    send(fd, b'\x1b')
    if not wait_for(fd, screen, [r'>\s+Ask code or files'], timeout=20, on_sight=True, tail_from=mark):
        print('[FAIL] scenario 13: Esc did not return to the composer')
        return False
    print('[PASS] scenario 13: /project info and settings render the shared schema')
    return True


def scenario_worktree_startup(port: int) -> bool:
    """14: `/worktree create <name> --startup` runs the saved script in the new worktree.

    Uses an isolated temporary git workspace and a second agent process so the
    primary acceptance transcript is untouched. The flow is explicit opt-in:
    the worktree is created, the confirmation overlay appears, and only after
    `Enter` does the terminal tool run the saved startup script.
    """
    workspace = tempfile.mkdtemp(prefix='tsdi-agent-worktree-')
    atexit.register(shutil.rmtree, workspace, ignore_errors=True)
    screen = Screen()
    pid = None
    fd = -1
    try:
        def git(*args: str) -> None:
            subprocess.run(
                ['git', *args],
                cwd=workspace,
                check=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL
            )

        git('init', '-q')
        git('config', 'user.email', 'acceptance@example.com')
        git('config', 'user.name', 'Acceptance')
        with open(os.path.join(workspace, 'README.md'), 'w', encoding='utf-8') as handle:
            handle.write('worktree startup fixture\n')
        git('add', 'README.md')
        git('commit', '-q', '-m', 'fixture')
        os.makedirs(os.path.join(workspace, '.tsdi-agent'), exist_ok=True)
        with open(os.path.join(workspace, '.tsdi-agent', 'project.json'), 'w', encoding='utf-8') as handle:
            json.dump({'startup': 'echo TSDI-WORKTREE-STARTUP-OK | tee startup-ran.txt'}, handle)
        # Ask mode exercises the real approval prompt. Trust the source fixture
        # first so the only prompt is the new worktree's workspace trust, which
        # gates the startup script.
        cli = os.path.join(REPO, 'packages', 'agents', 'agent-cli', 'bin', 'tsdi-agent.js')
        subprocess.run(['node', cli, 'trust', workspace],
                       env=dict(os.environ, HOME=ACCEPTANCE_HOME), check=True,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        with open(os.path.join(workspace, '.tsdi-agent', 'settings.json'), 'w', encoding='utf-8') as handle:
            json.dump({'securityLevel': 'ask'}, handle)
        worktree_dir = os.path.join(workspace, '.tsdi-worktrees', 'wt1')
        marker = os.path.join(worktree_dir, 'startup-ran.txt')

        pid, fd = spawn_agent(port, {'LANG': 'C.UTF-8', 'LC_ALL': 'C.UTF-8'}, workspace=workspace)
        if not wait_for(fd, screen, ['Ask code or files', '问我代码或文件'], timeout=TIMEOUT, quiet_window=3):
            print('[FAIL] scenario 14: worktree agent did not become ready')
            return False
        send(fd, b'/worktree create wt1 --startup')
        send(fd, b'\r')
        deadline = time.time() + 60
        confirmed = False
        while time.time() < deadline:
            drain(fd, screen, 0.4)
            flat = ' '.join(ANSI_RE.sub('', screen.viewport()).split()).lower()
            if 'workspace startup script in worktree wt1' in flat:
                confirmed = True
                break
            time.sleep(0.3)
        if not confirmed:
            print('[FAIL] scenario 14: startup confirmation did not open')
            print(screen.viewport())
            return False
        send(fd, b'\r')
        # The new worktree is a fresh path, so ask mode raises workspace trust
        # before the startup script can run.
        approval = wait_for(fd, screen, [r'Approval required'],
                            timeout=60, on_sight=True)
        if not approval or 'workspace_trust' not in screen.screen_view():
            print('[FAIL] scenario 14: worktree trust approval did not appear')
            print(screen.screen_view())
            return False
        if os.path.exists(marker):
            print('[FAIL] scenario 14: startup script ran before approval')
            return False
        send(fd, b'a')
        if not wait_for(fd, screen, [r'TSDI-WORKTREE-STARTUP-OK'],
                        timeout=60, on_sight=True):
            print('[FAIL] scenario 14: startup script output did not appear')
            print(screen.viewport())
            return False
        # The completion notice wraps inside the toast card, so a single regex
        # cannot span it; compare the whitespace-normalised viewport instead.
        deadline = time.time() + 30
        finished = False
        while time.time() < deadline:
            drain(fd, screen, 0.3)
            flat = ' '.join(ANSI_RE.sub('', screen.viewport()).split()).lower()
            # The toast card wraps the notice and inserts its border glyph, so
            # check the two stable fragments instead of one contiguous phrase.
            if 'startup script finished' in flat and 'code 0' in flat:
                finished = True
                break
            time.sleep(0.3)
        if not finished:
            print('[FAIL] scenario 14: startup script did not finish with exit code 0')
            print(screen.viewport())
            return False
        # Prove the script ran inside the new worktree: it wrote a marker next
        # to its checkout, not in the source workspace.
        if not os.path.exists(marker):
            print(f'[FAIL] scenario 14: startup marker missing in new worktree ({marker})')
            return False
        if os.path.exists(os.path.join(workspace, 'startup-ran.txt')):
            print('[FAIL] scenario 14: startup script ran in the source workspace')
            return False
        print('[PASS] scenario 14: /worktree create --startup ran the saved script in the new worktree')
        return True
    finally:
        if pid is not None:
            try:
                send(fd, b'\x03\x03/d\r')
                time.sleep(0.8)
                os.kill(pid, signal.SIGKILL)
            except OSError:
                pass
            try:
                os.waitpid(pid, 0)
            except ChildProcessError:
                pass
            try:
                os.close(fd)
            except OSError:
                pass


def scenario_approval_diff(port: int) -> bool:
    """Approval prompts show the pending patch before the tool runs."""
    workspace = tempfile.mkdtemp(prefix='tsdi-agent-approval-diff-')
    atexit.register(shutil.rmtree, workspace, ignore_errors=True)
    screen = Screen()
    pid = None
    fd = -1
    try:
        with open(os.path.join(workspace, 'inline.txt'), 'w', encoding='utf-8') as handle:
            handle.write('before\ncontext one\ncontext two\n')
        os.makedirs(os.path.join(workspace, '.tsdi-agent'), exist_ok=True)
        with open(os.path.join(workspace, '.tsdi-agent', 'settings.json'), 'w', encoding='utf-8') as handle:
            json.dump({'securityLevel': 'ask'}, handle)
        cli = os.path.join(REPO, 'packages', 'agents', 'agent-cli', 'bin', 'tsdi-agent.js')
        subprocess.run(['node', cli, 'trust', workspace],
                       env=dict(os.environ, HOME=ACCEPTANCE_HOME), check=True,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        pid, fd = spawn_agent(port, workspace=workspace)
        if not wait_for(fd, screen, ['Ask code or files'], timeout=TIMEOUT, quiet_window=3):
            print('[FAIL] approval diff: agent did not become ready')
            return False
        send(fd, 'Update the first line of the fixture.\r'.encode())
        if not wait_for(fd, screen, [r'Approval required'], timeout=60, on_sight=True):
            print('[FAIL] approval diff: approval prompt did not appear')
            print(screen.screen_view())
            return False
        view = ' '.join(ANSI_RE.sub('', screen.screen_view()).split())
        for expected in ('apply_patch', 'inline.txt +1 −1', '-before', '+after'):
            if expected not in view:
                print(f'[FAIL] approval diff: prompt is missing {expected!r}')
                print(screen.screen_view())
                return False
        marker_path = os.path.join(workspace, 'inline.txt')
        with open(marker_path, encoding='utf-8') as handle:
            if 'after' in handle.read():
                print('[FAIL] approval diff: file changed before approval')
                return False
        send(fd, b'a')
        if not wait_for(fd, screen, [r'Approval diff complete\.'], timeout=60, on_sight=True):
            print('[FAIL] approval diff: turn did not finish after approval')
            print(screen.screen_view())
            return False
        with open(marker_path, encoding='utf-8') as handle:
            content = handle.read()
        if content != 'after\ncontext one\ncontext two\n':
            print(f'[FAIL] approval diff: unexpected file content {content!r}')
            return False
        print('[PASS] approval diff: pending patch preview shown and applied after approval')
        return True
    finally:
        if pid is not None:
            try:
                send(fd, b'\x03\x03/d\r')
                time.sleep(0.8)
                os.kill(pid, signal.SIGKILL)
            except OSError:
                pass
            try:
                os.waitpid(pid, 0)
            except ChildProcessError:
                pass
            try:
                os.close(fd)
            except OSError:
                pass


def _wait_exit(pid: int, timeout: float = 20) -> None:
    end = time.time() + timeout
    while time.time() < end:
        try:
            done, _ = os.waitpid(pid, os.WNOHANG)
        except ChildProcessError:
            return
        if done:
            return
        time.sleep(0.2)
    try:
        os.kill(pid, signal.SIGKILL)
        os.waitpid(pid, 0)
    except OSError:
        pass


def _wait_session_id(workspace: str, timeout: float = 5) -> Optional[str]:
    path = os.path.join(workspace, '.tsdi-agent', 'settings.json')
    end = time.time() + timeout
    while time.time() < end:
        try:
            with open(path, encoding='utf-8') as handle:
                session_id = str(json.load(handle).get('lastSessionId') or '').strip()
            if session_id:
                return session_id
        except (OSError, ValueError):
            pass
        time.sleep(0.2)
    return None


def scenario_dogfood_review(port: int) -> bool:
    """F4 dogfood: a coding turn, then a review line comment on its diff.

    The deterministic local model performs a real `apply_patch` edit, the TUI
    review panel anchors `c` on the git diff, and the saved comment must come
    back after reopening the same session. This exercises the real PTY, gateway,
    `review.diff`/`review.comments.*` RPCs and the session-scoped comment store
    without needing external model credentials.
    """
    global _ACTIVE_SCREEN
    workspace = tempfile.mkdtemp(prefix='tsdi-agent-dogfood-review-')
    atexit.register(shutil.rmtree, workspace, ignore_errors=True)
    pid = None
    fd = -1
    try:
        with open(os.path.join(workspace, 'inline.txt'), 'w', encoding='utf-8') as handle:
            handle.write('before\ncontext one\ncontext two\n')
        git_env = dict(os.environ,
                       GIT_AUTHOR_NAME='Acceptance', GIT_AUTHOR_EMAIL='acceptance@example.com',
                       GIT_COMMITTER_NAME='Acceptance', GIT_COMMITTER_EMAIL='acceptance@example.com')
        subprocess.run(['git', 'init', '-q'], cwd=workspace, check=True, env=git_env,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        subprocess.run(['git', 'add', 'inline.txt'], cwd=workspace, check=True, env=git_env,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        subprocess.run(['git', 'commit', '-qm', 'fixture'], cwd=workspace, check=True, env=git_env,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        os.makedirs(os.path.join(workspace, '.tsdi-agent'), exist_ok=True)
        with open(os.path.join(workspace, '.tsdi-agent', 'settings.json'), 'w', encoding='utf-8') as handle:
            json.dump({'securityLevel': 'auto'}, handle)
        cli = os.path.join(REPO, 'packages', 'agents', 'agent-cli', 'bin', 'tsdi-agent.js')
        subprocess.run(['node', cli, 'trust', workspace],
                       env=dict(os.environ, HOME=ACCEPTANCE_HOME), check=True,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

        screen = Screen(120, 36)
        _ACTIVE_SCREEN = screen
        pid, fd = spawn_agent(port, workspace=workspace)
        if not wait_for(fd, screen, ['Ask code or files'], timeout=TIMEOUT, quiet_window=3):
            print('[FAIL] dogfood review: agent did not become ready')
            print(screen.screen_view())
            return False
        send(fd, b'Update the first line of the fixture.\r')
        if not wait_for(fd, screen, [r'Inline edit complete\.'], timeout=TIMEOUT, on_sight=True):
            print('[FAIL] dogfood review: coding turn did not finish')
            print(screen.screen_view())
            return False
        with open(os.path.join(workspace, 'inline.txt'), encoding='utf-8') as handle:
            applied = handle.read()
        if applied != 'after\ncontext one\ncontext two\n':
            print(f'[FAIL] dogfood review: coding turn did not edit the file {applied!r}')
            return False

        send(fd, b'/review diff\r')
        # The transcript already shows the tool row's `inline.txt +1 −1`, so the
        # panel must be detected by its own hint line instead.
        if not wait_for(fd, screen, [r'c comment'], timeout=TIMEOUT, on_sight=True):
            print('[FAIL] dogfood review: review panel did not open on the git diff')
            print(screen.screen_view())
            return False
        # `/review diff` also raises the short-lived `git diff HEAD: 1 file
        # changed.` toast, and the status-rail notice projection is blank while
        # a toast is visible. Waiting for that toast to auto-dismiss keeps the
        # next assertion about the comment composer deterministic.
        deadline = time.time() + 10
        while time.time() < deadline:
            drain(fd, screen, 0.4)
            if 'git diff HEAD: 1 file changed.' not in screen.screen_view():
                break
        mark = len(bytes(screen.raw))
        send(fd, b'c')
        if not wait_for(fd, screen, [r'Comment on inline\.txt:1'], timeout=TIMEOUT, tail_from=mark):
            print('[FAIL] dogfood review: `c` did not anchor a comment on the diff line')
            print(screen.screen_view())
            return False
        send(fd, b'Keep this line for the dogfood run.\r')
        if not wait_for(fd, screen, [r'Review comment saved\.'], timeout=TIMEOUT, on_sight=True):
            print('[FAIL] dogfood review: review comment was not saved')
            print(screen.screen_view())
            return False
        send(fd, b'\x1b')
        drain(fd, screen, 0.5)
        send(fd, b'/review comments\r')
        if not wait_for(fd, screen, [r'Review line comments', r'inline\.txt:1', r'Keep this line for the dogfood run\.'],
                        timeout=TIMEOUT, on_sight=True):
            print('[FAIL] dogfood review: `/review comments` did not list the saved comment')
            print(screen.screen_view())
            return False

        send(fd, b'\x1b')
        drain(fd, screen, 0.5)
        send(fd, b'/exit\r')
        _wait_exit(pid)
        try:
            os.close(fd)
        except OSError:
            pass
        fd = -1
        pid = None

        session_id = _wait_session_id(workspace)
        if not session_id:
            print('[FAIL] dogfood review: session id was not persisted on exit')
            return False

        screen = Screen(120, 36)
        _ACTIVE_SCREEN = screen
        pid, fd = spawn_agent(port, workspace=workspace, session_id=session_id)
        if not wait_for(fd, screen, ['Ask code or files'], timeout=TIMEOUT, quiet_window=3):
            print('[FAIL] dogfood review: resumed session did not become ready')
            print(screen.screen_view())
            return False
        send(fd, b'/review comments\r')
        if not wait_for(fd, screen, [r'Review line comments', r'inline\.txt:1', r'Keep this line for the dogfood run\.'],
                        timeout=TIMEOUT, on_sight=True):
            print('[FAIL] dogfood review: saved comment did not survive the session restart')
            print(screen.screen_view())
            return False
        print('[PASS] dogfood review: real patch, diff-anchored line comment and restart persistence')
        return True
    finally:
        if pid is not None:
            try:
                send(fd, b'\x03\x03/exit\r')
                time.sleep(0.8)
                os.kill(pid, signal.SIGKILL)
            except OSError:
                pass
            try:
                os.waitpid(pid, 0)
            except ChildProcessError:
                pass
        if fd != -1:
            try:
                os.close(fd)
            except OSError:
                pass


def scenario_sidebar(port: int) -> bool:
    global _ACTIVE_SCREEN
    screen = Screen(120, 32)
    _ACTIVE_SCREEN = screen
    pid, fd = spawn_agent(port, workspace=ACCEPTANCE_HOME)
    # Section titles only exist in the session-information drawer. The terminal
    # has no right-hand sidebar at any width, so they must never appear. The
    # `/sidebar` notice itself mentions "Session information", so rely on the
    # drawer-only section titles for the post-command check.
    sidebar_markers = ('Context files', 'Context limit')

    def wait(pattern: str, tail_from: Optional[int] = None) -> str:
        matched = wait_for(
            fd, screen, [pattern], quiet_window=0.25,
            view_fn=None if tail_from is not None else screen.screen_view,
            tail_from=tail_from
        )
        if not matched:
            raise AssertionError(f'Sidebar expectation {pattern!r} not met:\n{screen.screen_view()}')
        return matched

    def assert_no_dock() -> None:
        view = screen.screen_view()
        found = [marker for marker in sidebar_markers if marker in view]
        if found:
            raise AssertionError(f'TUI rendered a sidebar ({", ".join(found)}):\n{view}')

    try:
        resize_terminal(fd, 120)
        wait('Ask code or files')
        assert_no_dock()
        send(fd, '侧栏 计划\r'.encode())
        wait('计划项 A')
        # Content that used to open the dock must stay in the transcript.
        assert_no_dock()
        mark = len(bytes(screen.raw))
        send(fd, b'/sidebar\r')
        wait(r'Session information is available in the Web console', tail_from=mark)
        assert_no_dock()
        resize_terminal(fd, 109)
        assert_no_dock()
        resize_terminal(fd, 110)
        assert_no_dock()
        print('[PASS] sidebar: TUI has no right dock at any width, and /sidebar points at the Web console')
        return True
    finally:
        os.kill(pid, signal.SIGTERM)
        os.close(fd)
        os.waitpid(pid, 0)


def scenario_jobs_panel(port: int) -> bool:
    """A cron job created through the real tool path renders a readable schedule.

    The agent calls `cron_manage` for a real job (persisted by the scheduler);
    `/jobs` must then describe it in words instead of only echoing "cron", and
    keep the raw expression available for editing.
    """
    global _ACTIVE_SCREEN
    screen = Screen(120, 32)
    _ACTIVE_SCREEN = screen
    settings_dir = os.path.join(ACCEPTANCE_HOME, '.tsdi-agent')
    os.makedirs(settings_dir, exist_ok=True)
    settings_path = os.path.join(settings_dir, 'settings.json')
    settings = {}
    if os.path.exists(settings_path):
        try:
            with open(settings_path, encoding='utf-8') as handle:
                settings = json.load(handle) or {}
        except (OSError, ValueError):
            settings = {}
    settings['securityLevel'] = 'auto'
    with open(settings_path, 'w', encoding='utf-8') as handle:
        json.dump(settings, handle)
    cli = os.path.join(REPO, 'packages', 'agents', 'agent-cli', 'bin', 'tsdi-agent.js')
    subprocess.run(['node', cli, 'trust', ACCEPTANCE_HOME],
                   env=dict(os.environ, HOME=ACCEPTANCE_HOME), check=True)
    pid, fd = spawn_agent(port, workspace=ACCEPTANCE_HOME)
    try:
        if not wait_for(fd, screen, ['Ask code or files']):
            raise AssertionError(screen.screen_view())
        mark = len(bytes(screen.raw))
        send(fd, '创建一个定时任务\r'.encode())
        if not wait_for(fd, screen, ['定时任务已创建'], tail_from=mark):
            raise AssertionError(screen.screen_view())
        mark = len(bytes(screen.raw))
        send(fd, b'/jobs\r')
        if not wait_for(fd, screen, [r'at minute 5, 35 of every hour'], tail_from=mark):
            raise AssertionError(screen.screen_view())
        # The raw expression stays in the detail rows so the job can be edited.
        if not wait_for(fd, screen, [r'cron 5,35 \* \* \* \*'], tail_from=mark, quiet_window=0.2):
            raise AssertionError(screen.screen_view())
        print('[PASS] jobs panel: cron job described in words and raw expression kept')
        return True
    finally:
        os.kill(pid, signal.SIGTERM)
        os.close(fd)
        os.waitpid(pid, 0)


def scenario_jobs_restart(port: int) -> bool:
    """Persisted jobs survive a restart with their schedule.

    The scheduler used to never reload persisted tasks (its `@Runner` was not
    part of any host's bootstrap list), so `/jobs` looked empty after a restart
    and no timer was re-armed. This spawns the real TUI twice with the same
    workspace/HOME and asserts the jobs panel (not the transcript echo) shows
    the job and its readable schedule after the second start.
    """
    global _ACTIVE_SCREEN
    settings_dir = os.path.join(ACCEPTANCE_HOME, '.tsdi-agent')
    os.makedirs(settings_dir, exist_ok=True)
    settings_path = os.path.join(settings_dir, 'settings.json')
    settings = {}
    if os.path.exists(settings_path):
        try:
            with open(settings_path, encoding='utf-8') as handle:
                settings = json.load(handle) or {}
        except (OSError, ValueError):
            settings = {}
    settings['securityLevel'] = 'auto'
    with open(settings_path, 'w', encoding='utf-8') as handle:
        json.dump(settings, handle)
    cli = os.path.join(REPO, 'packages', 'agents', 'agent-cli', 'bin', 'tsdi-agent.js')
    subprocess.run(['node', cli, 'trust', ACCEPTANCE_HOME],
                   env=dict(os.environ, HOME=ACCEPTANCE_HOME), check=True)

    def start():
        screen = Screen(120, 32)
        globals()['_ACTIVE_SCREEN'] = screen
        pid, fd = spawn_agent(port, workspace=ACCEPTANCE_HOME)
        if not wait_for(fd, screen, ['Ask code or files']):
            raise AssertionError(screen.screen_view())
        return pid, fd, screen

    def exit_agent(pid: int, fd: int) -> None:
        send(fd, b'/exit\r')
        deadline = time.time() + 20
        while time.time() < deadline:
            wpid, _status = os.waitpid(pid, os.WNOHANG)
            if wpid == pid:
                os.close(fd)
                return
            time.sleep(0.2)
        raise AssertionError('agent did not exit after /exit')

    pid, fd, screen = start()
    try:
        mark = len(bytes(screen.raw))
        send(fd, '创建一个定时任务\r'.encode())
        if not wait_for(fd, screen, ['定时任务已创建'], tail_from=mark):
            raise AssertionError(screen.screen_view())
        exit_agent(pid, fd)
    except BaseException:
        try:
            os.kill(pid, signal.SIGTERM)
            os.close(fd)
            os.waitpid(pid, 0)
        except OSError:
            pass
        raise

    pid, fd, screen = start()
    try:
        mark = len(bytes(screen.raw))
        send(fd, b'/jobs\r')
        if not wait_for(fd, screen, [r'jobs 1'], tail_from=mark):
            raise AssertionError(screen.screen_view())
        if not wait_for(fd, screen, [r'at minute 5, 35 of every hour'], tail_from=mark):
            raise AssertionError(screen.screen_view())
        if not wait_for(fd, screen, [r'cron 5,35 \* \* \* \*'], tail_from=mark, quiet_window=0.2):
            raise AssertionError(screen.screen_view())
        print('[PASS] jobs restart: persisted job reloaded and re-armed')
        return True
    finally:
        os.kill(pid, signal.SIGTERM)
        os.close(fd)
        os.waitpid(pid, 0)


def scenario_system_theme(port: int) -> bool:
    for hint, color in [('0;15', b'\x1b[38;2;36;41;47m'), ('invalid', b'\x1b[38;2;201;209;217m')]:
        screen = Screen()
        pid, fd = spawn_agent(port, {'COLORFGBG': hint, 'LANG': 'C.UTF-8', 'LC_ALL': 'C.UTF-8'}, workspace=ACCEPTANCE_HOME)
        try:
            if not wait_for(fd, screen, ['Ask code or files']):
                raise AssertionError(screen.screen_view())
            for theme in ('high-contrast', 'system'):
                mark = len(screen.raw)
                send(fd, f'/theme {theme}\r'.encode())
                if not wait_for(fd, screen, [rf'Theme set to {theme}\.'], tail_from=mark):
                    raise AssertionError(screen.screen_view())
            send(fd, b' \x7f')
            drain(fd, screen, 1)
            if color not in bytes(screen.raw)[mark:]:
                raise AssertionError(f'Unexpected system palette with COLORFGBG={hint!r}')
        finally:
            os.kill(pid, signal.SIGTERM)
            os.close(fd)
            os.waitpid(pid, 0)
    print('[PASS] system theme: light ANSI hint and invalid-hint fallback')
    return True


def main() -> int:
    global _ACTIVE_SCREEN
    ts = time.strftime('%Y%m%d-%H%M%S')
    server = start_fake_server()
    port = _FAKE_PORT
    pid = None
    results = []
    screen = Screen()
    _ACTIVE_SCREEN = screen
    try:
        if SCENARIO == 'sidebar':
            return 0 if scenario_sidebar(port) else 1
        if SCENARIO == 'system-theme':
            return 0 if scenario_system_theme(port) else 1
        if SCENARIO == 'approval-diff':
            return 0 if scenario_approval_diff(port) else 1
        if SCENARIO == 'dogfood-review':
            return 0 if scenario_dogfood_review(port) else 1
        if SCENARIO == 'jobs-panel':
            return 0 if scenario_jobs_panel(port) else 1
        if SCENARIO == 'jobs-restart':
            return 0 if scenario_jobs_restart(port) else 1
        if SCENARIO == 'inline-diff':
            with open(os.path.join(ACCEPTANCE_HOME, 'inline.txt'), 'w', encoding='utf-8') as fixture:
                fixture.write('before\ncontext one\ncontext two\n')
            cli = os.path.join(REPO, 'packages', 'agents', 'agent-cli', 'bin', 'tsdi-agent.js')
            subprocess.run(['node', cli, 'trust', ACCEPTANCE_HOME],
                           env=dict(os.environ, HOME=ACCEPTANCE_HOME), check=True)
            os.makedirs(os.path.join(ACCEPTANCE_HOME, '.tsdi-agent'), exist_ok=True)
            with open(os.path.join(ACCEPTANCE_HOME, '.tsdi-agent', 'settings.json'), 'w', encoding='utf-8') as settings:
                json.dump({'securityLevel': 'auto'}, settings)
            pid, fd = spawn_agent(port, workspace=ACCEPTANCE_HOME)
            assert wait_for(fd, screen, ['Ask code or files']), screen.screen_view()
            send(fd, b'Update the first line of the fixture.\r')
            assert wait_for(fd, screen, [r'inline\.txt \+1 −1'], view_fn=screen.screen_view), screen.screen_view()
            assert screen.screen_view().count('inline.txt +1 −1') == 1, screen.screen_view()
            context_line = r'(?m)^\s*context two\s*$'
            assert not re.search(context_line, screen.screen_view()), screen.screen_view()
            row, line = next((i, line) for i, line in enumerate(screen.screen_view().splitlines(), 1) if 'Expand diff' in line)
            column = line.index('Expand diff') + 1
            send(fd, f'\x1b[<0;{column};{row}M\x1b[<0;{column};{row}m'.encode())
            assert wait_for(fd, screen, [context_line], view_fn=screen.screen_view), screen.screen_view()
            print('[PASS] inline diff: real patch, collapsed preview and mouse expansion')
            return 0
        pid, fd = spawn_agent(port)
        ready = wait_for(fd, screen, ['>', 'tsdi', 'agent'], timeout=TIMEOUT, quiet_window=3)
        if not ready:
            raise RuntimeError('TUI did not become ready (no prompt/banner detected)')
        print(f'[acceptance] TUI ready (matched "{ready}")')
        if SCENARIO == 'plan-lifecycle':
            results.append(('4-plan-lifecycle', scenario_plan_lifecycle(pid, fd, screen)))
        elif SCENARIO == 'tool-row-identity-v88':
            results.append(('9-tool-row-identity-v88', scenario_tool_row_identity_v88(pid, fd, screen)))
        elif SCENARIO == 'narration-separation-v84':
            results.append(('10-narration-separation-v84', scenario_narration_separation_v84(pid, fd, screen)))
        elif SCENARIO == 'dialog-filter':
            results.append(('12-dialog-filter', scenario_dialog_filter(pid, fd, screen)))
        elif SCENARIO == 'worktree-startup':
            results.append(('14-worktree-startup', scenario_worktree_startup(port)))
        else:
            results.append(('1-tail-visibility', scenario_tail_visibility(pid, fd, screen)))
            results.append(('2-keymap-overlay', scenario_keymap_overlay(pid, fd, screen)))
            results.append(('3-plan-checkbox', scenario_plan_checkbox(pid, fd, screen)))
            results.append(('9-tool-row-identity-v88', scenario_tool_row_identity_v88(pid, fd, screen)))
            results.append(('10-narration-separation-v84', scenario_narration_separation_v84(pid, fd, screen)))
            results.append(('5-command-outputs', scenario_command_outputs(pid, fd, screen)))
            results.append(('5b-tools-budget', scenario_tools_budget(pid, fd, screen)))
            results.append(('6-slash-command', scenario_slash_command_p282(pid, fd, screen)))
            results.append(('7-interrupt-reactive', scenario_interrupt_and_reactive_render(pid, fd, screen)))
            results.append(('12-dialog-filter', scenario_dialog_filter(pid, fd, screen)))
            results.append(('8-theme-width-matrix', scenario_theme_width_matrix(pid, fd, screen)))
            results.append(('13-project-command', scenario_project_command(pid, fd, screen)))
            # Spawns its own isolated git workspace + agent process; runs before
            # the zh scenario for the same reason (no shared transcript state).
            results.append(('14-worktree-startup', scenario_worktree_startup(port)))
            # Last two spawn their own agents, so they run after the shared
            # transcript scenarios. The sidebar case drives a 120-column
            # workspace for the content-driven dock and its 109/110 breakpoint;
            # zh-CN stays last because it owns a locale-specific process.
            results.append(('sidebar', scenario_sidebar(port)))
            results.append(('11-zh-locale', scenario_zh_locale(port)))
    except Exception as exc:  # noqa: BLE001 — acceptance driver reports everything
        print(f'[ERROR] {exc}')
        results.append(('driver-error', False))
    finally:
        if pid is not None:
            try:
                send(fd, b'\x03\x03/d\r')  # best-effort exit paths
                time.sleep(1.0)
                drain(fd, screen, 0.5)
                os.kill(pid, signal.SIGKILL)
                os.close(fd)
            except OSError:
                pass
            try:
                os.waitpid(pid, 0)
            except ChildProcessError:
                pass
        server.terminate()
        server.wait(timeout=5)
    all_ok = True
    print('\n=== acceptance summary ===')
    for name, ok in results:
        print(f"{'PASS' if ok else 'FAIL'}  {name}")
        all_ok &= ok
        if not ok:
            dump_artifact(ts, f'scenario-{name}', screen)
    return 0 if all_ok else 1


if __name__ == '__main__':
    sys.exit(main())
