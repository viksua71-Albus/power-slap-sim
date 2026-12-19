"""Power Slap Sim v3.4/3.5 — texto libre, nombres largos (solo escritorio 1440x900). Uso: python3 tests/headless-v34.py [URL]"""
import asyncio, json, sys
from playwright.async_api import async_playwright
BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:8765/index.html'
OUT = '/workspace/power-slap-sim-shots/'
IDB = """new Promise(r=>{const q=indexedDB.open('power-slap-sim');q.onsuccess=()=>{const db=q.result;const t=db.transaction(['profiles']);const g=t.objectStore('profiles').getAll();t.oncomplete=()=>r(g.result)}})"""
FREE = 'Alejandro Martínez de la Concepción, 5 P · 1,81 m · 84 kg\nAlejandro Martínez de la Concepción Segundo · 5 P · 1,81 m · 84 kg\nJugador Con Un Nombre De Más De Cuarenta Caracteres · 25 años · 1,92 m · 98,5 kg'
SHOT = '1. Ismael Pons Ferrer · 39 años · 25,5 P · 1,81 m · 84 kg\n4. Adrián Cortés Fuentes · 58 años · 24,9 M · 1,76 m · 82 kg\n6. Fernando Núñez Pastor · 49 años · 24,5 M · 1,79 m · 81 kg\n11. Samuel Sánchez Gutiérrez · 53 años · 24,0 M · 1,77 m · 83 kg\n13. Raúl Serra Márquez · 51 años · 23,9 M · 1,73 m · 78 kg'
OLD = 'Carlos; 180; 85\nLuis, 1.90, 102\nPedro\t175\t80\t31\nAna; F; 170; 65\nJuan;Hombre;182;90;30'
PREV = """()=>({sum:document.querySelector('#bulk-sum').innerText.replace(/\\n/g,' '), errs:[...document.querySelectorAll('#bulk-errs li')].map(l=>l.innerText),
  rows:[...document.querySelectorAll('#bulk-prev tbody tr')].map(r=>[...r.cells].slice(1,9).map(c=>c.innerText).join(' | '))})"""
async def main():
    rep = {}
    async with async_playwright() as p:
        b = await p.chromium.launch()
        page = await (await b.new_context(viewport={'width': 1440, 'height': 900}, locale='es-ES')).new_page(); errs = []
        page.on('pageerror', lambda e: errs.append(str(e)))
        page.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        await page.goto(BASE)
        await page.evaluate("""()=>new Promise(r=>{localStorage.clear();const q=indexedDB.deleteDatabase('power-slap-sim');q.onsuccess=q.onerror=q.onblocked=()=>r()})""")
        await page.reload(); await page.evaluate("window.__psim.ready"); await page.wait_for_timeout(300)
        rep['ver'] = await page.locator('.ver').inner_text()
        await page.click('#btn-bulk'); await page.wait_for_selector('#bulk-dlg[open]')
        await page.fill('#bulk-text', OLD); await page.wait_for_timeout(400)
        rep['old'] = await page.evaluate(PREV)
        await page.fill('#bulk-text', SHOT); await page.wait_for_timeout(400)
        rep['shot'] = await page.evaluate(PREV)
        await page.screenshot(path=OUT + 'v35-desktop-1-screenshot-lines.png')
        await page.fill('#bulk-text', FREE); await page.wait_for_timeout(400)
        rep['free'] = await page.evaluate(PREV)
        await page.screenshot(path=OUT + 'v34-desktop-1-freeform.png')
        await page.fill('#bulk-text', FREE + '\n' + OLD); await page.wait_for_timeout(400)
        rep['all_sum'] = (await page.evaluate(PREV))['sum']
        await page.click('#bulk-save'); await page.wait_for_timeout(600)
        await page.reload(); await page.evaluate("window.__psim.ready"); await page.wait_for_timeout(300)
        rep['idb_after_reload'] = sorted([(x.get('data', x)['name'], x.get('data', x)['height'], x.get('data', x)['weight']) for x in await page.evaluate(IDB)])
        await page.screenshot(path=OUT + 'v34-desktop-2-library-long-names.png')
        opts = page.locator('.fcard').nth(0).locator('[data-act=load]')
        vals = await opts.evaluate("s=>[...s.options].filter(o=>/Alejandro|Cuarenta/.test(o.text)).map(o=>o.value)")
        await opts.select_option(vals[0]); await page.locator('.fcard').nth(1).locator('[data-act=load]').select_option(vals[-1])
        await page.click('#btn-start'); await page.wait_for_timeout(1500)
        await page.screenshot(path=OUT + 'v34-desktop-3-fight-long-names.png')
        await page.click('#btn-skip'); await page.wait_for_selector('#btn-summary:not(.hidden)', timeout=60000)
        rep['fight'] = (await page.inner_text('#banner')).split('\n')[0]
        rep['hscroll'] = await page.evaluate("document.documentElement.scrollWidth-document.documentElement.clientWidth")
        rep['cache'] = await page.evaluate("caches.keys()")
        rep['js_errors'] = errs
        await b.close()
    print(json.dumps(rep, ensure_ascii=False, indent=1))
asyncio.run(main())
