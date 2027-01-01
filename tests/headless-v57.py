import os, sys, time, subprocess
from playwright.sync_api import sync_playwright

URL = os.environ.get('PSIM_URL', 'http://127.0.0.1:8157/')
SHOT_DIR = '/workspace/power-slap-sim-shots'
os.makedirs(SHOT_DIR, exist_ok=True)

CSV = """Nombre;Altura;Peso;Edad
Carlos Martillo;186;108;29
Mikael Yunque;189;112;31"""

srv = None
if URL.startswith('http://127.0.0.1:8157'):
    srv = subprocess.Popen(
        [sys.executable, '-m', 'http.server', '8157', '--bind', '127.0.0.1'],
        cwd='/workspace/power-slap-sim',
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL
    )
    time.sleep(0.6)

errors = []
try:
    with sync_playwright() as p:
        b = p.chromium.launch()
        ctx = b.new_context(viewport={'width': 1440, 'height': 900}, locale='es-ES', timezone_id='Atlantic/Canary')
        page = ctx.new_page()
        page.on('pageerror', lambda e: errors.append(f'pageerror: {e}'))
        page.on('console', lambda m: errors.append(f'console.{m.type}: {m.text}') if m.type == 'error' else None)

        page.goto(URL, wait_until='networkidle')
        page.wait_for_function("window.__psim && window.__psim.ready", timeout=15000)
        page.evaluate("() => window.__psim.ready")

        # 1. Version & SW check
        badge = page.locator('.ver').inner_text().strip()
        assert badge.startswith(('v5.', 'v6.')), f'Expected badge v5.x/v6.x, got {badge}'
        sw_txt = page.evaluate("() => fetch('sw.js').then(r => r.text())")
        assert ('power-slap-sim-v5.' in sw_txt or 'power-slap-sim-v6.' in sw_txt), 'sw.js missing power-slap-sim-v5.x/v6.x'
        hscroll = page.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
        assert hscroll <= 0, f'Initial horizontal scroll: {hscroll}'

        # 2. Import 2 heavyweights via bulk CSV
        page.click('#tabs-top [data-view="setup"]')
        page.click('#btn-bulk')
        page.wait_for_selector('#bulk-text')
        page.fill('#bulk-text', CSV)
        page.uncheck('#bulk-auto-t')
        page.click('#bulk-save')
        page.wait_for_selector('#library .lrow')

        # 3. Verify all 5 v5.7 engine mechanics & find deterministic seeds
        seeds = page.evaluate("""() => {
          const P = window.PSim, L = window.PCareer.list();
          const a = L.find(x => x.data.name === 'Carlos Martillo').data;
          const b = L.find(x => x.data.name === 'Mikael Yunque').data;
          let sAdr = null, sVest = null, sCorner = null;
          const st = { w1: 0, w2: 0, w3: 0, neckDrop: 0, vestHit: 0, vestTko: 0, adrUsed: 0, cornerStop: 0 };
          for (let s = 1; s <= 350; s++) {
            const sim = P.simulateFight(a, b, { rounds: 5, seed: s });
            const slaps = sim.events.filter(e => e.type === 'slap');
            if (slaps.some(e => e.windup && e.windup.count === 1)) st.w1++;
            if (slaps.some(e => e.windup && e.windup.count === 2)) st.w2++;
            if (slaps.some(e => e.windup && e.windup.count === 3)) st.w3++;
            if (slaps.some(e => e.state.neck && (e.state.neck[0] < 65 || e.state.neck[1] < 65))) st.neckDrop++;
            if (slaps.some(e => e.vestibularHit)) st.vestHit++;
            if (slaps.some(e => e.vestStop)) st.vestTko++;
            if (slaps.some(e => e.strikerAdrenaline)) st.adrUsed++;
            if (sim.events.some(e => e.type === 'corner_stop')) st.cornerStop++;
            if (!sAdr) {
              const idx = slaps.findIndex(e => e.strikerAdrenaline && (e.state.neck[0] < 75 || e.state.neck[1] < 75));
              if (idx >= 1) sAdr = { seed: s, slapN: slaps[idx].n };
            }
            if (!sVest) {
              const idx = slaps.findIndex(e => e.vestibularHit && e.vestStop && e.check && !e.report.symptoms.loc);
              if (idx >= 0) sVest = { seed: s, slapN: slaps[idx].n };
            }
            if (!sCorner && sim.result.detail === 'TKO_CORNER') {
              sCorner = { seed: s };
            }
            if (sAdr && sVest && sCorner && s >= 120) break;
          }
          return { sAdr, sVest, sCorner, st };
        }""")
        print('v5.7 Engine & seeds:', seeds)
        st = seeds['st']
        assert st['w1'] > 0 and st['w2'] > 0 and st['w3'] > 0, f'Wind-up 1/2/3 missing: {st}'
        assert st['neckDrop'] > 0 and st['vestHit'] > 0 and st['vestTko'] > 0 and st['adrUsed'] > 0 and st['cornerStop'] > 0, f'Missing v5.7 mechanic: {st}'
        assert seeds['sAdr'] and seeds['sVest'] and seeds['sCorner']

        def start_fight(seed, rounds=5):
            page.evaluate('() => { PCareer.clearMedSusp(); PCareer.list().forEach(c => { c.damage = 0; c.locs = 0; c.conc = 0; c.koL = 0; c.totalDamage = 0; c.history = []; c.lastConcTs = 0; c.delayedConc = null; c.weakSide = {L:null,R:null}; c.activeFractures = []; }); }')
            page.click('#tabs-top [data-view="setup"]')
            page.wait_for_selector('#view-setup.active')
            page.locator('#library .lrow', has_text='Carlos Martillo').locator('[data-a="red"]').click()
            page.locator('#library .lrow', has_text='Mikael Yunque').locator('[data-a="blue"]').click()
            page.select_option('#opt-rounds', str(rounds))
            page.fill('#opt-seed', str(seed))
            if page.locator('#opt-faceoff').is_checked():
                page.uncheck('#opt-faceoff')
            page.click('#btn-start')
            page.wait_for_selector('#view-fight.active')

        # === SCENARIO 1: Wind-up + Neck Stability HUD + Adrenaline Surge ===
        start_fight(seeds['sAdr']['seed'], 5)
        assert page.locator('#neck0').is_visible() and page.locator('#neck1').is_visible(), '🔩 Cuello bar must be visible'
        page.click('#speed-seg button[data-speed="4"]')
        target_adr = seeds['sAdr']['slapN']
        for _ in range(target_adr + 6):
            log_n = page.locator('#log li.slap').count()
            if log_n >= target_adr:
                break
            if page.locator('#btn-next').is_enabled():
                page.click('#btn-next')
            page.wait_for_function("() => !document.querySelector('#btn-next').disabled || window.__psim.finished", timeout=35000)

        tbar_txt = page.locator('#tactic-bar').inner_text()
        rep_txt1 = page.locator('#report').inner_text()
        huds_txt = page.locator('#huds').inner_text()
        assert 'amago' in tbar_txt.lower() and 'amago' in rep_txt1.lower(), f'Wind-up missing in tactic-bar/report: {tbar_txt}'
        assert 'ADRENALINA' in tbar_txt or 'ADRENALINA' in rep_txt1, f'Adrenaline missing: {tbar_txt}'
        assert 'Cuello' in huds_txt and 'Estabilidad de cuello' in rep_txt1, 'Neck Stability missing in HUD/report'
        assert page.evaluate("() => document.documentElement.scrollWidth - window.innerWidth") <= 0
        page.evaluate("() => window.scrollTo(0, 260)")
        page.screenshot(path=os.path.join(SHOT_DIR, 'v57-1-windup-neck-adrenaline.png'))
        print('Captured v57-1-windup-neck-adrenaline.png')

        # === SCENARIO 2: Vestibular Equilibrium Hit + Live #doc with ZERO SPOILERS ===
        start_fight(seeds['sVest']['seed'], 5)
        page.click('#speed-seg button[data-speed="4"]')
        target_v = seeds['sVest']['slapN']
        if target_v == 1:
            # El primer «Siguiente» reproduce el sorteo de moneda: pasarlo antes de buscar el #doc del golpe 1
            page.click('#btn-next')
            page.wait_for_function("() => !document.querySelector('#btn-next').disabled || window.__psim.finished", timeout=35000)
        captured_vest = False
        for _ in range(target_v + 6):
            log_n = page.locator('#log li.slap').count()
            if log_n >= target_v - 1:
                page.click('#speed-seg button[data-speed="1"]')
                page.click('#btn-next')
                page.wait_for_function("() => { const d = document.querySelector('#doc'); return d && !d.classList.contains('hidden') && d.innerText.includes('⏳'); }", timeout=45000)
                rep_txt = page.locator('#report').inner_text()
                log_last = page.locator('#log li.slap').last.inner_text()
                tele_txt = page.locator('#telemetry-svg').inner_text()
                assert 'Vértigo vestibular' in rep_txt, f'Report missing vestibular hit! {rep_txt[:400]}'
                assert '⏳ En curso' in rep_txt or '⏳ Evaluando' in rep_txt, 'Report spoiled during #doc!'
                assert 'Detiene el combate (TKO)' not in rep_txt, 'Report spoiled TKO verdict during #doc!'
                assert '⏳ evaluación en curso' in log_last, f'Log spoiled during #doc! {log_last}'
                assert 'TKO' not in tele_txt and 'KO' not in tele_txt, f'Telemetry spoiled TKO/KO during #doc! {tele_txt}'
                assert page.evaluate("() => document.documentElement.scrollWidth - window.innerWidth") <= 0
                page.evaluate("() => window.scrollTo(0, 720)")
                page.screenshot(path=os.path.join(SHOT_DIR, 'v57-2-vestibular-doc-nospoiler.png'))
                print('Captured v57-2-vestibular-doc-nospoiler.png (ZERO spoilers verified!)')
                captured_vest = True
                break
            if page.locator('#btn-next').is_enabled():
                page.click('#btn-next')
            page.wait_for_function("() => !document.querySelector('#btn-next').disabled || window.__psim.finished", timeout=35000)
        assert captured_vest, 'Did not capture vestibular #doc mid-evaluation!'

        # === SCENARIO 3: Corner Stoppage (Tirar la toalla) + Medical Summary ===
        start_fight(seeds['sCorner']['seed'], 5)
        page.click('#btn-skip')
        page.wait_for_function("() => window.__psim.finished", timeout=15000)
        log_all = page.locator('#log').inner_text()
        assert 'PARADA DE ESQUINA' in log_all or 'tira la toalla' in log_all, f'Corner stoppage missing from log: {log_all[-300:]}'
        page.click('#btn-summary')
        page.wait_for_selector('#view-summary.active .sum-head')
        sum_txt = page.locator('#summary').inner_text()
        assert 'TKO (Parada de esquina)' in sum_txt, f'Summary missing TKO (Parada de esquina): {sum_txt[:400]}'
        assert 'Estabilidad de cuello' in sum_txt and 'Impactos vestibulares' in sum_txt, 'Summary missing v5.7 medical rows'
        assert 'Parada preventiva de esquina' in sum_txt, 'Summary missing protective corner-stoppage medical note'
        assert page.evaluate("() => document.documentElement.scrollWidth - window.innerWidth") <= 0
        page.evaluate("() => window.scrollTo(0, 200)")
        page.screenshot(path=os.path.join(SHOT_DIR, 'v57-3-corner-stoppage-summary.png'))
        print('Captured v57-3-corner-stoppage-summary.png')

        assert not errors, f'JS errors detected: {errors}'
        print('ALL v5.7 HEADLESS CHECKS PASSED (0 JS errors, hscroll=0)!')
        b.close()
finally:
    if srv:
        srv.terminate()
