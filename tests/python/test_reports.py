"""Tests of the defect reports (#193): the checks of reports.py and the POST /reports of serve.py."""

import base64
import functools
import http.client
import http.server
import json
import threading
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from reports import JPEG_PREFIX, MAX_BODY, MAX_SHOT, checked_report, next_id
from serve import NoCacheHandler

SHOT = JPEG_PREFIX + base64.b64encode(b'\xff\xd8 fictitious jpeg').decode()


def payload(**more: Any) -> dict[str, Any]:
    """A report as the game sends it, at a fictitious place."""
    return {
        'kind': 'hole',
        'text': 'trou entre deux tuiles',
        'x': 120.04,
        'y': -35.0,
        'z': 210.0,
        'eye': [100.0, -50.0, 30.0, 45.0, 20.0],
        'line': 'A',
        'route': 0,
        'vehicle': 'tram',
        **more,
    }


def test_a_report_keeps_its_fields_rounded_and_its_screenshot_apart() -> None:
    report, shot = checked_report(payload(shot=SHOT))
    assert report['x'] == 120.0
    assert report['kind'] == 'hole' and report['vehicle'] == 'tram'
    assert 'shot' not in report
    assert shot == b'\xff\xd8 fictitious jpeg'
    assert checked_report(payload())[1] is None


@pytest.mark.parametrize(
    'bad',
    [
        {'kind': 'ufo'},
        {'x': 'far'},
        {'x': float('nan')},
        {'y': 1e9},
        {'x': True},
        {'eye': [1, 2, 3]},
        {'text': 'x' * 2000},
        {'shot': 'data:image/png;base64,AAAA'},
        {'shot': JPEG_PREFIX + '***'},
        {'shot': JPEG_PREFIX + base64.b64encode(b'x' * (MAX_SHOT + 1)).decode()},
    ],
)
def test_a_faulty_report_is_refused(bad: dict[str, Any]) -> None:
    with pytest.raises(ValueError):
        checked_report(payload(**bad))
    with pytest.raises(ValueError):
        checked_report(['not', 'an', 'object'])


def test_ids_follow_the_highest() -> None:
    assert next_id([]) == 1
    assert next_id([{'id': 3}, {'id': 7}]) == 8


@pytest.fixture
def server(tmp_path: Path) -> Iterator[tuple[int, Path]]:
    """The local server on a free port, serving a temporary folder."""
    handler = functools.partial(NoCacheHandler, directory=str(tmp_path))
    httpd = http.server.ThreadingHTTPServer(('127.0.0.1', 0), handler)
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    yield httpd.server_address[1], tmp_path
    httpd.shutdown()
    httpd.server_close()


def post(port: int, path: str, body: bytes, origin: str = 'http://localhost:8017', length: int = 0) -> int:
    """Status of a POST; `length` announces a larger body than the one sent (refused before reading)."""
    connection = http.client.HTTPConnection('127.0.0.1', port, timeout=5)
    connection.putrequest('POST', path)
    connection.putheader('Content-Type', 'application/json')
    connection.putheader('Origin', origin)
    connection.putheader('Content-Length', str(length or len(body)))
    connection.endheaders(body)
    status = connection.getresponse().status
    connection.close()
    return status


def test_the_server_appends_the_reports_and_their_screenshots(server: tuple[int, Path]) -> None:
    port, root = server
    assert post(port, '/reports', json.dumps(payload(shot=SHOT)).encode()) == 201
    assert post(port, '/reports', json.dumps(payload(kind='bridge')).encode()) == 201
    stored = json.loads((root / 'reports' / 'defects.json').read_text(encoding='utf-8'))
    assert [(r['id'], r['kind']) for r in stored] == [(1, 'hole'), (2, 'bridge')]
    assert stored[0]['shot'] == 'shots/1.jpg' and 'shot' not in stored[1]
    assert (root / 'reports' / 'shots' / '1.jpg').read_bytes() == b'\xff\xd8 fictitious jpeg'


def test_the_server_refuses_other_sites_bad_and_large_requests(server: tuple[int, Path]) -> None:
    port, root = server
    good = json.dumps(payload()).encode()
    assert post(port, '/reports', good, origin='https://example.org') == 403
    assert post(port, '/reports', b'{"kind": "ufo"}') == 400
    assert post(port, '/reports', b'{}', length=MAX_BODY + 1) == 413
    assert post(port, '/elsewhere', good) == 404
    assert not (root / 'reports').exists()


def test_a_refusal_reaches_the_client_even_with_its_body_unread(server: tuple[int, Path]) -> None:
    # #291: closing with unread bytes resets the connection on Windows, and the client could lose the status;
    # repeated so that the race shows within one run
    port, _ = server
    good = json.dumps(payload()).encode()
    for _ in range(30):
        assert post(port, '/reports', good, origin='https://example.org') == 403
        assert post(port, '/elsewhere', good) == 404
        assert post(port, '/reports', b'{}', length=MAX_BODY + 1) == 413
