import os, sys, time, json, threading, http.server, socketserver
from playwright.sync_api import sync_playwright

ROOT = '/workspace/power-slap-sim'
SHOTS = '/workspace/power-slap-sim-shots'
os.makedirs(SHOTS, exist_ok=True)
LIVE_URL = sys.argv[1] if len(sys.argv) > 1 else None

CSV_6 = """Nombre;Altura;Peso;Edad
Víctor Martillo;189;104;30
Raúl Zurdo;185;99;28
Carlos Roca;191;108;33
Elena Furia;174;72;27
Marco Trueno;187;101;31
Sofía Relámpago;171;69;26"""

class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw): super().__init__(*a, directory=ROOT, **kw)
    def log_message(self, *a): pass

server = None
if not LIVE_URL:
    server = socketserver.TCPServer(('127.0.0.1', 0), QuietHandler)
    port = server.server_address[1]
    threading.Thread(target=server.serve_forever, daemon=True).start()
    URL = f'http://127.0.0.1:{port}/index.html'
else:
    URL = LIVE_URL

errors = []
with sync_playwright() as p:
    browser = p.chromium.launch()
    ctx = browser.new_context(viewport={'width': 1440, 'height': 900}, locale='es-ES', timezone_id='Atlantic/Canary')
    page = ctx.new_page()
    page.on('pageerror', lambda e: errors.append(f'PAGEERROR: {e}'))
    page.on('console', lambda m: errors.append(f'CONSOLE_ERR: {m.text}') if m.type == 'error' else None)

    page.goto(URL, wait_until='networkidle')
    page.wait_for_selector('.ver')
    ver = page.locator('.ver').first.inner_text()
    assert ver.startswith('v5.'), f'Expected v5.x badge, got {ver}'

    # 1. Desktop hscroll === 0
    hscroll = page.evaluate('document.documentElement.scrollWidth - window.innerWidth')
    assert hscroll <= 0, f'Horizontal scroll detected: {hscroll}'

    # 2. Asymmetric Diestro vs Zurdo damage in sim.js, faces.js & visuals.js
    asym = page.evaluate('''() => {
      const a = { name: 'Diestro A', sex: 'M', age: 29, weight: 95, height: 185, chin: 90, str: 85, dom: 'D', exp: 5 };
      const b = { name: 'Zurdo B',   sex: 'M', age: 29, weight: 95, height: 185, chin: 90, str: 85, dom: 'I', exp: 5 };
      const s = window.PSim.simulateFight(a, b, { rounds: 3, seed: 4242 });
      const end = s.events[s.events.length - 1];
      const sd0 = end.summary[0].sideDamage, sd1 = end.summary[1].sideDamage;
      const svg0 = window.PFaces.faceSVG(end.summary[0].face, { size: 120 });
      const svg1 = window.PFaces.faceSVG(end.summary[1].face, { size: 120 });
      const z0 = window.PVisuals.zonesFromFight(s, 0).z;
      const z1 = window.PVisuals.zonesFromFight(s, 1).z;
      return { sd0, sd1, svg0, svg1, z0, z1 };
    }''')
    assert asym['sd1']['L'] > 0 and asym['sd1']['R'] == 0, f'Diestro striker should only damage L cheek: {asym["sd1"]}'
    assert asym['sd0']['R'] > 0 and asym['sd0']['L'] == 0, f'Zurdo striker should only damage R cheek: {asym["sd0"]}'
    assert asym['z1']['cheekL'] > 0 and asym['z1']['cheekR'] == 0, f'Visuals L cheek mismatch: {asym["z1"]}'
    assert asym['z0']['cheekR'] > 0 and asym['z0']['cheekL'] == 0, f'Visuals R cheek mismatch: {asym["z0"]}'
    assert 'data-side-dmg-l=' in asym['svg1'] and 'data-side-dmg-r="0"' in asym['svg1'], 'faces.js L side attr missing'
    print('PASS [Asymmetric Diestro vs Zurdo]:', asym['sd0'], asym['sd1'])

    # 3. Official Overtime / Muerte súbita in sim.js
    ot = page.evaluate('''() => {
      const a = { name: 'Igual A', sex: 'M', age: 28, weight: 92, height: 182, chin: 98, str: 65, dom: 'D', exp: 6 };
      const b = { name: 'Igual B', sex: 'M', age: 28, weight: 92, height: 182, chin: 98, str: 65, dom: 'D', exp: 6 };
      for (let seed = 1; seed < 400; seed++) {
        const s = window.PSim.simulateFight(a, b, { rounds: 3, seed });
        const end = s.events[s.events.length - 1];
        if (end.result && end.result.overtime) {
          const hasToss = s.events.some(e => e.type === 'ot_toss');
          const hasOtRound = s.events.some(e => e.type === 'round' && e.isOT);
          return { seed, method: end.result.method, winner: end.result.winner, hasToss, hasOtRound, roundsCount: s.events.filter(e => e.type === 'round').length };
        }
      }
      return null;
    }''')
    assert ot is not None and ot['hasToss'] and ot['hasOtRound'] and ot['winner'] in (0, 1), f'Overtime did not trigger: {ot}'
    print('PASS [Official Overtime]:', ot)

    # 4. Import 6 fighters via Bulk Import (don't auto-start tourney yet)
    page.click('#tabs-top [data-view="setup"]'); page.wait_for_selector('#btn-bulk'); page.click('#btn-bulk')
    page.wait_for_selector('#bulk-text')
    page.fill('#bulk-text', CSV_6)
    page.uncheck('#bulk-auto-t')
    page.click('#bulk-save')
    page.wait_for_timeout(400)

    # 5. Spoiler-Free Medical Check Sync + Upgraded Stage SVG in live fight
    page.click('#tabs-top [data-view="setup"]')
    page.wait_for_selector('#btn-start')
    # Fill both slots with strong/balanced fighters so slap #1 triggers #doc without LOC!
    check_seed = page.evaluate('''() => {
      const L = window.PCareer.list();
      const a = L.find(x => x.data.name === 'Víctor Martillo').data;
      const b = L.find(x => x.data.name === 'Raúl Zurdo').data;
      for (let seed = 1; seed < 400; seed++) {
        const s = window.PSim.simulateFight(a, b, { rounds: 3, seed });
        const sl = s.events[1] && s.events[1].type === 'slap' ? s.events[1] : null;
        if (sl && sl.check && !sl.report.symptoms.loc && sl.recov && sl.recov.end >= 8) return seed;
      }
      return 7;
    }''')
    page.locator('#library .lrow', has_text='Víctor Martillo').locator('[data-a="red"]').click()
    page.locator('#library .lrow', has_text='Raúl Zurdo').locator('[data-a="blue"]').click()
    page.fill('#opt-seed', str(check_seed))
    page.click('#btn-start')
    page.wait_for_selector('#view-fight.active')
    page.wait_for_selector('#stage #slap-trail', state='attached')
    page.wait_for_selector('#stage #shockwave', state='attached')
    page.click('#speed-seg [data-speed="2"]')
    # Advance coin toss first, then slap #1
    page.click('#btn-next')
    page.wait_for_function('!document.querySelector("#btn-next").disabled', timeout=10000)
    page.click('#btn-next')

    # Wait until #doc is visible AND has at least one pending test (.pend)
    page.wait_for_function('''() => {
      const d = document.querySelector('#doc');
      return d && !d.classList.contains('hidden') && d.querySelectorAll('#doc-ul li.pend').length > 0;
    }''', timeout=25000)

    mid_state = page.evaluate('''() => {
      const docPend = document.querySelectorAll('#doc-ul li.pend').length;
      const repHtml = document.querySelector('#report').innerHTML;
      const repPend = document.querySelectorAll('#rep-doc-sec .doc-pend').length;
      const logMeta = document.querySelector('#log li.slap .slap-meta')?.textContent || '';
      const hasTrail = !!document.querySelector('#slap-trail');
      const hasShock = !!document.querySelector('#shockwave');
      return { docPend, repPend, hasEnCurso: repHtml.includes('En curso'), hasVerdictSpoiler: repHtml.includes('Puede continuar') || repHtml.includes('Detiene el combate'), logHasWait: logMeta.includes('evaluación en curso'), logHasRecSpoiler: logMeta.includes('recuperación '), hasTrail, hasShock };
    }''')
    assert mid_state['docPend'] > 0, f'Expected pending doc tests: {mid_state}'
    assert mid_state['repPend'] > 0 and mid_state['hasEnCurso'], f'#report should show En curso + pending tests: {mid_state}'
    assert not mid_state['hasVerdictSpoiler'], f'SPOILER in #report during live check! {mid_state}'
    assert mid_state['logHasWait'] and not mid_state['logHasRecSpoiler'], f'SPOILER in #log during live check! {mid_state}'
    assert mid_state['hasTrail'] and mid_state['hasShock'], f'Missing SVG trail/shockwave: {mid_state}'
    if not LIVE_URL:
        page.screenshot(path=f'{SHOTS}/v54-1-live-check-sync.png', full_page=False)
    print('PASS [Spoiler-Free Sync Mid-Check]:', mid_state)

    # Let check finish at 8x and verify full reveal
    page.click('#speed-seg [data-speed="4"]')
    page.wait_for_function('''() => {
      const rep = document.querySelector('#report');
      const lm = document.querySelector('#log li.slap .slap-meta')?.textContent || '';
      return rep && !rep.innerHTML.includes('En curso') && !lm.includes('evaluación en curso') && (rep.innerHTML.includes('Puede continuar') || rep.innerHTML.includes('Detiene el combate'));
    }''', timeout=15000)
    post_state = page.evaluate('''() => {
      const repHtml = document.querySelector('#report').innerHTML;
      const logMeta = document.querySelector('#log li.slap .slap-meta')?.textContent || '';
      return { repRevealed: repHtml.includes('Puede continuar') || repHtml.includes('Detiene el combate'), logUpdated: !logMeta.includes('evaluación en curso') };
    }''')
    assert post_state['repRevealed'] and post_state['logUpdated'], f'Post-check reveal failed: {post_state}'
    print('PASS [Post-Check Full Reveal]:', post_state)
    

    # 6. Modo Liga (todos contra todos + Playoffs Top 4)
    page.click('#tabs-top [data-view="tourney"]')
    page.wait_for_selector('#t-format')
    page.select_option('#t-format', 'league')
    page.wait_for_selector('#t-create')
    page.click('#t-create')
    page.wait_for_selector('#t-league-standings')
    page.wait_for_selector('#t-league-playoffs')

    # Simulate entire league + playoffs
    page.click('#t-sima')
    page.wait_for_selector('#t-champ')
    lg_res = page.evaluate('''() => {
      const rows = [...document.querySelectorAll('#lg-standings-tbl tbody tr')];
      const top4 = document.querySelectorAll('#lg-standings-tbl tbody tr.lg-top4').length;
      const ptsOk = rows.every(tr => {
        const tds = tr.querySelectorAll('td');
        const v = parseInt(tds[3].textContent, 10);
        const ko = parseInt(tds[5].textContent, 10);
        const pts = parseInt(tds[6].textContent, 10);
        return pts === v * 3 + ko;
      });
      const champ = document.querySelector('#t-champ')?.textContent || '';
      const poMatches = document.querySelectorAll('#t-league-playoffs .match').length;
      const hscrollT = document.documentElement.scrollWidth - window.innerWidth;
      return { rows: rows.length, top4, ptsOk, champ, poMatches, hscrollT };
    }''')
    assert lg_res['rows'] >= 4 and lg_res['top4'] == 4 and lg_res['ptsOk'] and lg_res['poMatches'] == 4 and 'Campeón' in lg_res['champ'], f'League verification failed: {lg_res}'
    assert lg_res['hscrollT'] <= 0, f'Horizontal scroll in League view: {lg_res["hscrollT"]}'
    if not LIVE_URL:
        page.locator('#t-league-standings').scroll_into_view_if_needed()
        page.screenshot(path=f'{SHOTS}/v54-2-league-playoffs.png', full_page=False)
    print('PASS [Modo Liga + Playoffs Top 4]:', lg_res)

    assert not errors, f'JS/Console errors: {errors}'
    browser.close()

if server: server.shutdown()
print('ALL v5.4 TESTS PASSED!')
