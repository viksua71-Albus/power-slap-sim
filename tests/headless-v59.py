import os, sys, json, time, subprocess
from playwright.sync_api import sync_playwright

PORT = 8959
URL = f'http://127.0.0.1:{PORT}/'
SHOTS = '/workspace/power-slap-sim-shots'
os.makedirs(SHOTS, exist_ok=True)
srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '--bind', '127.0.0.1'], cwd='/workspace/power-slap-sim', stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(0.6)

CSV = """Nombre;Altura;Peso;Edad
Albuchis;170;64;27
Lucas Marín Ortiz;186;108;29
Mikael Yunque;189;112;31
Pedro Roca;184;106;30
Iván Toro;185;107;28
Diego Acero;187;110;33
Hugo Maza;183;105;27
Raúl Yunque;188;111;32
Reserva Uno;185;109;26"""

errors = []
def attach(page):
    page.on('pageerror', lambda e: errors.append(f'pageerror: {e}'))
    page.on('console', lambda m: errors.append(f'console.{m.type}: {m.text}') if m.type == 'error' else None)

def hscroll(page):
    return page.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")

try:
  with sync_playwright() as p:
    b = p.chromium.launch()

    # ================= MIGRACIÓN de datos antiguos (tipo captura) =================
    ctx = b.new_context(viewport={'width': 1440, 'height': 900}, locale='es-ES', timezone_id='Atlantic/Canary')
    page = ctx.new_page(); attach(page)
    page.goto(URL, wait_until='networkidle')
    page.wait_for_function("window.__psim && window.__psim.ready")
    ts = 1797750000000  # 20/12/2026 aprox.
    page.evaluate("""async (ts) => {
      const DB = window.PDB;
      const mk = (id, name, sex, prot, extra) => Object.assign({ id, data: { name, sex, skin: 2, age: 29, height: sex === 'F' ? 170 : 186, weight: sex === 'F' ? 64 : 108, bodyFat: 16, dom: 'D', exp: 3, hand: 5, chin: 5 },
        w: 2, l: 1, d: 0, koW: 0, koL: 0, fightsN: 3, damage: 10, lastHealTs: Date.now(), conc: 0, locs: 0, totalDamage: 30, maxForce: 3500, maxG: 40, streak: 0, maxStreak: 2, titles: 0, suspendedUntil: 0, suspendedUntilTs: 0, history: [], created: 1 }, prot ? { protected: true } : {}, extra || {});
      const fighters = [
        mk('cAlbu', 'albuchis', 'F', true, { titles: 1, w: 1, l: 0, fightsN: 1 }),
        mk('cLucas', 'Lucas Marín Ortiz', 'M', false, { titles: 1, w: 3 }),
        mk('cMik', 'Mikael Yunque', 'M', false, {}),
        mk('cPed', 'Pedro Roca', 'M', false, {})
      ];
      await DB.saveCareer({ day: 1, fighters });
      const tourney = { size: 4, P: 4, editionName: 'Cinturón absoluto', created: ts - 3600000, champion: 0, hofId: 'hOld1', beltApplied: true,
        entrants: [ { name: 'Lucas Marín Ortiz', data: fighters[1].data, careerId: 'cLucas', carry: { damage: 20 } }, { name: 'Mikael Yunque', data: fighters[2].data, careerId: 'cMik', carry: { damage: 30 } },
                    { name: 'Pedro Roca', data: fighters[3].data, careerId: 'cPed', carry: { damage: 25 } }, { name: 'Diego Acero', data: fighters[2].data, careerId: null, carry: { damage: 25 } } ],
        rounds: [ [ { a: 0, b: 1, winner: 0, method: 'Decisión unánime' }, { a: 2, b: 3, winner: 2, method: 'KO' } ], [ { a: 0, b: 2, winner: 0, method: 'Decisión unánime' } ] ],
        challenge: { challenger: 'albuchis', challengerId: 'cAlbu', defended: false, winner: 'albuchis', method: 'Decisión unánime', round: 5, ts: ts + 600000 } };
      await DB.setMeta('tournament', tourney);
      await DB.setMeta('hof', [{ id: 'hOld1', tourneyId: 't-old', ts, size: 4, editionName: 'Cinturón absoluto', champion: 'Lucas Marín Ortiz', championId: 'cLucas', runnerUp: 'Pedro Roca', thirdPlace: null, awards: null,
        challenge: { challenger: 'albuchis', challengerId: 'cAlbu', defended: false, winner: 'albuchis', method: 'Decisión unánime', round: 5, ts: ts + 600000 } }]);
      await DB.setMeta('reigningBelt', { holderName: 'albuchis', holderKey: 'albuchis', isProtected: true, sex: 'F', defenses: 0, wonAt: ts + 600000, wonMethod: 'Decisión unánime', lastOpponent: 'Lucas Marín Ortiz',
        history: [ { holderName: 'Lucas Marín Ortiz', opponent: 'Pedro Roca', method: 'Decisión unánime', reason: 'Cinturón absoluto (4 luchadores)', defended: false, ts },
                   { holderName: 'albuchis', opponent: 'Lucas Marín Ortiz', method: 'Decisión unánime', reason: 'Desafío por el título', defended: false, ts: ts + 600000 } ] });
      await DB.setMeta('records', { mostDefenses: { fighter: 'albuchis', defenses: 0, ts } });
      await DB.setMeta('hofArchive', { cAlbu: { id: 'cAlbu', name: 'albuchis', w: 1, l: 0, d: 0, fightsN: 1, koW: 0, maxForce: 3000, maxG: 30, maxStreak: 1, titles: 1, ts } });
    }""", ts)
    page.reload(wait_until='networkidle')
    page.wait_for_function("window.__psim && window.__psim.ready")
    mig = page.evaluate("""async () => ({ mig: window.__psim_superfight_mig, belt: await PDB.getMeta('reigningBelt'), hof: await PDB.getMeta('hof'),
        career: (await PDB.loadCareer()).fighters.map(c => ({ name: c.data.name, titles: c.titles, prot: c.protected, fightsN: c.fightsN })), records: await PDB.getMeta('records') })""")
    print('MIGRATION:', json.dumps(mig, ensure_ascii=False)[:1500])
    assert mig['belt']['holderName'] == 'Lucas Marín Ortiz', f"Belt not reassigned: {mig['belt']}"
    names = [c['name'] for c in mig['career']]
    assert 'albuchis' in names, 'Protected albuchis profile was deleted!'
    albu = [c for c in mig['career'] if c['name'] == 'albuchis'][0]
    assert albu['prot'] is True and albu['fightsN'] == 1, f'albuchis profile altered: {albu}'
    assert albu['titles'] == 0, f'albuchis kept undue title: {albu}'
    assert mig['hof'][0]['champion'] == 'Lucas Marín Ortiz' and mig['hof'][0]['challenge']['superfight'] is True
    assert not mig['records'].get('mostDefenses') or mig['records']['mostDefenses']['fighter'] != 'albuchis', f"records still credit albuchis: {mig['records']}"
    page.click('#tabs-top [data-view="hof"]')
    page.wait_for_selector('#hof #belt-card')
    belt_txt = page.locator('#hof #belt-card').inner_text()
    hof_txt = page.locator('#hof').inner_text()
    assert 'Lucas' in belt_txt and 'albuchis' not in belt_txt.split('Última')[0], f'HOF belt card wrong: {belt_txt}'
    assert 'CAMPEÓN ACTUAL' in belt_txt, belt_txt
    assert 'Superpelea' in hof_txt and 'arrebató el título' not in hof_txt, 'HOF history not relabelled as superfight'
    assert hscroll(page) <= 0
    page.screenshot(path=f'{SHOTS}/v59-1-hof-champion-fix.png', full_page=False)
    # idempotencia: recargar otra vez no vuelve a restar títulos
    page.reload(wait_until='networkidle'); page.wait_for_function("window.__psim && window.__psim.ready")
    again = page.evaluate("async () => (await PDB.loadCareer()).fighters.map(c => [c.data.name, c.titles])")
    assert ['albuchis', 0] in [list(x) for x in again] and ['Lucas Marín Ortiz', 1] in [list(x) for x in again], again
    print('Migration OK (idempotent). Belt card:', belt_txt.replace('\n', ' | '))
    ctx.close()

    # ================= Torneo nuevo + superpelea (gana Alba / gana campeón) =================
    ctx = b.new_context(viewport={'width': 1440, 'height': 900}, locale='es-ES', timezone_id='Atlantic/Canary')
    page = ctx.new_page(); attach(page)
    page.goto(URL, wait_until='networkidle')
    page.wait_for_function("window.__psim && window.__psim.ready")
    assert page.locator('.ver').first.inner_text().strip() == 'v6.2.1'
    assert 'power-slap-sim-v6.2.1' in page.evaluate("() => fetch('sw.js').then(r => r.text())")
    page.click('#tabs-top [data-view="setup"]')
    page.click('#btn-bulk')
    page.wait_for_selector('#bulk-text')
    page.fill('#bulk-text', CSV)
    if page.locator('#bulk-auto-t').is_checked(): page.uncheck('#bulk-auto-t')
    page.click('#bulk-save')
    page.wait_for_selector('#library .lrow')
    page.evaluate("""() => { const c = PCareer.list().find(x => x.data.name === 'Albuchis'); PCareer.setProtected(c.id, true); }""")

    results = []
    for attempt in range(14):
        page.evaluate("() => PCareer.clearMedSusp()")
        page.click('#tabs-top [data-view="tourney"]')
        page.wait_for_selector('#view-tourney.active')
        if page.locator('#t-abort').count():
            page.click('#t-abort')
            page.wait_for_timeout(200)
            if page.locator('#t-abort').count() and 'Confirmar' in page.locator('#t-abort').inner_text():
                page.click('#t-abort')
            page.wait_for_timeout(300)
        if page.locator('#t-format').count():
            page.select_option('#t-format', 'single')
        page.click('#t-create')
        page.wait_for_selector('#t-sima')
        for _ in range(30):
            if page.locator('#t-chal-btn').count(): break
            if page.locator('#t-sima').count() == 0: break
            page.click('#t-sima')
            page.wait_for_timeout(400)
        page.wait_for_selector('#t-chal-btn', timeout=15000)
        champ = page.locator('#t-champ').inner_text()
        night = page.locator('#t-night-log').inner_text() if page.locator('#t-night-log').count() else ''
        before = page.evaluate("async () => ({ belt: await PDB.getMeta('reigningBelt'), hof: await PDB.getMeta('hof'), titles: PCareer.list().map(c => [c.data.name, c.titles || 0]) })")
        btn_txt = page.locator('#t-chal-btn').inner_text()
        assert 'Superpelea' in btn_txt, btn_txt
        page.click('#t-chal-btn')
        # face-off opcional
        page.wait_for_timeout(500)
        if page.locator('#fo-go').count() and page.locator('#fo-go').is_visible():
            page.click('#fo-go')
        try:
            page.wait_for_selector('#view-fight.active', timeout=6000)
        except Exception:
            ch_c = page.evaluate("async () => (await PDB.getMeta('tournament')).challenge")
            if ch_c and ch_c.get('cancelled'):
                belt_now = page.evaluate("async () => (await PDB.getMeta('reigningBelt')).holderName")
                assert belt_now in champ, 'Cancelled superfight changed belt'
                results.append({'winner': None, 'champ': champ, 'belt': belt_now, 'cancelled': True})
                print('SUPERFIGHT cancelled by medical review (belt unchanged):', champ)
                continue
            print('DEBUG chal card:', page.locator('#t-chal-card').text_content() if page.locator('#t-chal-card').count() else None, page.evaluate("async () => (await PDB.getMeta('tournament')).challenge"))
            print('DEBUG nightfull:', page.locator('#t-night-log').text_content() if page.locator('#t-night-log').count() else None)
            print('DEBUG night:', page.locator('#t-night-log').inner_text() if page.locator('#t-night-log').count() else None)
            print('DEBUG fo:', page.locator('#fo-go').count(), 'notice:', page.locator('#t-notice').inner_text() if page.locator('#t-notice').count() else None)
            print('DEBUG errors:', errors)
            raise
        banner = page.locator('#view-fight').inner_text()
        assert 'SUPERPELEA' in banner and 'NO VALE TÍTULO' in banner, 'Superfight banner missing'
        page.click('#btn-skip')
        page.wait_for_function("() => window.__psim.finished", timeout=20000)
        if page.locator('#btn-tback').is_visible(): page.click('#btn-tback')
        page.wait_for_selector('#view-tourney.active')
        after = page.evaluate("async () => ({ belt: await PDB.getMeta('reigningBelt'), interim: await PDB.getMeta('interimBelt'), hof: await PDB.getMeta('hof'), titles: PCareer.list().map(c => [c.data.name, c.titles || 0]), tour: await PDB.getMeta('tournament') })")
        ch = after['tour']['challenge']
        res_txt = page.locator('#t-chal-card').inner_text()
        assert after['belt']['holderName'] == before['belt']['holderName'], f"Superfight changed belt! {before['belt']['holderName']} -> {after['belt']['holderName']}"
        assert after['belt'].get('defenses', 0) == before['belt'].get('defenses', 0), 'Superfight changed defenses'
        assert dict(after['titles']) == dict(before['titles']), f"Superfight changed titles {before['titles']} -> {after['titles']}"
        assert (after['belt']['holderName'] in champ) or (after['tour'].get('interimTourney') and after['interim'] and after['interim']['holderName'] in champ), f"Belt holder {after['belt']['holderName']} (interim: {after.get('interim')}) is not tournament champion {champ}"
        assert 'exhibición' in res_txt.lower() and 'no vale título' in res_txt.lower(), res_txt
        results.append({'winner': ch and ch.get('winner'), 'champ': champ, 'belt': after['belt']['holderName'], 'cancelled': bool(ch and ch.get('cancelled')), 'night': night[:300]})
        print('SUPERFIGHT:', results[-1])
        if any(r['winner'] == 'Albuchis' for r in results) and any(r['winner'] and r['winner'] != 'Albuchis' for r in results):
            break
    assert any(r['winner'] == 'Albuchis' for r in results), f'No superfight won by Albuchis observed: {results}'
    assert any(r['winner'] and r['winner'] != 'Albuchis' for r in results), f'No superfight won by champion observed: {results}'

    # desgaste nocturno: algún carry con night=true
    wear = page.evaluate("async () => { const t = await PDB.getMeta('tournament'); return t.entrants.map(e => ({ n: e.name, night: !!(e.carry && e.carry.night), chin: e.carry && e.carry.chin, withdrawn: !!e.withdrawn, reserve: !!e.reserve })); }")
    print('NIGHT CARRY:', wear)
    assert any(w['night'] for w in wear), 'No night wear carried between tournament fights'
    page.click('#tabs-top [data-view="tourney"]')
    nb = page.locator('.night-badge')
    print('night badges:', nb.count(), 'night log:', page.locator('#t-night-log').count())
    if nb.count():
        nb.first.scroll_into_view_if_needed(); page.evaluate("() => window.scrollBy(0, -300)")
    else:
        page.locator('#t-champ').scroll_into_view_if_needed()
    page.screenshot(path=f'{SHOTS}/v59-3-bracket-night-wear.png')
    assert hscroll(page) <= 0

    # retirada médica forzada + reserva en los tres formatos
    def abort_tourney():
        page.click('#tabs-top [data-view="tourney"]')
        page.wait_for_selector('#view-tourney.active')
        if page.locator('#t-abort').count():
            page.click('#t-abort'); page.wait_for_timeout(200)
            if page.locator('#t-abort').count() and 'Confirmar' in page.locator('#t-abort').inner_text():
                page.click('#t-abort')
            page.wait_for_timeout(300)

    fmt_results = {}
    for fmt in ['single', 'double', 'league']:
        page.evaluate("() => { PCareer.clearMedSusp(); PCareer.list().forEach(c => { c.damage = 0; c.delayedConc = null; }); }")
        abort_tourney()
        page.select_option('#t-format', fmt)
        page.select_option('#t-size', '4')
        page.wait_for_timeout(200)
        boxes = page.locator('.cand input[type=checkbox]')
        picked = []
        for i in range(boxes.count()):
            bx = boxes.nth(i)
            label = bx.evaluate("e => e.closest('label').innerText")
            if 'Albuchis' in label or len(picked) >= 4:
                continue
            bx.check(); picked.append(label.strip())
        page.click('#t-create')
        try:
            page.wait_for_selector('#t-sima', timeout=8000)
        except Exception:
            print('DEBUG create', fmt, page.locator('#view-tourney').inner_text()[:1500], page.evaluate("async () => { const t = await PDB.getMeta('tournament'); return t && {fmt: t.format, champ: t.champion, size: t.size}; }"))
            raise
        # forzar mandíbula comprometida en un participante del primer cruce pendiente
        forced = page.evaluate("""async () => {
            const t = await PDB.getMeta('tournament');
            return t.entrants.map(e => e.name);
        }""")
        page.evaluate("""async () => {
            const t = await PDB.getMeta('tournament');
            const e = t.entrants.find(x => !/alba/i.test(x.name));
            e.carry = Object.assign({}, e.carry || {}, { night: true, chin: 5, damage: 30 });
            await PDB.setMeta('tournament', t);
        }""")
        page.reload(wait_until='networkidle')
        page.wait_for_function("window.__psim && window.__psim.ready")
        page.click('#tabs-top [data-view="tourney"]')
        try:
            page.wait_for_selector('#t-sima', timeout=8000)
        except Exception:
            print('DEBUG reload', fmt, page.locator('#tourney').inner_text()[:1200], page.evaluate("async () => { const t = await PDB.getMeta('tournament'); return t && {fmt: t.format, champ: t.champion, size: t.size, log: t.nightLog}; }"), errors)
            raise
        if fmt == 'single':
            for _ in range(2):
                if page.locator('#t-simr').count() == 0: break
                page.click('#t-simr')
                page.wait_for_timeout(700)
            lg = page.locator('#t-night-log')
            br = page.locator('#view-tourney .bracket').first
            if br.count():
                br.scroll_into_view_if_needed(); page.evaluate("() => window.scrollBy(0, -150)")
            page.screenshot(path=f'{SHOTS}/v59-3-bracket-night-wear.png')
        page.click('#t-sima')
        page.wait_for_timeout(800)
        info = page.evaluate("""async () => {
            const t = await PDB.getMeta('tournament');
            return { fmt: t.format, entrants: t.entrants.map(e => ({ n: e.name, withdrawn: !!e.withdrawn, reserve: !!e.reserve, night: !!(e.carry && e.carry.night) })), log: (t.nightLog || []).map(x => x.text) };
        }""")
        logtxt = page.locator('#t-night-log').inner_text() if page.locator('#t-night-log').count() else ''
        reserves = [e['n'] for e in info['entrants'] if e['reserve']]
        withdrawn = [e['n'] for e in info['entrants'] if e['withdrawn']]
        print('RESERVE', fmt, 'picked', picked, 'reserves', reserves, 'withdrawn', withdrawn, 'log', info['log'][:3])
        assert withdrawn, f'{fmt}: forced medical withdrawal did not happen: {info}'
        assert reserves, f'{fmt}: no reserve entered after medical withdrawal: {info}'
        assert 'reserva' in logtxt.lower(), f'{fmt}: night log missing reserve entry: {logtxt}'
        assert 'Albuchis' not in reserves, 'Protected profile used as reserve'
        fmt_results[fmt] = reserves
        assert hscroll(page) <= 0
    print('FORMAT RESERVES:', fmt_results)
    ctx.close()

    # ================= Combate: trayectoria, patrón leído, hombro =================
    ctx = b.new_context(viewport={'width': 1440, 'height': 900}, locale='es-ES', timezone_id='Atlantic/Canary')
    page = ctx.new_page(); attach(page)
    page.goto(URL, wait_until='networkidle')
    page.wait_for_function("window.__psim && window.__psim.ready")
    page.click('#tabs-top [data-view="setup"]')
    page.fill('#f0-name', 'Iván Toro'); page.select_option('#f0-sex', 'M'); page.fill('#f0-height', '185'); page.fill('#f0-weight', '95')
    page.fill('#f1-name', 'Hugo Maza'); page.select_option('#f1-sex', 'M'); page.fill('#f1-height', '183'); page.fill('#f1-weight', '96')
    eng = page.evaluate("""() => {
      const A = PSim.normalize({ name: 'Iván Toro', sex: 'M', height: 185, weight: 95 });
      const B = PSim.normalize({ name: 'Hugo Maza', sex: 'M', height: 183, weight: 96 });
      const st = { h: 0, d: 0, a: 0, read: 0, readOk: 0, shDrop: 0 };
      let seed = null, slapN = null;
      for (let s = 1; s <= 600; s++) {
        const sim = PSim.simulateFight(A, B, { rounds: 5, seed: s });
        const sl = sim.events.filter(e => e.type === 'slap' && e.traj);
        sl.forEach(e => { st[e.traj.id[0]]++; if (e.patternRead.read) { st.read++; if (!e.patternRead.broken) st.readOk++; } });
        if (sl.some(e => e.state.shoulder && Math.min(...e.state.shoulder) < 75)) st.shDrop++;
        if (!seed) { const i = sl.findIndex(e => e.patternRead.read && !e.patternRead.broken); if (i >= 0 && sl.length > i + 1) { seed = s; slapN = sl[i].n; } }
      }
      // efecto real de trayectoria: comparar alpha/cervical/fractura medios
      const agg = { horizontal: { alpha: 0, n: 0 }, descending: { alpha: 0, n: 0 }, ascending: { alpha: 0, n: 0 } };
      return { st, seed, slapN };
    }""")
    print('ENGINE v5.9:', eng)
    st = eng['st']
    assert st['h'] > 0 and st['d'] > 0 and st['a'] > 0, st
    assert st['readOk'] > 0 and eng['seed'], st
    assert st['shDrop'] > 0, st
    page.select_option('#opt-rounds', '5')
    page.fill('#opt-seed', str(eng['seed']))
    if page.locator('#opt-faceoff').is_checked(): page.uncheck('#opt-faceoff')
    page.click('#btn-start')
    page.wait_for_selector('#view-fight.active')
    assert page.locator('#shoulder0').is_visible() and page.locator('#shoulder1').is_visible(), 'Shoulder bar missing'
    page.click('#speed-seg button[data-speed="4"]')
    seen = False
    for _ in range(eng['slapN'] + 8):
        if page.locator('#log li.slap').count() >= eng['slapN']:
            seen = True; break
        if page.locator('#btn-next').is_enabled(): page.click('#btn-next')
        page.wait_for_function("() => !document.querySelector('#btn-next').disabled || window.__psim.finished", timeout=35000)
    assert seen
    tb = page.locator('#tactic-bar').inner_text()
    rp = page.locator('#report').inner_text()
    lg = page.locator('#log').inner_text()
    tele = page.locator('#telemetry-svg').text_content()
    print('TB:', tb, '| tele marks:', tele[:0])
    assert 'Trayectoria' in tb and 'Trayectoria' in rp, f'trajectory missing: {tb}'
    assert 'PATRÓN LEÍDO' in tb or 'PATRÓN LEÍDO' in rp or 'PATRÓN LEÍDO' in lg, 'pattern read missing'
    assert any(k in tele for k in ['TH', 'TD', 'TA']), 'telemetry missing trajectory marks'
    sh = page.locator('#shouldert0').inner_text() + ' / ' + page.locator('#shouldert1').inner_text()
    print('SHOULDER HUD:', sh)
    assert hscroll(page) <= 0
    page.evaluate("() => window.scrollTo(0, 520)")
    page.screenshot(path=f'{SHOTS}/v59-2-trajectory-pattern-shoulder.png')

    # conmoción retardada: estado en ficha
    delayed = page.evaluate("""() => {
      const c = PCareer.list()[0];
      c.delayedConc = { fightTs: Date.now() - 7200000, revealAt: Date.now() - 1000, extraDays: 10, revealed: false };
      const before = PCareer.suspendedDays(c);
      PCareer.syncRealTimeHeal();
      return { before, after: PCareer.suspendedDays(c), status: PCareer.delayedStatus(c) };
    }""")
    print('DELAYED:', delayed)
    assert delayed['after'] >= 10 and delayed['status']['state'] == 'revealed', delayed
    ctx.close()
    assert not errors, errors
    print('ALL v5.9 HEADLESS CHECKS PASSED (0 JS errors, hscroll=0)!')
    b.close()
finally:
    srv.terminate(); srv.wait()
