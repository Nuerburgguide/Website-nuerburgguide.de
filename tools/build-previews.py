#!/usr/bin/env python3
"""Regenerate _preview/: local copies of the track status pages with TEST DATA.

    python3 tools/build-previews.py

_preview/ starts with "_" and is excluded in _config.yml, so GitHub Pages never
publishes it. The copies load tools/preview-fixture.js (inlined) before the page
scripts; production pages are not touched.
"""
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LANGS = {'de': '', 'en': 'en/', 'es': 'es/'}
name = lambda lang: 'trackstatus.html' if lang == 'de' else f'trackstatus-{lang}.html'
fixture = open(os.path.join(ROOT, 'tools', 'preview-fixture.js'), encoding='utf-8').read()
os.makedirs(os.path.join(ROOT, '_preview'), exist_ok=True)
for lang, prefix in LANGS.items():
    html = open(os.path.join(ROOT, prefix, 'trackstatus', 'index.html'), encoding='utf-8').read()
    html = re.sub(r'<link rel="(?:canonical|alternate)"[^>]*>\n?', '', html)
    assert '<script defer src="/assets/trackstatus/config.js' in html
    html = html.replace('<script defer src="/assets/trackstatus/config.js', f'<script>\n{fixture}</script>\n<script defer src="/assets/trackstatus/config.js', 1)
    html = html.replace('<title>', '<title>TESTDATEN · ', 1)
    for other, other_prefix in LANGS.items():
        html = html.replace(f'href="/{other_prefix}trackstatus/"', f'href="/_preview/{name(other)}"')
    with open(os.path.join(ROOT, '_preview', name(lang)), 'w', encoding='utf-8') as f:
        f.write(html)
print('3 preview pages written to _preview/')
