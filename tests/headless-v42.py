"""Power Slap Sim v4.2 — torneo duplicado en el Salón de la Fama (solo escritorio 1440x900). Uso: python3 tests/headless-v42.py [URL]"""
import asyncio, json, sys
from playwright.async_api import async_playwright
BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:8765/index.html'
OUT = '/workspace/power-slap-sim-shots/'
SEED = """async()=>{
  const mk=(id,name,rec,titles)=>({id,data:{name,sex:'M',age:30,height:180,weight:85,bodyFat:18,hand:5,chin:5,exp:3,dom:'D',skin:2},w:rec[0],l:rec[1],d:0,koW:1,koL:0,fightsN:rec[0]+rec[1],damage:5,conc:0,locs:0,totalDamage:9,maxForce:4300,maxG:45,streak:0,maxStreak:6,titles,suspendedUntil:0,history:[],created:1});
  const fighters=[mk('cram','Ramón Santos Medina',[6,0],2),mk('cfab','Fabián Reyes Gil',[5,1],0)];
  for(let i=0;i<48;i++) fighters.push(mk('cx'+i,'Otro '+i,[0,1],0));
  await window.PDB.saveCareer({day:2,fighters});
  // torneo terminado SIN hofId: final Ramón (0) vs Fabián (1)
  const entrants=fighters.map(c=>({name:c.data.name,data:c.data,careerId:c.id,carry:{damage:5}}));
  const rounds=[];let n=32;while(n>=1){rounds.push(Array.from({length:n},()=>({a:null,b:null,winner:null,method:null})));n/=2;}
  rounds[rounds.length-1][0]={a:0,b:1,winner:0,method:'KO',seed:123};
  const T={v:2,size:50,P:64,entrants,rounds,champion:0,total:49,created:1734600000000,awards:null};
  await window.PDB.setMeta('tournament',T);
  const h=(id,ts)=>({id,ts,size:50,champion:'Ramón Santos Medina',championId:'cram',runnerUp:'Fabián Reyes Gil',awards:null,challenge:null});
  await window.PDB.setMeta('hof',[h('hA',Date.parse('2026-12-19T17:59:00Z')),h('hB',Date.parse('2026-12-19T18:20:00Z'))]);
  const arch={cram:{id:'cram',name:'Ramón Santos Medina',w:6,l:0,d:0,fightsN:6,koW:1,maxForce:4300,maxG:45,maxStreak:6,titles:2},cfab:{id:'cfab',name:'Fabián Reyes Gil',w:5,l:1,d:0,fightsN:6,koW:1,maxForce:4300,maxG:45,maxStreak:5,titles:0}};
  await window.PDB.setMeta('hofArchive',arch);
}"""
STATE = """async()=>({hof:(await window.PDB.getMeta('hof')).length, hofMem:window.__psim.HOF.length, hofIds:(await window.PDB.getMeta('hof')).map(h=>h.id),
  ramCar:window.PCareer.get('cram')?window.PCareer.get('cram').titles:null, ramArch:(await window.PDB.getMeta('hofArchive')).cram.titles,
  tHofId:(await window.PDB.getMeta('tournament')||{}).hofId||null, tId:(await window.PDB.getMeta('tournament')||{}).id||null})"""
async def visit(page):
    await page.click('#tabs-top .tab[data-view=tourney]'); await page.wait_for_timeout(200)
    await page.click('#tabs-top .tab[data-view=hof]'); await page.wait_for_timeout(250)
    return {'cards': await page.locator('#hof .hof-card').count(),
            'ramTitlesCell': await page.evaluate("(()=>{const tr=[...document.querySelectorAll('#hof .hof-table tbody tr')].find(r=>/Ramón Santos/.test(r.innerText));return tr?tr.cells[6].innerText:null})()")}
async def main():
    rep = {}
    async with async_playwright() as p:
        b = await p.chromium.launch()
        page = await (await b.new_context(viewport={'width': 1440, 'height': 900}, locale='es-ES')).new_page(); errs = []
        page.on('pageerror', lambda e: errs.append('pageerror: ' + str(e)))
        page.on('console', lambda m: errs.append('console: ' + m.text) if m.type == 'error' else None)
        await page.goto(BASE)
        await page.evaluate("""()=>new Promise(r=>{localStorage.clear();const q=indexedDB.deleteDatabase('power-slap-sim');q.onsuccess=q.onerror=q.onblocked=()=>r()})""")
        await page.reload(); await page.evaluate("window.__psim.ready"); await page.wait_for_timeout(300)
        rep['ver'] = await page.locator('.ver').inner_text()
        await page.evaluate(SEED)
        await page.reload(); await page.evaluate("window.__psim.ready"); await page.wait_for_timeout(600)
        rep['dedup_removed'] = await page.evaluate("window.__psim_dedup")
        rep['load1'] = await page.evaluate(STATE); rep['load1_ui'] = await visit(page)
        await page.screenshot(path=OUT + 'v42-desktop-1-hof-deduplicated.png')
        for k in range(3):
            await page.reload(); await page.evaluate("window.__psim.ready"); await page.wait_for_timeout(500)
            rep[f'reload{k+1}_ui'] = await visit(page); await page.wait_for_timeout(300)
            rep[f'reload{k+1}'] = await page.evaluate(STATE)
        # Torneo nuevo de 8 -> simular -> recargar 2 veces
        await page.click('#tabs-top .tab[data-view=tourney]'); await page.wait_for_timeout(200)
        await page.click('#t-abort'); await page.wait_for_timeout(200)   # «Nuevo torneo» (terminado -> se cierra)
        await page.select_option('#t-size', '8'); await page.wait_for_timeout(150)
        boxes = page.locator('#tourney .cand input:not([disabled])')
        for i in range(8): await boxes.nth(i).check()
        await page.click('#t-create'); await page.wait_for_timeout(200)
        await page.click('#t-sima'); await page.wait_for_timeout(600)
        champ2 = await page.evaluate("window.__psim.T.entrants[window.__psim.T.champion]")
        rep['new_champ'] = champ2['name']
        cnt = "async(n)=>({entries:(await window.PDB.getMeta('hof')).filter(h=>h.champion===n).length, titles:window.PCareer.list().find(c=>c.data.name===n).titles})"
        rep['new_after_finish'] = await page.evaluate(cnt, champ2['name'])
        for k in range(2):
            await page.reload(); await page.evaluate("window.__psim.ready"); await page.wait_for_timeout(500)
            await visit(page); await page.wait_for_timeout(300)
            rep[f'new_reload{k+1}'] = await page.evaluate(cnt, champ2['name'])
        rep['final_total_hof'] = await page.evaluate("window.__psim.HOF.length")
        rep['cache'] = await page.evaluate("caches.keys()"); rep['js_errors'] = errs
        await b.close()
    print(json.dumps(rep, ensure_ascii=False, indent=1))
asyncio.run(main())
