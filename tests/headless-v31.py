"""Comprobación headless de Power Slap Sim v3.1 (botón Reiniciar). Uso: python3 tests/headless-v31.py [URL]"""
import asyncio, json, os, sys, tempfile
from playwright.async_api import async_playwright
BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:8765/index.html'
OUT = '/workspace/power-slap-sim-shots/'
SAMSUNG = 'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/25.0 Chrome/121.0.0.0 Mobile Safari/537.36'
TMP = tempfile.mkdtemp()
IDB = """new Promise(r=>{const q=indexedDB.open('power-slap-sim');q.onsuccess=()=>{const db=q.result;const t=db.transaction(['profiles','fights','meta']);const o={};['profiles','fights','meta'].forEach(s=>{const g=t.objectStore(s).getAll();g.onsuccess=()=>o[s]=g.result});t.oncomplete=()=>r(o)}})"""
report = {}

async def fill(page, i, name, sex, h, w):
    await page.fill(f'#f{i}-name', name); await page.select_option(f'#f{i}-sex', sex)
    await page.fill(f'#f{i}-height', str(h)); await page.fill(f'#f{i}-weight', str(w))
    await page.locator(f'#f{i}-weight').press('Tab')

async def state(page):
    idb = await page.evaluate(IDB)
    return {'profiles': len(idb['profiles']), 'fights': len(idb['fights']), 'meta': sorted(m['key'] for m in idb['meta']),
            'localStorage': await page.evaluate("Object.keys(localStorage)")}

