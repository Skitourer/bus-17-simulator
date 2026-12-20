"""Tests of the patrol tour (#224): the runs to drive and the gathered report."""

from typing import Any

from patrol_report import Run, markdown, patrol_reports, revisit_url, sensor_of, summary, tour_runs


def report(report_id: int, text: str, line: str = '17', **more: Any) -> dict[str, Any]:
    """A fictitious stored report."""
    return {
        'id': report_id,
        'kind': 'other',
        'text': text,
        'x': 1.5,
        'y': -2.0,
        'z': 210.0,
        'eye': [1.0, -30.5, 20.0, 90.0, 35.0],
        'line': line,
        'route': 0,
        'vehicle': 'std',
        **more,
    }


def test_tour_runs_takes_the_busiest_route_of_each_direction() -> None:
    lines = [
        {
            'id': '17',
            'routes': [
                {'direction': 0, 'trips': 40},
                {'direction': 1, 'trips': 38},
                {'direction': 0, 'trips': 3},
            ],
        },
        {
            'id': 'A',
            'mode': 'tram',
            'routes': [
                {'direction': 1, 'trips': 2},
                {'direction': 0, 'trips': 300},
                {'direction': 1, 'trips': 290},
            ],
        },
    ]
    assert tour_runs(lines) == [
        Run('17', 0, 'std'),
        Run('17', 1, 'std'),
        Run('A', 1, 'tram'),
        Run('A', 2, 'tram'),
    ]


def test_tour_runs_counts_a_route_without_direction_as_its_own() -> None:
    assert tour_runs([{'id': 'N62', 'routes': [{}, {}]}]) == [Run('N62', 0, 'std'), Run('N62', 1, 'std')]


def test_patrol_reports_leave_out_the_manual_and_the_older_ones() -> None:
    stored = [
        report(1, 'patrol: tilt 20 (limit 15)'),
        report(2, 'hole in the road'),
        report(3, 'patrol: held 70 (limit 60)'),
    ]
    assert [r['id'] for r in patrol_reports(stored, 0)] == [1, 3]
    assert [r['id'] for r in patrol_reports(stored, 1)] == [3]


def test_summary_counts_per_sensor_and_per_line() -> None:
    found = [
        report(1, 'patrol: tilt 20 (limit 15)'),
        report(2, 'patrol: tilt 30 (limit 15)', line='A'),
        report(3, 'patrol: bump 1 (limit 0)', line='A'),
    ]
    assert summary(found) == {'reports': 3, 'sensors': {'bump': 1, 'tilt': 2}, 'lines': {'17': 1, 'A': 2}}
    assert sensor_of(report(4, 'patrol: ')) == '?'


def test_revisit_url_reopens_the_view_in_debug_mode() -> None:
    assert revisit_url(report(1, 'patrol: tilt 20 (limit 15)')) == (
        'hd2d.html?line=17&route=0&bus=std&debug&eye=1,-30.5,20,90,35'
    )


def test_markdown_lists_the_runs_the_counts_and_each_report() -> None:
    found = [
        report(7, 'patrol: tilt 20 (limit 15)', shot='shots/7.jpg'),
        report(8, 'patrol: held 70 (limit 60)'),
    ]
    runs = [
        {
            'line': '17',
            'route': 0,
            'vehicle': 'std',
            'progress': 9000,
            'length': 9100,
            'reports': 2,
            'done': True,
        }
    ]
    text = markdown(found, runs, 'http://localhost:8017/')
    assert '2 reports from 1 runs.' in text
    assert '| 17 | 0 | std | 9000 / 9100 | yes | 2 |' in text
    assert '| tilt | 1 |' in text
    assert '## held' in text
    assert '[screenshot](../../shots/7.jpg)' in text
    assert (
        '[view](http://localhost:8017/hd2d.html?line=17&route=0&bus=std&debug&eye=1,-30.5,20,90,35)' in text
    )
    assert text.count('[screenshot]') == 1
