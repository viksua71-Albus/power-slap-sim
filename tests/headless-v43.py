"""Power Slap Sim v4.3 — bajas médicas permanentes en tiempo real (solo escritorio 1440x900). Uso: python3 tests/headless-v43.py [URL]"""
import asyncio, json, sys
from playwright.async_api import async_playwright
BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:8765/index.html'
OUT = '/workspace/power-slap-sim-shots/'
LIST5 = 'Ramón Santos Medina; 180; 85\nCarlos Ruiz; 178; 82\nLuis Martín; 185; 90\nPedro Gil; 174; 76\nDiego Soler; 182; 88'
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

        # 1) Sembrar baja antigua (db.day=5, suspendedUntil=29 => 24 días restantes, sin suspendedUntilTs) + Alba protegida
        await page.evaluate("""async()=>{
          const mk=(id,name,sex,su,prot)=>({id,protected:prot,data:{name,sex,age:30,height:180,weight:85,bodyFat:18,hand:5,chin:5,exp:3,dom:'D',skin:2},w:1,l:0,d:0,koW:0,koL:0,fightsN:1,damage:10,conc:0,locs:0,totalDamage:10,maxForce:4000,maxG:40,streak:1,maxStreak:1,titles:0,suspendedUntil:su,history:[],created:1});
          await window.PDB.saveCareer({day:5,fighters:[mk('calba','Alba','F',0,true),mk('cram','Ramón Santos Medina','M',29,undefined)]});
        }""")
        await page.reload(); await page.evaluate("window.__psim.ready"); await page.wait_for_timeout(400)
        rep['migrated'] = await page.evaluate("""async()=>{
          const c=window.PCareer.get('cram'), m=await window.PDB.getMeta('medSusp');
          return {days:window.PCareer.suspendedDays(c), hasTs:c.suspendedUntilTs>Date.now(), medKeys:Object.keys(m||{}), medDays:m&&m['ramon santos medina']?Math.ceil((m['ramon santos medina'].suspendedUntilTs-Date.now())/86400000):0};
        }""")

        # Comprobar que Descansar en Carrera NO acorta la baja médica en tiempo real
        await page.click('#tabs-top .tab[data-view=career]'); await page.wait_for_timeout(200)
        await page.click('#rest30'); await page.wait_for_timeout(250)
        rep['days_after_rest30'] = await page.evaluate("window.PCareer.suspendedDays(window.PCareer.get('cram'))")

        # 2) «Borrar todo» conserva a Alba Y la baja médica de Ramón en medSusp
        await page.click('#btn-reset'); await page.wait_for_selector('#reset-dlg[open]')
        await page.click('#reset-dlg [data-r=wipe]'); await page.wait_for_timeout(200)
        rep['wipe_box'] = await page.locator('#reset-dlg .prot-keep-box').inner_text()
        async with page.expect_navigation():
            await page.click('#reset-dlg [data-r=wipe-confirm]')
        await page.evaluate("window.__psim.ready"); await page.wait_for_timeout(400)
        await page.click('#tabs-top .tab[data-view=hof]'); await page.wait_for_timeout(300)
        rep['med_panel_after_wipe'] = await page.locator('#hof-med-panel').inner_text()
        await page.screenshot(path=OUT + 'v43-desktop-1-med-susp-panel.png')

        # 3) Re-importar a Ramón + 4 sanos con torneo automático -> Ramón recupera ⛔ 24 d y queda EXCLUIDO del torneo
        await page.click('#tabs-top .tab[data-view=setup]'); await page.wait_for_timeout(200)
        await page.click('#btn-bulk'); await page.wait_for_selector('#bulk-dlg[open]')
        await page.fill('#bulk-text', LIST5); await page.wait_for_timeout(400)
        await page.click('#bulk-save'); await page.wait_for_selector('#view-tourney.active', timeout=6000); await page.wait_for_timeout(300)
        rep['tourney_excl'] = await page.evaluate("()=>({notice:document.querySelector('#t-notice')?document.querySelector('#t-notice').innerText:'', size:window.__psim.T.size, names:window.__psim.T.entrants.map(e=>e.name), hasRamon:window.__psim.T.entrants.some(e=>/Ramón/.test(e.name))})")
        await page.screenshot(path=OUT + 'v43-desktop-2-tourney-excluded.png')

        # Verificar bloqueo en Combate individual y en creación manual de torneo
        await page.click('#tabs-top .tab[data-view=setup]'); await page.wait_for_timeout(250)
        ramId = await page.evaluate("window.PCareer.list().find(c=>/Ramón/.test(c.data.name)).id")
        carId = await page.evaluate("window.PCareer.list().find(c=>/Carlos/.test(c.data.name)).id")
        rep['lib_ramon_badge'] = await page.locator(f'#library .lrow[data-id="{ramId}"]').inner_text()
        await page.locator('.fcard').nth(0).locator('[data-act=load]').select_option(ramId)
        await page.locator('.fcard').nth(1).locator('[data-act=load]').select_option(carId)
        await page.click('#btn-start'); await page.wait_for_timeout(200)
        rep['combat_blocked'] = await page.locator('#start-msg').inner_text()

        # Verificar torneo manual (abandonar actual y comprobar que Ramón está deshabilitado)
        await page.click('#tabs-top .tab[data-view=tourney]'); await page.wait_for_timeout(200)
        await page.click('#t-abort'); await page.click('#t-abort'); await page.wait_for_timeout(200)
        await page.select_option('#t-size', '4'); await page.wait_for_timeout(200)
        rep['manual_ramon_disabled'] = await page.evaluate("()=>{const l=[...document.querySelectorAll('#tourney .cand label')].find(x=>/Ramón/.test(x.innerText));return {disabled:l.querySelector('input').disabled, text:l.innerText.replace(/\\s+/g,' ')}}")

        # 4) Exportar JSON -> limpiar bajas -> importar JSON -> baja restaurada
        async with page.expect_download() as dl:
            await page.evaluate("window.__psim.exportBackup()")
        bpath = await (await dl.value).path()
        bdata = json.load(open(bpath)); rep['export_medSusp'] = list((bdata.get('medSusp') or {}).keys())
        await page.click('#tabs-top .tab[data-view=hof]'); await page.wait_for_timeout(200)
        await page.click('#hof-med-clear'); await page.click('#hof-med-clear'); await page.wait_for_timeout(300)
        rep['after_clear_med'] = await page.evaluate("window.PCareer.activeMedSusp().length")
        await page.click('#tabs-top .tab[data-view=setup]'); await page.wait_for_timeout(200)
        await page.set_input_files('#import-file', bpath); await page.wait_for_timeout(400)
        await page.locator('#library-host [data-imp=replace]').click(); await page.wait_for_timeout(600)
        rep['after_import_med'] = await page.evaluate("window.PCareer.activeMedSusp().map(x=>[x.name,x.daysLeft])")

        # 5) Cuando suspendedUntilTs expira (pasado), Ramón queda libre y entra al torneo
        await page.evaluate("""async()=>{
          const past=Date.now()-60000;
          await window.PDB.setMeta('medSusp',{'ramon santos medina':{key:'ramon santos medina',name:'Ramón Santos Medina',suspendedUntilTs:past,daysIssued:24,reason:'test',updatedAt:past}});
          const st=window.PCareer.snapshot(); st.fighters.forEach(c=>{if(/Ramón/.test(c.data.name)) c.suspendedUntilTs=past;});
          await window.PDB.saveCareer(st);
        }""")
        await page.reload(); await page.evaluate("window.__psim.ready"); await page.wait_for_timeout(400)
        rep['after_expire'] = await page.evaluate("()=>({days:window.PCareer.suspendedDaysByName('Ramón Santos Medina'), active:window.PCareer.activeMedSusp().length})")
        await page.click('#tabs-top .tab[data-view=tourney]'); await page.wait_for_timeout(250)
        await page.select_option('#t-size', 'all'); await page.wait_for_timeout(150)
        await page.click('#t-create'); await page.wait_for_timeout(250)
        rep['after_expire_in_tourney'] = await page.evaluate("window.__psim.T.entrants.some(e=>/Ramón/.test(e.name))")
        rep['cache'] = await page.evaluate("caches.keys()"); rep['hscroll'] = await page.evaluate("document.documentElement.scrollWidth-document.documentElement.clientWidth")
        rep['js_errors'] = errs
        await b.close()
    print(json.dumps(rep, ensure_ascii=False, indent=1))
asyncio.run(main())
