import asyncio, json, sys
from playwright.async_api import async_playwright
OUT='/workspace/power-slap-sim-shots/'
async def run(p, name, ctxargs):
    b = await p.chromium.launch()
    ctx = await b.new_context(**ctxargs)
    page = await ctx.new_page()
    errs=[]
    page.on('pageerror', lambda e: errs.append('pageerror: '+str(e)))
    page.on('console', lambda m: errs.append('console.'+m.type+': '+m.text) if m.type in ('error','warning') else None)
    page.on('requestfailed', lambda r: errs.append('reqfail: '+r.url))
    await page.goto('http://localhost:8765/index.html')
    await page.wait_for_timeout(500)
    await page.screenshot(path=OUT+name+'-1-setup.png', full_page=True)
    # preset Bruno vs Irene for dramatic fight? use defaults then mixed
    await page.fill('#opt-seed','21')
    await page.click('#btn-start')
    await page.wait_for_timeout(300)
    # step through first slap manually
    await page.click('#btn-next')
    await page.wait_for_timeout(1400)
    await page.click('#btn-next')
    await page.wait_for_timeout(1250)
    await page.screenshot(path=OUT+name+'-2-fight-windup.png')
    await page.wait_for_timeout(750)
    await page.screenshot(path=OUT+name+'-3-fight-impact.png')
    await page.wait_for_timeout(2500)
    await page.screenshot(path=OUT+name+'-3b-fight-report.png', full_page=True)
    # skip to end
    await page.wait_for_timeout(1500)
    await page.click('#btn-skip')
    await page.wait_for_selector('#btn-summary:not(.hidden)', timeout=60000)
    await page.screenshot(path=OUT+name+'-4-fight-end.png', full_page=True)
    await page.click('#btn-summary')
    await page.wait_for_timeout(300)
    await page.screenshot(path=OUT+name+'-5-summary.png', full_page=True)
    txt = await page.inner_text('#summary')
    sw = await page.evaluate("navigator.serviceWorker ? navigator.serviceWorker.getRegistration().then(r=>!!r) : false")
    man = await page.evaluate("fetch('manifest.json').then(r=>r.json()).then(j=>j.name)")
    overflow = await page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
    print(name, 'errors:', errs, 'sw:', sw, 'manifest:', man, 'hscroll px:', overflow)
    print(txt[:400].replace('\n',' | '))
    await b.close()
async def main():
    async with async_playwright() as p:
        await run(p,'mobile',dict(viewport={'width':412,'height':915},device_scale_factor=2,is_mobile=True,has_touch=True,user_agent='Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/25.0 Chrome/121.0.0.0 Mobile Safari/537.36',locale='es-ES'))
        await run(p,'desktop',dict(viewport={'width':1440,'height':900},locale='es-ES'))
asyncio.run(main())
