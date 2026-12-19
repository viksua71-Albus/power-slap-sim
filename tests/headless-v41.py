"""Power Slap Sim v4.1 — Salón de la Fama permanente (solo escritorio 1440x900). Uso: python3 tests/headless-v41.py [URL]"""
import asyncio, json, sys
from playwright.async_api import async_playwright
BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:8765/index.html'
OUT = '/workspace/power-slap-sim-shots/'
EIGHT = '\n'.join(f'{n} · {a} años · {h} m · {w} kg' for n, a, h, w in [('Ismael Pons Ferrer', 39, '1,81', 84), ('Adrián Cortés Fuentes', 58, '1,76', 82), ('Fernando Núñez Pastor', 49, '1,79', 81), ('Samuel Sánchez Gutiérrez', 53, '1,77', 83), ('Raúl Serra Márquez', 51, '1,73', 78), ('Javier Ortega Ruiz', 30, '1,88', 95), ('Óscar Vidal Soler', 27, '1,84', 90), ('Diego Marín Cano', 35, '1,70', 74)])
FOUR = 'Nuevo Uno; 180; 85\nNuevo Dos; 175; 80\nNuevo Tres; 190; 100\nNuevo Cuatro; 185; 92'
ROW = """(name)=>{const tr=[...document.querySelectorAll('#hof .hof-table tbody tr')].find(r=>r.querySelector('.nm b').innerText===name);if(!tr)return null;const c=[...tr.cells].map(x=>x.innerText.replace(/\\s+/g,' ').trim());return {hist:!!tr.querySelector('.hist-badge'),rec:c[2],force:c[4],titles:c[6]}}"""
async def hof(page):
    await page.click('#tabs-top .tab[data-view=hof]'); await page.wait_for_selector('#view-hof.active'); await page.wait_for_timeout(250)
