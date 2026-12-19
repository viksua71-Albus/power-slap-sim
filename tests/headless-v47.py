"""Power Slap Sim v4.7 — banner a todo el ancho (solo escritorio 1440x900). Uso: python3 tests/headless-v47.py [URL]"""
import asyncio, json, sys
from playwright.async_api import async_playwright
BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:8765/index.html'
OUT = '/workspace/power-slap-sim-shots/'
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        page = await (await b.new_context(viewport={'width': 1440, 'height': 900}, locale='es-ES')).new_page(); errs = []
        page.on('pageerror', lambda e: errs.append(str(e)))
        page.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        await page.goto(BASE); await page.evaluate("window.__psim.ready")
        await page.wait_for_function("document.querySelector('.hero-banner img').complete && document.querySelector('.hero-banner img').naturalWidth>0")
        await page.wait_for_timeout(300)
        rep = await page.evaluate("""()=>{const s=document.querySelector('.hero-banner'),i=s.querySelector('img'),r=s.getBoundingClientRect(),ri=i.getBoundingClientRect(),tb=document.querySelector('.topbar').getBoundingClientRect();
          return {ver:document.querySelector('.ver').innerText,left:r.left,width:r.width,innerWidth:window.innerWidth,clientWidth:document.documentElement.clientWidth,imgLeft:ri.left,imgWidth:ri.width,imgHeight:Math.round(ri.height),heroHeight:r.height,aspectOk:Math.abs(ri.width/ri.height-1792/1008)<0.02,bgImg:getComputedStyle(s,"::before").backgroundImage.slice(-30),
            fit:getComputedStyle(i).objectFit,pos:getComputedStyle(i).objectPosition,visibleBelow:window.innerHeight-r.bottom,naturalWidth:i.naturalWidth,naturalHeight:i.naturalHeight,bannerTop:r.top,topbarBottom:tb.bottom,
            hscroll:document.documentElement.scrollWidth-document.documentElement.clientWidth}}""")
        rep['cache'] = await page.evaluate("caches.keys()")
        await page.screenshot(path=OUT + 'v47-desktop-banner.png')
        await page.screenshot(path=OUT + 'v47-desktop-banner-full.png', full_page=True)
        rep['js_errors'] = errs
        await b.close()
    print(json.dumps(rep, ensure_ascii=False, indent=1))
asyncio.run(main())
