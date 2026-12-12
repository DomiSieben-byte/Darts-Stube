import base64, urllib.parse, pathlib, random
R = pathlib.Path(__file__).parent
read = lambda p: (R / p).read_text()

def font(fam, pkg, weight):
    data = (R / f"node_modules/@fontsource/{pkg}/files/{pkg}-latin-{weight}-normal.woff2").read_bytes()
    return f"@font-face{{font-family:'{fam}';font-weight:{weight};font-display:swap;src:url(data:font/woff2;base64,{base64.b64encode(data).decode()}) format('woff2')}}"

def svg(s):
    return 'url("data:image/svg+xml,' + urllib.parse.quote(s) + '")'

# Holzdielen mit Maserung
random.seed(7)
w = ['<svg xmlns="http://www.w3.org/2000/svg" width="480" height="480">']
for i, col in enumerate(['#3b2112', '#33190d', '#40251a', '#2f1a0e']):
    x = i * 120
    w.append(f'<rect x="{x}" width="120" height="480" fill="{col}"/>')
    for _ in range(14):
        gx = x + random.randint(6, 114); a = random.randint(-9, 9); b = random.randint(-9, 9)
        w.append(f'<path d="M{gx} 0C{gx+a} 140 {gx+b} 320 {gx} 480" fill="none" stroke="{random.choice(["#1c0d06","#5a361f"])}" stroke-width="{random.choice([.6,1,1.8])}" opacity=".55"/>')
    w.append(f'<rect x="{x}" width="2" height="480" fill="#140904"/>')
wood = svg(''.join(w) + '</svg>')
frame = svg('<svg xmlns="http://www.w3.org/2000/svg" width="90" height="90"><rect width="90" height="90" fill="#8a5730"/>' +
    ''.join(f'<path d="M0 {y}Q45 {y+d} 90 {y}M{y} 0Q{y+d} 45 {y} 90" fill="none" stroke="#5c371c" stroke-width="1"/>' for y, d in [(2,2),(5,-1),(84,2),(87,-2)]) +
    '<rect x="8" y="8" width="74" height="74" fill="none" stroke="#1a0d07" stroke-width="2"/></svg>')

css = font('Alfa Slab One', 'alfa-slab-one', 400) + font('Cabin Sketch', 'cabin-sketch', 700) + font('Cabin Sketch', 'cabin-sketch', 400) \
    + ''.join(font('Alegreya Sans', 'alegreya-sans', n) for n in (400, 700, 800)) \
    + f":root{{--wood:{wood};--frame:{frame}}}" + read('src/style.css')
engine = read('src/engine.js').split("if (typeof module")[0]
js = engine + read('src/tourn.js').split("if (typeof module")[0] + read('clips.js') + read('src/voice.js') + read('src/app.js')
assert '</script' not in js
html = f'''<!DOCTYPE html>
<html lang="de"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#2a170d">
<title>Darts Stube</title>
<meta name="claude:search" content="Steeldart-Zähler im Kneipen-Look mit Holz und Kreidetafel. X01, Cricket und Trainingsspiele, Doppelmodus, Computergegner, Statistiken, Spracheingabe und englischer Caller. Ein Darts-Scorer.">
<style>{css}</style></head>
<body><div id="app"></div>
<script>{js}</script></body></html>'''
(R / 'dist').mkdir(exist_ok=True)
(R / 'dist/index.html').write_text(html)
print(len(html) // 1024, 'KB')

# Installierbare Version für GitHub Pages
import hashlib
P = R / 'pwa'; P.mkdir(exist_ok=True)
head = '<link rel="manifest" href="manifest.webmanifest"><link rel="icon" href="icon-192.png"><link rel="apple-touch-icon" href="icon-192.png">'
reg = "<script>if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js')</script>"
web = html.replace('<title>Darts Stube</title>', '<title>Darts Stube</title>' + head).replace('</body>', reg + '</body>')
(P / 'index.html').write_text(web)
(P / 'manifest.webmanifest').write_text('{"name":"Darts Stube","short_name":"Darts Stube","lang":"de","start_url":"./","scope":"./","display":"standalone","background_color":"#2a170d","theme_color":"#2a170d","icons":[{"src":"icon-192.png","sizes":"192x192","type":"image/png","purpose":"any maskable"},{"src":"icon-512.png","sizes":"512x512","type":"image/png","purpose":"any maskable"}]}')
ver = hashlib.sha1(web.encode()).hexdigest()[:8]
(P / 'sw.js').write_text("""const C='darts-stube-%s',F=['./','index.html','manifest.webmanifest','icon-192.png','icon-512.png'];
self.addEventListener('install',e=>e.waitUntil(caches.open(C).then(c=>c.addAll(F)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n.startsWith('darts-stube-')&&n!==C).map(n=>caches.delete(n)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{if(e.request.method!=='GET')return;e.respondWith(fetch(e.request).then(r=>{if(r.ok){const x=r.clone();caches.open(C).then(c=>c.put(e.request,x))}return r}).catch(()=>caches.match(e.request,{ignoreSearch:true})))});
""" % ver)