async def run(p, name, ctxargs):
    b = await p.chromium.launch()
    ctx = await b.new_context(**ctxargs, locale='es-ES', accept_downloads=True)
    page = await ctx.new_page()
    errs = []
    page.on('pageerror', lambda e: errs.append('pageerror: ' + str(e)))
    page.on('console', lambda m: errs.append('console.' + m.type + ': ' + m.text) if m.type == 'error' else None)
    r = report.setdefault(name, {})
    # datos antiguos de v2 en localStorage para comprobar que no resucitan tras borrar todo
    await page.goto(BASE)
    await page.evaluate("""()=>{localStorage.clear();indexedDB.deleteDatabase('power-slap-sim');}""")
    await page.evaluate("""()=>{localStorage.setItem('psim.career.v1', JSON.stringify({day:3, fighters:[{id:'cOLD', data:{name:'Viejo V2', sex:'M', age:30, height:180, weight:90}, w:1,l:0,d:0,history:[]}]}));}""")
    await page.reload(); await page.evaluate("window.__psim.ready"); await page.wait_for_timeout(300)
    r['migrated_v2_profiles'] = (await state(page))['profiles']
    # crear perfiles con un combate
    await page.evaluate("localStorage.clear()")
    for i in (0, 1):
        await page.locator('.fcard').nth(i).locator('[data-act=clear]').click()
    await fill(page, 0, 'Marta Guardada', 'F', 170, 66); await fill(page, 1, 'Pedro Manual', 'M', 188, 95)
    await page.fill('#opt-seed', '449')
    await page.click('#btn-start'); await page.wait_for_selector('#view-fight.active')
    await page.click('#btn-skip'); await page.wait_for_selector('#btn-summary:not(.hidden)', timeout=60000)
    await page.evaluate("document.querySelectorAll('.tab[data-view=setup]')[0].click()"); await page.wait_for_timeout(300)
    r['before'] = await state(page)
    # botón visible
    r['reset_btn_visible'] = await page.locator('#btn-reset').is_visible()
    r['topbar_hscroll'] = await page.evaluate("document.documentElement.scrollWidth-document.documentElement.clientWidth")
    await page.screenshot(path=OUT + f'v31-{name}-1-topbar.png')
    # diálogo
    await page.click('#btn-reset'); await page.wait_for_timeout(300)
    await page.screenshot(path=OUT + f'v31-{name}-2-dialog.png')
    await page.click('#reset-dlg [data-r=cancel]'); await page.wait_for_timeout(200)
    r['cancel_closes'] = not await page.locator('#reset-dlg').evaluate("d=>d.open")
    await page.evaluate("document.querySelectorAll('.tab[data-view=career]')[0].click()"); await page.wait_for_timeout(200)
    for _ in range(8):
        await page.click('#rest30')
    await page.evaluate("document.querySelectorAll('.tab[data-view=setup]')[0].click()"); await page.wait_for_timeout(200)
    # combate en tiempo real con cuenta atrás
    await page.click('#btn-start'); await page.wait_for_selector('#view-fight.active')
    await page.click('#btn-auto')
    await page.wait_for_selector('#timer:not(.hidden)', timeout=30000)
    await page.wait_for_timeout(2500)
    r['timer_before_reset'] = await page.inner_text('#t-num')
    t_before = await page.evaluate("window.__psim.timings.length")
    await page.click('#btn-reset'); await page.wait_for_timeout(200)
    await page.click('#reset-dlg [data-r=fight]'); await page.wait_for_timeout(1500)
    r['after_reset_fight'] = {
        'on_setup': await page.locator('#view-setup.active').count() == 1,
        'corners': [await page.input_value('#f0-name'), await page.input_value('#f1-name'), await page.input_value('#f0-height')],
        'log_items': await page.locator('#log li').count(),
        'timer_hidden': await page.locator('#timer.hidden').count() == 1,
        'stage_empty': (await page.locator('#stage').inner_html()).strip() == '',
        'summary_placeholder': 'aparecerá cuando termine' in await page.inner_text('#summary'),
        'msg': await page.inner_text('#start-msg')}
    await page.wait_for_timeout(4000)
    r['after_reset_fight']['timings_grew'] = (await page.evaluate("window.__psim.timings.length")) - t_before
    await page.screenshot(path=OUT + f'v31-{name}-3-after-reset-fight.png', full_page=True)
    await page.reload(); await page.evaluate("window.__psim.ready"); await page.wait_for_timeout(300)
    r['after_reset_fight_reload'] = await state(page)
    r['after_reset_fight_reload']['corners'] = [await page.input_value('#f0-name'), await page.input_value('#f1-name')]
    # borrar todo
    await page.click('#btn-reset'); await page.wait_for_timeout(200)
    await page.click('#reset-dlg [data-r=wipe]'); await page.wait_for_timeout(300)
    await page.screenshot(path=OUT + f'v31-{name}-4-dialog-wipe-confirm.png')
    async with page.expect_download(timeout=15000) as dl:
        await page.click('#reset-dlg [data-r=export]')
    d = await dl.value; await d.save_as(os.path.join(TMP, name + '.json'))
    r['wipe_export_file'] = d.suggested_filename
    r['wipe_export_note'] = await page.inner_text('#dlg-note')
    async with page.expect_navigation(timeout=15000):
        await page.click('#reset-dlg [data-r=wipe-confirm]')
    await page.evaluate("window.__psim.ready"); await page.wait_for_timeout(400)
    r['after_wipe'] = await state(page)
    r['after_wipe']['library_cards'] = await page.locator('#library .ccard').count()
    r['after_wipe']['corners'] = [await page.input_value('#f0-name'), await page.input_value('#f1-name')]
    await page.reload(); await page.evaluate("window.__psim.ready"); await page.wait_for_timeout(400)
    r['after_wipe_reload'] = await state(page)
    r['after_wipe_reload']['library_cards'] = await page.locator('#library .ccard').count()
    await page.screenshot(path=OUT + f'v31-{name}-5-after-wipe.png', full_page=True)
    r['sw_cache'] = await page.evaluate("caches.keys()")
    r['errors'] = errs
    await b.close()

async def main():
    async with async_playwright() as p:
        await run(p, 'mobile', dict(viewport={'width': 412, 'height': 915}, device_scale_factor=2, is_mobile=True, has_touch=True, user_agent=SAMSUNG))
        await run(p, 'desktop', dict(viewport={'width': 1440, 'height': 900}))
    print(json.dumps(report, ensure_ascii=False, indent=1))
asyncio.run(main())
