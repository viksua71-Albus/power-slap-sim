"""Power Slap Sim v4.4 — Cuenta atrás épica del torneo en horario peninsular (solo escritorio 1440x900). Uso: python3 tests/headless-v44.py [URL]"""
import asyncio, json, sys
from playwright.async_api import async_playwright
BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:8765/index.html'
OUT = '/workspace/power-slap-sim-shots/'
FOUR = 'Carlos Ruiz; 180; 85\nLuis Martín; 185; 92\nPedro Gil; 176; 79\nDiego Soler; 190; 104'

async def main():
    rep = {}
    async with async_playwright() as p:
        b = await p.chromium.launch()
        # Simular navegador en Islas Canarias (Atlantic/Canary, 1h menos que la Península)
        ctx = await b.new_context(viewport={'width': 1440, 'height': 900}, locale='es-ES', timezone_id='Atlantic/Canary', accept_downloads=True)
        page = await ctx.new_page(); errs = []
        page.on('pageerror', lambda e: errs.append('pageerror: ' + str(e)))
        page.on('console', lambda m: errs.append('console: ' + m.text) if m.type == 'error' else None)
        await page.goto(BASE)
        await page.evaluate("""()=>new Promise(r=>{localStorage.clear();const q=indexedDB.deleteDatabase('power-slap-sim');q.onsuccess=q.onerror=q.onblocked=()=>r()})""")
        await page.reload(); await page.evaluate("window.__psim.ready"); await page.wait_for_timeout(300)
        rep['ver'] = await page.locator('.ver').inner_text()

        # 1) Precisión de zona horaria Europe/Madrid (invierno CET y verano CEST) desde navegador en Atlantic/Canary
        rep['tz'] = await page.evaluate("""()=>{
          const C = window.PCountdown;
          const w = C.madridToUtcTs('2026-12-20', '21:00');
          const s = C.madridToUtcTs('2026-07-15', '21:00');
          return {
            browserTz: Intl.DateTimeFormat().resolvedOptions().timeZone,
            winterIso: new Date(w).toISOString(), winterLbl: C.madridZoneLabel(w), winterFmt: C.formatMadridFull(w),
            summerIso: new Date(s).toISOString(), summerLbl: C.madridZoneLabel(s), summerFmt: C.formatMadridFull(s)
          };
        }""")

        # 2) Programar cuenta atrás desde «Carga masiva» + torneo automático
        await page.click('#btn-bulk'); await page.wait_for_selector('#bulk-dlg[open]')
        await page.fill('#bulk-text', FOUR); await page.wait_for_timeout(300)
        await page.fill('#bulk-cd-date', '2026-12-22')
        await page.fill('#bulk-cd-time', '21:30')
        await page.click('#bulk-save'); await page.wait_for_selector('#view-tourney.active', timeout=6000); await page.wait_for_timeout(350)
        rep['bulk_cd'] = await page.evaluate("""()=>({
          cd: window.__psim.CD,
          targetIso: new Date(window.__psim.CD.targetTs).toISOString(),
          pill: document.querySelector('#btn-cd-pill').innerText,
          pillVisible: !document.querySelector('#btn-cd-pill').classList.contains('hidden'),
          tiles: ['d','h','m','s'].map(k=>document.querySelector('#cd-'+k).innerText),
          dateSub: document.querySelector('.cd-date-sub').innerText
        })""")

        # Comprobar que los segundos avanzan en vivo (esperar 1.2s)
        t1 = await page.locator('#cd-s').inner_text()
        await page.wait_for_timeout(1200)
        t2 = await page.locator('#cd-s').inner_text()
        rep['ticked'] = (t1 != t2, t1, t2)

        # Editar título del evento para captura épica
        await page.click('#cd-edit-btn'); await page.wait_for_timeout(150)
        await page.fill('#cd-title', 'GRAN VELADA POWER SLAP · EDICIÓN ESPECIAL')
        await page.click('#cd-save'); await page.wait_for_timeout(300)
        await page.screenshot(path=OUT + 'v44-desktop-1-countdown.png')

        # 3) Pantalla completa / Modo Evento
        await page.click('#cd-fs-btn'); await page.wait_for_timeout(300)
        rep['fs_open'] = not await page.locator('#cd-fs-overlay').evaluate("e=>e.classList.contains('hidden')")
        await page.screenshot(path=OUT + 'v44-desktop-2-fullscreen.png')
        await page.click('#cd-fs-close'); await page.wait_for_timeout(200)
        rep['fs_closed'] = await page.locator('#cd-fs-overlay').evaluate("e=>e.classList.contains('hidden')")

        # 4) Persistencia tras recargar
        await page.reload(); await page.evaluate("window.__psim.ready"); await page.wait_for_timeout(400)
        rep['after_reload'] = await page.evaluate("""()=>({
          cd: window.__psim.CD,
          pill: document.querySelector('#btn-cd-pill').innerText,
          pillVisible: !document.querySelector('#btn-cd-pill').classList.contains('hidden')
        })""")

        # 5) Exportar JSON -> quitar cuenta atrás -> importar JSON -> restaurada
        async with page.expect_download() as dl:
            await page.evaluate("window.__psim.exportBackup()")
        bpath = await (await dl.value).path()
        bdata = json.load(open(bpath)); rep['export_has_cd'] = bool(bdata.get('tourneyCountdown') and bdata['tourneyCountdown'].get('targetTs'))
        await page.click('#tabs-top .tab[data-view=tourney]'); await page.wait_for_timeout(200)
        await page.click('#cd-del-btn'); await page.wait_for_timeout(200)
        rep['after_del_pill_hidden'] = await page.locator('#btn-cd-pill').evaluate("e=>e.classList.contains('hidden')")
        await page.click('#tabs-top .tab[data-view=setup]'); await page.wait_for_timeout(200)
        await page.set_input_files('#import-file', bpath); await page.wait_for_timeout(400)
        await page.locator('#library-host [data-imp=replace]').click(); await page.wait_for_timeout(600)
        rep['after_import_cd'] = await page.evaluate("window.__psim.CD && window.__psim.CD.title")

        # 6) Transición a 00:00:00:00 -> «¡HORA DEL COMBATE!»
        await page.click('#tabs-top .tab[data-view=tourney]'); await page.wait_for_timeout(200)
        await page.evaluate("""()=>{
          window.__psim.setCountdown('2026-12-18', '10:00', 'COMBATE EN DIRECTO');
          window.__psim.tickCountdown();
        }""")
        await page.wait_for_timeout(200)
        rep['at_zero'] = await page.evaluate("""()=>({
          isLive: document.querySelector('#cd-banner').classList.contains('is-live'),
          liveMsg: document.querySelector('#cd-live-msg').innerText,
          liveVisible: !document.querySelector('#cd-live-msg').classList.contains('hidden'),
          tiles: ['d','h','m','s'].map(k=>document.querySelector('#cd-'+k).innerText),
          pill: document.querySelector('#btn-cd-pill').innerText
        })""")

        rep['cache'] = await page.evaluate("caches.keys()")
        rep['hscroll'] = await page.evaluate("document.documentElement.scrollWidth-document.documentElement.clientWidth")
        rep['js_errors'] = errs
        await b.close()
    print(json.dumps(rep, ensure_ascii=False, indent=1))
asyncio.run(main())
