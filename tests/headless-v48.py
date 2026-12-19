"""Power Slap Sim v4.8 — al abrir se entra en Torneo (escritorio 1440x900). Uso: python3 tests/headless-v48.py [URL]"""
import asyncio, json, sys
from playwright.async_api import async_playwright
BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:8765/'
OUT = '/workspace/power-slap-sim-shots/'
ST = """()=>({view:[...document.querySelectorAll('.view.active')].map(v=>v.id),tab:[...document.querySelectorAll('.topbar .tab.active')].map(t=>t.dataset.view),
 hscroll:document.documentElement.scrollWidth-document.documentElement.clientWidth})"""
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={'width': 1440, 'height': 900}, locale='es-ES', timezone_id='Atlantic/Canary')
        page = await ctx.new_page(); errs = []
        page.on('pageerror', lambda e: errs.append(str(e)))
        page.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        await page.goto(BASE, wait_until='domcontentloaded')
        rep = {'pre_js': await page.evaluate(ST)}
        await page.evaluate("window.__psim.ready"); await page.wait_for_timeout(400)
        rep['ver'] = await page.evaluate("document.querySelector('.ver').innerText")
        rep['loaded'] = await page.evaluate(ST)
        rep['tourney_rendered'] = await page.evaluate("document.querySelector('#tourney').children.length>0")
        rep['countdown_host'] = await page.evaluate("!!document.querySelector('#cd-host')")
        await page.screenshot(path=OUT + 'v48-desktop-torneo.png')
        rep['tabs'] = {}
        for v in ['setup', 'fight', 'summary', 'career', 'hof', 'tourney']:
            await page.click(f'.topbar .tab[data-view="{v}"]'); await page.wait_for_timeout(150)
            s = await page.evaluate(ST); rep['tabs'][v] = s['view'] == ['view-' + v] and s['tab'] == [v] and s['hscroll'] == 0
        # Reiniciar combate
        await page.click('#btn-reset'); await page.click('[data-r="fight"]'); await page.wait_for_timeout(300)
        rep['after_reset_fight'] = await page.evaluate(ST)
        # Borrar todo
        await page.click('#btn-reset'); await page.click('[data-r="wipe"]'); await page.click('[data-r="wipe-confirm"]')
        await page.wait_for_timeout(2500)
        try: await page.evaluate("window.__psim.ready")
        except Exception: pass
        await page.wait_for_timeout(500)
        rep['after_wipe'] = await page.evaluate(ST)
        rep['cache'] = await page.evaluate("caches.keys()")
        rep['js_errors'] = errs
        await b.close()
    print(json.dumps(rep, ensure_ascii=False, indent=1))
asyncio.run(main())
