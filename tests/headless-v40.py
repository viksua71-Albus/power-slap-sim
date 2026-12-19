"""Power Slap Sim v4.0 — prueba completa (solo escritorio 1440x900). Uso: python3 tests/headless-v40.py [URL]"""
import asyncio, json, random, sys
from playwright.async_api import async_playwright
BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:8765/index.html'
OUT = '/workspace/power-slap-sim-shots/'
IDB = """new Promise(r=>{const q=indexedDB.open('power-slap-sim');q.onsuccess=()=>{const t=q.result.transaction(['profiles']);const g=t.objectStore('profiles').getAll();t.oncomplete=()=>r(g.result)}})"""
N1 = ['Ismael','Adrián','Fernando','Samuel','Raúl','Javier','Óscar','Diego','Hugo','Marcos','Rubén','Álvaro','Iker','Sergio','Pablo','Tomás','Mario','Víctor','Gonzalo','Andrés','Bruno','Daniel','Emilio','Félix','Gael']
A1 = ['Pons Ferrer','Cortés Fuentes','Núñez Pastor','Sánchez Gutiérrez','Serra Márquez','Ortega Ruiz','Vidal Soler','Marín Cano','Romero Gil','Navarro Peña']
def fifty():
    random.seed(40); L = []
    for i in range(50):
        h = random.randint(165, 200) / 100; w = random.randint(68, 120); age = random.randint(22, 58); bmi = round(w / h / h, 1)
        L.append(f"{i+1}. {N1[i % 25]} {A1[i % 10]} {'Junior' if i >= 25 else ''}".strip() + f" · {age} años · {str(bmi).replace('.', ',')} M · {str(h).replace('.', ',')} m · {w} kg")
    return '\n'.join(L)