async def main():
    rep = {}
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={'width': 1440, 'height': 900}, locale='es-ES', accept_downloads=True)
        page = await ctx.new_page(); errs = []
        page.on('pageerror', lambda e: errs.append('pageerror: ' + str(e)))
        page.on('console', lambda m: errs.append('console: ' + m.text) if m.type == 'error' else None)
        await page.goto(BASE)
        await page.evaluate("""()=>new Promise(r=>{localStorage.clear();const q=indexedDB.deleteDatabase('power-slap-sim');q.onsuccess=q.onerror=q.onblocked=()=>r()})""")
        await page.reload(); await page.evaluate("window.__psim.ready"); await page.wait_for_timeout(300)
        rep['ver'] = await page.locator('.ver').inner_text()
        await page.evaluate("""async()=>{await window.PDB.saveCareer({day:3,fighters:[{id:'calba',protected:true,data:{name:'Alba',sex:'F',age:28,height:172,weight:66,bodyFat:18,hand:7,chin:7,exp:4,dom:'D',skin:2},w:2,l:0,d:0,koW:1,koL:0,fightsN:2,damage:0,conc:0,locs:0,totalDamage:6,maxForce:3900,maxG:42,streak:2,maxStreak:2,titles:0,suspendedUntil:0,history:[],created:1}]});}""")
        await page.reload(); await page.evaluate("window.__psim.ready"); await page.wait_for_timeout(300)
        # 8 luchadores -> torneo -> simular
        await page.click('#btn-bulk'); await page.wait_for_selector('#bulk-dlg[open]')
        await page.fill('#bulk-text', EIGHT); await page.wait_for_timeout(400)
        await page.click('#bulk-save'); await page.wait_for_selector('#view-tourney.active', timeout=6000); await page.wait_for_timeout(200)
        await page.click('#t-sima'); await page.wait_for_timeout(600)
        champ = await page.evaluate("window.__psim.T.entrants[window.__psim.T.champion].name"); rep['champion'] = champ
        await hof(page)
        rep['hof1_champ_row'] = await page.evaluate(ROW, champ)
        # Reemplazar con 4 nuevos (sin torneo)
        await page.evaluate("document.querySelectorAll('.tab[data-view=setup]')[0].click()")
        await page.click('#btn-bulk'); await page.wait_for_selector('#bulk-dlg[open]')
        await page.check('#bulk-dlg input[name=bulk-mode][value=replace]'); await page.fill('#bulk-text', FOUR); await page.wait_for_timeout(400)
        await page.uncheck('#bulk-auto-t'); await page.wait_for_timeout(150)
        await page.click('#bulk-save'); await page.wait_for_timeout(600)
        rep['lib_after_replace'] = await page.locator('#library .lrow').count()
        await hof(page)
        rep['hof2_champ_row'] = await page.evaluate(ROW, champ)
        rep['hof2_hist_count'] = await page.locator('#hof .hist-badge').count()
        rep['hof2_history_cards'] = await page.evaluate("[...document.querySelectorAll('#hof .hof-card .title-pill')].map(x=>x.innerText)")
        await page.click('#hof [data-hf=champs]'); await page.wait_for_timeout(200)
        rep['filter_champs'] = await page.evaluate("[...document.querySelectorAll('#hof .hof-table tbody tr .nm b')].map(x=>x.innerText)")
        await page.screenshot(path=OUT + 'v41-desktop-1-hof-historic-champions.png')
        await page.click('#hof [data-hf=lib]'); await page.wait_for_timeout(200)
        rep['filter_lib'] = await page.locator('#hof .hof-table tbody tr').count()
        await page.click('#hof [data-hf=all]'); await page.wait_for_timeout(200)
        # Borrar 1 perfil individual que ha combatido? (los 4 nuevos no han combatido -> no deben archivarse)
        # Reiniciar -> Borrar todo
        await page.click('#btn-reset'); await page.wait_for_selector('#reset-dlg[open]')
        await page.click('#reset-dlg [data-r=wipe]'); await page.wait_for_timeout(200)
        rep['wipe_text'] = await page.locator('#reset-dlg .prot-keep-box').inner_text()
        await page.screenshot(path=OUT + 'v41-desktop-2-wipe-keeps-hof.png')
        async with page.expect_navigation():
            await page.click('#reset-dlg [data-r=wipe-confirm]')
        await page.evaluate("window.__psim.ready"); await page.wait_for_timeout(400)
        rep['after_wipe_lib'] = await page.evaluate("window.PCareer.list().map(c=>c.data.name)")
        await hof(page)
        rep['after_wipe_champ_row'] = await page.evaluate(ROW, champ)
        rep['after_wipe_alba_row'] = await page.evaluate(ROW, 'Alba')
        rep['after_wipe_history'] = await page.evaluate("[...document.querySelectorAll('#hof .hof-card .title-pill')].map(x=>x.innerText)")
        rep['nuevos_not_archived'] = await page.evaluate("Object.values(window.__psim.HOFA).filter(a=>/Nuevo/.test(a.name)).length")
        await page.screenshot(path=OUT + 'v41-desktop-3-hof-after-wipe.png')
        # Exportar JSON -> vaciar Salón (doble clic) -> importar (reemplazar) -> restaurado
        async with page.expect_download() as dl:
            await page.evaluate("window.__psim.exportBackup()")
        path = await (await dl.value).path()
        data = json.load(open(path)); rep['export_has'] = {'hof': len(data.get('hof', [])), 'hofArchive': len(data.get('hofArchive', {}))}
        await page.click('#hof-clear'); await page.click('#hof-clear'); await page.wait_for_timeout(300)
        rep['after_clear'] = {'hof': await page.evaluate("window.__psim.HOF.length"), 'arch': await page.evaluate("Object.keys(window.__psim.HOFA).length")}
        await page.evaluate("document.querySelectorAll('.tab[data-view=setup]')[0].click()"); await page.wait_for_timeout(200)
        await page.set_input_files('#import-file', path); await page.wait_for_timeout(400)
        await page.locator('#library-host [data-imp=replace]').click(); await page.wait_for_timeout(600)
        await page.reload(); await page.evaluate("window.__psim.ready"); await page.wait_for_timeout(400)
        rep['after_import'] = {'hof': await page.evaluate("window.__psim.HOF.length"), 'arch': await page.evaluate("Object.keys(window.__psim.HOFA).length")}
        await hof(page)
        rep['after_import_champ_row'] = await page.evaluate(ROW, champ)
        rep['cache'] = await page.evaluate("caches.keys()"); rep['hscroll'] = await page.evaluate("document.documentElement.scrollWidth-document.documentElement.clientWidth")
        rep['js_errors'] = errs
        await b.close()
    print(json.dumps(rep, ensure_ascii=False, indent=1))
asyncio.run(main())
