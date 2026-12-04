"""Comprobación headless de Power Slap Sim v2 (Playwright). Uso: servir la carpeta en :8765 y ejecutar."""
import asyncio, base64, json, sys, time
from playwright.async_api import async_playwright
BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:8765/index.html'
OUT = '/workspace/power-slap-sim-shots/'
SAMSUNG = 'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/25.0 Chrome/121.0.0.0 Mobile Safari/537.36'
report = {}

async def tab(page, view, r):
    info = await page.evaluate('''(v)=>{const bs=[...document.querySelectorAll('.tab[data-view="'+v+'"]')].filter(b=>b.offsetParent!==null);const b=bs[0];const q=b.getBoundingClientRect();
      const el=document.elementFromPoint(q.left+q.width/2,q.top+q.height/2);const ok=b.contains(el);if(!ok){window.scrollTo(0,0);} b.click();return ok?null:(el?el.className:'none')+' @'+Math.round(q.top)+' scrollY='+scrollY+' ih='+innerHeight;}''', view)
    if info: r.setdefault('nav_intercepts', []).append(view + ': ' + info)
    await page.wait_for_timeout(250)

async def run(p, name, ctxargs, speed):
    b = await p.chromium.launch()
    ctx = await b.new_context(**ctxargs, locale='es-ES', accept_downloads=True)
    page = await ctx.new_page()
    errs = []
    page.on('pageerror', lambda e: errs.append('pageerror: ' + str(e)))
    page.on('console', lambda m: errs.append('console.' + m.type + ': ' + m.text) if m.type == 'error' else None)
    r = report.setdefault(name, {})
    await page.goto(BASE)
    await page.evaluate("localStorage.clear()")
    await page.reload()
    await page.wait_for_timeout(400)
    await page.screenshot(path=OUT + f'v2-{name}-1-setup.png')
    # --- combate en tiempo real con médico ---
    await page.fill('#opt-seed', '449')
    await page.click('#btn-start')
    if speed != 1:
        await page.click(f'#speed-seg button[data-speed="{speed}"]')
    t0 = time.time()
    await page.click('#btn-auto')
    await page.wait_for_function("window.__psim.timings.length>=1", timeout=60000)
    r['prep_timing'] = await page.evaluate("window.__psim.timings[0]")
    await page.wait_for_selector('#timer.rec', timeout=20000)
    await page.wait_for_timeout(int(4500 / speed))
    await page.screenshot(path=OUT + f'v2-{name}-2-recovery-countdown.png')
    await page.wait_for_selector('#doc-v.verdict', timeout=40000)
    await page.wait_for_timeout(150)
    await page.screenshot(path=OUT + f'v2-{name}-3-doctor-check.png')
    await page.wait_for_function("window.__psim.timings.length>=2", timeout=40000)
    r['rec_timing'] = await page.evaluate("window.__psim.timings[1]")
    r['wall_toss_to_rec_end_s'] = round(time.time() - t0, 1)
    await page.click('#btn-skip')
    await page.wait_for_selector('#btn-summary:not(.hidden)', timeout=60000)
    await page.click('#btn-replay')
    await page.wait_for_timeout(2300)
    await page.screenshot(path=OUT + f'v2-{name}-4-slowmo-replay.png')
    await page.wait_for_timeout(2500)
    await page.click('#btn-summary')
    await page.wait_for_timeout(400)
    r['faces_svg'] = await page.locator('#summary .face svg').count()
    await page.screenshot(path=OUT + f'v2-{name}-5-summary.png')
    await page.locator('#summary .sum-grid').screenshot(path=OUT + f'v2-{name}-6-faces-before-after.png')
    durl = await page.evaluate("window.__psim.buildShareImage()")
    open(OUT + f'v2-{name}-7-share-image.png', 'wb').write(base64.b64decode(durl.split(',')[1]))
    # botón compartir: en headless no hay Web Share -> descarga
    async with page.expect_download(timeout=15000) as dl:
        await page.click('#s-share')
    r['share_download'] = (await dl.value).suggested_filename
    # --- modo carrera ---
    await tab(page, 'setup', r)
    await page.locator('.fcard').nth(0).locator('[data-act=save]').click()
    await page.locator('.fcard').nth(1).locator('[data-act=save]').click()
    await page.fill('#opt-seed', '')
    await page.click('#btn-start')
    await page.click('#btn-skip')
    await page.wait_for_selector('#btn-summary:not(.hidden)', timeout=60000)
    await tab(page, 'career', r)
    await page.wait_for_timeout(300)
    await page.locator('#career details').first.evaluate("d=>d.open=true")
    await page.screenshot(path=OUT + f'v2-{name}-8-career.png', full_page=True)
    r['career_cards'] = await page.locator('#career .ccard').count()
    r['career_suspended'] = await page.locator('#career .ccard.is-susp').count()
    await tab(page, 'setup', r)
    await page.click('#btn-start')
    await page.wait_for_timeout(300)
    r['suspension_block_msg'] = await page.inner_text('#start-msg')
    r['still_on_setup'] = await page.locator('#view-setup.active').count() == 1
    await page.screenshot(path=OUT + f'v2-{name}-9-suspension-block.png')
    await tab(page, 'career', r)
    for _ in range(4):
        await page.click('#rest30')
    r['suspended_after_rest'] = await page.locator('#career .ccard.is-susp').count()
    # --- torneo ---
    await tab(page, 'tourney', r)
    size = '8' if name == 'desktop' else '4'
    await page.select_option('#t-size', size)
    await page.click('#t-fill')
    await page.click('#t-create')
    await page.screenshot(path=OUT + f'v2-{name}-10-tournament-start.png', full_page=True)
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
    await page.screenshot(path=OUT + f'v2-{name}-11-tournament-bracket.png', full_page=True)
    r['hscroll'] = await page.evaluate("document.documentElement.scrollWidth-document.documentElement.clientWidth")
    r['sw'] = await page.evaluate("navigator.serviceWorker.getRegistration().then(x=>!!x)")
    r['errors'] = errs
    await b.close()

async def main():
    async with async_playwright() as p:
        await run(p, 'mobile', dict(viewport={'width': 412, 'height': 915}, device_scale_factor=2, is_mobile=True, has_touch=True, user_agent=SAMSUNG), 1)
        await run(p, 'desktop', dict(viewport={'width': 1440, 'height': 900}), 2)
    print(json.dumps(report, ensure_ascii=False, indent=1))
asyncio.run(main())
