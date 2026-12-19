"""Power Slap Sim v3.6 — torneo automático desde «Carga masiva» (solo escritorio 1440x900). Uso: python3 tests/headless-v36.py [URL]"""
import asyncio, json, random, sys
from playwright.async_api import async_playwright
BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:8765/index.html'
OUT = '/workspace/power-slap-sim-shots/'
N1 = ['Ismael','Adrián','Fernando','Samuel','Raúl','Javier','Óscar','Diego','Hugo','Marcos','Rubén','Álvaro','Iker','Sergio','Pablo','Tomás','Mario','Víctor','Gonzalo','Andrés','Bruno','Daniel','Emilio','Félix','Gael']
A1 = ['Pons Ferrer','Cortés Fuentes','Núñez Pastor','Sánchez Gutiérrez','Serra Márquez','Ortega Ruiz','Vidal Soler','Marín Cano','Romero Gil','Navarro Peña']
def fifty():
    random.seed(36); L = []
    for i in range(50):
        h = random.randint(165, 200) / 100; w = random.randint(68, 120); age = random.randint(22, 58); bmi = round(w / h / h, 1)
        L.append(f"{i+1}. {N1[i % 25]} {A1[i % 10]} {'Junior' if i >= 25 else ''}".strip() + f" · {age} años · {str(bmi).replace('.', ',')} M · {str(h).replace('.', ',')} m · {w} kg")
    return '\n'.join(L)
async def main():
    rep = {}
    async with async_playwright() as p:
        b = await p.chromium.launch()
        page = await (await b.new_context(viewport={'width': 1440, 'height': 900}, locale='es-ES')).new_page(); errs = []
        page.on('pageerror', lambda e: errs.append(str(e)))
        page.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        await page.goto(BASE)
        await page.evaluate("""()=>new Promise(r=>{localStorage.clear();const q=indexedDB.deleteDatabase('power-slap-sim');q.onsuccess=q.onerror=q.onblocked=()=>r()})""")
        await page.reload(); await page.evaluate("window.__psim.ready"); await page.wait_for_timeout(300)
        rep['ver'] = await page.locator('.ver').inner_text()
        await page.click('#btn-bulk'); await page.wait_for_selector('#bulk-dlg[open]')
        await page.fill('#bulk-text', fifty()); await page.wait_for_timeout(400)
        rep['bulk'] = await page.evaluate("()=>({sum:document.querySelector('#bulk-sum').innerText.replace(/\\n/g,' '),checked:document.querySelector('#bulk-auto-t').checked,btn:document.querySelector('#bulk-save').innerText,note:document.querySelector('#bulk-t-note').innerText,errs:document.querySelectorAll('#bulk-errs li').length})")
        await page.screenshot(path=OUT + 'v36-desktop-1-bulk-auto-tourney.png')
        await page.click('#bulk-save'); await page.wait_for_selector('#view-tourney.active', timeout=5000); await page.wait_for_timeout(300)
        S = """()=>{const T=window.__psim.T;return {rounds:T.rounds.map(rd=>rd.length), names:[...document.querySelectorAll('#tourney .bcol h3')].map(h=>h.innerText), byes:T.rounds[0].filter(m=>m.bye).length,
          r1real:T.rounds[0].filter(m=>!m.bye).length, r2filled:T.rounds[1].reduce((s,m)=>s+(m.a!=null)+(m.b!=null),0), total:T.total, entrants:T.entrants.length, prog:document.querySelector('#t-prog-txt').innerText,
          byebye:T.rounds[0].some(m=>m.bye&&m.b!=null), champ:T.champion}}"""
        rep['created'] = await page.evaluate(S)
        await page.screenshot(path=OUT + 'v36-desktop-2-bracket-50.png')
        # jugar 1 combate en vivo (saltando al final)
        await page.click('#t-play'); await page.wait_for_selector('#view-fight.active')
        await page.click('#btn-skip'); await page.wait_for_selector('#btn-tback:not(.hidden)', timeout=60000)
        await page.click('#btn-tback'); await page.wait_for_timeout(300)
        rep['after_live'] = await page.evaluate("()=>{const T=window.__psim.T;const m=T.rounds[0].find(m=>!m.bye);return {winner:T.entrants[m.winner].name, method:m.method, r2filled:T.rounds[1].reduce((s,x)=>s+(x.a!=null)+(x.b!=null),0), prog:document.querySelector('#t-prog-txt').innerText}}")
        await page.click('#t-simr'); await page.wait_for_timeout(500)
        rep['after_round'] = await page.evaluate(S)
        await page.click('#t-sima'); await page.wait_for_timeout(800)
        rep['after_all'] = await page.evaluate(S); rep['simMs'] = await page.evaluate("window.__psim.lastSimMs")
        rep['champ_txt'] = await page.locator('#t-champ').inner_text()
        await page.screenshot(path=OUT + 'v36-desktop-3-champion.png')
        await page.evaluate("document.querySelector('#tourney .bcol:last-child .match.insp').scrollIntoView()")
        await page.click('#tourney .bcol:last-child .match.insp'); await page.wait_for_selector('#view-summary.active')
        rep['inspect'] = (await page.locator('#summary .sum-head').inner_text()).split('\n')[:3]
        await page.screenshot(path=OUT + 'v36-desktop-4-final-summary.png')
        await page.click('#s-new'); await page.wait_for_selector('#view-tourney.active')
        await page.reload(); await page.evaluate("window.__psim.ready"); await page.wait_for_timeout(400)
        rep['reload'] = await page.evaluate("()=>{const T=window.__psim.T;return {champ:T&&T.champion!=null?T.entrants[T.champion].name:null, played:T.rounds.reduce((s,rd)=>s+rd.filter(m=>!m.bye&&m.winner!=null).length,0)}}")
        rep['fights_db'] = await page.evaluate("""new Promise(r=>{const q=indexedDB.open('power-slap-sim');q.onsuccess=()=>{const t=q.result.transaction(['fights']);const g=t.objectStore('fights').count();t.oncomplete=()=>r(g.result)}})""")
        rep['career_fights'] = await page.evaluate("""new Promise(r=>{const q=indexedDB.open('power-slap-sim');q.onsuccess=()=>{const t=q.result.transaction(['profiles']);const g=t.objectStore('profiles').getAll();t.oncomplete=()=>r(g.result.reduce((s,x)=>s+(x.fightsN||0),0))}})""")
        # tamaños arbitrarios
        rep['sizes'] = await page.evaluate("()=>[2,3,4,5,8,12,16,17,32,33,50,64,100].map(n=>{const t=window.__psim.buildTourney(Array.from({length:n},(_, i)=>({name:'X'+i,data:{},careerId:null})),'list');return [n,t.P,t.rounds[0].filter(m=>m.bye).length,t.rounds.length,t.rounds.some((rd)=>rd.some(m=>m.bye&&m.b!=null))]})")
        rep['cache'] = await page.evaluate("caches.keys()")
        rep['hscroll'] = await page.evaluate("document.documentElement.scrollWidth-document.documentElement.clientWidth")
        rep['js_errors'] = errs
        await b.close()
    print(json.dumps(rep, ensure_ascii=False, indent=1))
asyncio.run(main())
