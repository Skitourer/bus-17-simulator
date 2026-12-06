"""Defect reports made in the game in debug mode (#193): checking what the browser sends, and the file.

A report holds the place and the view of a defect seen while playing, so that it can be found again with
`hd2d.html?debug&eye=...`. The local server (`tools/serve.py`) appends them to `reports/defects.json`
(git-ignored) and their screenshots to `reports/shots/`. Pure functions, no file or network access.
"""

import base64
import binascii
import math
from typing import Any, cast

KINDS = ('hole', 'bridge', 'tracks', 'building', 'platform', 'road', 'other')
MAX_TEXT = 1000  # characters of the description
MAX_SHOT = 400_000  # bytes of the JPEG screenshot (a 640 px wide view is about 60 kB)
MAX_BODY = 700_000  # bytes of a request: the screenshot in base64 and the fields
JPEG_PREFIX = 'data:image/jpeg;base64,'
WORLD_REACH = 100_000.0  # m: the world fits within this distance of its origin
EYE_FIELDS = 5  # x, y, height, heading, pitch


def _number(value: Any, name: str, reach: float = WORLD_REACH) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValueError(f'{name} is not a number')
    number = float(value)
    if not math.isfinite(number) or abs(number) > reach:
        raise ValueError(f'{name} is out of range')
    return number


def _text(value: Any, name: str, limit: int) -> str:
    if not isinstance(value, str) or len(value) > limit:
        raise ValueError(f'{name} is not a text of at most {limit} characters')
    return value


def checked_report(payload: Any) -> tuple[dict[str, Any], bytes | None]:
    """The report to store and its JPEG screenshot, from the JSON sent by the game; ValueError when a field
    is missing, of the wrong type or out of range."""
    if not isinstance(payload, dict):
        raise ValueError('the report is not an object')
    payload = cast(dict[str, Any], payload)
    kind = payload.get('kind')
    if kind not in KINDS:
        raise ValueError(f'kind must be one of {", ".join(KINDS)}')
    eye = payload.get('eye')
    if not isinstance(eye, list) or len(cast(list[Any], eye)) != EYE_FIELDS:
        raise ValueError('eye must hold x, y, height, heading and pitch')
    eye = cast(list[Any], eye)
    report: dict[str, Any] = {
        'kind': kind,
        'text': _text(payload.get('text', ''), 'text', MAX_TEXT),
        'x': round(_number(payload.get('x'), 'x'), 1),
        'y': round(_number(payload.get('y'), 'y'), 1),
        'z': round(_number(payload.get('z'), 'z'), 1),
        'eye': [round(_number(v, 'eye'), 1) for v in eye],
        'line': _text(payload.get('line', ''), 'line', 20),
        'route': int(_number(payload.get('route', 0), 'route', 1000)),
        'vehicle': _text(payload.get('vehicle', ''), 'vehicle', 20),
    }
    shot = payload.get('shot')
    if shot is None:
        return report, None
    if not isinstance(shot, str) or not shot.startswith(JPEG_PREFIX):
        raise ValueError('shot must be a JPEG data URL')
    try:
        data = base64.b64decode(shot[len(JPEG_PREFIX) :], validate=True)
    except binascii.Error as error:
        raise ValueError('shot is not valid base64') from error
    if len(data) > MAX_SHOT:
        raise ValueError('shot is too large')
    return report, data


def next_id(reports: list[dict[str, Any]]) -> int:
    """Number of a new report: one more than the highest so far."""
    return max((int(r.get('id', 0)) for r in reports), default=0) + 1
