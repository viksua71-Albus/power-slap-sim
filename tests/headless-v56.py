import os, sys, time, subprocess
from playwright.sync_api import sync_playwright

URL = os.environ.get('PSIM_URL', 'http://127.0.0.1:8156/')
SHOT_DIR = '/workspace/power-slap-sim-shots'
os.makedirs(SHOT_DIR, exist_ok=True)

CSV = """Nombre;Altura;Peso;Edad
Carlos Martillo;186;108;29
Mikael Yunque;189;112;31
Diego Acero;181;84;27
Lucas Roca;182;85;28"""

srv = None
if URL.startswith('http://127.0.0.1:8156'):
    srv = subprocess.Popen(
        [sys.executable, '-m', 'http.server', '8156', '--bind', '127.0.0.1'],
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
        assert badge.startswith('v5.'), f'Expected badge v5.6, got {badge}'
        sw_txt = page.evaluate("() => fetch('sw.js').then(r => r.text())")
        assert 'power-slap-sim-v5.' in sw_txt, 'sw.js missing power-slap-sim-v5.6'
        hscroll = page.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
        assert hscroll <= 0, f'Initial horizontal scroll: {hscroll}'

        # 2. Import 4 fighters via bulk CSV into library
        page.click('#tabs-top [data-view="setup"]')
        page.click('#btn-bulk')
        page.wait_for_selector('#bulk-text')
        page.fill('#bulk-text', CSV)
        page.uncheck('#bulk-auto-t')
        page.click('#bulk-save')
        page.wait_for_selector('#library .lrow')

        # 3. Find deterministic seeds for the 3 rich v5.6 scenarios using the actual library fighters
        seeds = page.evaluate("""() => {
          const P = window.PSim, L = window.PCareer.list();
          const a = L.find(x => x.data.name === 'Carlos Martillo').data;
          const b = L.find(x => x.data.name === 'Mikael Yunque').data;
          const c = L.find(x => x.data.name === 'Diego Acero').data;
          const d = L.find(x => x.data.name === 'Lucas Roca').data;
          let sHud = null, sEye = null, s5R = null;
          let stats = { chinDrop: 0, groggy: 0, weakSwitch: 0, oppositeSide: 0, eye55: 0, eye85: 0, eyeTko: 0 };
          for (let s = 1; s <= 500; s++) {
            const sim = P.simulateFight(a, b, { rounds: 5, seed: s });
            const slaps = sim.events.filter(e => e.type === 'slap');
            if (slaps.some(e => e.state.chin[0] < 65 || e.state.chin[1] < 65)) stats.chinDrop++;
            if (slaps.some(e => e.strikerGroggy || e.receiverGroggy)) stats.groggy++;
            if (slaps.some(e => e.handSwitch || e.weakHand)) stats.weakSwitch++;
            if (slaps.some(e => e.weakHand && e.side === 'derecha')) stats.oppositeSide++;
            if (slaps.some(e => Math.max(e.report.eyeSwellingL, e.report.eyeSwellingR) >= 55)) stats.eye55++;
            if (slaps.some(e => Math.max(e.report.eyeSwellingL, e.report.eyeSwellingR) >= 85)) stats.eye85++;
            if (slaps.some(e => e.eyeObstructed)) stats.eyeTko++;
            if (!sHud) {
              const idx = slaps.findIndex(e => (e.state.weakHand[0] || e.state.weakHand[1]) && (e.state.chin[0] < 65 || e.state.chin[1] < 65) && (e.strikerGroggy || e.receiverGroggy || e.state.groggy[0] || e.state.groggy[1]));
              if (idx >= 2 && idx < slaps.length - 1) sHud = { seed: s, slapN: slaps[idx].n };
            }
            if (!sEye) {
              const idx = slaps.findIndex(e => e.check && Math.max(e.report.eyeSwellingL, e.report.eyeSwellingR) >= 85 && e.eyeObstructed);
              if (idx >= 0) sEye = { seed: s, slapN: slaps[idx].n };
            }
            if (sHud && sEye && stats.oppositeSide > 0 && s >= 120) break;
          }
          for (let s = 1; s <= 400; s++) {
            const sim = P.simulateFight(c, d, { rounds: 5, seed: s });
            if (sim.result.round >= 5 && sim.result.detail === 'decision') {
              s5R = { seed: s };
              break;
            }
          }
          return { sHud, sEye, s5R, stats };
        }""")
        print('v5.6 Engine & seeds:', seeds)
        st = seeds['stats']
        assert st['chinDrop'] > 0 and st['groggy'] > 0 and st['weakSwitch'] > 0 and st['oppositeSide'] > 0 and st['eye55'] > 0 and st['eye85'] > 0 and st['eyeTko'] > 0, f'Engine missing mechanic: {st}'
        assert seeds['sHud'] and seeds['sEye'] and seeds['s5R']

        def start_fight(red_name, blue_name, seed, rounds=5):
            page.click('#tabs-top [data-view="setup"]')
            page.wait_for_selector('#view-setup.active')
            page.locator('#library .lrow', has_text=red_name).locator('[data-a="red"]').click()
            page.locator('#library .lrow', has_text=blue_name).locator('[data-a="blue"]').click()
            page.select_option('#opt-rounds', str(rounds))
            page.fill('#opt-seed', str(seed))
            if page.locator('#opt-faceoff').is_checked():
                page.uncheck('#opt-faceoff')
            page.click('#btn-start')
            page.wait_for_selector('#view-fight.active')

        # === SCENARIO 1: 5-round Championship HUD (Chin Integrity, Weak Hand, Groggy, Telemetry) ===
        start_fight('Carlos Martillo', 'Mikael Yunque', seeds['sHud']['seed'], 5)
        assert page.locator('#opt-title-5r').is_checked(), '#opt-title-5r should be checked for 5-round fight'
        assert page.locator('#title-banner').is_visible(), '#title-banner should be visible for 5-round fight'
        assert page.locator('#chin0').is_visible() and page.locator('#chin1').is_visible(), '🦴 Mandíbula bar must be visible'

        page.click('#speed-seg button[data-speed="4"]')
        for _ in range(seeds['sHud']['slapN'] + 8):
            cur = page.evaluate("""() => {
              const txt = document.querySelector('#huds')?.innerText || '';
              return {
                hasWeak: txt.includes('MANO DÉBIL') || txt.includes('(forzada)'),
                hasGroggy: txt.includes('Groggy'),
                ch0: document.querySelector('#chint0')?.innerText || '',
                ch1: document.querySelector('#chint1')?.innerText || '',
                done: window.__psim.finished
              };
            }""")
            if cur['hasWeak'] and (cur['hasGroggy'] or 'frágil' in cur['ch0'] or 'frágil' in cur['ch1'] or 'tocada' in cur['ch0'] or 'tocada' in cur['ch1']):
                break
            if cur['done']:
                break
            if page.locator('#btn-next').is_enabled():
                page.click('#btn-next')
            page.wait_for_function("() => !document.querySelector('#btn-next').disabled || window.__psim.finished", timeout=35000)

        huds_txt = page.locator('#huds').inner_text()
        assert 'Mandíbula' in huds_txt, 'HUD missing Mandíbula'
        assert 'MANO DÉBIL' in huds_txt or '(forzada)' in huds_txt, f'HUD missing weak hand badge: {huds_txt}'
        hscroll1 = page.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
        assert hscroll1 <= 0, f'Horizontal scroll in Scenario 1: {hscroll1}'
        page.evaluate("() => window.scrollTo(0, 260)")
        page.screenshot(path=os.path.join(SHOT_DIR, 'v56-1-title-5rounds-hud.png'))
        print('Captured v56-1-title-5rounds-hud.png')

        # Verify toggle #opt-title-5r works dynamically (5 -> 3 -> 5)
        page.uncheck('#opt-title-5r')
        page.wait_for_timeout(150)
        assert page.evaluate("() => window.__psim.sim.rounds") == 3, 'Unchecking #opt-title-5r should switch to 3 rounds'
        page.check('#opt-title-5r')
        page.wait_for_timeout(150)
        assert page.evaluate("() => window.__psim.sim.rounds") == 5, 'Checking #opt-title-5r should switch to 5 rounds'

        # === SCENARIO 2: Eye Swelling >= 85% + Live #doc medical check with ZERO SPOILERS ===
        start_fight('Carlos Martillo', 'Mikael Yunque', seeds['sEye']['seed'], 5)
        page.click('#speed-seg button[data-speed="4"]')
        target_n = seeds['sEye']['slapN']
        captured_doc = False
        for _ in range(target_n + 8):
            log_n = page.locator('#log li.slap').count()
            if log_n >= target_n - 1:
                page.click('#speed-seg button[data-speed="1"]')
                page.click('#btn-next')
                page.wait_for_function("() => { const d = document.querySelector('#doc'); return d && !d.classList.contains('hidden') && d.innerText.includes('⏳'); }", timeout=45000)
                rep_txt = page.locator('#report').inner_text()
                log_last = page.locator('#log li.slap').last.inner_text()
                assert '⏳ En curso' in rep_txt or '⏳ Evaluando' in rep_txt, f'Report spoiled during #doc! {rep_txt[:300]}'
                assert 'Detiene el combate (TKO)' not in rep_txt, 'Report spoiled TKO verdict during #doc!'
                assert '⏳ evaluación en curso' in log_last, f'Log spoiled during #doc! {log_last}'
                assert 'médico: parada' not in log_last, 'Log spoiled medical stop during #doc!'
                eye_attrs = page.evaluate("""() => {
                  const svg = document.querySelector('#report .live-face svg');
                  if (!svg) return null;
                  return { l: +svg.getAttribute('data-eye-sw-l'), r: +svg.getAttribute('data-eye-sw-r'), shut: !!svg.querySelector('.inj-eye-shut') };
                }""")
                assert eye_attrs and max(eye_attrs['l'], eye_attrs['r']) >= 85 and eye_attrs['shut'], f'Expected swollen-shut eye SVG >=85%, got {eye_attrs}'
                tele_txt = page.locator('#telemetry-svg').inner_text()
                assert 'TKO' not in tele_txt and 'KO' not in tele_txt, f'Telemetry spoiled TKO/KO during #doc! {tele_txt}'
                page.evaluate("() => window.scrollTo(0, 740)")
                page.screenshot(path=os.path.join(SHOT_DIR, 'v56-2-eye-swelling-doc.png'))
                print('Captured v56-2-eye-swelling-doc.png with ZERO spoilers & eye_attrs:', eye_attrs)
                captured_doc = True
                break
            if page.locator('#btn-next').is_enabled():
                page.click('#btn-next')
            page.wait_for_function("() => !document.querySelector('#btn-next').disabled || window.__psim.finished", timeout=35000)
        assert captured_doc, 'Did not capture #doc mid-evaluation!'

        # === SCENARIO 3: Full 5-Round Championship Scorecards (R1..R5) + Medical Summary ===
        start_fight('Diego Acero', 'Lucas Roca', seeds['s5R']['seed'], 5)
        page.click('#btn-skip')
        page.wait_for_function("() => window.__psim.finished", timeout=15000)
        page.click('#btn-summary')
        page.wait_for_selector('#view-summary.active #judges-panel')
        rows = page.locator('#judges-panel tbody tr').count()
        assert rows >= 5, f'Expected at least 5 round rows (R1..R5) in #judges-panel, got {rows}'
        sum_txt = page.locator('#summary').inner_text()
        assert 'Integridad de mandíbula' in sum_txt and 'Inflamación ocular' in sum_txt, 'Summary missing v5.6 medical rows'
        hscroll3 = page.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
        assert hscroll3 <= 0, f'Horizontal scroll in Scenario 3: {hscroll3}'
        page.locator('#judges-panel').scroll_into_view_if_needed()
        page.screenshot(path=os.path.join(SHOT_DIR, 'v56-3-5round-scorecards.png'))
        print('Captured v56-3-5round-scorecards.png with', rows, 'rounds')

        assert not errors, f'JS errors detected: {errors}'
        print('ALL v5.6 HEADLESS CHECKS PASSED (0 JS errors, hscroll=0)!')
        b.close()
finally:
    if srv:
        srv.terminate()
