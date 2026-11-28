#!/usr/bin/env python3
"""Cache-buster for penguin_web: rewrites index.html so every ES module (js/*.js, vendor/**/*.js) is loaded as
<file>?v=<build>, via import-map URL remapping (covers the relative imports inside the modules too).
Run after every change, before packaging."""
import hashlib, json, pathlib, re, time
root = pathlib.Path(__file__).resolve().parent.parent / 'penguin_web'
files = sorted([p for p in (root / 'js').glob('*.js')] + [p for p in (root / 'vendor').rglob('*.js')])
h = hashlib.sha1()
for p in files + [root / 'css' / 'style.css']:
    h.update(p.name.encode()); h.update(p.read_bytes())
ver = time.strftime('%Y%m%d') + '-' + h.hexdigest()[:8]
imports = {'three': f'./vendor/three.module.js?v={ver}'}
for p in files:
    rel = './' + p.relative_to(root).as_posix()
    imports[rel] = f'{rel}?v={ver}'
imap = json.dumps({'imports': imports}, indent=2).replace('\n', '\n      ')
html = (root / 'index.html').read_text(encoding='utf-8')
html = re.sub(r'<script type="importmap">.*?</script>', f'<script type="importmap">\n      {imap}\n    </script>', html, flags=re.S)
html = re.sub(r'(src|href)="\./(js/AudioEngine\.js|js/boot\.js|css/style\.css)(\?v=[^"]*)?"', lambda m: f'{m.group(1)}="./{m.group(2)}?v={ver}"', html)
if '<meta name="build"' in html:
    html = re.sub(r'<meta name="build" content="[^"]*" />', f'<meta name="build" content="{ver}" />', html)
else:
    html = html.replace('<meta charset="UTF-8" />', f'<meta charset="UTF-8" />\n    <meta name="build" content="{ver}" />', 1)
(root / 'index.html').write_text(html, encoding='utf-8')
print(ver, len(imports), 'import-map entries')
