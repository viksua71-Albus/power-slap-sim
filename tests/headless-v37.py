"""Power Slap Sim v3.7 — perfiles protegidos (Alba) y «Reemplazar» (solo escritorio 1440x900). Uso: python3 tests/headless-v37.py [URL]"""
import asyncio, json, sys
from playwright.async_api import async_playwright
BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:8765/index.html'
OUT = '/workspace/power-slap-sim-shots/'
IDB = """new Promise(r=>{const q=indexedDB.open('power-slap-sim');q.onsuccess=()=>{const t=q.result.transaction(['profiles']);const g=t.objectStore('profiles').getAll();t.oncomplete=()=>r(g.result)}})"""
EIGHT = '\n'.join(f'{n} · {a} años · {h} m · {w} kg' for n, a, h, w in [('Ismael Pons Ferrer', 39, '1,81', 84), ('Adrián Cortés Fuentes', 58, '1,76', 82), ('Fernando Núñez Pastor', 49, '1,79', 81), ('Samuel Sánchez Gutiérrez', 53, '1,77', 83), ('Raúl Serra Márquez', 51, '1,73', 78), ('Javier Ortega Ruiz', 30, '1,88', 95), ('Óscar Vidal Soler', 27, '1,84', 90), ('Diego Marín Cano', 35, '1,70', 74)])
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
        # sembrar: Alba 2-0-0 (protected indefinido) + 50 perfiles
        await page.evaluate("""async()=>{const mk=(id,name,sex,h,w,rec)=>({id,data:{name,sex,age:28,height:h,weight:w,bodyFat:18,hand:5,chin:5,exp:3,dom:'D',skin:2},w:rec[0],l:rec[1],d:rec[2],koW:0,koL:0,fightsN:rec[0]+rec[1]+rec[2],damage:4,conc:0,locs:0,totalDamage:8,suspendedUntil:0,history:[{day:1,opp:'X',res:'Victoria',method:'KO',ctx:'Combate',dmg:3,susp:0,inj:[]},{day:1,opp:'Y',res:'Victoria',method:'Decisión',ctx:'Combate',dmg:5,susp:0,inj:[]}],created:1});
          const f=[mk('calba','Alba','F',168,62,[2,0,0])];for(let i=0;i<50;i++)f.push(mk('cold'+i,'Viejo '+(i+1),'M',170+i%25,70+i,[0,0,0]));
          await window.PDB.saveCareer({day:1,fighters:f});}""")
        rep['seed_alba_protected'] = await page.evaluate(IDB.replace('r(g.result)', 'r(g.result.find(x=>x.id==="calba").protected)'))
        await page.reload(); await page.evaluate("window.__psim.ready"); await page.wait_for_timeout(500)
        alba = await page.evaluate(IDB.replace('r(g.result)', 'r(g.result.find(x=>x.id==="calba"))'))
        rep['after_reload_alba'] = {'protected': alba.get('protected'), 'rec': f"{alba['w']}-{alba['l']}-{alba['d']}"}
        rep['lib_alba_row'] = await page.evaluate("()=>{const r=document.querySelector('#library .lrow[data-id=calba]');return {badge:!!r.querySelector('.prot-badge'),lock:r.querySelector('[data-a=lock]').innerText,delDisabled:r.querySelector('[data-a=del]').disabled,delTitle:r.querySelector('[data-a=del]').title,first:document.querySelector('#library .lrow').dataset.id}}")
        rep['lib_count'] = await page.locator('#lib-count').inner_text()
        await page.screenshot(path=OUT + 'v37-desktop-1-library-alba-protected.png')
        # bloquear/desbloquear otro perfil
        r0 = page.locator('#library .lrow[data-id=cold0]')
        await r0.locator('[data-a=lock]').click(); await page.wait_for_timeout(200)
        r0 = page.locator('#library .lrow[data-id=cold0]')
        rep['lock_other'] = {'lock': await r0.locator('[data-a=lock]').inner_text(), 'delDisabled': await r0.locator('[data-a=del]').is_disabled()}
        await r0.locator('[data-a=del]').click(force=True); await r0.locator('[data-a=del]').click(force=True); await page.wait_for_timeout(200)
        rep['lock_other']['still_there'] = await page.locator('#library .lrow[data-id=cold0]').count()
        await page.locator('#library .lrow[data-id=cold0] [data-a=lock]').click(); await page.wait_for_timeout(200)
        rep['unlock_other'] = {'delDisabled': await page.locator('#library .lrow[data-id=cold0] [data-a=del]').is_disabled()}
        # carga masiva reemplazar
        await page.click('#btn-bulk'); await page.wait_for_selector('#bulk-dlg[open]')
        await page.check('#bulk-dlg input[name=bulk-mode][value=replace]'); await page.wait_for_timeout(200)
        await page.fill('#bulk-text', EIGHT); await page.wait_for_timeout(400)
        rep['note'] = await page.locator('#bulk-mode-note').inner_text()
        rep['btn'] = await page.locator('#bulk-save').inner_text(); rep['auto_t'] = await page.locator('#bulk-auto-t').is_checked()
        await page.screenshot(path=OUT + 'v37-desktop-2-replace-warning.png')
        await page.click('#bulk-save'); await page.wait_for_selector('#view-tourney.active', timeout=5000); await page.wait_for_timeout(400)
        rep['tourney'] = await page.evaluate("()=>{const T=window.__psim.T;return {n:T.entrants.length,names:T.entrants.map(e=>e.name),hasAlba:T.entrants.some(e=>/alba/i.test(e.name))}}")
        await page.screenshot(path=OUT + 'v37-desktop-3-tourney-8.png')
        prof = await page.evaluate(IDB)
        rep['after_save'] = {'total': len(prof), 'old_left': sum(1 for x in prof if x['id'].startswith('cold')), 'alba': [(x['data']['name'], f"{x['w']}-{x['l']}-{x['d']}", x.get('protected'), len(x['history'])) for x in prof if x['id'] == 'calba']}
        await page.reload(); await page.evaluate("window.__psim.ready"); await page.wait_for_timeout(400)
        prof = await page.evaluate(IDB)
        rep['after_reload'] = {'total': len(prof), 'alba': [(f"{x['w']}-{x['l']}-{x['d']}", x.get('protected')) for x in prof if x['id'] == 'calba'], 'lib_rows': await page.locator('#library .lrow').count(), 'count': await page.locator('#lib-count').inner_text()}
        await page.evaluate("document.querySelectorAll('.tab[data-view=setup]')[0].click()"); await page.wait_for_timeout(200)
        await page.locator('#library').screenshot(path=OUT + 'v37-desktop-4-library-after-replace.png')
        rep['cache'] = await page.evaluate("caches.keys()"); rep['js_errors'] = errs
        await b.close()
    print(json.dumps(rep, ensure_ascii=False, indent=1))
asyncio.run(main())
