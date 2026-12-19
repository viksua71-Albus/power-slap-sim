"""Power Slap Sim v4.9 — verificación completa de las 6 novedades (escritorio 1440x900).
Uso: python3 tests/headless-v49.py [URL]"""
import asyncio, base64, json, sys
from playwright.async_api import async_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:8765/'
OUT = '/workspace/power-slap-sim-shots/'

ROSTER = "\n".join([
    "Nombre;Sexo;Altura;Peso;Edad;Grasa",
    "Alba Vega;F;170;62;27;18",
    "Ramón Santos Medina;M;188;118;31;22",
    "Carlos Ruano;M;182;102;29;17",
    "Diego Ferrero;M;179;95;26;15",
    "Hugo Salgado;M;192;126;33;24",
    "Mateo Ibáñez;M;185;108;28;19",
    "Javier Montoya;M;180;99;30;16",
    "Lucas Paredes;M;177;89;25;14",
    "Sergio Navas;M;190;122;34;23",
    "Raúl Cordero;M;183;105;27;18",
    "Adrián Morales;M;186;114;32;20",
    "Iván Quesada;M;176;86;24;13",
    "Pablo Serrano;M;181;100;29;17",
    "Rubén Delgado;M;189;120;31;21",
    "Óscar Prieto;M;184;106;28;18",
    "Marcos Lozano;M;194;132;35;26",
    "Daniel Expósito;M;178;92;26;15"
])

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={'width': 1440, 'height': 900}, locale='es-ES', timezone_id='Atlantic/Canary')
        page = await ctx.new_page()
        errs = []
        page.on('pageerror', lambda e: errs.append(str(e)))
        page.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)

        await page.goto(BASE, wait_until='domcontentloaded')
        await page.evaluate("window.__psim.ready")
        await page.wait_for_timeout(300)

        rep = {}
        rep['ver'] = await page.evaluate("document.querySelector('.ver').innerText")
        rep['lands_on_tourney'] = await page.evaluate("document.querySelector('#view-tourney').classList.contains('active')")

        # 1. Import 17 fighters via bulk import (includes Alba protected + 16 others -> 16-slot / 32-slot bracket!)
        await page.click('.topbar .tab[data-view="setup"]')
        await page.wait_for_selector('#btn-bulk')
        await page.click('#btn-bulk')
        await page.fill('#bulk-text', ROSTER)
        await page.wait_for_timeout(350)
        await page.click('#bulk-save')
        await page.wait_for_timeout(500)
        # Bulk import auto-creates tournament and lands on Torneo!
        rep['tourney_created'] = await page.evaluate("!!window.__psim.T && window.__psim.T.size >= 16")

        # 5. Test Bracket Search & Final-Phase Filter on large bracket (P=32)
        await page.fill('#t-search', 'Ramón')
        await page.wait_for_timeout(150)
        rep['search_hl_count'] = await page.evaluate("document.querySelectorAll('#tourney .match.match-hl').length")
        rep['search_dim_count'] = await page.evaluate("document.querySelectorAll('#tourney .match.match-dim').length")
        rep['search_chip'] = await page.evaluate("document.querySelector('#t-search-chip').innerText")
        await page.click('#t-search-clear')
        await page.wait_for_timeout(100)
        rep['search_cleared'] = await page.evaluate("document.querySelectorAll('#tourney .match.match-hl').length === 0")

        total_cols = await page.evaluate("document.querySelectorAll('#tourney .bcol').length")
        await page.click('[data-bfilter="final"]')
        await page.wait_for_timeout(150)
        visible_final_cols = await page.evaluate("document.querySelectorAll('#tourney .bcol:not(.bcol-hidden)').length")
        rep['filter_final'] = {'total_cols': total_cols, 'visible_final_cols': visible_final_cols, 'ok': total_cols > 3 and visible_final_cols == 3}
        await page.click('[data-bfilter="all"]')

        # Fast-sim up to Quarterfinals by clicking "Simular ronda actual" until slots <= 8
        for _ in range(4):
            slots = await page.evaluate("(()=>{const T=window.__psim.T; if(!T) return 0; for(let r=0;r<T.rounds.length;r++){if(T.rounds[r].some(m=>!m.bye&&m.winner==null)) return T.P/Math.pow(2,r);} return 0;})()")
            if slots <= 8:
                break
            await page.click('#t-simr')
            await page.wait_for_timeout(200)

        # 2. Test Live Broadcast Mode (starts Face-Off with auto-advance, launches fight, stops cleanly)
        await page.select_option('#t-bc-phase', 'qf')
        await page.click('#t-broadcast')
        await page.wait_for_timeout(400)
        rep['bc_faceoff_open'] = await page.evaluate("!document.querySelector('#faceoff-overlay').classList.contains('hidden')")
        rep['bc_active_on_fo'] = await page.evaluate("window.__psim.broadcastState.active")
        # Click "¡Al ring!" immediately to enter fight in broadcast mode
        await page.click('#fo-go')
        await page.wait_for_timeout(400)
        rep['bc_bar_visible'] = await page.evaluate("!document.querySelector('#bc-bar').classList.contains('hidden') && document.querySelector('#bc-bar').innerText.includes('RETRANSMISIÓN EN DIRECTO')")
        # Stop broadcast cleanly
        await page.click('#bc-stop')
        await page.wait_for_timeout(200)
        rep['bc_stopped_cleanly'] = await page.evaluate("!window.__psim.broadcastState.active && document.querySelector('#bc-bar').classList.contains('hidden')")

        # Finish the current fight via skip so we return to tournament
        await page.click('#btn-skip')
        await page.wait_for_function("window.__psim.finished", timeout=15000)
        await page.click('#btn-tback')
        await page.wait_for_timeout(300)

        # 1. Test interactive Face-Off on Quarterfinals / Semifinals
        await page.click('#t-play')
        await page.wait_for_timeout(300)
        rep['qf_faceoff_open'] = await page.evaluate("!document.querySelector('#faceoff-overlay').classList.contains('hidden')")
        rep['qf_faceoff_has_tape'] = await page.evaluate("document.querySelectorAll('#faceoff-overlay .fo-table tr').length === 8 && document.querySelectorAll('#faceoff-overlay .fo-face svg').length === 2")
        await page.click('#fo-cancel')
        await page.wait_for_timeout(150)

        # Simulate rest of tournament to crown Champion & trigger Belt + Chronicle + Poster
        await page.click('#t-sima')
        await page.wait_for_timeout(400)

        # 3. Verify Reigning Champion Belt
        rep['belt_after_tourney'] = await page.evaluate("window.__psim.BELT")
        rep['belt_card_in_tourney'] = await page.evaluate("!!document.querySelector('#tourney #belt-card') && document.querySelector('#tourney #belt-card').innerText.includes('CINTURÓN VIGENTE')")

        # 6. Verify Chronicle & PNG Poster
        rep['chronicle_visible'] = await page.evaluate("!!document.querySelector('#t-chronicle') && document.querySelector('#t-chronicle').innerText.toLowerCase().includes('crónica oficial del torneo')")
        poster_url = await page.evaluate("window.__psim.buildTourneyPosterDataUrl()")
        poster_bytes = len(base64.b64decode(poster_url.split(',', 1)[1])) if poster_url and ',' in poster_url else 0
        rep['poster_png'] = {'valid_prefix': bool(poster_url and poster_url.startswith('data:image/png;base64,')), 'bytes': poster_bytes, 'ok': poster_bytes > 10000}

        # Screenshot 2: Torneo finished with Belt + Awards + Challenge + Chronicle
        await page.evaluate("window.scrollTo(0, 0)")
        await page.wait_for_timeout(200)
        await page.screenshot(path=OUT + 'v49-desktop-2-torneo-chronicle.png', full_page=True)

        # 4. Seed a rematch H2H entry for the Title Challenge pair so Face-Off screenshot shows 🔥 REVANCHA too!
        # First play the Title Challenge vs 🔒 Alba, then replay/check H2H!
        has_chal = await page.evaluate("!!document.querySelector('#t-chal-btn')")
        if has_chal:
            await page.click('#t-chal-btn')
            await page.wait_for_timeout(300)
            rep['chal_faceoff_open'] = await page.evaluate("!document.querySelector('#faceoff-overlay').classList.contains('hidden')")
            await page.click('#fo-go')
            await page.wait_for_timeout(200)
            await page.click('#btn-skip')
            await page.wait_for_function("window.__psim.finished", timeout=15000)
            await page.click('#btn-tback')
            await page.wait_for_timeout(300)
            rep['belt_after_challenge'] = await page.evaluate("window.__psim.BELT")

            # Click challenge again to verify 🔥 REVANCHA appears in Face-Off & capture Face-Off screenshot!
            await page.click('#t-chal-btn')
            await page.wait_for_timeout(300)
            rep['faceoff_rematch_badge'] = await page.evaluate("document.querySelector('#faceoff-overlay').innerText.includes('REVANCHA')")
            await page.screenshot(path=OUT + 'v49-desktop-1-faceoff.png')
            await page.click('#fo-cancel')
            await page.wait_for_timeout(150)

        # Verify Belt card in Salón de la Fama
        await page.click('.topbar .tab[data-view="hof"]')
        await page.wait_for_timeout(250)
        rep['belt_card_in_hof'] = await page.evaluate("!!document.querySelector('#hof #belt-card') && document.querySelector('#hof #belt-card').innerText.includes('CINTURÓN VIGENTE')")

        # Verify H2H count & rematch badge on a new bracket with repeat matchups
        rep['h2h_pairs'] = await page.evaluate("Object.keys(window.__psim.H2H).length")

        # 7. Verify JSON export/import preserves reigningBelt & h2h
        exp_ok = await page.evaluate("""async ()=>{
            const origB = window.__psim.BELT, origH = window.__psim.H2H;
            const snap = { format:'power-slap-sim-backup', version:3, exportedAt:new Date().toISOString(),
              career: window.PCareer.snapshot(), fights:[], corners:{f:[],l:[null,null]},
              tournament: window.__psim.T, hof: window.__psim.HOF, hofArchive: window.__psim.HOFA,
              medSusp: window.PCareer.medSuspSnapshot(), tourneyCountdown: window.__psim.CD,
              reigningBelt: origB, h2h: origH };
            await window.__psim.applyImport(snap, 'replace');
            return { beltOk: window.__psim.BELT && window.__psim.BELT.holderName === origB.holderName,
                     h2hOk: Object.keys(window.__psim.H2H).length === Object.keys(origH).length };
        }""")
        rep['import_export'] = exp_ok

        # 8. Verify Belt & H2H survive "Borrar todo" + reload!
        await page.click('#btn-reset')
        await page.click('[data-r="wipe"]')
        await page.click('[data-r="wipe-confirm"]')
        await page.wait_for_timeout(2500)
        try: await page.evaluate("window.__psim.ready")
        except Exception: pass
        await page.wait_for_timeout(400)
        rep['belt_after_wipe'] = await page.evaluate("window.__psim.BELT ? window.__psim.BELT.holderName : null")
        rep['h2h_after_wipe'] = await page.evaluate("Object.keys(window.__psim.H2H).length")
        rep['hscroll'] = await page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
        rep['cache'] = await page.evaluate("caches.keys()")
        rep['js_errors'] = errs

        await b.close()
    print(json.dumps(rep, ensure_ascii=False, indent=1))

asyncio.run(main())
