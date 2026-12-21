"""Local development server: serves the repository on http://localhost:8017/ without browser caching.

Usage:  uv run poe serve   (or: python tools/serve.py [port])
Browsers otherwise keep old copies of the ES modules and mix them with new HTML after an update.
It also takes the defect reports of the debug mode (#193): POST /reports appends one to
`reports/defects.json` (git-ignored), its screenshot to `reports/shots/`.
"""

import datetime
import functools
import http.server
import json
import os
import socket
import sys
import threading
from typing import Any

from reports import MAX_BODY, checked_report, next_id

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEFAULT_PORT = 8017
LOCAL_HOSTS = ('localhost', '127.0.0.1')
WRITE_LOCK = threading.Lock()
# how long a refused request may keep sending its body before the server closes (#291)
DRAIN_SECONDS = 1.0


class NoCacheHandler(http.server.SimpleHTTPRequestHandler):
    """Static files with `Cache-Control: no-store`, and the defect reports."""

    def end_headers(self) -> None:
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def do_POST(self) -> None:
        if self.path != '/reports':
            self._refuse(404)
            return
        # only the game served by this server may write: a page of another site gets no access
        origin = self.headers.get('Origin', '')
        host = origin.split('://')[-1].split(':')[0]
        if origin and host not in LOCAL_HOSTS:
            self._refuse(403)
            return
        length = int(self.headers.get('Content-Length') or 0)
        if length <= 0 or length > MAX_BODY:
            self._refuse(413)
            return
        try:
            report, shot = checked_report(json.loads(self.rfile.read(length)))
        except ValueError as error:
            # the message names the faulty field only; no internals
            self.send_error(400, str(error))
            return
        self._reply(201, {'id': store_report(os.path.join(self.directory, 'reports'), report, shot)})

    def _refuse(self, status: int) -> None:
        """Refuse a request whose body was not read, so that the client still gets the status."""
        self.send_error(status)
        # closing a socket with unread bytes resets the connection (Windows), and the client can lose the
        # response (#291): finish sending, then discard what the client still sends, bounded in size and time
        self.wfile.flush()
        self.connection.shutdown(socket.SHUT_WR)
        self.connection.settimeout(DRAIN_SECONDS)
        try:
            discarded = 0
            while discarded <= MAX_BODY and (chunk := self.connection.recv(65536)):
                discarded += len(chunk)
        except (TimeoutError, ConnectionError):
            pass  # the client is slow or already gone: the status was sent, closing is all that is left

    def _reply(self, status: int, body: dict[str, Any]) -> None:
        data = json.dumps(body).encode()
        self.send_response(status)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)


def store_report(folder: str, report: dict[str, Any], shot: bytes | None) -> int:
    """Append a report to `folder`/defects.json (and its screenshot to `folder`/shots); returns its id."""
    path = os.path.join(folder, 'defects.json')
    with WRITE_LOCK:
        os.makedirs(os.path.join(folder, 'shots'), exist_ok=True)
        reports: list[dict[str, Any]] = []
        if os.path.exists(path):
            with open(path, encoding='utf-8') as file:
                reports = json.load(file)
        report_id = next_id(reports)
        stored = {'id': report_id, 'date': datetime.datetime.now(datetime.UTC).isoformat(timespec='seconds')}
        stored |= report
        if shot is not None:
            stored['shot'] = f'shots/{report_id}.jpg'
            with open(os.path.join(folder, 'shots', f'{report_id}.jpg'), 'wb') as file:
                file.write(shot)
        reports.append(stored)
        with open(path, 'w', encoding='utf-8', newline='\n') as file:
            json.dump(reports, file, ensure_ascii=False, indent=1)
            file.write('\n')
    return report_id


def main() -> None:
    port = int(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_PORT
    handler = functools.partial(NoCacheHandler, directory=ROOT)
    with http.server.ThreadingHTTPServer(('127.0.0.1', port), handler) as server:
        print(f'http://localhost:{port}/  (Ctrl+C to stop)')
        server.serve_forever()


if __name__ == '__main__':
    main()
