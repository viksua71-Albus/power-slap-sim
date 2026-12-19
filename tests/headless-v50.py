"""Power Slap Sim v5.0 — verificación completa de las 6 novedades (escritorio 1440x900).
Uso: python3 tests/headless-v50.py [URL]"""
import asyncio, base64, json, sys
from playwright.async_api import async_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:8765/'
OUT = '/workspace/power-slap-sim-shots/'

ROSTER = "\n".join([
    "Nombre;Sexo;Altura;Peso;Edad;Grasa",
    "Alba Vega;F;170;62;27;18",
    "Ramón Santos Medina;M;188;118;31;22",
    "Carlos Ruano;M;182;102;29;17",
    "Diego Ferrero;M;179;95;26;15",
    "Hugo Salgado;M;192;126;33;24",
    "Mateo Ibáñez;M;185;108;28;19",
    "Javier Montoya;M;180;99;30;16",
    "Lucas Paredes;M;177;89;25;14",
    "Sergio Navas;M;190;122;34;23"
])

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={'width': 1440, 'height': 900}, locale='es-ES', timezone_id='Atlantic/Canary')
        page = await ctx.new_page()
        errs = []
        page.on('pageerror', lambda e: errs.append(str(e)))
        page.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)

        await page.goto(BASE, wait_until='domcontentloaded')
        await page.evaluate("window.__psim.ready")
        await page.wait_for_timeout(300)

        rep = {}
        rep['ver'] = await page.evaluate("document.querySelector('.ver').innerText")

        # 1. Test Announcer toggle
        rep['ann_default_off'] = await page.evaluate("document.querySelector('#btn-announcer').getAttribute('aria-pressed') === 'false'")
        await page.click('#btn-announcer')
        await page.wait_for_timeout(150)
        rep['ann_toggled_on'] = await page.evaluate("document.querySelector('#btn-announcer').getAttribute('aria-pressed') === 'true' && localStorage.getItem('psim.announcer') === '1'")
        await page.click('#btn-announcer')
        await page.wait_for_timeout(100)
        rep['ann_toggled_off'] = await page.evaluate("document.querySelector('#btn-announcer').getAttribute('aria-pressed') === 'false'")

        # 4. Verify Power Slap fouls (Stepping / Clubbing -> -1 pt & DQ) across deterministic seeds
        rep['fouls_sim'] = await page.evaluate("""()=>{
            const a = window.PSim.normalize({name:'FoulA',sex:'M',age:28,height:185,weight:105,bodyFat:18,exp:1,hand:7,chin:8});
            const b = window.PSim.normalize({name:'FoulB',sex:'M',age:28,height:185,weight:105,bodyFat:18,exp:1,hand:7,chin:8});
            let stepN = 0, clubN = 0, dqN = 0, dedN = 0;
            for (let seed = 1; seed <= 120; seed++) {
              const s = window.PSim.simulateFight(a, b, { rounds: 5, seed, mustWin: true });
              for (const ev of s.events) {
                if (ev.type === 'slap' && ev.fouls && ev.fouls.length) {
                  for (const f of ev.fouls) {
                    if (f.kind === 'stepping') stepN++;
                    if (f.kind === 'clubbing') clubN++;
                    if (f.penalty === -1) dedN++;
                  }
                }
                if (ev.type === 'end' && ev.result.method === 'DQ') dqN++;
              }
            }
            return { stepN, clubN, dedN, dqN, ok: stepN > 0 && clubN > 0 && dedN > 0 && dqN > 0 };
        }""")

        # 5 & 6. Import 9 fighters with Custom Edition Name ("Edición Especial #5") & simulate tournament including 3rd place!
        await page.click('.topbar .tab[data-view="setup"]')
        await page.click('#btn-bulk')
        await page.fill('#bulk-text', ROSTER)
        await page.wait_for_timeout(350)
        await page.fill('#bulk-edition', 'Edición Especial #5')
        await page.click('#bulk-save')
        await page.wait_for_timeout(500)

        rep['edition_in_header'] = await page.evaluate("document.querySelector('#tourney').innerText.toLowerCase().includes('edición especial #5')")
        rep['has_third_card'] = await page.evaluate("!!document.querySelector('#t-third-card')")

        # Simulate whole tournament (includes 3rd place match + Final)
        await page.click('#t-sima')
        await page.wait_for_timeout(500)

        rep['podium'] = await page.evaluate("""()=>{
            const T = window.__psim.T;
            return {
              champion: T.champion != null ? T.entrants[T.champion].name : null,
              thirdPlace: T.thirdPlace != null ? T.entrants[T.thirdPlace].name : null,
              thirdDone: !!(T.thirdMatch && T.thirdMatch.winner != null),
              podiumUi: !!document.querySelector('#t-podium') && document.querySelector('#t-podium').innerText.includes('3.º'),
              chronicleEd: document.querySelector('#t-chronicle').innerText.toLowerCase().includes('edición especial #5')
            };
        }""")

        poster_url = await page.evaluate("window.__psim.buildTourneyPosterDataUrl()")
        poster_bytes = len(base64.b64decode(poster_url.split(',', 1)[1])) if poster_url and ',' in poster_url else 0
        rep['poster_png'] = {'valid': bool(poster_url and poster_url.startswith('data:image/png;base64,')), 'bytes': poster_bytes, 'ok': poster_bytes > 10000}

        # Screenshot 2: Torneo finished with Edition Name + Podium + 3rd place match + Chronicle
        await page.evaluate("window.scrollTo(0, 0)")
        await page.wait_for_timeout(200)
        await page.screenshot(path=OUT + 'v50-desktop-2-podium-torneo.png', full_page=True)

        # 3. Click a fighter name in Torneo to open Fighter Profile Modal & capture screenshot 1
        champ_name = rep['podium']['champion']
        await page.click(f'#tourney [data-fighter-profile="{champ_name}"]')
        await page.wait_for_timeout(300)
        rep['profile_from_tourney'] = await page.evaluate("""()=>{
            const ov = document.querySelector('#profile-overlay');
            return {
              open: !ov.classList.contains('hidden'),
              hasSpecs: ov.querySelectorAll('.fp-specs > div').length === 7,
              hasEloSvg: !!ov.querySelector('.elo-svg polyline'),
              hasH2h: ov.querySelectorAll('.fp-tbl tbody tr').length >= 1,
              hasMed: !!ov.querySelector('.fp-med-grid')
            };
        }""")
        await page.screenshot(path=OUT + 'v50-desktop-1-profile.png')
        await page.keyboard.press('Escape')
        await page.wait_for_timeout(150)
        rep['profile_closed_esc'] = await page.evaluate("document.querySelector('#profile-overlay').classList.contains('hidden')")

        # Test Fighter Profile from Biblioteca & Salón de la Fama + ELO column + HOF edition & 3rd place
        await page.click('.topbar .tab[data-view="setup"]')
        await page.wait_for_timeout(200)
        await page.click(f'#library [data-fighter-profile="{champ_name}"]')
        await page.wait_for_timeout(200)
        rep['profile_from_lib'] = await page.evaluate("!document.querySelector('#profile-overlay').classList.contains('hidden')")
        await page.click('#fp-close')

        await page.click('.topbar .tab[data-view="hof"]')
        await page.wait_for_timeout(250)
        rep['hof_checks'] = await page.evaluate("""()=>{
            const h = document.querySelector('#hof').innerText;
            return {
              hasEloCol: !!document.querySelector('#hof th[data-sort="elo"]'),
              hasP4P: h.includes('#1 P4P'),
              hasEdition: h.toLowerCase().includes('edición especial #5'),
              hasBronze: h.includes('🥉')
            };
        }""")
        await page.click(f'#hof [data-fighter-profile="{champ_name}"]')
        await page.wait_for_timeout(200)
        rep['profile_from_hof'] = await page.evaluate("!document.querySelector('#profile-overlay').classList.contains('hidden')")
        await page.click('#fp-close')

        # 2. Test ELO Seeding («Cabezas de serie (ELO)») — #1 and #2 must be on opposite halves with #1/#2 badges!
        rep['elo_seeding'] = await page.evaluate("""()=>{
            const list = window.PCareer.list().map(c => ({ name: c.data.name, data: c.data, careerId: c.id }));
            const t = window.__psim.buildTourney(list, 'elo', 'Copa ELO #2');
            const r0 = t.rounds[0], half = r0.length / 2;
            let s1Half = -1, s2Half = -1;
            r0.forEach((m, mi) => {
              [m.a, m.b].forEach(k => {
                if (k == null) return;
                const sd = t.entrants[k].seed;
                if (sd === 1) s1Half = mi < half ? 0 : 1;
                if (sd === 2) s2Half = mi < half ? 0 : 1;
              });
            });
            return { s1Half, s2Half, oppositeHalves: s1Half !== -1 && s2Half !== -1 && s1Half !== s2Half, seededFlag: !!t.seeded, ed: t.editionName };
        }""")

        # 6b. Test JSON export/import preserves ELO
        rep['import_export_elo'] = await page.evaluate("""async ()=>{
            const origE = window.__psim.ELO;
            const snap = { format:'power-slap-sim-backup', version:3, exportedAt:new Date().toISOString(),
              career: window.PCareer.snapshot(), fights:[], corners:{f:[],l:[null,null]},
              tournament: window.__psim.T, hof: window.__psim.HOF, hofArchive: window.__psim.HOFA,
              medSusp: window.PCareer.medSuspSnapshot(), tourneyCountdown: window.__psim.CD,
              reigningBelt: window.__psim.BELT, h2h: window.__psim.H2H, elo: origE };
            await window.__psim.applyImport(snap, 'replace');
            return { count: Object.keys(window.__psim.ELO).length, ok: Object.keys(window.__psim.ELO).length === Object.keys(origE).length && Object.keys(origE).length >= 9 };
        }""")

        # Verify ELO survives "Borrar todo" + reload
        elo_before_wipe = await page.evaluate("Object.keys(window.__psim.ELO).length")
        await page.click('#btn-reset')
        await page.click('[data-r="wipe"]')
        await page.click('[data-r="wipe-confirm"]')
        await page.wait_for_timeout(2500)
        try: await page.evaluate("window.__psim.ready")
        except Exception: pass
        await page.wait_for_timeout(400)
        rep['elo_after_wipe'] = await page.evaluate("Object.keys(window.__psim.ELO).length")
        rep['elo_wipe_ok'] = rep['elo_after_wipe'] == elo_before_wipe and elo_before_wipe >= 9
        rep['hscroll'] = await page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
        rep['cache'] = await page.evaluate("caches.keys()")
        rep['js_errors'] = errs

        await b.close()
    print(json.dumps(rep, ensure_ascii=False, indent=1))

asyncio.run(main())
