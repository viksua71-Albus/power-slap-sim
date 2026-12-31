#!/usr/bin/env python3
import os,sys,time,subprocess
from playwright.sync_api import sync_playwright
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
POWER=os.path.basename(ROOT)=='power-slap-sim'
PORT=8823 if POWER else 8824
exact="""1,Ismael Pons Ferrer,39,25.5 P,1.81 m,84 kg
2,Luis Lozano Rubio,30,25.2 D,1.78 m,79 kg
3,Gerard Núñez Vega,36,25.1 P,1.85 m,88 kg
4,Adrián Cortés Fuentes,58,24.9 M,1.76 m,82 kg
7,Luis Acosta Rubio,37,24.4 D,1.87 m,91 kg"""
expected=[['Ismael Pons Ferrer',39,181,84],['Luis Lozano Rubio',30,178,79],['Gerard Núñez Vega',36,185,88],['Adrián Cortés Fuentes',58,176,82],['Luis Acosta Rubio',37,187,91]]
def dec(x):
 return ''.join(',' if c=='.' else c for c in x)
variants={
 'coma':exact,
 'punto y coma':'\n'.join(';'.join(l.split(',')) for l in exact.splitlines()),
 'tabulador':'\n'.join('\t'.join(l.split(',')) for l in exact.splitlines()),
 'barra':'\n'.join(' | '.join(l.split(',')) for l in exact.splitlines()),
 'web':'\n'.join(c[0]+'. '+c[1]+' · '+c[2]+' años · '+' · '.join(dec(x) for x in c[3:]) for c in (l.split(',') for l in exact.splitlines())),
 'decimales':'\n'.join(','.join(dec(x) for x in l.split(',')) for l in exact.splitlines()),
 'cabecera':'#,Nombre,Edad,IMC,Altura,Peso\n'+exact,
}
srv=subprocess.Popen([sys.executable,'-m','http.server',str(PORT)],cwd=ROOT,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
time.sleep(1)
fails=[]
def check(c,m):
 print(('OK   ' if c else 'FAIL ')+m)
 if not c:fails.append(m)
try:
 with sync_playwright() as p:
  b=p.chromium.launch()
  pg=b.new_page(viewport={'width':1440,'height':900},timezone_id='Atlantic/Canary',locale='es-ES')
  errors=[]
  pg.on('pageerror',lambda e:errors.append(str(e)))
  pg.on('console',lambda m:errors.append(m.text) if m.type=='error' else None)
  pg.on('dialog',lambda d:d.accept())
  pg.goto(f'http://127.0.0.1:{PORT}/');pg.wait_for_timeout(1000)
  check(pg.locator('.ver').first.inner_text().strip()==('v5.9.1' if POWER else 'v1.6.2'),'versión')
  def parse(t,sex='F'):
   return pg.evaluate("""([t,sex])=>{
    if(window.PBulk){const r=PBulk.parse(t,{defSex:sex});return {rows:r.rows.map(x=>x.data),errors:r.errors,warnings:r.warnings};}
    const r=TBulk.parseBulk(t,{defSex:sex});return {rows:r.ok,errors:r.errors,warnings:r.warnings};
   }""",[t,sex])
  for label,t in variants.items():
   r=parse(t)
   data=[[x['name'],x['age'],x['height'],x['weight']] for x in r['rows']]
   check(not r['errors'] and data==expected and all(x['sex']=='F' for x in r['rows']),f'{label}: {data if data!=expected else "correcto"} {r["errors"]}')
  web=parse(variants['web']); csv=parse(variants['coma'])
  check([x['bodyFat'] for x in web['rows']]==[x['bodyFat'] for x in csv['rows']],'campo P/M/D igual que formato web')
  r=parse('1,Ismael Pons Ferrer,181,84')
  check(not r['errors'] and len(r['rows'])==1 and r['warnings'],'datos opcionales ausentes generan aviso')
  r=parse('1,Ismael Pons Ferrer,181,84,M\n2,Ana Gil,170,65,Mujer')
  check([x['sex'] for x in r['rows']]==['M','F'],'sexo explícito')

  if POWER:
   btn=pg.locator(os.environ.get('BULK_OPEN','#btn-open-bulk, #btn-bulk, [data-action=bulk], [data-act=bulk]'))
   found=False
   for view in [None,'setup','library','fighters']:
    if view and pg.locator(f'[data-view={view}]').count():
     pg.locator(f'[data-view={view}]').first.click()
    for i in range(btn.count()):
     if btn.nth(i).is_visible():
      btn.nth(i).click();found=True;break
    if found:break
   if not found:
    candidates=pg.get_by_role('button',name=__import__('re').compile('carga masiva|importar|importación',__import__('re').I))
    print('buttons', [candidates.nth(i).inner_text() for i in range(candidates.count())])
    for i in range(candidates.count()):
     if candidates.nth(i).is_visible():
      candidates.nth(i).click();found=True;break
   check(found,'abrir carga masiva')
  else:
   pg.click('[data-view=setup]')
  pg.fill('#bulk-text',exact+'\n8,Sin Edad,180,80')
  pg.wait_for_timeout(400)
  prev='#bulk-prev' if POWER else '#bulk-preview'
  txt=pg.inner_text(prev)
  check('Ismael Pons Ferrer' in txt and 'Adrián Cortés Fuentes' in txt,'vista previa')
  check(pg.locator('.bulk-warnings').count()>0,'aviso amarillo visible')
  shot='/tmp/bulkfix/power-bulk.png' if POWER else '/tmp/bulkfix/tug-bulk.png'
  pg.locator(prev).scroll_into_view_if_needed()
  pg.screenshot(path=shot)
  if not POWER:
   pg.click('#btn-bulk-replace');pg.wait_for_timeout(400)
  check(pg.evaluate('document.documentElement.scrollWidth-window.innerWidth')<=0,'hscroll: 0')
  check(not errors,f'0 errores JS: {errors}')
  b.close()
finally:
 srv.terminate()
print('FALLOS:',len(fails))
sys.exit(1 if fails else 0)
