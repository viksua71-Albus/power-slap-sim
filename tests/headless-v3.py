"""Comprobación headless de Power Slap Sim v3 (Playwright): perfiles manuales, antropometría calculada, IndexedDB,
exportar/importar JSON, migración v2, torneo con pocos perfiles, combate completo. Uso: python3 tests/headless-v3.py [URL]"""
import asyncio, json, os, sys, tempfile
from playwright.async_api import async_playwright
BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:8765/index.html'
OUT = '/workspace/power-slap-sim-shots/'
SAMSUNG = 'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/25.0 Chrome/121.0.0.0 Mobile Safari/537.36'
TMP = tempfile.mkdtemp()
report = {}

IDB = """new Promise(r=>{const q=indexedDB.open('power-slap-sim');q.onsuccess=()=>{const db=q.result;const t=db.transaction(['profiles','fights','meta']);const o={};['profiles','fights','meta'].forEach(s=>{const g=t.objectStore(s).getAll();g.onsuccess=()=>o[s]=g.result});t.oncomplete=()=>r(o)}})"""

async def tab(page, view):
    await page.evaluate('''(v)=>{const bs=[...document.querySelectorAll('.tab[data-view="'+v+'"]')].filter(b=>b.offsetParent!==null);bs[0].click();}''', view)
    await page.wait_for_timeout(300)

async def ready(page):
    await page.evaluate("window.__psim.ready")
    await page.wait_for_timeout(200)

async def derived(page, i):
    return await page.evaluate("(i)=>['neck','reach','handLen'].map(k=>document.getElementById('f'+i+'-'+k).textContent)", i)

async def fill(page, i, name, sex, h, w, extra=None):
    await page.fill(f'#f{i}-name', name)
    await page.select_option(f'#f{i}-sex', sex)
    # teclear (input en vivo) en lugar de fill, para comprobar el recálculo mientras se escribe
    for k, v in (('height', h), ('weight', w)):
        await page.fill(f'#f{i}-{k}', '')
        await page.type(f'#f{i}-{k}', str(v))
    await page.locator(f'#f{i}-weight').press('Tab')
    if extra:
        for k, v in extra.items():
            await page.fill(f'#f{i}-{k}', str(v))

