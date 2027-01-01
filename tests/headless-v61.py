import json, threading, http.server, socketserver
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path('/workspace/power-slap-sim')
SHOTS = Path('/workspace/power-slap-sim-shots')
SHOTS.mkdir(parents=True, exist_ok=True)

class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(ROOT), **kw)
    def log_message(self, *a):
        pass

def main():
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), Handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    url = f'http://127.0.0.1:{srv.server_address[1]}/index.html'
    errors = []
    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={'width': 1440, 'height': 900}, timezone_id='Atlantic/Canary', locale='es-ES', accept_downloads=True)
        page = ctx.new_page()
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        page.on('dialog', lambda d: d.accept())

        def ready():
            page.wait_for_function("window.__psim && window.__psim.ready")
            page.evaluate("() => window.__psim.ready")

        def layout():
            hs = page.evaluate("() => Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth)")
            assert hs == 0, f'hscroll: {hs}'
            if page.locator('#late-overlay').count():
                inner = page.evaluate("() => { const e=document.querySelector('.late-box'); return e.scrollWidth-e.clientWidth; }")
                assert inner <= 0, f'dialog overflow: {inner}'

        page.goto(url, wait_until='networkidle'); ready()
        assert page.locator('.ver').first.inner_text().strip() == 'v6.2.1'
        sw = page.evaluate("() => fetch('sw.js').then(r => r.text())")
        assert 'power-slap-sim-v6.2.1' in sw and '?v=6.2.1' in sw
        html = page.evaluate("() => fetch('index.html').then(r => r.text())")
        assert '?v=6.2.1' in html and '6.0.1' not in html

        page.evaluate("""async () => {
          const C=PCareer;
          for (let i=0;i<18;i++) {
            C.upsert({name:`Luchador ${i+1}`,sex:'M',skin:2,age:29,height:186,weight:108,bodyFat:16,dom:'D',exp:3,hand:5,chin:5});
          }
          C.upsert({name:'Ligero Fuera',sex:'M',skin:2,age:28,height:172,weight:72,bodyFat:14,dom:'D',exp:3,hand:5,chin:5});
          const a=C.upsert({name:'Alba',sex:'F',skin:1,age:27,height:170,weight:64,bodyFat:18,dom:'D',exp:3,hand:5,chin:5}); C.setProtected(a.id,true);
          const b=C.upsert({name:'ALBUCHIS',sex:'F',skin:1,age:27,height:170,weight:65,bodyFat:18,dom:'D',exp:3,hand:5,chin:5}); C.setProtected(b.id,true);
        }""")

        def setup(fmt, start, count, division='pesado'):
            page.evaluate("""async ([fmt,start,count,division]) => {
              const C=PCareer, P=window.__psim;
              C.clearMedSusp();
              C.list().forEach(c=>{c.damage=0;c.delayedConc=null;c.suspendedUntilTs=0;c.lastConcTs=0;c.conc=0;});
              const names=Array.from({length:count},(_,i)=>`Luchador ${start+i+1}`);
              const list=names.map(n=>{const c=C.list().find(x=>x.data.name===n);return {name:n,data:PSim.normalize(c.data),careerId:c.id};});
              P.createTourneyFrom(list,'list',`Prueba ${fmt}`,fmt);
              P.T.division=division;
              await PDB.setMeta('tournament',P.T);
              document.querySelector('#tabs-top [data-view="tourney"]').click();
            }""", [fmt, start, count, division])
            page.wait_for_timeout(80)

        def cid(name):
            return page.evaluate("(n)=>PCareer.list().find(c=>c.data.name===n).id", name)

        def tour():
            return page.evaluate("() => JSON.parse(JSON.stringify(window.__psim.T))")

        def enroll(name, mode, target=None, confirm=False, shot=False):
            page.click('#t-enroll')
            page.select_option('#late-fighter', cid(name))
            if mode:
                page.check('#late-mode-' + mode)
            if target is not None:
                page.select_option('#late-target', str(target))
            if confirm:
                assert page.locator('#late-div-warn').is_visible()
                assert page.locator('#late-submit').is_disabled()
                if not shot:
                    page.check('#late-div-confirm')
            if shot:
                layout()
                page.screenshot(path=str(SHOTS / 'v61-1-inscripcion.png'))
                if confirm:
                    page.check('#late-div-confirm')
            page.click('#late-submit')
            assert page.locator('#late-overlay').count() == 0, page.locator('#late-overlay').all_inner_texts()
            layout()

        def finish(label):
            res = page.evaluate("""async () => {
              const P=window.__psim;
              document.querySelector('#tabs-top [data-view="tourney"]').click();
              for(let i=0;i<3 && P.T.champion==null;i++){
                const b=document.querySelector('#t-sima'); if(b)b.click();
              }
              const t=P.T;
              let name=t.champion!=null?t.entrants[t.champion].name:null;
              const belt=t.interimTourney?P.INTERIM_BELT:P.BELT;
              return {name,belt:belt&&belt.holderName,format:t.format||'single'};
            }""")
            assert res['name'], f'{label}: tournament did not finish: {json.dumps(tour(), ensure_ascii=False)[:2500]}'
            assert res['belt'] == res['name'], (label, res)
            assert page.locator('#t-enroll').count() == 0
            layout()
            print(label, 'finished:', res)

        page.evaluate("() => window.__psim.setCountdown('2030-05-10','21:00','Noche v6.1')")
        cd0 = page.evaluate("() => JSON.stringify(window.__psim.CD)")

        # 1. Eliminación directa: bye + perfil suspendido + división + sustitución de un bye
        setup('single', 0, 5)
        page.evaluate("""() => {
          const s=PCareer.medSuspSnapshot();
          s['luchador 8']={name:'Luchador 8',suspendedUntilTs:Date.now()+9*86400000-60000,reason:'Baja de prueba'};
          PCareer.loadMedSusp(s);
          document.querySelector('#tabs-top [data-view="setup"]').click();
          document.querySelector('#tabs-top [data-view="tourney"]').click();
        }""")
        page.click('#t-enroll')
        opts = page.evaluate("""() => [...document.querySelectorAll('#late-fighter option')].map(o=>({id:o.value,text:o.textContent,disabled:o.disabled}))""")
        for i in range(1, 6):
            ident = cid(f'Luchador {i}')
            assert not any(o['id'] == ident for o in opts), 'Already enrolled fighter listed'
        bad = next(o for o in opts if o['id'] == cid('Luchador 8'))
        assert bad['disabled'] and '9 días' in bad['text'], bad
        assert any('🔒' in o['text'] for o in opts), opts
        snap = tour()
        rejected = page.evaluate("([id]) => window.__psim.enrollLate(id,'free',window.__psim.lateFreeSlots()[0].key,true)", [cid('Luchador 8')])
        assert not rejected['ok'] and 'baja médica' in rejected['error'], rejected
        dup = page.evaluate("([id]) => window.__psim.enrollLate(id,'free',window.__psim.lateFreeSlots()[0].key,true)", [cid('Luchador 1')])
        assert not dup['ok']
        assert tour() == snap

        # Ir a Competidores y volver
        page.click('#late-create')
        assert page.locator('#view-setup').evaluate("e => e.classList.contains('active')")
        page.evaluate("""() => PCareer.upsert({name:'Nuevo Competidor',sex:'M',skin:2,age:27,height:185,weight:107,bodyFat:16,dom:'D',exp:3,hand:5,chin:5})""")
        page.click('#tabs-top [data-view="tourney"]')

        t0 = tour()
        bye_i = next(i for i, m in enumerate(t0['rounds'][0]) if m.get('bye'))
        slots = page.evaluate("() => window.__psim.lateFreeSlots()")
        assert any(s['key'] == f'S:0:{bye_i}' for s in slots)

        enroll('Ligero Fuera', 'free', f'S:0:{bye_i}', confirm=True, shot=True)
        t1 = tour()
        k = next(i for i, e in enumerate(t1['entrants']) if e['name'] == 'Ligero Fuera')
        m = t1['rounds'][0][bye_i]
        assert not m.get('bye') and m['winner'] is None and k in (m['a'], m['b']), m
        assert t1['rounds'][1][bye_i // 2]['a' if bye_i % 2 == 0 else 'b'] is None
        assert t1['entrants'][k]['carry'] == {'damage': 0}
        assert t1['size'] == 6 and t1['total'] == t0['total'] + 1

        # Sustituir a otro que tiene pase directo
        bye2 = next(i for i, mm in enumerate(t1['rounds'][0]) if mm.get('bye'))
        old = t1['rounds'][0][bye2]['a']
        old_name = t1['entrants'][old]['name']
        old_rec = page.evaluate("(id)=>{const c=PCareer.get(id);return [c.w,c.l,c.d,c.fightsN]}", t1['entrants'][old]['careerId'])
        enroll('Nuevo Competidor', 'replace', old)
        t2 = tour()
        nk = next(i for i, e in enumerate(t2['entrants']) if e['name'] == 'Nuevo Competidor')
        assert t2['rounds'][0][bye2]['a'] == nk and t2['rounds'][0][bye2]['winner'] == nk
        assert old not in [x for mm in [m for rd in t2['rounds'] for m in rd] for x in (mm['a'], mm['b'])]
        assert old_rec == page.evaluate("(id)=>{const c=PCareer.get(id);return [c.w,c.l,c.d,c.fightsN]}", t1['entrants'][old]['careerId'])
        assert '➕ inscripción tardía' in page.locator('#tourney').inner_text()
        assert page.evaluate("() => JSON.stringify(window.__psim.CD)") == cd0
        page.evaluate("() => { const e=document.querySelector('#t-enroll'); window.scrollTo(0, e.getBoundingClientRect().top + window.scrollY - 90); }")
        page.screenshot(path=str(SHOTS / 'v61-2-cuadro.png'))
        finish('single bye')

        # Cuadro completo: explicar y ofrecer sustitución; no sustituir a quien ya peleó
        setup('single', 0, 4)
        page.click('#t-simr')
        t = tour()
        played = {x for mm in t['rounds'][0] if mm.get('winner') is not None and not mm.get('bye') for x in (mm['a'], mm['b'])}
        page.click('#t-enroll')
        assert page.locator('#late-no-free').is_visible()
        assert page.locator('#late-mode-free').is_disabled()
        if page.evaluate("() => window.__psim.lateReplaceable().length"):
            assert page.locator('#late-mode-replace').is_checked()
        else:
            assert page.locator('#late-none').is_visible()
        page.click('#late-cancel')
        if played:
            r = page.evaluate("([id,k])=>window.__psim.enrollLate(id,'replace',String(k),true)", [cid('Luchador 17'), next(iter(played))])
            assert not r['ok'], r
        finish('single full')

        # 2. Doble eliminación: sustitución y propagación de un hueco libre
        setup('double', 0, 6)
        t = tour()
        # Juega la primera oleada
        page.click('#t-simr')
        t = tour()
        allm = [mm for rd in t['winners'] + t['losers'] for mm in rd] + [t['gf']]
        played = {x for mm in allm if mm.get('done') and not mm.get('bye') for x in (mm['a'], mm['b'])}
        reps = page.evaluate("() => window.__psim.lateReplaceable()")
        assert reps, t
        assert all(r['k'] not in played for r in reps)
        # Preferir a quien recibió un pase directo
        bye_players = [mm['winner'] for mm in t['winners'][0] if mm.get('bye')]
        old = next((r['k'] for r in reps if r['k'] in bye_players), reps[0]['k'])
        old_id = t['entrants'][old]['careerId']
        rec = page.evaluate("(id)=>{const c=PCareer.get(id);return [c.w,c.l,c.d,c.fightsN]}", old_id)
        history = {mm['id']: (mm['a'], mm['b'], mm['winner']) for mm in allm if mm.get('done') and not mm.get('bye')}
        enroll('Luchador 10', 'replace', old)
        t = tour()
        newk = next(i for i, e in enumerate(t['entrants']) if e['name'] == 'Luchador 10')
        allm = [mm for rd in t['winners'] + t['losers'] for mm in rd] + [t['gf']]
        assert any(newk in (mm['a'], mm['b']) for mm in allm)
        assert not any(old in (mm['a'], mm['b'], mm['winner'], mm.get('loser')) for mm in allm)
        for mm in allm:
            if mm['id'] in history:
                assert (mm['a'], mm['b'], mm['winner']) == history[mm['id']]
        assert rec == page.evaluate("(id)=>{const c=PCareer.get(id);return [c.w,c.l,c.d,c.fightsN]}", old_id)
        assert t['entrants'][newk]['carry'] == {'damage': 0}
        assert '➕ inscripción tardía' in page.locator('#tourney').inner_text()
        # Hueco libre en doble eliminación
        slots = page.evaluate("() => window.__psim.lateFreeSlots()")
        if slots:
            enroll('Luchador 11', 'free', slots[0]['key'])
            t = tour()
            added = next(i for i, e in enumerate(t['entrants']) if e['name'] == 'Luchador 11')
            mid = slots[0]['key'][2:]
            mm = next(x for rd in t['winners'] + t['losers'] for x in rd if x['id'] == mid)
            assert not mm['done'] and not mm['bye'] and added in (mm['a'], mm['b']), mm
        finish('double replacement')

        # Doble eliminación: rellenar sucesivamente todos los pases directos iniciales
        setup('double', 0, 5)
        count = 0
        for name in ['Luchador 12', 'Luchador 13', 'Luchador 14']:
            slots = page.evaluate("() => window.__psim.lateFreeSlots()")
            if not slots: break
            enroll(name, 'free', slots[0]['key']); count += 1
        assert count == 3, count
        t = tour()
        assert t['size'] == 8
        assert not any(mm['bye'] for mm in t['winners'][0])
        finish('double byes')

        # 3. Liga: añadir a mitad de fase y sustituir
        setup('league', 0, 5)
        page.click('#t-simr')
        t0 = tour()
        old_matches = {mm['id']: mm for j in t0['jornadas'] for mm in j}
        enroll('Luchador 9', 'free', 'league')
        t1 = tour()
        nk = next(i for i, e in enumerate(t1['entrants']) if e['name'] == 'Luchador 9')
        league = [mm for j in t1['jornadas'] for mm in j]
        mine = [mm for mm in league if nk in (mm['a'], mm['b'])]
        opponents = [mm['b'] if mm['a'] == nk else mm['a'] for mm in mine]
        assert sorted(opponents) == list(range(len(t0['entrants']))), opponents
        byid = {mm['id']: mm for mm in league}
        for mid, mm in old_matches.items():
            assert byid[mid] == mm
        assert len(byid) == len(league)
        assert t1['entrants'][nk]['carry'] == {'damage': 0}

        # Proteger Alba y ALBUCHIS; inscripción explícita permitida
        alba = page.evaluate("() => PCareer.protectedList().map(c=>({id:c.id,name:c.data.name}))")
        assert alba
        la = alba[0]
        enroll_id_name = la['name']
        reps = page.evaluate("() => window.__psim.lateReplaceable()")
        assert any(r['k'] == nk for r in reps)
        page.click('#t-enroll')
        page.select_option('#late-fighter', la['id'])
        page.check('#late-mode-replace')
        page.select_option('#late-target', str(nk))
        if page.locator('#late-div-confirm').count():
            page.check('#late-div-confirm')
        page.click('#late-submit')
        assert page.locator('#late-overlay').count() == 0

        # Persistencia tras recargar
        page.wait_for_timeout(300)
        before = tour()
        stored = page.evaluate("() => PDB.getMeta('tournament')")
        assert stored == before
        page.reload(wait_until='networkidle'); ready()
        page.click('#tabs-top [data-view="tourney"]')
        after = tour()
        assert after['entrants'] == before['entrants']
        assert after['jornadas'] == before['jornadas']
        assert after['lateEntries'] == before['lateEntries']
        assert after['division'] == 'pesado'
        assert '➕ inscripción tardía' in page.locator('#tourney').inner_text()
        assert page.evaluate("() => JSON.stringify(window.__psim.CD)") == cd0
        assert page.evaluate("(n)=>PCareer.list().some(c=>c.data.name===n && c.protected)", enroll_id_name)

        with page.expect_download() as dl:
            page.evaluate("() => window.__psim.exportBackup()")
        backup = json.loads(Path(dl.value.path()).read_text())
        assert backup['tournament']['lateEntries'] == before['lateEntries']
        restored = page.evaluate("""async (b)=>{
          const err=window.__psim.validateBackup(b); if(err) return {err};
          await window.__psim.applyImport(b,'replace');
          return {err:null,entries:window.__psim.T.lateEntries};
        }""", backup)
        assert restored['err'] is None and restored['entries'] == before['lateEntries'], restored
        page.click('#tabs-top [data-view="tourney"]')

        # Llevar la liga hasta el comienzo de playoffs
        page.evaluate("""() => {
          const P=window.__psim;
          for(let i=0;i<40 && !P.T.playoffsSeeded && P.T.champion==null;i++){
             const b=document.querySelector('#t-simr'); if(!b) break; b.click();
          }
        }""")
        t = tour()
        assert t['playoffsSeeded'], 'League did not reach playoffs'
        if t['champion'] is None:
            page.click('#tabs-top [data-view="tourney"]')
            page.click('#t-enroll')
            assert page.locator('#late-mode-free').is_disabled()
            assert 'fase de liga ya ha terminado' in page.locator('#late-no-free').inner_text()
            page.click('#late-cancel')
            r = page.evaluate("id=>window.__psim.enrollLate(id,'free','league',true)", cid('Luchador 18'))
            assert not r['ok']
        finish('league')

        # Sustitución en playoffs de liga: un competidor que no jugó (estado preparado)
        setup('league', 0, 4)
        prep = page.evaluate("""() => {
          const t=window.__psim.T;
          // Marcar como iniciados los playoffs con un participante aún sin combates
          t.jornadas.forEach(j=>j.forEach(m=>{m.done=true; m.a='BYE'; m.b='BYE'; m.winner='BYE';}));
          t.playoffsSeeded=true;
          t.playoffs.sf0.a=0; t.playoffs.sf0.b=3;
          t.playoffs.sf1.a=1; t.playoffs.sf1.b=2;
          document.querySelector('#tabs-top [data-view="setup"]').click();
          document.querySelector('#tabs-top [data-view="tourney"]').click();
          return window.__psim.lateReplaceable();
        }""")
        assert any(r['k'] == 3 for r in prep), prep
        enroll('Luchador 18', 'replace', 3)
        t = tour()
        assert t['entrants'][t['playoffs']['sf0']['b']]['name'] == 'Luchador 18'
        standings = page.evaluate("() => PTourney.leagueStandings(window.__psim.T).map(r=>r.name)")
        assert 'Luchador 4' not in standings and 'Luchador 18' in standings
        finish('league playoffs replacement')

        # Recorrido adicional: varios tamaños y entrada después de jugar una ronda
        for fmt in ['single', 'double']:
            for size in [3, 5, 7, 9, 11]:
                setup(fmt, 0, size)
                if size % 2 == 1 and size > 3:
                    page.click('#t-simr')
                filled = 0
                for name in [f'Luchador {i}' for i in range(12, 19)]:
                    if name in {e['name'] for e in tour()['entrants']}:
                        continue
                    slots = page.evaluate("() => window.__psim.lateFreeSlots()")
                    if not slots or tour()['champion'] is not None:
                        break
                    first_round = [x for x in slots if x['key'].startswith('S:0:') or x['key'].startswith('D:W_0_')]
                    if not first_round:
                        break
                    r = page.evaluate("([id,k])=>window.__psim.enrollLate(id,'free',k,true)", [cid(name), first_round[0]['key']])
                    assert r['ok'], (fmt, size, r)
                    filled += 1
                if tour()['champion'] is None:
                    page.evaluate("() => { const b=document.querySelector('#t-sima'); if(b)b.click(); }")
                t = tour()
                assert t['champion'] is not None, (fmt, size, 'stuck', json.dumps(t, ensure_ascii=False)[:1500])
        print('Additional bracket stress checks passed')

        # La creación desde la interfaz guarda la división
        page.click('#t-abort')
        page.select_option('#t-div', 'pesado')
        page.select_option('#t-format', 'single')
        if page.locator('#t-create').is_enabled():
            page.click('#t-create')
            assert page.evaluate("() => window.__psim.T.division") == 'pesado'
            assert 'Pesado' in page.locator('#t-division').inner_text()

        layout()
        assert not errors, errors
        browser.close()
    srv.shutdown()
    print('ALL v6.1 HEADLESS CHECKS PASSED (0 JS errors, hscroll: 0)!')

if __name__ == '__main__':
    main()
