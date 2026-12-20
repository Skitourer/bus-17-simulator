"""Patrol tour (#224): which runs to drive, and the gathered report of what the sensors found.

Pure logic: `patrol_tour.py` drives the game and reads the files.
"""

from collections import Counter
from dataclasses import dataclass
from typing import Any
from urllib.parse import urlencode

PATROL_PREFIX = 'patrol: '


@dataclass(frozen=True)
class Run:
    """One drive of the tour: a line, one of its routes, and the vehicle the game gives it."""

    line: str
    route: int
    vehicle: str


def tour_runs(lines: list[dict[str, Any]]) -> list[Run]:
    """For each line, the route of each direction with the most trips: every line in both directions."""
    runs: list[Run] = []
    for line in lines:
        vehicle = 'tram' if line.get('mode') == 'tram' else 'std'
        best: dict[Any, tuple[int, int]] = {}
        for index, route in enumerate(line.get('routes', [])):
            trips = int(route.get('trips', 0))
            direction = route.get('direction', index)
            if direction not in best or trips > best[direction][1]:
                best[direction] = (index, trips)
        runs.extend(Run(str(line['id']), index, vehicle) for index, _ in sorted(best.values()))
    return runs


def patrol_reports(reports: list[dict[str, Any]], after_id: int) -> list[dict[str, Any]]:
    """The reports a patrol sent after report `after_id`: the manual ones are left out."""
    return [
        r
        for r in reports
        if int(r.get('id', 0)) > after_id and str(r.get('text', '')).startswith(PATROL_PREFIX)
    ]


def sensor_of(report: dict[str, Any]) -> str:
    """The sensor that sent a patrol report, from its text `patrol: <sensor> <value> (limit <limit>)`."""
    words = str(report.get('text', ''))[len(PATROL_PREFIX) :].split()
    return words[0] if words else '?'


def summary(reports: list[dict[str, Any]]) -> dict[str, Any]:
    """Number of patrol reports in all, per sensor and per line."""
    return {
        'reports': len(reports),
        'sensors': dict(sorted(Counter(sensor_of(r) for r in reports).items())),
        'lines': dict(sorted(Counter(str(r.get('line', '')) for r in reports).items())),
    }


def revisit_url(report: dict[str, Any]) -> str:
    """Address of the game that reopens a report: its line and route, debug mode, its view."""
    eye = ','.join(f'{v:g}' for v in report.get('eye', []))
    query = urlencode(
        {'line': report.get('line', ''), 'route': report.get('route', 0), 'bus': report.get('vehicle', 'std')}
    )
    return f'hd2d.html?{query}&debug&eye={eye}'


def markdown(reports: list[dict[str, Any]], runs: list[dict[str, Any]], base_url: str) -> str:
    """The gathered report, for the visual review: the runs, the counts, then each report by sensor.

    `base_url` is the address of the local server, so that each view link reopens the game there.
    """
    counts = summary(reports)
    lines = ['# Patrol report', '', f'{counts["reports"]} reports from {len(runs)} runs.', '']
    lines += ['| Line | Route | Vehicle | Driven (m) | Finished | Reports |', '|---|---|---|---|---|---|']
    lines += [
        f'| {r["line"]} | {r["route"]} | {r["vehicle"]} | {r["progress"]} / {r["length"]} | '
        f'{"yes" if r["done"] else "no"} | {r["reports"]} |'
        for r in runs
    ]
    lines += ['', '| Sensor | Reports |', '|---|---|']
    lines += [f'| {sensor} | {count} |' for sensor, count in counts['sensors'].items()]
    for sensor in counts['sensors']:
        lines += ['', f'## {sensor}', '']
        for r in (r for r in reports if sensor_of(r) == sensor):
            shot = f' · [screenshot](../../{r["shot"]})' if r.get('shot') else ''
            place = f'line {r.get("line")} route {r.get("route")} at ({r.get("x")}, {r.get("y")})'
            lines.append(
                f'- #{r.get("id")} {place}: {r.get("text")} · [view]({base_url}{revisit_url(r)}){shot}'
            )
    return '\n'.join(lines) + '\n'