async def run(p, name, ctxargs):
    b = await p.chromium.launch()
    ctx = await b.new_context(**ctxargs, locale='es-ES', accept_downloads=True)
    page = await ctx.new_page()
    errs = []
    page.on('pageerror', lambda e: errs.append('pageerror: ' + str(e)))
    page.on('console', lambda m: errs.append('console.' + m.type + ': ' + m.text) if m.type == 'error' else None)
    r = report.setdefault(name, {})
    # ---------- 0. migración v2 (localStorage) ----------
    await page.goto(BASE)
    await page.evaluate("""()=>{localStorage.clear();indexedDB.deleteDatabase('power-slap-sim');}""")
    await page.evaluate("""()=>{
      localStorage.setItem('psim.career.v1', JSON.stringify({day:12, fighters:[
        {id:'cOLD1', data:{name:'Marta Guardada', sex:'F', age:30, height:170, weight:66, bodyFat:21, neck:50, reach:60, handLen:23, hand:6, exp:3, chin:6, dom:'D', skin:1},
         w:3,l:1,d:0,koW:1,koL:0,fightsN:4,damage:10,conc:1,locs:0,totalDamage:40,suspendedUntil:0,history:[{day:5,opp:'X',res:'Victoria',method:'KO',ctx:'Combate',dmg:10,susp:7,inj:[]}],created:1}]}));
      localStorage.setItem('psim.fighters.v2', JSON.stringify({f:[
        {name:'Tiago «Trueno» Ferraz', sex:'M', skin:3, age:27, height:182, weight:98, bodyFat:14, neck:42, reach:78, handLen:20, hand:8, exp:4, chin:7, dom:'D'},
        {name:'Pedro Manual', sex:'M', age:26, height:188, weight:95, bodyFat:15, neck:30, reach:60, handLen:15, hand:7, exp:3, chin:6, dom:'I', skin:2}], l:[null,null]}));
    }""")
    await page.reload(); await ready(page)
    idb = await page.evaluate(IDB)
    mig = {p['data']['name']: {k: p['data'][k] for k in ('neck', 'reach', 'handLen')} | {'record': f"{p['w']}-{p['l']}-{p['d']}", 'history': len(p['history'])} for p in idb['profiles']}
    r['migration_profiles'] = mig
    r['migration_day'] = [m['value'] for m in idb['meta'] if m['key'] == 'careerDay']
    r['migration_corners'] = [await page.input_value('#f0-name'), await page.input_value('#f1-name')]
    await page.evaluate("""()=>{localStorage.clear();}""")
    # limpiar IndexedDB para empezar de cero
    await page.evaluate("""()=>new Promise(r=>{const q=indexedDB.deleteDatabase('power-slap-sim');q.onsuccess=q.onerror=q.onblocked=()=>r()})""")
    await page.reload(); await ready(page)
    r['empty_start_corners'] = [await page.input_value('#f0-name'), await page.input_value('#f1-name'), await page.input_value('#f0-sex'), await page.input_value('#f0-height')]
    r['preset_or_random_ui'] = await page.evaluate("""[...document.querySelectorAll('button,option,p,select')].filter(e=>/aleatori|ejemplo|preset/i.test(e.textContent)).map(e=>e.textContent.trim().slice(0,60))""")
    await page.screenshot(path=OUT + f'v3-{name}-1-empty-form.png', full_page=True)

    # ---------- 1. antropometría calculada en vivo ----------
    cases = [('F', 180, 70), ('M', 175, 80), ('M', 190, 110), ('F', 160, 55)]
    dv = {}
    for sex, h, w in cases:
        await page.select_option('#f0-sex', sex)
        await page.fill('#f0-height', ''); await page.type('#f0-height', str(h))
        await page.fill('#f0-weight', ''); await page.type('#f0-weight', str(w))
        dv[f'{sex} {h} cm {w} kg'] = await derived(page, 0)
    r['derived'] = dv
    # cambio de sexo en vivo
    await page.select_option('#f0-sex', 'M'); dv['M 160 55 (cambio de sexo)'] = await derived(page, 0)
    await page.select_option('#f0-sex', 'F'); await page.fill('#f0-height', '180'); await page.fill('#f0-weight', '70')
    await page.locator('.fcard').nth(0).screenshot(path=OUT + f'v3-{name}-2-form-derived.png')

    # ---------- 2. torneo con pocos perfiles ----------
    await tab(page, 'tourney')
    r['tourney_msg_0'] = (await page.inner_text('#t-few')).strip() if await page.locator('#t-few').count() else None
    await page.screenshot(path=OUT + f'v3-{name}-3-tournament-too-few.png', full_page=True)
    await tab(page, 'setup')

    # ---------- 3. combate completo con dos luchadores manuales ----------
    await fill(page, 0, 'Marta Guardada', 'F', 170, 66)
    await fill(page, 1, 'Pedro Manual', 'M', 188, 95)
    await page.fill('#opt-seed', '449')
    await page.click('#btn-start')
    await page.wait_for_selector('#view-fight.active', timeout=10000)
    await page.click('#btn-skip')
    await page.wait_for_selector('#btn-summary:not(.hidden)', timeout=60000)
    r['fight_result'] = await page.inner_text('#banner')
    await tab(page, 'setup')
    r['library_after_fight'] = await page.locator('#library .ccard h3').all_inner_texts()
    # dos perfiles más para el torneo
    for nm, sx, h, w in (('Sara Manual', 'F', 165, 60), ('Jorge Manual', 'M', 180, 85), ('Elena Manual', 'F', 172, 64)):
        await page.locator('.fcard').nth(0).locator('[data-act=clear]').click()
        await page.locator('.fcard').nth(1).locator('[data-act=clear]').click()
        await fill(page, 0, nm, sx, h, w)
        other = {'Sara Manual': ('Iván Manual', 'M', 176, 78), 'Jorge Manual': ('Rosa Manual', 'F', 168, 62), 'Elena Manual': ('Hugo Manual', 'M', 185, 90)}[nm]
        await fill(page, 1, *other)
        await page.click('#btn-start')
        await page.wait_for_selector('#view-fight.active', timeout=10000)
        await page.click('#btn-skip')
        await page.wait_for_selector('#btn-summary:not(.hidden)', timeout=60000)
        await tab(page, 'setup')
    r['library_profiles'] = await page.locator('#library .ccard h3').all_inner_texts()
    await page.locator('#library').screenshot(path=OUT + f'v3-{name}-4-library.png')

    # ---------- 4. persistencia tras recargar ----------
    before = await page.evaluate(IDB)
    await page.reload(); await ready(page)
    after = await page.evaluate(IDB)
    r['persist_reload'] = {
        'profiles_before': len(before['profiles']), 'profiles_after': len(after['profiles']),
        'same_profiles': json.dumps(before['profiles'], sort_keys=True) == json.dumps(after['profiles'], sort_keys=True),
        'fights_before': len(before['fights']), 'fights_after': len(after['fights']),
        'library_cards_after': await page.locator('#library .ccard').count(),
        'corners_after': [await page.input_value('#f0-name'), await page.input_value('#f1-name')]}

    # ---------- 5. exportar ----------
    async with page.expect_download(timeout=15000) as dl:
        await page.locator('#library [data-io=export]').click()
    d = await dl.value
    exp_path = os.path.join(TMP, f'{name}-backup.json')
    await d.save_as(exp_path)
    bk = json.load(open(exp_path))
    r['export'] = {'file': d.suggested_filename, 'format': bk.get('format'), 'version': bk.get('version'), 'profiles': len(bk['career']['fighters']), 'fights': len(bk['fights'])}

    # ---------- 6. JSON inválido ----------
    bad = os.path.join(TMP, 'malo.json'); open(bad, 'w').write('{esto no es json')
    await page.set_input_files('#import-file', bad); await page.wait_for_timeout(400)
    r['invalid_json_msg'] = await page.locator('#library .lib-msg').inner_text()
    bad2 = os.path.join(TMP, 'otro.json'); json.dump({'hello': 'world'}, open(bad2, 'w'))
    await page.set_input_files('#import-file', bad2); await page.wait_for_timeout(400)
    r['wrong_format_msg'] = await page.locator('#library .lib-msg').inner_text()
    r['profiles_after_invalid'] = await page.locator('#library .ccard').count()

    # ---------- 7. borrar todo y reimportar (reemplazar) ----------
    ids = await page.evaluate("[...document.querySelectorAll('#library .ccard')].map(e=>e.dataset.id)")
    for pid in ids:
        btn = page.locator(f'#library .ccard[data-id="{pid}"] [data-a=del]')
        await btn.click(); await page.wait_for_timeout(100)
        await page.locator(f'#library .ccard[data-id="{pid}"] [data-a=del]').click(); await page.wait_for_timeout(150)
    r['after_delete_all'] = (await page.evaluate(IDB))['profiles'].__len__()
    await page.set_input_files('#import-file', exp_path); await page.wait_for_timeout(400)
    r['import_choice_shown'] = await page.locator('#library .io-choice:not(.hidden)').count() == 1
    await page.locator('#library [data-imp=replace]').click(); await page.wait_for_timeout(600)
    r['import_replace_msg'] = await page.locator('#library .lib-msg').inner_text()
    restored = await page.evaluate(IDB)
    r['restored'] = {'profiles': len(restored['profiles']), 'fights': len(restored['fights']),
                     'same_as_backup': json.dumps(sorted(restored['profiles'], key=lambda x: x['id']), sort_keys=True) == json.dumps(sorted(bk['career']['fighters'], key=lambda x: x['id']), sort_keys=True)}
    await page.reload(); await ready(page)
    r['restored_after_reload'] = len((await page.evaluate(IDB))['profiles'])

    # ---------- 8. importar combinando ----------
    await page.set_input_files('#import-file', exp_path); await page.wait_for_timeout(400)
    await page.locator('#library [data-imp=merge]').click(); await page.wait_for_timeout(600)
    r['import_merge_msg'] = await page.locator('#library .lib-msg').inner_text()
    r['profiles_after_merge'] = len((await page.evaluate(IDB))['profiles'])
    await page.locator('#library').screenshot(path=OUT + f'v3-{name}-5-library-import-export.png')

    # ---------- 9. torneo con suficientes perfiles ----------
    await tab(page, 'career')
    for _ in range(6):
        await page.click('#rest30')
    await tab(page, 'tourney')
    r['tourney_msg_many'] = (await page.inner_text('#t-few')).strip() if await page.locator('#t-few').count() else None
    boxes = page.locator('#tourney .cand input:not(:disabled)')
    n = await boxes.count(); r['tourney_candidates'] = n
    for k in range(min(4, n)):
        await boxes.nth(k).check()
    if await page.locator('#t-create:not(:disabled)').count():
        await page.click('#t-create')
        played = 0
        while await page.locator('#t-play').count():
            await page.click('#t-play')
            await page.click('#btn-skip')
            await page.wait_for_selector('#btn-tback:not(.hidden)', timeout=60000)
            played += 1
            await page.click('#btn-tback')
            await page.wait_for_timeout(200)
        r['tournament_matches'] = played
        r['champion'] = await page.inner_text('.champ') if await page.locator('.champ').count() else None
    await page.screenshot(path=OUT + f'v3-{name}-6-tournament-bracket.png', full_page=True)
    r['hscroll'] = await page.evaluate("document.documentElement.scrollWidth-document.documentElement.clientWidth")
    r['sw_cache'] = await page.evaluate("caches.keys()")
    r['errors'] = errs
    await b.close()

async def main():
    async with async_playwright() as p:
        await run(p, 'mobile', dict(viewport={'width': 412, 'height': 915}, device_scale_factor=2, is_mobile=True, has_touch=True, user_agent=SAMSUNG))
        await run(p, 'desktop', dict(viewport={'width': 1440, 'height': 900}))
    print(json.dumps(report, ensure_ascii=False, indent=1))
asyncio.run(main())
