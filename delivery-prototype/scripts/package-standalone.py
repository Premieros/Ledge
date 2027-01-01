#!/usr/bin/env python3
"""Package the reviewed static build as a network-disabled standalone HTML file."""
from pathlib import Path
import re
import base64
import json
import hashlib

root = Path(__file__).resolve().parents[1]
out = root / 'dist'
js_files = list((out/'assets').glob('index-*.js'))
css_files = list((out/'assets').glob('index-*.css'))
if len(js_files) != 1 or len(css_files) != 1:
    raise SystemExit('Build the prototype before packaging, expecting one JS and CSS bundle.')
js = js_files[0].read_text()
css = css_files[0].read_text()
assets = {p.name: 'data:image/webp;base64,' + base64.b64encode(p.read_bytes()).decode()
          for p in sorted((out/'assets').glob('*.webp'))}
if set(assets) != {'burrata.webp','garden.webp','mushroom.webp','salami.webp'}:
    raise SystemExit('Unexpected asset inventory; review before packaging.')
js,n = re.subn(r'\b([A-Za-z_$][\w$]*)=>"\./assets/"\+\1',
               lambda m:m.group(1)+'=>('+json.dumps(assets,separators=(',',':'))+')['+m.group(1)+']', js)
if n != 1 or re.search(r'</script',js,re.I):
    raise SystemExit('Unexpected compiled asset resolution; review before packaging.')
licenses='\n\n'.join(f'[{name}]\n'+(root/f'node_modules/{name}/LICENSE').read_text()
                     for name in ['react','react-dom','scheduler','lucide-react'])
font_license=(root/'src/styles.css').read_text().split('/* Cairo font license\n',1)[1].split('\n*/',1)[0]
html='<!doctype html>\n<html lang="ar" dir="rtl"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><meta name="theme-color" content="#f7f7f2"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; font-src data:; style-src \'unsafe-inline\'; script-src \'unsafe-inline\'; connect-src \'none\'; base-uri \'none\'; form-action \'none\';"><title>Doughline · تجربة الطلب المستقلة</title><style>'+css+'</style></head><body><div id="root"></div><script type="module">'+js+'</script><!-- Third-party notices:\n'+(licenses+'\n\n[Cairo]\n'+font_license).replace('--','- -')+'\n--></body></html>'
p=out/'Doughline_Delivery_AR_EN.html'
p.write_text(html)
print(f'{p.name}: {p.stat().st_size} bytes; SHA-256 {hashlib.sha256(p.read_bytes()).hexdigest()}')
