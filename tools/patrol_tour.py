"""Patrol tour (#224): drive every line in both directions on autopilot and gather what the sensors found.

Usage:  uv run --with playwright python tools/patrol_tour.py [--line 17 --line A] [--fast 4]
It serves the repository itself (port 8018 by default), opens the game in a real browser (Microsoft
Edge by default, headed so that the GPU draws it) with `?auto&patrol`, and drives each run until its
terminus. The sensors send their defect reports to `reports/defects.json` (#193). Every 200 m it saves a
screenshot. At the end it writes `summary.json` and `summary.md` in `reports/patrol/<date>/`.
Do not run it during a data rebuild: both need the whole CPU.
"""

import argparse
import datetime
import functools
import http.server
import importlib
import json
import os
import threading
import time
from dataclasses import asdict
from typing import Any
from urllib.parse import urlencode

from patrol_report import Run, markdown, patrol_reports, summary, tour_runs
from serve import ROOT, NoCacheHandler

LINES_DIR = os.path.join(ROOT, 'data', 'grenoble', 'lines')
REPORTS_DIR = os.path.join(ROOT, 'reports')


def arguments() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description='Drive every line on autopilot and gather the sensor reports.'
    )
    parser.add_argument('--line', action='append', help='line to patrol (repeat it); every line by default')
    parser.add_argument('--port', type=int, default=8018, help='port of the server it starts')
    parser.add_argument('--channel', default='msedge', help='browser: msedge, chrome, or "" for Chromium')
    parser.add_argument('--headless', action='store_true', help='no window (software drawing, much slower)')
    parser.add_argument('--fast', type=int, default=4, help='simulation steps per clock step (1 to 16)')
    parser.add_argument('--dep', default='10:00', help='departure time of every run')
    parser.add_argument('--every', type=float, default=200, help='metres between two screenshots')
    parser.add_argument('--minutes', type=float, default=30, help='longest time of one run (real minutes)')
    return parser.parse_args()


def load_lines(wanted: list[str] | None) -> list[dict[str, Any]]:
    """The line files of the index, or only the wanted ones."""
    with open(os.path.join(LINES_DIR, 'index.json'), encoding='utf-8') as file:
        ids = [str(line['id']) for line in json.load(file)['lines']]
    lines: list[dict[str, Any]] = []
    for line_id in wanted or ids:
        path = os.path.join(LINES_DIR, f'{line_id}.json')
        if not os.path.exists(path):
            raise SystemExit(f'no line {line_id} in {LINES_DIR}')
        with open(path, encoding='utf-8') as file:
            lines.append(json.load(file))
    return lines


def stored_reports() -> list[dict[str, Any]]:
    path = os.path.join(REPORTS_DIR, 'defects.json')
    if not os.path.exists(path):
        return []
    with open(path, encoding='utf-8') as file:
        return json.load(file)


class QuietHandler(NoCacheHandler):
    """The handler of `serve.py` without its line per request, which would bury the progress of the tour."""

    def log_message(self, format: str, *args: Any) -> None:
        return


def start_server(port: int) -> http.server.ThreadingHTTPServer:
    """The development server of `serve.py`, in a thread: it serves the game and takes the reports."""
    handler = functools.partial(QuietHandler, directory=ROOT)
    server = http.server.ThreadingHTTPServer(('127.0.0.1', port), handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server


def drive(page: Any, url: str, run: Run, folder: str, options: argparse.Namespace) -> dict[str, Any]:
    """One run, from its first stop to its terminus or the time limit: where it got, its reports."""
    page.goto(url, wait_until='domcontentloaded', timeout=120_000)
    page.wait_for_function("document.getElementById('loading').hidden === true", timeout=600_000)
    shots = os.path.join(folder, f'{run.line}-{run.route}')
    os.makedirs(shots, exist_ok=True)
    state: dict[str, Any] = {'progress': 0, 'length': 0, 'reports': 0, 'done': False}
    next_shot = 0.0
    end = time.monotonic() + options.minutes * 60
    while time.monotonic() < end:
        state = json.loads(page.evaluate('document.body.dataset.patrol || "{}"') or '{}') or state
        if state.get('progress', 0) >= next_shot:
            page.screenshot(path=os.path.join(shots, f'{int(next_shot):06d}.jpg'), type='jpeg', quality=70)
            next_shot += options.every
        if state.get('done'):
            break
        time.sleep(1)
    print(
        f'{run.line} route {run.route}: {state.get("progress")} / {state.get("length")} m, '
        f'{state.get("reports")} reports{"" if state.get("done") else ", stopped by the time limit"}'
    )
    return {**asdict(run), **{key: state.get(key, 0) for key in ('progress', 'length', 'reports', 'done')}}


def main() -> None:
    options = arguments()
    try:
        sync_api: Any = importlib.import_module('playwright.sync_api')
    except ModuleNotFoundError:
        raise SystemExit(
            'Playwright is missing: uv run --with playwright python tools/patrol_tour.py'
        ) from None
    runs = tour_runs(load_lines(options.line))
    stamp = datetime.datetime.now().strftime('%Y%m%d-%H%M%S')
    folder = os.path.join(REPORTS_DIR, 'patrol', stamp)
    os.makedirs(folder, exist_ok=True)
    before = max((int(r.get('id', 0)) for r in stored_reports()), default=0)
    base = f'http://localhost:{options.port}/'
    server = start_server(options.port)
    results: list[dict[str, Any]] = []
    try:
        with sync_api.sync_playwright() as playwright:
            # Muted: the tour runs in the background and must not play the game sound on the speakers.
            browser = playwright.chromium.launch(
                channel=options.channel or None, headless=options.headless, args=['--mute-audio']
            )
            for run in runs:
                query = urlencode(
                    {'line': run.line, 'route': run.route, 'dep': options.dep, 'bus': run.vehicle}
                )
                page = browser.new_page(viewport={'width': 1280, 'height': 800})
                try:
                    results.append(
                        drive(
                            page,
                            f'{base}hd2d.html?{query}&auto&patrol&fast={options.fast}',
                            run,
                            folder,
                            options,
                        )
                    )
                except sync_api.Error as error:
                    print(f'{run.line} route {run.route}: failed, {error}')
                    results.append({**asdict(run), 'progress': 0, 'length': 0, 'reports': 0, 'done': False})
                page.close()
            browser.close()
    finally:
        server.shutdown()
    found = patrol_reports(stored_reports(), before)
    with open(os.path.join(folder, 'summary.json'), 'w', encoding='utf-8') as file:
        json.dump({'runs': results, **summary(found)}, file, ensure_ascii=False, indent=1)
    with open(os.path.join(folder, 'summary.md'), 'w', encoding='utf-8') as file:
        file.write(markdown(found, results, 'http://localhost:8017/'))
    print(json.dumps(summary(found), ensure_ascii=False))
    print(f'report: {os.path.relpath(os.path.join(folder, "summary.md"), ROOT)}')


if __name__ == '__main__':
    main()
