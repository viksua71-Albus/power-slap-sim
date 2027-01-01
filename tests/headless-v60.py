import http.server
import json
import os
import socketserver
import threading
import time
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path('/workspace/power-slap-sim')
SHOTS = Path('/workspace/power-slap-sim-shots')
SHOTS.mkdir(parents=True, exist_ok=True)


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)
    def log_message(self, format, *args):
        pass


def start_server():
    httpd = socketserver.TCPServer(('127.0.0.1', 0), QuietHandler)
    port = httpd.server_address[1]
    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()
    return httpd, port


def assert_hscroll_zero(page, label):
    hs = page.evaluate("() => document.documentElement.scrollWidth - document.documentElement.clientWidth")
    assert hs <= 0, f'Horizontal scroll detected ({hs}px) at {label}'


def run():
    httpd, port = start_server()
    url = f'http://127.0.0.1:{port}/index.html'
    errors = []

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        ctx = browser.new_context(viewport={'width': 1440, 'height': 900}, timezone_id='Atlantic/Canary')
        page = ctx.new_page()
        page.on('pageerror', lambda e: errors.append(f'pageerror: {e}'))
        page.on('console', lambda m: errors.append(f'console.{m.type}: {m.text}') if m.type == 'error' else None)

        page.goto(url, wait_until='networkidle')
        page.evaluate("() => window.__psim.ready")

        # 1. Version, cache, asset query string
        ver = page.locator('.ver').first.inner_text().strip()
        assert ver == 'v6.2.1', f'Expected v6.1, got {ver}'
        sw_txt = page.evaluate("() => fetch('sw.js').then(r => r.text())")
        assert 'power-slap-sim-v6.2.1' in sw_txt and '?v=6.2.1' in sw_txt, 'sw.js not on v6.1'
        html_txt = page.evaluate("() => fetch('index.html').then(r => r.text())")
        assert '?v=6.2.1' in html_txt and '?v=5.9' not in html_txt, 'index.html not on ?v=6.1.1'
        assert_hscroll_zero(page, 'initial')

        # 2. Engine-level verification of all 5 mechanics
        eng = page.evaluate("""() => {
          const S = window.PSim;
          const baseA = { name: 'A', sex: 'M', age: 29, height: 184, weight: 102, hand: 'right', strength: 88, chin: 76, technique: 82, neck: 78, endurance: 76, mouthguard: 'custom' };
          const baseB = { name: 'B', sex: 'M', age: 30, height: 182, weight: 98, hand: 'right', strength: 84, chin: 74, technique: 78, neck: 75, endurance: 72, mouthguard: 'standard' };
          const stats = { whip: 0, rigid: 0, whipSpd: [], rigidSpd: [], whipAng: [], rigidAng: [], slips: 0, wipes: 0, biteFirm: [], biteComp: [], slipRefFoul: 0 };
          for (let i = 0; i < 120; i++) {
            const sim = S.simulateFight(baseA, baseB, { rounds: 5, seed: 1000 + i, init: [{ damage: 0 }, { damage: 0 }] });
            for (const ev of sim.events) {
              if (ev.type === 'mat_wipe') stats.wipes++;
              if (ev.type !== 'slap') continue;
              if (ev.armStyle && ev.armStyle.id === 'whip') { stats.whip++; stats.whipSpd.push(ev.report.handSpeed); stats.whipAng.push(ev.report.alpha); }
              if (ev.armStyle && ev.armStyle.id === 'rigid') { stats.rigid++; stats.rigidSpd.push(ev.report.handSpeed); stats.rigidAng.push(ev.report.alpha); }
              if (ev.matSlip && ev.matSlip.slipped) {
                stats.slips++;
                if (ev.step) stats.slipRefFoul++;
              }
              if (ev.bite) {
                if (ev.bite.pct >= 75) stats.biteFirm.push(ev.report.concRisk);
                else if (ev.bite.pct < 55) stats.biteComp.push(ev.report.concRisk);
              }
            }
          }
          // koFear comparison
          let fl0 = 0, fl80 = 0, st0 = 0, st80 = 0;
          for (let i = 0; i < 120; i++) {
            const s0 = S.simulateFight(baseA, baseB, { rounds: 5, seed: 2000 + i, init: [{ koFear: 0 }, { koFear: 0 }] });
            const s8 = S.simulateFight(baseA, baseB, { rounds: 5, seed: 2000 + i, init: [{ koFear: 80 }, { koFear: 80 }] });
            for (const ev of s0.events) if (ev.type === 'slap') { if (ev.flinch) fl0++; if (ev.step) st0++; }
            for (const ev of s8.events) if (ev.type === 'slap') { if (ev.flinch) fl80++; if (ev.step) st80++; }
          }
          const avg = (a) => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
          return {
            whip: stats.whip, rigid: stats.rigid,
            whipSpd: +avg(stats.whipSpd).toFixed(2), rigidSpd: +avg(stats.rigidSpd).toFixed(2),
            whipAng: +avg(stats.whipAng).toFixed(0), rigidAng: +avg(stats.rigidAng).toFixed(0),
            slips: stats.slips, wipes: stats.wipes, slipRefFoul: stats.slipRefFoul,
            biteFirmConc: +avg(stats.biteFirm).toFixed(2), biteCompConc: +avg(stats.biteComp).toFixed(2),
            fl0, fl80, st0, st80
          };
        }""")
        print('ENGINE v6.0:', json.dumps(eng))
        assert eng['whip'] > 20 and eng['rigid'] > 20, f'Expected both arm styles: {eng}'
        assert eng['whipSpd'] > eng['rigidSpd'] and eng['whipAng'] > eng['rigidAng'], f'Whip physics not faster/more angular: {eng}'
        assert eng['slips'] > 10 and eng['wipes'] > 5, f'Expected wet mat slips and wipes: {eng}'
        assert eng['biteCompConc'] > eng['biteFirmConc'], f'Expected compromised bite to raise concRisk: {eng}'
        assert eng['fl80'] > eng['fl0'] and eng['st80'] > eng['st0'], f'Expected koFear to raise flinch & stepping: {eng}'

        # 3. Verify koFear career decay, old-profile default 0, JSON export/import round-trip
        kf_check = page.evaluate("""() => {
          const CAR = window.PCareer;
          const oldId = CAR.upsert({ name: 'Veterano Antiguo', sex: 'M', age: 33, height: 181, weight: 92, strength: 78, chin: 76, technique: 75, neck: 74, endurance: 75 }).id;
          const old0 = CAR.koFear(CAR.get(oldId));
          CAR.applyFight(oldId, { damage: 75, inj: { concEvents: 1, loc: true, eardrums: 0, fractures: 0 }, suspensionDays: 45, handLoad: 20, shoulderEnd: 85 }, { winner: 1, method: 'KO', text: 'KO' }, 0, 'Rival KO', 'Combate');
          const afterKo = CAR.koFear(CAR.get(oldId));
          CAR.applyFight(oldId, { damage: 12, inj: { concEvents: 0, loc: false, eardrums: 0, fractures: 0 }, suspensionDays: 0, handLoad: 15, shoulderEnd: 95 }, { winner: 0, method: 'Decisión', text: 'Decisión' }, 0, 'Rival 2', 'Combate');
          const afterWin = CAR.koFear(CAR.get(oldId));
          const snap = CAR.medSuspSnapshot(); delete snap['veterano antiguo']; CAR.loadMedSusp(snap);
          const c = CAR.get(oldId); if (c) c.suspendedUntilTs = 0;
          return { old0, afterKo, afterWin };
        }""")
        with page.expect_download() as dl_info:
            page.evaluate("() => window.__psim.exportBackup()")
        bkp_path = dl_info.value.path()
        bkp = json.loads(Path(bkp_path).read_text())
        f_entry = next((x for x in bkp['career']['fighters'] if x.get('data', {}).get('name') == 'Veterano Antiguo'), None)
        assert f_entry is not None and f_entry.get('koFear') == kf_check['afterWin'], f'koFear missing in JSON export: {f_entry}'
        assert 'interimBelt' in bkp, 'interimBelt missing in JSON export'
        rt_kf = page.evaluate("""async (obj) => {
          const err = window.__psim.validateBackup(obj);
          if (err) return { err };
          await window.__psim.applyImport(obj, 'replace');
          const v = window.PCareer.list().find(c => c.data && c.data.name === 'Veterano Antiguo');
          return { err: null, koFear: v ? window.PCareer.koFear(v) : null };
        }""", bkp)
        print('KOFEAR & BACKUP:', json.dumps({**kf_check, 'rt': rt_kf}))
        assert kf_check['old0'] == 0, f'Old profile default koFear must be 0: {kf_check}'
        assert kf_check['afterKo'] > 0, f'KO loss must raise koFear: {kf_check}'
        assert kf_check['afterWin'] < kf_check['afterKo'], f'Win must decay koFear: {kf_check}'
        assert rt_kf['err'] is None and rt_kf['koFear'] == kf_check['afterWin'], f'Import round-trip failed: {rt_kf}'

        # 4. Live fight UI: HUD (#bite0, #mat0, kofear-tag), #tactic-bar, #report, #log, #telemetry-svg, ZERO SPOILERS during #doc and #ref-rev
        page.evaluate("""() => {
          const CAR = window.PCareer;
          if (!CAR.list().find(c => c.data && c.data.name === 'Rival Prueba')) {
            CAR.upsert({ name: 'Rival Prueba', sex: 'M', age: 29, height: 183, weight: 95, strength: 82, chin: 78, technique: 79, neck: 77, endurance: 77 });
          }
          document.querySelector('#tabs-top [data-view="career"]').click();
        }""")
        page.wait_for_timeout(180)
        page.evaluate("""() => {
          const cards = [...document.querySelectorAll('#career [data-id]')];
          const c0 = cards.find(c => c.textContent.includes('Veterano Antiguo'));
          const c1 = cards.find(c => c.textContent.includes('Rival Prueba'));
          if (c0) c0.querySelector('button[data-a="red"]')?.click();
          if (c1) c1.querySelector('button[data-a="blue"]')?.click();
          document.querySelector('#tabs-top [data-view="setup"]').click();
        }""")
        page.wait_for_timeout(180)
        page.check('#opt-faceoff')
        page.click('#btn-start')
        page.wait_for_selector('#faceoff-overlay:not(.hidden)', timeout=5000)
        fo_txt = page.locator('#faceoff-overlay').inner_text()
        assert 'SECUELA DE KO' in fo_txt.upper(), f'Face-off missing Secuela de KO row: {fo_txt[:200]}'
        page.click('#fo-go')

        page.wait_for_selector('#huds', state='visible', timeout=8000)
        page.click('#speed-seg button[data-speed="4"]')
        if page.locator('#btn-auto').is_visible():
            page.click('#btn-auto')

        # Wait until at least one slap completes and check zero spoilers while stepping/playing
        spoilers_checked = {'doc': 0, 'ref': 0}
        seen_ui = {'arm': False, 'bite': False, 'mat': False, 'kofear': False, 'telemetry_arm': False}
        t_start = time.time()
        shot1_taken = False
        while time.time() - t_start < 35:
            st = page.evaluate("""() => {
              const docEl = document.querySelector('#doc'); const docVis = docEl && !docEl.classList.contains('hidden') && (docEl.innerText || '').includes('Evaluando');
              const refVis = document.querySelector('#ref-ov') ? !document.querySelector('#ref-ov').classList.contains('hidden') : false;
              const rep = document.querySelector('#report').innerText || '';
              const log = document.querySelector('#log').innerText || '';
              const tac = document.querySelector('#tactic-bar').innerText || '';
              const svg = document.querySelector('#telemetry-svg').innerHTML || '';
              const hud = document.querySelector('#huds').innerText || '';
              const matWet = !!document.querySelector('#mat-wet');
              const fin = window.__psim.finished;
              return { docVis, refVis, rep, log, tac, svg, hud, matWet, fin };
            }""")
            if st['docVis']:
                spoilers_checked['doc'] += 1
                assert ('⏳ Pendiente' in st['rep'] or '⏳ EN CURSO' in st['rep']) and 'DETENIDO' not in st['rep'] and 'TKO' not in st['rep'], f"Spoiler in #report during #doc: {st['rep'][:400]}"
            if st['refVis']:
                spoilers_checked['ref'] += 1
                assert 'revisión' not in st['rep'].lower() or 'resuelta' not in st['rep'].lower()
            if 'Brazo látigo' in st['tac'] or 'Brazo rígido' in st['tac'] or 'Brazo látigo' in st['rep'] or 'Brazo rígido' in st['rep']:
                seen_ui['arm'] = True
            if 'Mordida' in st['hud'] and 'Mordida firme' in st['rep']:
                seen_ui['bite'] = True
            if 'Lona' in st['hud'] and st['matWet']:
                seen_ui['mat'] = True
            if 'Secuela KO' in st['hud']:
                seen_ui['kofear'] = True
            if '·BL' in st['svg'] or '·BR' in st['svg'] or '>BL<' in st['svg'] or '>BR<' in st['svg']:
                seen_ui['telemetry_arm'] = True
            if not shot1_taken and seen_ui['arm'] and seen_ui['bite'] and seen_ui['mat'] and seen_ui['telemetry_arm']:
                page.evaluate("window.scrollTo(0, 0)")
                page.wait_for_timeout(120)
                page.screenshot(path=str(SHOTS / 'v60-1-arena.png'))
                shot1_taken = True
                break
            if st['fin']:
                break
            page.wait_for_timeout(180)

        assert seen_ui['arm'], f'Arm style not visible in UI: {seen_ui}'
        assert seen_ui['bite'], f'Firm bite not visible in HUD/report: {seen_ui}'
        assert seen_ui['mat'], f'Wet mat not visible in HUD/arena SVG: {seen_ui}'
        assert seen_ui['kofear'], f'koFear tag not visible in HUD: {seen_ui}'
        assert seen_ui['telemetry_arm'], f'Telemetry missing BL/BR markers: {seen_ui}'
        if not shot1_taken:
            page.screenshot(path=str(SHOTS / 'v60-1-arena.png'))
        if not page.evaluate("() => window.__psim.finished"):
            page.click('#btn-skip')
            page.wait_for_function('() => window.__psim.finished === true', timeout=10000)
        sum_txt = page.locator('#summary').text_content() or ''
        assert 'Mecánica de brazo' in sum_txt and 'Mordida final' in sum_txt and 'Resbalones en lona' in sum_txt and 'Secuela de KO previa' in sum_txt, 'Summary missing v6.0 rows'
        assert_hscroll_zero(page, 'fight-end')
        print('LIVE FIGHT UI OK:', seen_ui, 'spoilers_checked:', spoilers_checked)

        # 5. Cinturón interino (>60d baja del campeón), retador obligatorio, unificación y Alba exhibición
        # Create 4 fighters in library if needed, run a 4-fighter tournament to crown a reigning champ,
        # then put champ on 90d suspension, verify interim belt offer + run interim fight (#1 vs #2 ELO),
        # verify Alba superfight does not touch either belt, then clear champ suspension and run unification fight.
        setup_res = page.evaluate("""() => {
          const CAR = window.PCareer;
          const names = ['Toro Rojo', 'Rayo Azul', 'Muro Gris', 'Halcón Negro'];
          const entries = [];
          for (const nm of names) {
            let ex = CAR.list().find(c => c.data && c.data.name === nm);
            if (!ex) {
              const id = CAR.upsert({ name: nm, sex: 'M', age: 28, height: 185, weight: 100, strength: 84, chin: 78, technique: 80, neck: 78, endurance: 78 }).id;
              ex = CAR.get(id);
            }
            const snap = CAR.medSuspSnapshot(); delete snap[nm.toLowerCase().trim()]; CAR.loadMedSusp(snap); ex.suspendedUntilTs = 0;
            entries.push({ name: ex.data.name, data: ex.data, careerId: ex.id });
          }
          window.__psim.createTourneyFrom(entries, 'seed', 'Copa v6.0', 'single');
          return { tourneyCreated: !!window.__psim.T };
        }""")
        assert setup_res['tourneyCreated']
        page.click('#tabs-top [data-view="tourney"]')
        page.wait_for_timeout(150)
        page.click('#t-sima')
        page.wait_for_function('() => !!(window.__psim.BELT && window.__psim.BELT.holderName)', timeout=10000)

        belt_after_t1 = page.evaluate("() => window.__psim.BELT")
        assert belt_after_t1 and belt_after_t1.get('holderName'), f'Expected reigning belt after T1: {belt_after_t1}'
        champ_name = belt_after_t1['holderName']
        print('Reigning champ after T1:', champ_name)

        # Put reigning champ on 90-day medical suspension (> 60 days) and ensure other 3 are healthy
        page.evaluate("""(champName) => {
          const CAR = window.PCareer;
          const snap = CAR.medSuspSnapshot();
          CAR.list().forEach(c => {
            if (!c || !c.data) return;
            const k = c.data.name.toLowerCase().trim();
            if (c.data.name === champName) {
              const until = Date.now() + 90 * 86400000;
              snap[k] = { name: champName, days: 90, suspendedUntilTs: until, reason: 'Conmoción severa (prueba v6.0)' };
              c.suspendedUntilTs = until;
            } else { delete snap[k]; c.suspendedUntilTs = 0; }
          });
          CAR.loadMedSusp(snap);
        }""", champ_name)

        page.click('#tabs-top [data-view="hof"]')
        page.wait_for_timeout(200)
        hof_txt1 = page.locator('#hof').inner_text()
        assert 'Baja médica larga' in hof_txt1, 'HoF missing long suspension pill on reigning belt'
        assert 'Retador obligatorio' in hof_txt1, 'HoF missing Retador obligatorio (#1 ELO)'
        assert page.locator('#hof #btn-interim-fight').is_visible(), 'HoF missing #btn-interim-fight button'

        # Run direct #1 vs #2 interim belt fight
        page.click('#hof #btn-interim-fight')
        page.wait_for_timeout(200)
        if page.locator('#fo-go').is_visible():
            fo_int = page.locator('#faceoff-overlay').inner_text()
            assert 'INTERINO' in fo_int.upper(), f'Face-off missing interim badge: {fo_int}'
            page.click('#fo-go')
        page.wait_for_selector('#huds', state='visible', timeout=8000)
        page.click('#btn-skip')
        page.wait_for_function('() => window.__psim.finished === true', timeout=10000)

        belts_after_int = page.evaluate("() => ({ belt: window.__psim.BELT, interim: window.__psim.INTERIM_BELT, mand: window.__psim.getMandatoryChallenger() })")
        print('AFTER INTERIM FIGHT:', json.dumps({
            'belt': belts_after_int['belt']['holderName'],
            'interim': belts_after_int['interim']['holderName'] if belts_after_int['interim'] else None,
            'mand': belts_after_int['mand']['name'] if belts_after_int['mand'] else None
        }))
        assert belts_after_int['belt']['holderName'] == champ_name, 'Reigning belt must NOT change during interim fight'
        assert belts_after_int['interim'] and belts_after_int['interim']['holderName'] != champ_name, 'Interim belt not awarded'
        interim_name = belts_after_int['interim']['holderName']

        # Screenshot 2: HoF showing reigning champ on long suspension, interim champ, mandatory challenger
        page.click('#tabs-top [data-view="hof"]')
        page.wait_for_timeout(250)
        assert_hscroll_zero(page, 'hof-interim')
        page.evaluate("window.scrollTo(0, 0)")
        page.wait_for_timeout(100)
        page.screenshot(path=str(SHOTS / 'v60-2-hof-interim.png'))

        # Verify Alba superfight does NOT touch reigning belt OR interim belt
        page.click('#tabs-top [data-view="tourney"]')
        page.wait_for_timeout(200)
        if page.locator('#t-chal-btn').is_visible():
            page.click('#t-chal-btn')
            page.wait_for_timeout(200)
            if page.locator('#fo-go').is_visible():
                page.click('#fo-go')
            page.wait_for_selector('#huds', state='visible', timeout=8000)
            page.click('#btn-skip')
            page.wait_for_function('() => window.__psim.finished === true', timeout=10000)
            after_alba = page.evaluate("() => ({ belt: window.__psim.BELT && window.__psim.BELT.holderName, interim: window.__psim.INTERIM_BELT && window.__psim.INTERIM_BELT.holderName })")
            assert after_alba['belt'] == champ_name and after_alba['interim'] == interim_name, f'Alba superfight touched belts! {after_alba}'
            print('ALBA EXHIBITION CHECK OK: belts untouched:', after_alba)

        # Screenshot 3: Fighter profile modal with real-time koFear + Interim & Mandatory Challenger badges
        page.evaluate("(nm) => window.__psim.openFighterProfile(nm)", interim_name)
        page.wait_for_selector('#profile-overlay:not(.hidden)', timeout=5000)
        prof_txt = page.locator('#profile-overlay').inner_text()
        assert 'SECUELA DE KO' in prof_txt.upper(), f'Profile modal missing Secuela de KO: {prof_txt[:300]}'
        assert 'INTERINO' in prof_txt.upper(), f'Profile modal missing Interim badge: {prof_txt[:300]}'
        page.screenshot(path=str(SHOTS / 'v60-3-profile-kofear.png'))
        page.click('#fp-close')
        page.wait_for_timeout(150)

        # Clear suspensions of both reigning & interim champions -> verify Unification bout button & execution
        page.evaluate("""([c1, c2]) => {
          const CAR = window.PCareer;
          const snap = CAR.medSuspSnapshot();
          [c1, c2].forEach(nm => {
            delete snap[nm.toLowerCase().trim()];
            const c = CAR.list().find(x => x && x.data && x.data.name === nm);
            if (c) c.suspendedUntilTs = 0;
          });
          CAR.loadMedSusp(snap);
        }""", [champ_name, interim_name])
        page.click('#tabs-top [data-view="hof"]')
        page.wait_for_timeout(200)
        assert page.locator('#hof #btn-unify-fight').is_visible(), 'Missing #btn-unify-fight when both champions are healthy'
        page.click('#hof #btn-unify-fight')
        page.wait_for_timeout(200)
        if page.locator('#fo-go').is_visible():
            fo_uni = page.locator('#faceoff-overlay').inner_text()
            assert 'UNIFICACIÓN' in fo_uni.upper(), f'Face-off missing unification badge: {fo_uni}'
            page.click('#fo-go')
        page.wait_for_selector('#huds', state='visible', timeout=8000)
        page.click('#btn-skip')
        page.wait_for_function('() => window.__psim.finished === true', timeout=10000)

        after_uni = page.evaluate("""async () => ({
          belt: window.__psim.BELT,
          interim: window.__psim.INTERIM_BELT,
          ppv: await window.__psim.generateCurrentFightCard(),
          poster: await window.__psim.buildTourneyPosterDataUrl()
        })""")
        assert after_uni['belt'] and (after_uni['belt'].get('unifications') or 0) >= 1, f'Unification not recorded on belt: {after_uni["belt"]}'
        assert after_uni['interim'] is None, f'Interim belt must clear after unification: {after_uni["interim"]}'
        assert after_uni['ppv'] and after_uni['ppv'].startswith('data:image/png'), 'PPV PNG failed'
        assert after_uni['poster'] and after_uni['poster'].startswith('data:image/png'), 'Tourney poster PNG failed'
        print('UNIFICATION & PNG CARDS OK:', after_uni['belt']['holderName'], 'unifications:', after_uni['belt']['unifications'])

        assert_hscroll_zero(page, 'final')
        browser.close()

    httpd.shutdown()
    assert not errors, f'JS/Console errors detected: {errors}'
    print('ALL v6.0 HEADLESS CHECKS PASSED (0 JS errors, hscroll=0)!')


if __name__ == '__main__':
    run()
