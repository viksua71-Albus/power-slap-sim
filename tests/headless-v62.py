import json, os, sys, threading, time, subprocess
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
SHOTS = Path('/workspace/power-slap-sim-shots')
SHOTS.mkdir(parents=True, exist_ok=True)

class QuietHandler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(ROOT), **kw)
    def log_message(self, *a):
        pass

def start_server(port=8766):
    srv = ThreadingHTTPServer(('127.0.0.1', port), QuietHandler)
    th = threading.Thread(target=srv.serve_forever, daemon=True)
    th.start()
    return srv

def main():
    # Motor puro en paralelo mientras se inicia el navegador
    calib_proc = subprocess.Popen(['node', str(ROOT / 'tests' / 'calibrate-v621.js')], cwd=str(ROOT), stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    srv = start_server(8766)
    url = 'http://127.0.0.1:8766/index.html'
    errs = []
    try:
        with sync_playwright() as p:
            b = p.chromium.launch()
            ctx = b.new_context(viewport={'width': 1440, 'height': 900}, timezone_id='Atlantic/Canary')
            pg = ctx.new_page()
            pg.on('pageerror', lambda e: errs.append(f'pageerror: {e}'))
            pg.on('console', lambda m: errs.append(f'console.{m.type}: {m.text}') if m.type == 'error' else None)

            pg.goto(url, wait_until='networkidle')
            pg.wait_for_timeout(800)

            # 0. Version, cache & horizontal scroll check
            ver_info = pg.evaluate("""async () => {
              const sw = await fetch('sw.js').then(r => r.text());
              const html = await fetch('index.html').then(r => r.text());
              return {
                swHasV62: sw.includes('power-slap-sim-v6.2.1'),
                htmlHasQ62: html.includes('?v=6.2.1'),
                hscroll: document.documentElement.scrollWidth - document.documentElement.clientWidth
              };
            }""")
            assert ver_info['swHasV62'], f"sw.js missing v6.2 cache: {ver_info}"
            assert ver_info['htmlHasQ62'], f"index.html missing ?v=6.2: {ver_info}"
            assert ver_info['hscroll'] <= 1, f"Horizontal scroll on load: {ver_info['hscroll']}"
            print('0. VERSION & LAYOUT OK:', ver_info)

            # 1. Camp evolution by age, rust, brain load, Alba/ALBUCHIS protection, height/weight untouched, persistence
            camp_res = pg.evaluate("""() => {
              const C = window.PCareer;
              C.reset();
              const mk = (name, age, prot) => {
                const c = C.upsert({ name, sex: 'M', age, height: 182, weight: 92, neck: 39, handLen: 19.5, reach: 76, hand: 3, chin: 3, exp: 2, bodyFat: 15, dominant: 'D' });
                if (prot) C.setProtected(c.id, true);
                return c;
              };
              const young = mk('Joven 23', 23, false);
              const peak  = mk('Pico 29', 29, false);
              const old   = mk('Veterano 40', 40, false);
              const rusty = mk('Oxidado 29', 29, false);
              rusty.fightsN = 4; rusty.lastFightTs = Date.now() - 180 * C.DAY_MS;
              const chinCap = C.upsert({ name: 'Conmocionado', sex: 'M', age: 29, height: 182, weight: 92, neck: 43, handLen: 19.5, reach: 76, hand: 4, chin: 1, exp: 4, bodyFat: 14, dominant: 'D' });
              chinCap.conc = 10; chinCap.koFear = 75;
              const alba = C.upsert({ name: 'Alba', sex: 'F', age: 27, height: 168, weight: 62, neck: 33, handLen: 17.5, reach: 69, hand: 3, chin: 3, exp: 3, bodyFat: 21, dominant: 'D' });
              const albu = C.upsert({ name: 'ALBUCHIS', sex: 'M', age: 30, height: 180, weight: 88, neck: 39, handLen: 19, reach: 75, hand: 3, chin: 3, exp: 3, bodyFat: 16, dominant: 'D' });
              C.setProtected(alba.id, true); C.setProtected(albu.id, true);

              for (let i = 0; i < 5; i++) {
                C.runAllCamps('Torneo #' + (i + 1), Date.now() + i * 1000);
              }
              const sumT = (c) => Math.round(Object.values(c.train).reduce((a, b) => a + b, 0) * 100) / 100;
              const young5 = sumT(young), peak5 = sumT(peak), old5 = sumT(old), rusty5 = sumT(rusty);
              // Force calendar camp on young by setting lastCampTs 65 days back
              const preCalCamps = young.campHistory.length;
              young.lastCampTs = Date.now() - 65 * C.DAY_MS;
              C.syncRealTimeHeal(Date.now());
              const postCalCamps = young.campHistory.length;

              return {
                youngSum: young5, peakSum: peak5, oldSum: old5, rustySum: rusty5,
                chinCapChin: chinCap.train.chin,
                heightUntouched: peak.data.height === 182 && peak.data.weight === 92,
                albaEvolved: sumT(alba) > 0 && alba.protected === true,
                albuEvolved: sumT(albu) > 0 && albu.protected === true,
                calendarCampsAdded: postCalCamps - preCalCamps,
                historySaved: peak.campHistory.length >= 5
              };
            }""")
            assert camp_res['peakSum'] > camp_res['youngSum'] > 0, f"Peak should outgain young: {camp_res}"
            assert camp_res['oldSum'] < 0, f"Older 40y should decline physically: {camp_res}"
            assert camp_res['rustySum'] < camp_res['peakSum'], f"Rusty >120d should lag peak: {camp_res}"
            assert camp_res['heightUntouched'], f"Height/weight mutated: {camp_res}"
            assert camp_res['albaEvolved'] and camp_res['albuEvolved'], f"Alba/ALBUCHIS must evolve & stay protected: {camp_res}"
            assert camp_res['calendarCampsAdded'] >= 2, f"Real-time calendar camps not triggered: {camp_res}"
            print('1. CAMP EVOLUTION OK:', camp_res)

            # Verify IndexedDB persistence across reload + legacy migration
            pg.wait_for_timeout(400)
            pg.reload(wait_until='networkidle')
            pg.wait_for_timeout(800)
            persist_ok = pg.evaluate("""() => {
              const C = window.PCareer;
              const pk = C.list().find(x => x.data.name === 'Pico 29');
              // Also test legacy profile migration (no train/scatBase/weakSide)
              const snap = C.snapshot();
              snap.fighters.push({ id: 'legacy1', data: { name: 'Antiguo v5', sex: 'M', age: 31, height: 178, weight: 84, exp: 3, hand: 3, chin: 3, neck: 38, reach: 74, handLen: 19, bodyFat: 17, dominant: 'D' }, w: 2, l: 1, d: 0, koW: 1, koL: 0, fightsN: 3, damage: 10, conc: 1, locs: 0, history: [] });
              C.load(snap);
              const leg = C.get('legacy1');
              return {
                peakPersisted: !!(pk && pk.campHistory && pk.campHistory.length >= 5 && Object.values(pk.train).reduce((a,b)=>a+b,0) > 1),
                legacyMigrated: !!(leg && leg.train && typeof leg.scatBase === 'number' && leg.weakSide)
              };
            }""")
            assert persist_ok['peakPersisted'] and persist_ok['legacyMigrated'], f"Persistence/migration failed: {persist_ok}"
            print('1b. PERSISTENCE & MIGRATION OK:', persist_ok)

            # 2, 3, 4, 5. Statistical verification inside browser engine (300 fights + 400 SCAT tests)
            stats = pg.evaluate("""() => {
              const S = window.PSim, C = window.PCareer;
              // SCAT test rates across mixed roster (85% healthy, 15% recently concussed/worn)
              const healthy = C.upsert({ name: 'SCAT Sano', sex: 'M', age: 28, height: 180, weight: 90, exp: 3 });
              const worn = C.upsert({ name: 'SCAT Toc', sex: 'M', age: 28, height: 180, weight: 90, exp: 3 });
              worn.conc = 5; worn.lastConcTs = Date.now() - 10 * C.DAY_MS; worn.damage = 38;
              let scatTotal = 400, scatFails = 0, scatBord = 0;
              for (let i = 0; i < scatTotal; i++) {
                const isWorn = (i % 7 === 0);
                const r = C.runScatTest(isWorn ? worn : healthy, isWorn ? { carry: { damage: 35, concNight: i % 14 === 0 ? 1 : 0 } } : {});
                if (!r.passed) scatFails++;
                else if (r.borderline) scatBord++;
              }

              // 300 fights for fractures, contact surfaces, weak side targeting, SIS
              const fa = { name: 'Alpha', sex: 'M', age: 29, height: 184, weight: 96, neck: 41, handLen: 19.5, reach: 77, hand: 4, chin: 3, exp: 4, bodyFat: 15, dominant: 'D' };
              const fb = { name: 'Beta', sex: 'M', age: 30, height: 182, weight: 94, neck: 40, handLen: 19.0, reach: 75, hand: 4, chin: 3, exp: 3, bodyFat: 16, dominant: 'D' };
              let slaps = 0, sisBord = 0, sisNorm = 0;
              const fr = { nasal: 0, orbital: 0, mandibular: 0, dental: 0 };
              const ct = { palm: { n: 0, sumF: 0, ear: 0 }, fingers: { n: 0, sumF: 0, poke: 0 }, cupped: { n: 0, sumF: 0, ear: 0 } };
              let weakHits = 0, healthyHits = 0, protStances = 0;
              let sampleFracSeed = null, sampleFracSlap = 1;

              for (let i = 0; i < 300; i++) {
                const isBord = i < 40;
                const seed = 3000 + i * 19;
                const init = [
                  { weakSide: i % 2 === 0 ? { side: 'R', sev: 55 } : null },
                  { scat: isBord ? { base: 94, score: 85, drop: 9, passed: true, borderline: true } : null, weakSide: { side: 'R', sev: 60 } }
                ];
                const sim = S.simulateFight(fa, fb, { seed, rounds: 3, init });
                let hadSis = false;
                sim.events.forEach((ev) => {
                  if (!ev.report) return;
                  slaps++;
                  const rep = ev.report;
                  if (rep.fractureType) {
                    fr[rep.fractureType]++;
                    if (sampleFracSeed === null && rep.fractureType !== 'dental') { sampleFracSeed = seed; sampleFracSlap = ev.n; }
                  }
                  const cid = ev.contact ? ev.contact.id : 'palm';
                  ct[cid].n++; ct[cid].sumF += rep.force;
                  if (rep.eardrum) ct[cid].ear++;
                  if (ev.eyePoke) ct.fingers.poke++;
                  if (rep.secondImpact) hadSis = true;
                  if (ev.weakSideInfo) {
                    if (ev.weakSideInfo.hitOnWeak) weakHits++; else healthyHits++;
                  }
                  if (ev.stance && ev.stance.id === 'protect_weak') protStances++;
                });
                if (hadSis) { if (isBord) sisBord++; else sisNorm++; }
              }

              // Orbital & mandibular sequela effect check
              const orbSim = S.simulateFight(fa, fb, { seed: 777, rounds: 3, init: [null, { activeFractures: [{ type: 'orbital', side: 'izquierda', days: 45 }] }] });
              const mandSim = S.simulateFight(fa, fb, { seed: 777, rounds: 3, init: [null, { activeFractures: [{ type: 'mandibular', side: 'izquierda', days: 65 }] }] });
              const cleanSim = S.simulateFight(fa, fb, { seed: 777, rounds: 3 });
              const biteMand = mandSim.events.find(e => e.report && e.receiver === 1)?.bite?.pct ?? 100;
              const biteClean = cleanSim.events.find(e => e.report && e.receiver === 1)?.bite?.pct ?? 100;

              return {
                scatFailPct: Math.round(scatFails * 1000 / scatTotal) / 10,
                scatBordPct: Math.round(scatBord * 1000 / scatTotal) / 10,
                sisBord, sisNorm,
                slaps, fr,
                ct: {
                  palm: { pct: Math.round(ct.palm.n * 1000 / slaps) / 10, avgF: Math.round(ct.palm.sumF / ct.palm.n), ear: ct.palm.ear },
                  fingers: { pct: Math.round(ct.fingers.n * 1000 / slaps) / 10, avgF: Math.round(ct.fingers.sumF / ct.fingers.n), poke: ct.fingers.poke },
                  cupped: { pct: Math.round(ct.cupped.n * 1000 / slaps) / 10, avgF: Math.round(ct.cupped.sumF / ct.cupped.n), ear: ct.cupped.ear }
                },
                weakPct: Math.round(weakHits * 1000 / (weakHits + healthyHits)) / 10,
                healthyPct: Math.round(healthyHits * 1000 / (weakHits + healthyHits)) / 10,
                protStances,
                biteMand, biteClean,
                sampleFracSeed, sampleFracSlap
              };
            }""")
            assert 1.0 <= stats['scatFailPct'] <= 15.0, f"SCAT fail % out of realistic range: {stats['scatFailPct']}"
            assert stats['sisNorm'] <= 1, f"SIS calibration issue: {stats}"
            cal_out, cal_err = calib_proc.communicate(timeout=180)
            assert calib_proc.returncode == 0, f"Calibration engine failed: {cal_err}"
            cal = json.loads(cal_out.strip().splitlines()[-1])
            print('CALIBRATION v6.2.1:', json.dumps(cal, ensure_ascii=False))
            assert cal['fights'] >= 10000 and cal['borderFights'] >= 5000, cal
            assert 0.5 <= cal['sisBorderPct'] <= 1.0, f"SIS with borderline SCAT out of range: {cal}"
            assert 0.02 <= cal['sisTotalPct'] <= 0.05, f"Overall SIS out of range: {cal}"
            forced = cal['forced']
            assert forced['sis'] and not forced['healthySis'] and forced['suspensionDays'] >= 180 and forced['permanent'] == 1, f"Forced SIS failed: {forced}"
            fp = cal['fractureByTypePct']
            assert 0.6 <= cal['fracturePct'] <= 1.0, f"Fracture rate out of range: {cal}"
            assert all(v > 0 for v in fp.values()), f"All 4 fracture types must occur: {fp}"
            assert min(fp['nasal'], fp['dental']) > 1.5 * max(fp['mandibular'], fp['orbital']), f"Nasal and dental fractures must be the most common: {fp}"
            assert fp['mandibular'] <= 0.20 and 0 < fp['orbital'] < fp['mandibular'] and fp['orbital'] <= 0.07, f"Mandibular/orbital fractures too common or missing: {fp}"
            assert 0.5 <= cal['eyePokePct'] <= 1.0, f"Eye poke rate out of range: {cal}"
            assert 8.0 <= cal['contactPct']['fingers'] <= 12.0, f"Finger contact rate out of range: {cal}"
            # Las demás lesiones, ya calibradas en v6.2, deben mantenerse estables
            previous = {
                'eardrum': (0.25, 1.3), 'dental': (10.0, 15.5), 'tmj': (21.0, 31.0),
                'lac': (32.0, 42.0), 'cerv': (57.0, 73.0), 'loc': (4.0, 8.5)
            }
            for k, (lo, hi) in previous.items():
                assert lo <= cal['otherPct'][k] <= hi, f"Other injury {k} changed notably: {cal['otherPct']}"
            assert stats['ct']['palm']['avgF'] > stats['ct']['cupped']['avgF'] > stats['ct']['fingers']['avgF'], f"Force transmission order wrong: {stats['ct']}"
            assert cal['eyePokes'] > 0, f"Eye pokes should occur on fingers contact: {stats['ct']}"
            assert stats['weakPct'] >= 58.0, f"Weak side should be targeted >58%: {stats['weakPct']}"
            assert stats['protStances'] > 0, f"Protect weak stance never used"
            assert stats['biteMand'] < stats['biteClean'], f"Mandibular fracture sequela should reduce firm bite: {stats['biteMand']} vs {stats['biteClean']}"
            print('2-5. ENGINE STATS OK:', json.dumps(stats, ensure_ascii=False))

            # --- SCREENSHOT 1: Career view with camps, SCAT base, active fracture, weak side ---
            pg.evaluate("""() => {
              const C = window.PCareer;
              const pk = C.list().find(x => x.data.name === 'Pico 29');
              if (pk) {
                pk.weakSide = { L: null, R: { sev: 65, untilTs: Date.now() + 28 * C.DAY_MS, reasons: ['fractura nasal', 'ojo derecho hinchado'] } };
                pk.activeFractures = [{ type: 'nasal', label: 'Fractura nasal', short: 'Nasal', side: 'derecha', days: 28, untilTs: Date.now() + 24 * C.DAY_MS, sequela: 'hemorragia nasal y sensibilidad facial' }];
                C.touch();
              }
            }""")
            pg.click('#tabs-top [data-view="career"]')
            pg.wait_for_timeout(500)
            car_txt = pg.locator('#career').inner_text()
            assert 'Lado débil' in car_txt and 'Último campamento' in car_txt and 'SCAT base' in car_txt, 'Career view missing v6.2 info'
            assert pg.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth') <= 1
            pg.locator('#career .car-grid').scroll_into_view_if_needed()
            pg.wait_for_timeout(150)
            pg.screenshot(path=str(SHOTS / 'v62-career.png'))
            print('SHOT 1 saved: v62-career.png')

            # --- SCREENSHOT 2: Pre-fight SCAT medical review (blocked single fight + tournament withdrawal) ---
            pg.click('#tabs-top [data-view="setup"]')
            pg.wait_for_timeout(400)
            scat_ui = pg.evaluate("""() => {
              const C = window.PCareer;
              const a = C.upsert({ name: 'Carlos SCAT', sex: 'M', age: 29, height: 182, weight: 90, exp: 3 });
              a.conc = 9; a.lastConcTs = Date.now() - 2 * C.DAY_MS; a.damage = 65;
              a.delayedConc = { fightTs: Date.now() - 3600000, revealAt: Date.now() + 6 * 3600000, revealHours: 7, extraDays: 14, revealed: false, opp: 'Rival' };
              const b = C.upsert({ name: 'Mateo Sano', sex: 'M', age: 28, height: 181, weight: 89, exp: 3 });
              C.touch();
              return { aid: a.id, bid: b.id };
            }""")
            pg.click('#tabs-top [data-view="career"]')
            pg.wait_for_timeout(300)
            # Load Carlos SCAT into red corner and Mateo Sano into blue corner
            pg.locator(f'#career .ccard[data-id="{scat_ui["aid"]}"] [data-a="red"]').click()
            pg.wait_for_timeout(200)
            pg.click('#tabs-top [data-view="career"]')
            pg.wait_for_timeout(200)
            pg.locator(f'#career .ccard[data-id="{scat_ui["bid"]}"] [data-a="blue"]').click()
            pg.wait_for_timeout(300)
            # Try to start fight -> SCAT medical withdrawal banner should block it!
            pg.click('#btn-start')
            pg.wait_for_timeout(500)
            msg_txt = pg.locator('#start-msg').inner_text()
            assert 'SCAT' in msg_txt and 'RETIRADA MÉDICA' in msg_txt, f"Expected SCAT block message, got: {msg_txt}"
            assert pg.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth') <= 1
            pg.locator('#start-msg').scroll_into_view_if_needed()
            pg.wait_for_timeout(150)
            pg.screenshot(path=str(SHOTS / 'v62-scat.png'))
            print('SHOT 2 saved: v62-scat.png | msg:', msg_txt[:110])

            # --- SCREENSHOT 3: Slap report showing contact surface, concrete facial fracture, impact map, weak side & telemetry ---
            # Load Pico 29 (has weakSide R) into Blue and Mateo Sano into Red, run with sampleFracSeed so a concrete fracture lands!
            pk_id = pg.evaluate("window.PCareer.list().find(x => x.data.name === 'Pico 29').id")
            pg.click('#tabs-top [data-view="career"]')
            pg.wait_for_timeout(250)
            pg.locator(f'#career .ccard[data-id="{pk_id}"] [data-a="blue"]').click()
            pg.wait_for_timeout(250)
            pg.click('#tabs-top [data-view="career"]')
            pg.wait_for_timeout(250)
            pg.locator(f'#career .ccard[data-id="{scat_ui["bid"]}"] [data-a="red"]').click()
            pg.wait_for_timeout(250)
            # Turn off face-off for instant fight start, set seed that triggers a concrete fracture
            if pg.locator('#opt-faceoff').is_checked():
                pg.locator('#opt-faceoff').uncheck()
            pg.fill('#opt-seed', str(stats['sampleFracSeed'] or 3019))
            # Buscar una semilla con fractura real para los dos luchadores de esta captura
            pg.evaluate("""() => {
              const orig = PSim.simulateFight;
              PSim.simulateFight = function(a, b, o) {
                PSim.simulateFight = orig;
                for (let seed = 1; seed <= 1500; seed++) {
                  const x = orig(a, b, Object.assign({}, o, { seed }));
                  if (x.events.some(e => e.report && e.report.fractureType && e.report.fractureType !== 'dental')) return x;
                }
                return orig(a, b, o);
              };
            }""")
            pg.click('#btn-start')
            pg.wait_for_timeout(500)
            pg.click('#btn-skip')
            pg.wait_for_timeout(800)
            # Click a slap in #log that had a concrete fracture (or showReport directly on first fracture slap if any)
            shown = pg.evaluate("""() => {
              const items = Array.from(document.querySelectorAll('#log li'));
              let clicked = false;
              for (const li of items) {
                li.click();
                const rep = document.querySelector('#report')?.innerText || '';
                if (/⚠ .*[Ff]ractura/.test(rep)) { clicked = true; break; }
              }
              if (!clicked && items.length) items[items.length - 1].click();
              const rep = document.querySelector('#report')?.innerText || '';
              const tele = document.querySelector('#telemetry-svg')?.innerHTML || '';
              const hmeta = (document.querySelector('#hmeta1')?.innerText || '') + ' ' + (document.querySelector('#hmeta0')?.innerText || '');
              return { rep, hasContactCode: /PP|DD|MA/.test(tele), hmeta };
            }""")
            assert 'Superficie de contacto' in shown['rep'], f"Report missing contact surface: {shown['rep'][:300]}"
            assert pg.evaluate("""() => /⚠ .*[Ff]ractura/.test(document.querySelector('#report').innerText)"""), f"Report does not show an actual fracture: {shown['rep'][:600]}"
            assert 'Fractura facial' in shown['rep'], f"Report missing concrete facial fracture row: {shown['rep'][:300]}"
            assert pg.locator('#report .imap-tags').inner_text().find('Fractura') >= 0, 'Impact map missing fracture'
            assert pg.locator('#report .imap-fracture').count() > 0, 'Impact map missing fracture marker'
            assert shown['hasContactCode'], 'Telemetry SVG missing PP/DD/MA contact surface code'
            assert 'Lado débil' in shown['hmeta'], f"HUD missing weak side badge: {shown['hmeta']}"
            assert pg.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth') <= 1
            pg.evaluate("""() => {
              const rep = document.querySelector('#report');
              const map = Array.from(rep.querySelectorAll('h3')).find(h => h.innerText.toLowerCase().includes('mapa'));
              if (rep) rep.scrollTop = 0;
              window.scrollBy(0, rep.getBoundingClientRect().top - 75);
            }""")
            pg.wait_for_timeout(150)
            pg.screenshot(path=str(SHOTS / 'v62-report.png'))
            print('SHOT 3 saved: v62-report.png')

            b.close()
    finally:
        if calib_proc.poll() is None:
            calib_proc.terminate()
        srv.shutdown()

    assert not errs, f"JS errors detected: {errs}"
    print('ALL v6.2 TESTS PASSED WITH 0 JS ERRORS!')

if __name__ == '__main__':
    main()
