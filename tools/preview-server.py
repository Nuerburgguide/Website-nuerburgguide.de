#!/usr/bin/env python3
"""Local preview of this checkout for phones on the same Wi-Fi.

    python3 tools/preview-server.py [port]

Serves only public file types, never dotfiles (.git, .env), docs/, tests/,
tools/ or notes, and answers only private (LAN/loopback) client addresses.
Not for the internet: no TLS, no auth. Stop it with Ctrl+C.
"""
import http.server
import ipaddress
import os
import re
import sys
from urllib.parse import unquote, urlsplit

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ALLOWED = {'.html', '.css', '.js', '.mjs', '.json', '.svg', '.png', '.jpg', '.jpeg', '.webp', '.avif', '.gif', '.ico',
           '.woff', '.woff2', '.mp4', '.webm', '.glb', '.txt', '.xml', '.webmanifest'}
BLOCKED_DIRS = {'docs', 'tests', 'tools'}


def allowed(path):
    parts = [p for p in unquote(urlsplit(path).path).split('/') if p]
    if any(p.startswith('.') for p in parts) or (parts and parts[0] in BLOCKED_DIRS):
        return False
    if not parts or path.endswith('/'):
        return True  # directory: index.html is resolved below, listings are refused
    return os.path.splitext(parts[-1])[1].lower() in ALLOWED


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def send_head(self):
        if not ipaddress.ip_address(self.client_address[0]).is_private or not allowed(self.path):
            self.send_error(404)
            return None
        local = self.translate_path(self.path)
        if os.path.isdir(local) and not os.path.isfile(os.path.join(local, 'index.html')):
            self.send_error(404)  # no directory listings
            return None
        self.byte_range = None
        match = re.fullmatch(r'bytes=(\d*)-(\d*)', self.headers.get('Range', '').strip())
        if match and os.path.isfile(local) and any(match.groups()):
            return self.send_range(local, *match.groups())
        return super().send_head()

    def send_range(self, local, first, last):
        # Safari plays <video> only with byte-range support (206 Partial Content).
        size = os.path.getsize(local)
        start, end = (int(first), int(last) if last else size - 1) if first else (max(0, size - int(last)), size - 1)
        if start >= size or start > end:
            self.send_response(416)
            self.send_header('Content-Range', f'bytes */{size}')
            self.end_headers()
            return None
        end = min(end, size - 1)
        f = open(local, 'rb')
        f.seek(start)
        self.byte_range = end - start + 1
        self.send_response(206)
        self.send_header('Content-Type', self.guess_type(local))
        self.send_header('Content-Range', f'bytes {start}-{end}/{size}')
        self.send_header('Content-Length', str(self.byte_range))
        self.end_headers()
        return f

    def copyfile(self, source, outputfile):
        if self.byte_range is None:
            return super().copyfile(source, outputfile)
        remaining = self.byte_range
        while remaining > 0:
            chunk = source.read(min(65536, remaining))
            if not chunk:
                break
            outputfile.write(chunk)
            remaining -= len(chunk)

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Accept-Ranges', 'bytes')
        self.send_header('Referrer-Policy', 'strict-origin-when-cross-origin')
        self.send_header('X-Content-Type-Options', 'nosniff')
        super().end_headers()


if __name__ == '__main__':
    assert allowed('/') and allowed('/en/') and allowed('/assets/a.js') and allowed('/_preview/trackstatus.html')
    assert not allowed('/.git/config') and not allowed('/docs/x.html') and not allowed('/CLAUDE.md') and not allowed('/a/.env')
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8778
    http.server.ThreadingHTTPServer(('0.0.0.0', port), Handler).serve_forever()
