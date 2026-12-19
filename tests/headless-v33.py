"""Power Slap Sim v3.3 — carga masiva sin Sexo obligatorio (solo escritorio 1440x900). Uso: python3 tests/headless-v33.py [URL]"""
import asyncio, json, sys
from playwright.async_api import async_playwright
BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:8765/index.html'
OUT = '/workspace/power-slap-sim-shots/'
IDB = """new Promise(r=>{const q=indexedDB.open('power-slap-sim');q.onsuccess=()=>{const db=q.result;const t=db.transaction(['profiles']);const g=t.objectStore('profiles').getAll();t.oncomplete=()=>r(g.result)}})"""
THREE = 'Carlos; 180; 85\nLuis, 1.90, 102\nPedro\t175\t80\t31'
MIXED = THREE + '\nAna; F; 170; 65\nJuan;Hombre;182;90;30\nMarta\tMujer\t1,62\t55'
PREV = """()=>({sum:document.querySelector('#bulk-sum').innerText, errs:document.querySelectorAll('#bulk-errs li').length,
  rows:[...document.querySelectorAll('#bulk-prev tbody tr')].map(r=>[...r.cells].slice(1,8).map(c=>c.innerText).join(' | '))})"""
async def main():
    rep = {}
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={'width': 1440, 'height': 900}, locale='es-ES', accept_downloads=True)
        page = await ctx.new_page(); errs = []
        page.on('pageerror', lambda e: errs.append(str(e)))
        page.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        await page.goto(BASE)
        await page.evaluate("""()=>new Promise(r=>{localStorage.clear();const q=indexedDB.deleteDatabase('power-slap-sim');q.onsuccess=q.onerror=q.onblocked=()=>r()})""")
        await page.reload(); await page.evaluate("window.__psim.ready"); await page.wait_for_timeout(300)
        rep['ver'] = await page.locator('.ver').inner_text()
        await page.click('#btn-bulk'); await page.wait_for_selector('#bulk-dlg[open]')
        rep['defsex_checked'] = await page.evaluate("document.querySelector('#bulk-dlg input[name=bulk-sex]:checked').value")
        rep['guide'] = (await page.locator('.bulk-guide p').first.inner_text())
        await page.fill('#bulk-text', THREE); await page.wait_for_timeout(400)
        rep['three'] = await page.evaluate(PREV)
        await page.screenshot(path=OUT + 'v33-desktop-1-three-cols.png')
        await page.fill('#bulk-text', MIXED); await page.wait_for_timeout(400)
        rep['mixed_M'] = await page.evaluate(PREV)
        await page.screenshot(path=OUT + 'v33-desktop-2-mixed.png')
        await page.check('#bulk-dlg input[name=bulk-sex][value=F]'); await page.wait_for_timeout(300)
        rep['mixed_F'] = await page.evaluate(PREV)
        await page.screenshot(path=OUT + 'v33-desktop-3-default-female.png')
        async with page.expect_download() as dl:
            await page.click('#bulk-dlg [data-b=tpl]')
        d = await dl.value; path = await d.path(); raw = open(path, 'rb').read()
        rep['tpl'] = {'name': d.suggested_filename, 'bom': raw[:3] == b'\xef\xbb\xbf', 'lines': raw.decode('utf-8-sig').splitlines()}
        await page.check('#bulk-dlg input[name=bulk-sex][value=M]')
        await page.fill('#bulk-text', THREE); await page.wait_for_timeout(400)
        await page.click('#bulk-save'); await page.wait_for_timeout(600)
        rep['idb'] = [(x.get('data', x).get('name'), x.get('data', x).get('sex'), x.get('data', x).get('neck')) for x in await page.evaluate(IDB)]
        await page.reload(); await page.evaluate("window.__psim.ready"); await page.wait_for_timeout(300)
        rep['idb_after_reload'] = len(await page.evaluate(IDB))
        rep['cache'] = await page.evaluate("caches.keys()")
        rep['js_errors'] = errs
        await b.close()
    print(json.dumps(rep, ensure_ascii=False, indent=1))
asyncio.run(main())
