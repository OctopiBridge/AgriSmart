#!/usr/bin/env python3
"""Static server for the AgriSmart frontend.

Serves the frontend/ folder and maps clean URLs such as /dashboard or /login
to dashboard.html and login.html.
"""

import os
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

FRONTEND_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'frontend')


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=FRONTEND_DIR, **kwargs)

    def do_GET(self):
        path = self.path.split('?', 1)[0].split('#', 1)[0]
        if path == '/':
            self.path = '/login.html'
        elif '.' not in path.rsplit('/', 1)[-1]:
            candidate = os.path.join(FRONTEND_DIR, path.lstrip('/') + '.html')
            if os.path.isfile(candidate):
                self.path = path.rstrip('/') + '.html'
        super().do_GET()


if __name__ == '__main__':
    port = int(os.environ.get('FRONTEND_PORT', '3000'))
    server = ThreadingHTTPServer(('0.0.0.0', port), Handler)
    print(f'AgriSmart Frontend running at http://localhost:{port}/login.html')
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        server.server_close()
        sys.exit(0)