async def main():
    rep = {}
    async with async_playwright() as p:
        b = await p.chromium.launch()
        page = await (await b.new_context(viewport={'width': 1440, 'height': 900}, locale='es-ES')).new_page(); errs = []
        page.on('pageerror', lambda e: errs.append('pageerror: ' + str(e)))
        page.on('console', lambda m: errs.append('console: ' + m.text) if m.type == 'error' else None)
        await page.goto(BASE)
        await page.evaluate("""()=>new Promise(r=>{localStorage.clear();const q=indexedDB.deleteDatabase('power-slap-sim');q.onsuccess=q.onerror=q.onblocked=()=>r()})""")
        await page.reload(); await page.evaluate("window.__psim.ready"); await page.wait_for_timeout(300)
        rep['ver'] = await page.locator('.ver').inner_text()

        # 1) Sembrar Alba protegida (récord 2-0-0)
        await page.evaluate("""async()=>{
          const alba={id:'calba',protected:true,data:{name:'Alba',sex:'F',age:28,height:172,weight:66,bodyFat:18,hand:7,chin:7,exp:4,dom:'D',skin:2},w:2,l:0,d:0,koW:1,koL:0,fightsN:2,damage:0,conc:0,locs:0,totalDamage:6,maxForce:3900,maxG:42,streak:2,maxStreak:2,titles:0,suspendedUntil:0,history:[{day:1,opp:'X',res:'Victoria',method:'KO',ctx:'Combate',dmg:3,susp:0,inj:[]}],created:1};
          await window.PDB.saveCareer({day:5,fighters:[alba]});
        }""")
        await page.reload(); await page.evaluate("window.__psim.ready"); await page.wait_for_timeout(300)

        # 2) Carga masiva de 50 luchadores -> torneo automático -> simular torneo entero
        await page.click('#btn-bulk'); await page.wait_for_selector('#bulk-dlg[open]')
        await page.fill('#bulk-text', fifty()); await page.wait_for_timeout(400)
        await page.click('#bulk-save'); await page.wait_for_selector('#view-tourney.active', timeout=6000); await page.wait_for_timeout(300)
        await page.click('#t-sima'); await page.wait_for_timeout(700)
        rep['awards'] = await page.evaluate("""()=>[...document.querySelectorAll('#t-awards .aw-card')].map(c=>({h:c.querySelector('.aw-h').innerText,m:c.querySelector('.aw-m').innerText,s:c.querySelector('.aw-s').innerText}))""")
        rep['chal_btn'] = await page.locator('#t-chal-btn').inner_text()
        await page.screenshot(path=OUT + 'v40-desktop-3-tournament-awards-challenge.png')

        # 3) Retar al campeón contra 🔒 Alba (combate especial de 5 rondas)
        await page.click('#t-chal-btn'); await page.wait_for_selector('#view-fight.active', timeout=5000); await page.wait_for_timeout(200)
        rep['title_banner'] = await page.locator('#title-banner').inner_text()
        rep['pre_odds'] = await page.locator('#odds-bar').inner_text()
        # Velocidad 4x y avanzar 1 cachetada para capturar odds + táctica + comentario + mapa de impacto en vivo
        await page.click('#speed-seg button[data-speed="4"]')
        await page.click('#btn-next'); await page.wait_for_timeout(300)
        # Esperar a que termine la primera cachetada (toss + slap 1 -> #report tiene .imap-svg)
        await page.click('#btn-next')
        await page.wait_for_selector('#report .imap-svg', timeout=15000)
        await page.wait_for_timeout(300)
        rep['live_odds'] = await page.locator('#odds-bar').inner_text()
        rep['live_tactic'] = await page.locator('#tactic-bar').inner_text()
        rep['live_narr'] = await page.locator('#narr').inner_text()
        rep['report_imap'] = await page.locator('#report .imap-svg').count()
        rep['report_cchart'] = await page.locator('#report .cchart-svg').count()
        await page.evaluate("window.scrollTo(0,0)"); await page.wait_for_timeout(150); await page.screenshot(path=OUT + "v40-desktop-1-fight-live-odds-tactics.png")

        # Saltar al final del combate de desafío
        await page.click('#btn-skip'); await page.wait_for_selector('#btn-summary:not(.hidden)', timeout=60000)
        await page.click('#btn-summary'); await page.wait_for_selector('#view-summary.active'); await page.wait_for_timeout(300)
        rep['sum_head'] = (await page.locator('#summary .sum-head').inner_text()).split('\n')[:3]
        rep['sum_imaps'] = await page.locator('#summary .imap-svg').count()
        rep['sum_cchart'] = await page.locator('#summary .cchart-svg').count()
        await page.screenshot(path=OUT + 'v40-desktop-2-summary-medical-charts.png', full_page=True)

        # 4) Salón de la Fama (ranking + historial de campeones + desafío) y comprobar tras recargar
        await page.click('#tabs-top .tab[data-view=hof]'); await page.wait_for_selector('#view-hof.active'); await page.wait_for_timeout(300)
        rep['hof_rows'] = await page.locator('#hof .hof-table tbody tr').count()
        rep['hof_cards'] = await page.locator('#hof .hof-card').count()
        rep['hof_chal'] = await page.locator('#hof .hof-chal').first.inner_text()
        # Probar ordenación por Golpe máx.
        await page.click('#hof .hof-sort[data-sort=maxForce]'); await page.wait_for_timeout(200)
        rep['hof_top_force'] = await page.locator('#hof .hof-table tbody tr').first.inner_text()
        await page.screenshot(path=OUT + 'v40-desktop-4-hall-of-fame.png')

        # Recargar y verificar persistencia del Salón de la Fama
        await page.reload(); await page.evaluate("window.__psim.ready"); await page.wait_for_timeout(400)
        await page.click('#tabs-top .tab[data-view=hof]'); await page.wait_for_timeout(200)
        rep['hof_after_reload'] = await page.locator('#hof .hof-card').count()

        # 5) «↺ Reiniciar» -> «Borrar todo» respeta a 🔒 Alba
        await page.click('#btn-reset'); await page.wait_for_selector('#reset-dlg[open]')
        await page.click('#reset-dlg [data-r=wipe]'); await page.wait_for_timeout(200)
        rep['wipe_text'] = await page.locator('#reset-dlg').inner_text()
        await page.screenshot(path=OUT + 'v40-desktop-5-wipe-protects-alba.png')
        async with page.expect_navigation():
            await page.click('#reset-dlg [data-r=wipe-confirm]')
        await page.evaluate("window.__psim.ready"); await page.wait_for_timeout(400)
        prof = await page.evaluate(IDB)
        rep['after_wipe'] = {
          'total': len(prof),
          'names': [x['data']['name'] for x in prof],
          'alba': [(x['data']['name'], f"{x['w']}-{x['l']}-{x['d']}", x.get('protected'), len(x['history'])) for x in prof if x['id'] == 'calba'],
          'day': await page.evaluate("window.PDB.getMeta('careerDay')")
        }
        rep['hscroll'] = await page.evaluate("document.documentElement.scrollWidth-document.documentElement.clientWidth")
        rep['cache'] = await page.evaluate("caches.keys()")
        rep['js_errors'] = errs
        await b.close()
    print(json.dumps(rep, ensure_ascii=False, indent=1))
asyncio.run(main())
