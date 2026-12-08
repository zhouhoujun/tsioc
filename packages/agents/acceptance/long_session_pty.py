"""Measure real attach startup and terminal scroll redraws against the Web fixture."""

import errno
import json
import math
import os
from pathlib import Path
import pty
import select
import signal
import sys
import time

from run_acceptance import Screen, resize_terminal


def rss_mib(pid):
    try:
        status = Path(f'/proc/{pid}/status').read_text()
    except OSError:
        return None
    for line in status.splitlines():
        if line.startswith('VmRSS:'):
            return round(int(line.split()[1]) / 1024, 1)
    return None


def read_until(fd, screen, predicate, timeout):
    deadline = time.monotonic() + timeout
    while True:
        remaining = deadline - time.monotonic()
        if remaining <= 0 or not select.select([fd], [], [], remaining)[0]:
            raise TimeoutError(f'Expected terminal redraw did not arrive:\n{screen.screen_view()}')
        try:
            chunk = os.read(fd, 65536)
        except OSError as error:
            if error.errno != errno.EIO:
                raise
            chunk = b''
        if not chunk:
            raise RuntimeError(f'Agent closed its PTY:\n{screen.text()}')
        screen.feed(chunk)
        if predicate(screen.screen_view()):
            return (time.monotonic() - (deadline - timeout)) * 1000


def settle_frame(fd, screen, quiet=0.025, timeout=5):
    """Drain trailing output until the PTY has been quiet for one interval."""
    deadline = time.monotonic() + timeout
    while True:
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            raise TimeoutError('Terminal output did not settle')
        if not select.select([fd], [], [], min(quiet, remaining))[0]:
            if remaining < quiet:
                raise TimeoutError('Terminal output did not settle')
            return
        chunk = os.read(fd, 65536)
        if not chunk:
            raise RuntimeError('Agent closed its PTY while redrawing')
        screen.feed(chunk)


def summarize(samples):
    ordered = sorted(samples)
    if not ordered:
        return {'samples': 0, 'p50Ms': 0, 'p95Ms': 0, 'maxMs': 0}
    percentile = lambda ratio: ordered[min(len(ordered) - 1, math.ceil(len(ordered) * ratio) - 1)]
    return {'samples': len(samples), 'p50Ms': round(percentile(.5), 1),
            'p95Ms': round(percentile(.95), 1), 'maxMs': round(ordered[-1], 1)}


def measure_wheel_round(fd, screen):
    """Scroll twelve rows up and back down, timing every visible redraw."""
    samples = []
    for index in range(24):
        before = screen.screen_view().splitlines()[1:-7]
        direction = 64 if index < 12 else 65
        os.write(fd, f'\x1b[<{direction};30;12M'.encode())
        samples.append(read_until(fd, screen, lambda view: view.splitlines()[1:-7] != before, 5))
        settle_frame(fd, screen)
    return samples


def measure_deep_scroll(fd, screen, steps=400):
    """Keep scrolling toward the oldest row so every history page loads."""
    samples = []
    for _index in range(steps):
        before = screen.screen_view().splitlines()[1:-7]
        os.write(fd, b'\x1b[<64;30;12M')
        try:
            samples.append(read_until(fd, screen, lambda view: view.splitlines()[1:-7] != before, 5))
        except TimeoutError:
            # The oldest row is reached: no further redraw is expected.
            break
        settle_frame(fd, screen)
    return samples


def main():
    columns, rows = 100, 32
    workspace = os.environ['LONG_SESSION_WORKSPACE']
    arguments = ['node', sys.argv[1], 'attach', os.environ['TSDI_WEB_URL'],
                 '--session', 'long-session-bench', '--workspace', workspace]
    env = dict(os.environ, TERM='xterm-256color', LANG='C.UTF-8', LC_ALL='C.UTF-8')
    start = time.monotonic()
    pid, fd = pty.fork()
    if pid == 0:
        os.execvpe(arguments[0], arguments, env)
    try:
        resize_terminal(fd, columns, rows)
        screen = Screen(columns, rows)
        read_until(fd, screen, lambda view: 'Follow-up 120' in view and 'Ask code or files' in view, 90)
        open_ms = round((time.monotonic() - start) * 1000)
        settle_frame(fd, screen)
        initial_rss = rss_mib(pid)
        # The first up-scroll can still trigger the lazy history page load for
        # a long session. Keep it as the cold sample, then measure the same
        # scroll again once the transcript is complete.
        cold = measure_wheel_round(fd, screen)
        warm = measure_wheel_round(fd, screen)
        # Deep history: keep scrolling until the oldest page is loaded and the
        # transcript no longer redraws. This exercises repeated prepend merges.
        deep = measure_deep_scroll(fd, screen)
        print(json.dumps({
            'platform': 'tui', 'viewport': f'{columns}x{rows}', 'messages': 240, 'openMs': open_ms,
            'wheelToPtyUpdate': summarize(cold),
            'wheelToPtyUpdateWarm': summarize(warm),
            'deepHistoryScroll': summarize(deep),
            'clientRssMiB': {'afterOpen': initial_rss, 'afterScroll': rss_mib(pid)}
        }))
    finally:
        try:
            os.kill(pid, signal.SIGTERM)
        except ProcessLookupError:
            pass
        os.close(fd)
        os.waitpid(pid, 0)


if __name__ == '__main__':
    main()
