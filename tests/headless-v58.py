import os, sys, json, time, subprocess
from playwright.sync_api import sync_playwright

PORT = 8758
URL = os.environ.get('PSIM_URL', f'http://127.0.0.1:{PORT}/')
SHOT_DIR = '/workspace/power-slap-sim-shots'
os.makedirs(SHOT_DIR, exist_ok=True)

srv = None
if URL.startswith(f'http://127.0.0.1:{PORT}'):
    srv = subprocess.Popen(
        [sys.executable, '-m', 'http.server', str(PORT), '--bind', '127.0.0.1'],
        cwd='/workspace/power-slap-sim',
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )
    time.sleep(0.6)

errors = []
try:
    with sync_playwright() as p:
        b = p.chromium.launch()
        ctx = b.new_context(
            viewport={'width': 1440, 'height': 900},
            locale='es-ES',
            timezone_id='Atlantic/Canary',
        )
        page = ctx.new_page()
        page.on('pageerror', lambda e: errors.append(f'pageerror: {e}'))
        page.on('console', lambda m: errors.append(f'console.{m.type}: {m.text}') if m.type == 'error' else None)

        page.goto(URL, wait_until='networkidle')
        page.wait_for_function("window.__psim && window.__psim.ready", timeout=15000)

        # 1. Version & SW check
        badge = page.locator('.ver').first.inner_text().strip()
        assert badge.startswith(('v5.', 'v6.')), f'Expected badge v5.x/v6.x, got {badge}'
        sw_txt = page.evaluate("() => fetch('sw.js').then(r => r.text())")
        assert ('power-slap-sim-v5.' in sw_txt or 'power-slap-sim-v6.' in sw_txt), 'sw.js missing power-slap-sim-v5.x/v6.x'
        hscroll = page.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
        assert hscroll <= 0, f'Initial hscroll={hscroll}'

        # 2. Setup form check (mouthguard select)
        page.click('#tabs-top [data-view="setup"]')
        page.wait_for_selector('#view-setup.active')
        mg_opts = page.evaluate("() => Array.from(document.querySelectorAll('#f0-mouthguard option')).map(o => o.value)")
        assert 'custom' in mg_opts and 'standard' in mg_opts, f'Missing mouthguard options: {mg_opts}'

        # Fill two fighters in Setup (weights near Light Heavyweight 93 kg limit to trigger realistic weight cut)
        page.fill('#f0-name', 'Iván Toro')
        page.select_option('#f0-sex', 'M')
        page.fill('#f0-age', '29')
        page.fill('#f0-height', '185')
        page.fill('#f0-weight', '92.8')
        page.fill('#f0-bodyFat', '14')
        page.select_option('#f0-dom', 'D')
        page.select_option('#f0-mouthguard', 'custom')
        page.select_option('#f0-exp', '4')

        page.fill('#f1-name', 'Marco Roca')
        page.select_option('#f1-sex', 'M')
        page.fill('#f1-age', '31')
        page.fill('#f1-height', '183')
        page.fill('#f1-weight', '92.9')
        page.fill('#f1-bodyFat', '16')
        page.select_option('#f1-dom', 'I')
        page.select_option('#f1-mouthguard', 'standard')
        page.select_option('#f1-exp', '3')

        # 3. Verify all 5 v5.8 engine mechanics + find deterministic seeds
        eng = page.evaluate("""() => {
            const A = PSim.normalize({ name: 'Iván Toro', sex: 'M', age: 29, height: 185, weight: 92.8, bodyFat: 14, dom: 'D', mouthguard: 'custom', exp: 4 });
            const B = PSim.normalize({ name: 'Marco Roca', sex: 'M', age: 31, height: 183, weight: 92.9, bodyFat: 16, dom: 'I', mouthguard: 'standard', exp: 3 });

            const stats = { cuts: 0, cutman: 0, cutTko: 0, rfShort: 0, rfLong: 0, mgDisp: 0, mgPause: 0, dehyd: 0 };
            let sCutTko = null, sRfMg = null;

            for (let s = 1; s <= 400; s++) {
                const sim = PSim.simulateFight(A, B, { rounds: 5, seed: s, init: [{ careerConcLoad: 0 }, { careerConcLoad: 0 }] });
                const t0 = sim.events[0];
                if (t0.weightCut && (t0.weightCut[0].hydration < 92 || t0.weightCut[1].hydration < 92)) stats.dehyd++;
                let slapN = 0;
                for (const ev of sim.events) {
                    if (ev.type === 'cutman') stats.cutman++;
                    if (ev.type === 'slap') {
                        slapN++;
                        if (ev.range && ev.range.id === 'short') stats.rfShort++;
                        if (ev.range && ev.range.id === 'long') stats.rfLong++;
                        if (ev.report && ev.report.cutOpened) stats.cuts++;
                        if (ev.report && ev.report.mgDisplaced) stats.mgDisp++;
                        if (ev.report && ev.report.mgPauseSec > 0) stats.mgPause++;
                        if (ev.outcome && ev.outcome.kind === 'TKO_CUT') {
                            stats.cutTko++;
                            if (!sCutTko && ev.report.cutSev >= 66) sCutTko = { seed: s, slapN };
                        }
                        if (!sRfMg && ev.range && ev.range.id !== 'clean' && ev.report && ev.report.mgDisplaced) {
                            sRfMg = { seed: s, slapN, rangeId: ev.range.id };
                        }
                    }
                }
            }

            // Verify Career Concussion Load lowers concussion threshold permanently
            const sLow = PSim.simulateFight(A, B, { rounds: 3, seed: 42, init: [{ careerConcLoad: 0 }, { careerConcLoad: 0 }] });
            const sHigh = PSim.simulateFight(A, B, { rounds: 3, seed: 42, init: [{ careerConcLoad: 0 }, { careerConcLoad: 75 }] });
            const hitLow = sLow.events.find(e => e.type === 'slap' && e.receiver === 1);
            const hitHigh = sHigh.events.find(e => e.type === 'slap' && e.receiver === 1);
            const careerLowersThr = !!(hitLow && hitHigh && hitHigh.report.concRisk > hitLow.report.concRisk);

            // Verify PCareer.concussionLoad on legacy (0) vs damaged (>20)
            const legacyLoad = PCareer.concussionLoad({ w: 0, l: 0, d: 0 });
            const heavyLoad = PCareer.concussionLoad({ locs: 2, conc: 3, koL: 2, totalDamage: 240, history: [{ res: 'L', method: 'KO' }, { res: 'L', method: 'TKO (Corte)' }] });

            return { stats, sCutTko, sRfMg, careerLowersThr, legacyLoad, heavyLoad };
        }""")
        print('v5.8 Engine & seeds:', json.dumps(eng))
        st = eng['stats']
        assert st['cuts'] > 0 and st['cutman'] > 0 and st['cutTko'] > 0, f'Missing cut mechanics: {st}'
        assert st['rfShort'] > 0 and st['rfLong'] > 0, f'Missing range finding: {st}'
        assert st['mgDisp'] > 0 and st['mgPause'] > 0, f'Missing mouthguard mechanics: {st}'
        assert st['dehyd'] > 0, f'Missing weight cut dehydration: {st}'
        assert eng['careerLowersThr'], 'Career concussion load did not lower concussion threshold'
        assert eng['legacyLoad'] == 0 and eng['heavyLoad'] > 20, f'Bad concussionLoad: {eng["legacyLoad"]}, {eng["heavyLoad"]}'
        assert eng['sCutTko'] is not None, 'No TKO_CUT seed found'
        assert eng['sRfMg'] is not None, 'No RangeFinding + Mouthguard seed found'

        def start_seeded(seed, rounds=5):
            page.click('#tabs-top [data-view="setup"]')
            page.wait_for_selector('#view-setup.active')
            page.select_option('#opt-rounds', str(rounds))
            page.fill('#opt-seed', str(seed))
            if page.locator('#opt-faceoff').is_checked():
                page.uncheck('#opt-faceoff')
            page.click('#btn-start')
            page.wait_for_selector('#view-fight.active')

        # === SCENARIO 1: Live TKO (Corte) + Visible Cut Face SVG + ZERO SPOILERS during #doc ===
        start_seeded(eng['sCutTko']['seed'], 5)
        hmeta0 = page.locator('#hmeta0').inner_text()
        hmeta1 = page.locator('#hmeta1').inner_text()
        assert 'Hidr.' in hmeta0 and 'A medida' in hmeta0, f'Missing HUD meta 0: {hmeta0}'
        assert 'Hidr.' in hmeta1 and 'Estándar' in hmeta1, f'Missing HUD meta 1: {hmeta1}'

        page.click('#speed-seg button[data-speed="4"]')
        target_cut = eng['sCutTko']['slapN']
        captured_doc = False
        for _ in range(target_cut + 8):
            log_n = page.locator('#log li.slap').count()
            if log_n >= target_cut - 1:
                page.click('#speed-seg button[data-speed="2"]')
                for _attempt in range(4):
                    if page.locator('#btn-next').is_enabled():
                        page.click('#btn-next')
                    page.wait_for_function("""() => {
                        const d = document.querySelector('#doc');
                        const docOpen = d && !d.classList.contains('hidden') && d.innerText.includes('Control de corte y hemorragia') && d.innerText.includes('⏳');
                        const nextReady = !document.querySelector('#btn-next').disabled;
                        return docOpen || nextReady || window.__psim.finished;
                    }""", timeout=45000)
                    if page.evaluate("() => { const d = document.querySelector('#doc'); return !!(d && !d.classList.contains('hidden') && d.innerText.includes('Control de corte y hemorragia') && d.innerText.includes('⏳')); }"):
                        break

                doc_txt = page.locator('#doc').inner_text()
                rep_txt = page.locator('#report').inner_text()
                log_last = page.locator('#log li.slap').last.inner_text()
                tel_txt = page.locator('#telemetry-svg').inner_text()
                face_cuts = page.evaluate("""() => Array.from(document.querySelectorAll('svg[data-cut-sev]')).map(s => ({
                    cutSev: Number(s.getAttribute('data-cut-sev') || 0),
                    cutZone: s.getAttribute('data-cut-zone') || '',
                    cutSide: s.getAttribute('data-cut-side') || ''
                }))""")

                assert 'Control de corte y hemorragia' in doc_txt, 'Doc missing cut evaluation item'
                assert 'TKO (Corte)' not in rep_txt and 'Detiene el combate' not in rep_txt, f'SPOILER in #report during #doc: {rep_txt[:350]}'
                assert '⏳ evaluación en curso' in log_last and 'TKO' not in log_last, f'SPOILER in #log during #doc: {log_last}'
                assert 'TKO' not in tel_txt and 'KO' not in tel_txt, f'SPOILER in #telemetry-svg during #doc: {tel_txt}'
                assert any(f['cutSev'] >= 18 for f in face_cuts), f'No facial cut rendered in faces.js SVG: {face_cuts}'
                assert page.evaluate("() => document.documentElement.scrollWidth - window.innerWidth") <= 0

                page.evaluate("() => window.scrollTo(0, 640)")
                page.screenshot(path=os.path.join(SHOT_DIR, 'v58-1-cut-doc-nospoiler.png'))
                print('Captured v58-1-cut-doc-nospoiler.png (face_cuts=', face_cuts, ', ZERO spoilers verified!)')
                captured_doc = True
                break
            if page.locator('#btn-next').is_enabled():
                page.click('#btn-next')
            page.wait_for_function("() => !document.querySelector('#btn-next').disabled || window.__psim.finished", timeout=35000)
        assert captured_doc, 'Did not capture TKO (Corte) #doc mid-evaluation!'

        # Finish the TKO (Corte) fight and verify medical summary
        page.click('#speed-seg button[data-speed="4"]')
        page.wait_for_function("() => window.__psim.finished", timeout=30000)
        page.click('#btn-summary')
        page.wait_for_selector('#view-summary.active .sum-head')
        sum_txt = page.locator('#summary').inner_text()
        assert 'TKO (Corte)' in sum_txt, f'Summary missing TKO (Corte): {sum_txt[:400]}'
        assert 'Corte / puntos de sutura' in sum_txt, 'Summary missing cut/stitches row'
        assert 'Hidratación (corte de peso)' in sum_txt, 'Summary missing hydration row'
        assert 'Protector bucal' in sum_txt, 'Summary missing mouthguard row'
        assert 'Carga neurológica de carrera' in sum_txt, 'Summary missing career concussion load row'
        assert page.evaluate("() => document.documentElement.scrollWidth - window.innerWidth") <= 0
        page.evaluate("() => window.scrollTo(0, 940)")
        page.screenshot(path=os.path.join(SHOT_DIR, 'v58-2-summary-v58.png'))
        print('Captured v58-2-summary-v58.png')

        # === SCENARIO 2: Range Finding + Mouthguard Displacement in Live DOM ===
        # Marco Roca is now on real-time medical suspension after TKO (Corte) — use two fresh fighters with same stats
        page.click('#tabs-top [data-view="setup"]')
        page.wait_for_selector('#view-setup.active')
        page.locator('.fcard').nth(0).locator('[data-act="clear"]').click()
        page.locator('.fcard').nth(1).locator('[data-act="clear"]').click()
        page.fill('#f0-name', 'Diego Acero'); page.select_option('#f0-sex', 'M'); page.fill('#f0-age', '29'); page.fill('#f0-height', '185'); page.fill('#f0-weight', '92.8'); page.fill('#f0-bodyFat', '14'); page.select_option('#f0-dom', 'D'); page.select_option('#f0-mouthguard', 'custom'); page.select_option('#f0-exp', '4')
        page.fill('#f1-name', 'Hugo Maza'); page.select_option('#f1-sex', 'M'); page.fill('#f1-age', '31'); page.fill('#f1-height', '183'); page.fill('#f1-weight', '92.9'); page.fill('#f1-bodyFat', '16'); page.select_option('#f1-dom', 'I'); page.select_option('#f1-mouthguard', 'standard'); page.select_option('#f1-exp', '3')
        start_seeded(eng['sRfMg']['seed'], 5)
        page.click('#speed-seg button[data-speed="4"]')
        target_rf = eng['sRfMg']['slapN']
        for _ in range(target_rf + 8):
            log_n = page.locator('#log li.slap').count()
            if log_n >= target_rf:
                break
            if page.locator('#btn-next').is_enabled():
                page.click('#btn-next')
            page.wait_for_function("() => !document.querySelector('#btn-next').disabled || window.__psim.finished", timeout=35000)

        tbar_txt = page.locator('#tactic-bar').inner_text()
        rep_rf = page.locator('#report').inner_text()
        assert 'GOLPE CORTO' in tbar_txt or 'GOLPE LARGO' in tbar_txt, f'Range Finding missing in #tactic-bar: {tbar_txt}'
        assert 'Protector bucal' in rep_rf and 'DESPLAZADO' in rep_rf, f'Mouthguard displacement missing in #report: {rep_rf[:500]}'

        # === SCENARIO 3: Profile Modal (Career Concussion Load + Mouthguard) + Export/Import JSON ===
        page.click('#tabs-top [data-view="setup"]')
        page.wait_for_selector('#view-setup.active')
        page.locator('#library [data-fighter-profile="Marco Roca"]').first.click()
        page.wait_for_selector('#profile-overlay:not(.hidden)')
        prof_txt = page.locator('#profile-overlay').inner_text()
        assert 'carga de carrera' in prof_txt.lower(), f'Profile modal missing Carga de carrera: {prof_txt[:400]}'
        assert 'protector bucal' in prof_txt.lower(), f'Profile modal missing Protector bucal: {prof_txt[:400]}'
        assert page.evaluate("() => document.documentElement.scrollWidth - window.innerWidth") <= 0
        page.screenshot(path=os.path.join(SHOT_DIR, 'v58-3-profile-career-load.png'))
        print('Captured v58-3-profile-career-load.png')

        # Export / Import JSON round-trip check
        rt = page.evaluate("""() => {
            const raw = JSON.stringify(PCareer.snapshot());
            const parsed = JSON.parse(raw);
            const c = (parsed.fighters || []).find(x => x.data && x.data.name === 'Marco Roca');
            if (!c) return { ok: false, reason: 'Marco Roca missing from snapshot' };
            const before = PCareer.concussionLoad(c);
            PCareer.load(parsed);
            const afterObj = PCareer.list().find(x => x.data && x.data.name === 'Marco Roca');
            const after = PCareer.concussionLoad(afterObj);
            return { ok: !!(afterObj && afterObj.data.mouthguard === 'standard' && before === after && after > 0), before, after, mg: afterObj && afterObj.data.mouthguard };
        }""")
        print('Export/Import JSON round-trip:', rt)
        assert rt['ok'], f'Export/Import failed: {rt}'

        assert not errors, f'JS errors detected: {errors}'
        print('ALL v5.8 HEADLESS CHECKS PASSED (0 JS errors, hscroll=0)!')
        b.close()
finally:
    if srv:
        srv.terminate()
        srv.wait()
