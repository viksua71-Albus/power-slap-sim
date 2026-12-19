"""Power Slap Sim v3.2 — prueba headless de «Carga masiva» (solo escritorio 1440x900). Uso: python3 tests/headless-v32.py [URL]"""
import asyncio, json, os, random, sys, tempfile
from playwright.async_api import async_playwright
BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:8765/index.html'
OUT = '/workspace/power-slap-sim-shots/'
TMP = tempfile.mkdtemp()
IDB = """new Promise(r=>{const q=indexedDB.open('power-slap-sim');q.onsuccess=()=>{const db=q.result;const t=db.transaction(['profiles']);const g=t.objectStore('profiles').getAll();t.oncomplete=()=>r(g.result)}})"""

def fifty():
    random.seed(7)
    lines = ['Nombre\tSexo\tAltura\tPeso\tEdad\tGrasa\tFuerza\tMenton\tExperiencia\tMano\tPiel']
    sx = [('M', 'Masculino', 'Hombre', 'm'), ('F', 'Femenino', 'Mujer', 'f')]
    for i in range(50):
        f = i % 2; s = sx[f][i % 4]
        h = random.randint(160, 200) if not f else random.randint(152, 185)
        w = round(random.uniform(60, 125) if not f else random.uniform(48, 90), 1)
        hs = f'{h/100:.2f}'.replace('.', ',') if i % 5 == 0 else str(h)   # metros con coma decimal
        ws = str(w).replace('.', ',')                                      # coma decimal
        name = f'Luchador{i+1:02d} {"Ana" if f else "Leo"}'
        sep = '\t' if i < 25 else ';'
        if i % 3 == 0:
            cells = [name, s, hs, ws]                                      # mínimo 4 columnas
        else:
            cells = [name, s, hs, ws, str(random.randint(19, 45)), ws if False else str(random.randint(10, 30)), str(random.randint(1, 10)), str(random.randint(1, 10)), str(random.randint(1, 5)), random.choice(['D', 'I', 'Derecha', 'izquierda']), random.choice(['1', '6', 'Media', 'Morena', ''])]
        lines.append(sep.join(cells))
    return '\n'.join(lines)

BAD = 'Bueno Uno;M;180;80\nSinSexo;X;180;80\nAltaMal;F;3,5;60\nPesoMal;M;180;abc\nCorto;M;180\nBueno Dos,F,1.65,58.5\nBueno Uno;M;170;70'

async def preview(page):
    return await page.evaluate("""()=>({sum:document.querySelector('#bulk-sum').innerText, rows:document.querySelectorAll('#bulk-prev tbody tr').length,
      errs:[...document.querySelectorAll('#bulk-errs li')].map(l=>l.innerText.split('\\n')[0]), save:document.querySelector('#bulk-save').innerText,
      first:[...document.querySelectorAll('#bulk-prev tbody tr')].slice(0,3).map(r=>[...r.cells].map(c=>c.innerText).join(' | '))})""")

async def main():
    rep = {}
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={'width': 1440, 'height': 900}, locale='es-ES', accept_downloads=True)
        page = await ctx.new_page(); errs = []
        page.on('pageerror', lambda e: errs.append('pageerror: ' + str(e)))
        page.on('console', lambda m: errs.append('console.' + m.type + ': ' + m.text) if m.type == 'error' else None)
        await page.goto(BASE)
        await page.evaluate("""()=>new Promise(r=>{localStorage.clear();const q=indexedDB.deleteDatabase('power-slap-sim');q.onsuccess=q.onerror=q.onblocked=()=>r()})""")
        await page.reload(); await page.evaluate("window.__psim.ready"); await page.wait_for_timeout(300)
        # perfil manual previo (para probar añadir vs reemplazar)
        await page.fill('#f0-name', 'Previo Manual'); await page.select_option('#f0-sex', 'F'); await page.fill('#f0-height', '170'); await page.fill('#f0-weight', '62')
        await page.fill('#f1-name', 'Previo Dos'); await page.select_option('#f1-sex', 'M'); await page.fill('#f1-height', '182'); await page.fill('#f1-weight', '88')
        await page.locator('#f1-weight').press('Tab')
        await page.click('#btn-start'); await page.click('#btn-skip'); await page.wait_for_selector('#btn-summary:not(.hidden)', timeout=60000)
        await page.evaluate("document.querySelectorAll('.tab[data-view=setup]')[0].click()"); await page.wait_for_timeout(300)
        rep['before'] = len(await page.evaluate(IDB))
        # 1) pegar 50
        await page.click('#btn-bulk'); await page.wait_for_selector('#bulk-dlg[open]')
        await page.fill('#bulk-text', fifty()); await page.wait_for_timeout(400)
        rep['paste50'] = await preview(page)
        await page.screenshot(path=OUT + 'v32-desktop-1-dialog-50-preview.png')
        await page.click('#bulk-save'); await page.wait_for_timeout(600)
        rep['dialog_closed'] = not await page.locator('#bulk-dlg').evaluate('d=>d.open')
        rep['save_msg'] = await page.locator('#library .lib-msg').inner_text()
        rep['batch_ms'] = await page.evaluate('window.__psim.lastBulkMs')
        prof = await page.evaluate(IDB)
        rep['after_append'] = len(prof)
        ana = next(x['data'] for x in prof if x['data']['name'].startswith('Luchador01'))
        rep['sample_profile'] = ana
        rep['corner_options'] = await page.locator('#f0-load option').count() if await page.locator('#f0-load').count() else await page.locator('.fcard').nth(0).locator('[data-act=load] option').count()
        rep['library_rows'] = await page.locator('#library .lrow').count()
        await page.locator('#library').scroll_into_view_if_needed()
        await page.evaluate("document.querySelector('#library').scrollIntoView({block:'start'})"); await page.evaluate("window.scrollBy(0,-70)")
        await page.screenshot(path=OUT + 'v32-desktop-2-library-50.png')
        await page.fill('#lib-search', 'ana'); await page.wait_for_timeout(200)
        rep['search_ana'] = await page.inner_text('#lib-count')
        await page.screenshot(path=OUT + 'v32-desktop-3-library-search.png')
        await page.fill('#lib-search', '')
        # persistencia
        await page.reload(); await page.evaluate("window.__psim.ready"); await page.wait_for_timeout(300)
        rep['after_reload'] = {'idb': len(await page.evaluate(IDB)), 'rows': await page.locator('#library .lrow').count()}
        # 2) líneas inválidas
        await page.click('#btn-bulk'); await page.fill('#bulk-text', BAD); await page.wait_for_timeout(400)
        rep['invalid'] = await preview(page)
        await page.screenshot(path=OUT + 'v32-desktop-4-dialog-errors.png')
        # 3) plantilla CSV
        async with page.expect_download() as dl:
            await page.click('#bulk-dlg [data-b=tpl]')
        d = await dl.value; tp = os.path.join(TMP, d.suggested_filename); await d.save_as(tp)
        raw = open(tp, 'rb').read()
        rep['template'] = {'file': d.suggested_filename, 'bom': raw[:3] == b'\xef\xbb\xbf', 'header': raw[3:].decode('utf-8').splitlines()[0], 'lines': len(raw.decode('utf-8').splitlines())}
        # 4) subir CSV (la plantilla + filas extra, ; y acentos)
        csvp = os.path.join(TMP, 'luchadores.csv')
        open(csvp, 'wb').write(raw + 'Núria Castaño;F;1,72;64,5;27;21;6;7;3;I;Media\r\nJosé Ibáñez;M;183;91\r\n'.encode('utf-8'))
        await page.set_input_files('#bulk-file-in', csvp); await page.wait_for_timeout(500)
        rep['csv_upload'] = await preview(page)
        rep['csv_file_label'] = await page.inner_text('#bulk-file')
        # 5) reemplazar
        await page.check('#bulk-dlg input[value=replace]'); await page.wait_for_timeout(200)
        rep['replace_note'] = await page.inner_text('#bulk-mode-note'); rep['replace_btn'] = await page.inner_text('#bulk-save')
        await page.screenshot(path=OUT + 'v32-desktop-5-dialog-csv-replace.png')
        await page.click('#bulk-save'); await page.wait_for_timeout(600)
        rep['after_replace'] = {'idb': len(await page.evaluate(IDB)), 'msg': await page.locator('#library .lib-msg').inner_text(), 'names': sorted(x['data']['name'] for x in await page.evaluate(IDB))}
        await page.reload(); await page.evaluate("window.__psim.ready"); await page.wait_for_timeout(300)
        rep['after_replace_reload'] = len(await page.evaluate(IDB))
        # 6) añadir de nuevo los 50 a los 6 → 56
        await page.click('#btn-bulk'); await page.fill('#bulk-text', fifty()); await page.wait_for_timeout(300)
        await page.click('#bulk-save'); await page.wait_for_timeout(500)
        rep['append_again'] = len(await page.evaluate(IDB))
        # un combate con dos perfiles importados
        opts = page.locator('.fcard').nth(0).locator('[data-act=load]')
        vals = await opts.evaluate("s=>[...s.options].map(o=>o.value).filter(Boolean)")
        await opts.select_option(vals[0]); await page.locator('.fcard').nth(1).locator('[data-act=load]').select_option(vals[1])
        await page.click('#btn-start'); await page.click('#btn-skip'); await page.wait_for_selector('#btn-summary:not(.hidden)', timeout=60000)
        rep['fight_imported'] = (await page.inner_text('#banner')).split('\n')[0]
        rep['hscroll'] = await page.evaluate("document.documentElement.scrollWidth-document.documentElement.clientWidth")
        rep['sw_cache'] = await page.evaluate("caches.keys()")
        rep['errors'] = errs
        await b.close()
    print(json.dumps(rep, ensure_ascii=False, indent=1))
asyncio.run(main())
