import sys, os, json
from playwright.sync_api import sync_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8765/"
SHOT_DIR = "/workspace/power-slap-sim-shots"
os.makedirs(SHOT_DIR, exist_ok=True)
IS_LOCAL = "127.0.0.1" in URL or "localhost" in URL

CSV_8 = """Nombre;Altura;Peso;Edad
Alba;168;62;26
Bruno;176;74;29
Carlos;180;82;31
Diego;184;90;27
Elena;172;66;25
Félix;188;100;33
Gorka;192;112;30
Héctor;196;128;34"""

def main():
    js_errors = []
    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={"width": 1440, "height": 900}, locale="es-ES", timezone_id="Atlantic/Canary")
        page = ctx.new_page()
        page.on("pageerror", lambda e: js_errors.append(f"pageerror: {e}"))
        page.on("console", lambda m: js_errors.append(f"console.error: {m.text}") if m.type == "error" else None)

        page.goto(URL, wait_until="networkidle")
        page.wait_for_selector("#view-tourney.active", timeout=10000)

        # Verify version badge + SW cache + hscroll
        badge = page.locator(".ver").first.inner_text().strip()
        assert badge == "v5.1", f"Expected v5.1 badge, got {badge}"
        hscroll = page.evaluate("() => Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth)")
        assert hscroll == 0, f"Expected hscroll 0, got {hscroll}"

        sw_txt = page.evaluate("async () => (await fetch('sw.js')).text()")
        assert "power-slap-sim-v5.1" in sw_txt, "SW cache not bumped to v5.1"

        # 1. Seed 8 fighters across all 7 weight divisions via real «📥 Carga masiva» UI!
        page.click('[data-view="setup"]')
        page.wait_for_selector("#btn-bulk")
        page.click("#btn-bulk")
        page.wait_for_selector("#bulk-text")
        assert page.locator("#bulk-t-format").count() == 1, "Bulk format selector missing"
        page.fill("#bulk-text", CSV_8)
        page.uncheck("#bulk-auto-t")
        page.click("#bulk-save")
        page.wait_for_selector("#library .lrow")

        # 2. Verify Weight Divisions auto-classification + filtering in Biblioteca
        div_check = page.evaluate("""() => {
            const w = [62, 74, 82, 90, 100, 112, 128];
            return w.map(x => window.PSim.weightDivision(x).label);
        }""")
        assert div_check == ["Pluma", "Ligero", "Wélter", "Medio", "Semipesado", "Pesado", "Superpesado"], f"Unexpected divisions: {div_check}"

        page.select_option("#lib-div", "pluma")
        vis_pluma = page.locator("#library .lrow:not(.hidden)").count()
        assert vis_pluma == 2, f"Expected 2 Pluma fighters (Alba & Elena), got {vis_pluma}"
        page.select_option("#lib-div", "all")
        assert page.locator("#library .lrow:not(.hidden)").count() == 8, "Expected 8 visible fighters"

        # 3. Verify Laboratorio «100 combates» from Competidores AND non-mutation of Career/ELO/HOF/Records/medSusp
        page.locator('#library .lrow [data-a="red"]').first.click()
        page.locator('#library .lrow [data-a="blue"]').nth(1).click()
        snap_before = page.evaluate("""() => JSON.stringify({
            car: window.PCareer.list(),
            elo: window.__psim.ELO,
            hof: window.__psim.HOF,
            rec: window.__psim.RECORDS,
            med: window.PCareer.medSuspSnapshot()
        })""")
        page.click("#btn-lab100")
        page.wait_for_selector("#lab100-overlay:not(.hidden) .lab-card")
        lab_txt = page.locator("#lab100-overlay").inner_text()
        lt = lab_txt.lower(); assert "100 combates" in lt and "fuerza" in lt and "baja médica" in lt, f"Lab 100 stats missing: {lab_txt[:200]}"
        page.keyboard.press("Escape")
        page.wait_for_selector("#lab100-overlay", state="hidden")
        snap_after = page.evaluate("""() => JSON.stringify({
            car: window.PCareer.list(),
            elo: window.__psim.ELO,
            hof: window.__psim.HOF,
            rec: window.__psim.RECORDS,
            med: window.PCareer.medSuspSnapshot()
        })""")
        assert snap_before == snap_after, "Lab 100 mutated persistent state!"

        # 4. Verify specific facial injuries in SVG + TKO médico across seeds
        inj_test = page.evaluate("""() => {
            const SIM = window.PSim, FACES = window.PFaces;
            const list = window.PCareer.list();
            const a = list.find(x => x.data.name === 'Héctor').data;
            const b = list.find(x => x.data.name === 'Alba').data;
            let gotTkoDoc = 0, gotInj = new Set(), svgHas = new Set();
            for (let seed = 1; seed <= 120; seed++) {
                const s = SIM.simulateFight(a, b, {rounds: 5, seed});
                const end = s.events[s.events.length - 1];
                if (end.result.method === 'TKO médico') gotTkoDoc++;
                for (const ev of s.events) {
                    if (ev.type === 'slap' && ev.report && ev.report.facial) {
                        const f = ev.report.facial;
                        for (const k of ['cheekSwell','eyeShut','splitLip','noseBleed','jawBruise']) {
                            if (f[k]) gotInj.add(k);
                        }
                        if (ev.faceAfter && ev.faceAfter[ev.receiver]) {
                            const svg = FACES.faceSVG(ev.faceAfter[ev.receiver], {size: 90});
                            for (const cls of ['inj-cheek','inj-eye','inj-lip','inj-nose','inj-jaw']) {
                                if (svg.includes(cls)) svgHas.add(cls);
                            }
                        }
                    }
                }
            }
            return { gotTkoDoc, gotInj: [...gotInj].sort(), svgHas: [...svgHas].sort() };
        }""")
        assert inj_test["gotTkoDoc"] > 0, f"Expected TKO médico across 120 seeds, got {inj_test}"
        assert len(inj_test["gotInj"]) >= 4, f"Expected >=4 facial injury types, got {inj_test['gotInj']}"
        assert len(inj_test["svgHas"]) >= 4, f"Expected >=4 SVG injury layers, got {inj_test['svgHas']}"

        # Live fight animated 3D coin toss check + odds bar update
        page.click("#btn-start")
        page.wait_for_selector("#view-fight.active")
        page.click("#btn-next")
        page.wait_for_selector("#coin-ov:not(.hidden)", timeout=3000)
        coin_txt = page.locator("#coin-ov").inner_text()
        assert "SORTEO DE MONEDA" in coin_txt, f"Coin overlay missing text: {coin_txt}"
        page.wait_for_selector("#coin-ov", state="hidden", timeout=4000)
        page.click("#btn-skip")
        page.wait_for_selector("#btn-skip[disabled]", timeout=5000)

        # 5. Verify Double Elimination N=6 (non-power-of-2) + Bracket Reset engine!
        reset_ok = page.evaluate("""() => {
            const TRN = window.PTourney, SIM = window.PSim;
            const mk = (n) => Array.from({length: n}, (_, i) => {
                const sample = window.PCareer.list()[0].data;
                return { name: 'L'+(i+1), careerId: null, data: Object.assign({}, sample, {name:'L'+(i+1)}) };
            });
            const t6 = TRN.buildDouble(mk(6), 'list', 'Test N6', {});
            let steps = 0;
            while (t6.champion == null && steps < 40) {
                const nm = TRN.nextDoubleMatch(t6);
                if (!nm) break;
                const wIdx = nm.id === 'GF_0' ? 1 : 0; // Losers champ (slot b=1) wins GF -> must trigger Bracket Reset!
                TRN.recordDoubleMatch(t6, nm.id, wIdx, {method: 'KO', seed: steps+1, rounds: nm.rounds});
                steps++;
            }
            return { n6Done: t6.champion != null, resetTriggered: t6.gfReset.active && t6.gfReset.done, thirdSet: t6.thirdPlace != null, runnerSet: t6.runnerUp != null };
        }""")
        assert all(reset_ok.values()), f"Double Elim N=6 + Bracket Reset check failed: {reset_ok}"

        # Clear any medSusp from single fight so all 8 are eligible for the Double Elimination N=8 tournament UI test
        page.evaluate("() => { window.PCareer.clearMedSusp(); }")

        # Run full Double Elimination N=8 tournament via the UI!
        page.click('[data-view="tourney"]')
        page.wait_for_selector("#t-format")
        # Also verify division filter in Torneo creation
        page.select_option("#t-div", "pluma")
        assert "2" in page.locator("#t-size option[value='all']").inner_text(), "Torneo division filter did not filter to 2 Pluma fighters"
        page.select_option("#t-div", "all")
        page.select_option("#t-format", "double")
        page.fill("#t-edition", "Copa Doble Eliminación v5.1")
        page.click("#t-create")
        page.wait_for_selector("#t-winners")
        page.wait_for_selector("#t-losers")
        page.click("#t-sima")
        page.wait_for_selector("#t-champ", timeout=10000)

        # Verify search & Solo fase final on Double Elimination
        page.fill("#t-search", "Alba")
        assert page.locator(".match.match-hl").count() >= 1, "Search highlight failed on Double Elim"
        page.fill("#t-search", "")
        page.click("[data-bfilter=\"final\"]")
        assert page.locator("#tourney .bcol.bcol-hidden").count() >= 1, "Solo fase final did not hide early rounds"
        page.click("[data-bfilter=\"all\"]")

        if IS_LOCAL:
            page.screenshot(path=os.path.join(SHOT_DIR, "v51-desktop-1-double-elim.png"), full_page=False)

        # 6. Verify Vitrina de récords absolutos in Salón de la Fama + persistence across «Borrar todo»!
        page.click('[data-view="hof"]')
        page.wait_for_selector("#hof-records .rec-card")
        rec_count = page.locator("#hof-records .rec-card").count()
        assert rec_count == 5, f"Expected 5 record cards, got {rec_count}"
        rec_text = page.locator("#hof-records").inner_text()
        assert "Golpe más potente" in rec_text and "Mayor racha" in rec_text, f"Records text incomplete: {rec_text}"

        if IS_LOCAL:
            page.screenshot(path=os.path.join(SHOT_DIR, "v51-desktop-2-lab100-records.png"), full_page=False)

        rec_before_wipe = page.evaluate("() => JSON.stringify(window.__psim.RECORDS)")
        page.click("#btn-reset")
        page.wait_for_selector("[data-r=\"wipe\"]")
        page.click("[data-r=\"wipe\"]")
        page.wait_for_selector("[data-r=\"wipe-confirm\"]")
        page.click("[data-r=\"wipe-confirm\"]")
        page.wait_for_timeout(400)
        rec_after_wipe = page.evaluate("() => JSON.stringify(window.__psim.RECORDS)")
        assert rec_before_wipe == rec_after_wipe, "RECORDS did not survive wipe!"

        hscroll2 = page.evaluate("() => Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth)")
        assert hscroll2 == 0, f"Expected hscroll 0 after interactions, got {hscroll2}"

        browser.close()

    assert not js_errors, f"JS errors found: {js_errors}"
    print(json.dumps({
        "ok": True,
        "url": URL,
        "badge": badge,
        "hscroll": hscroll2,
        "divisions": div_check,
        "injuries": inj_test,
        "double_elim_n6_reset": reset_ok,
        "records_cards": rec_count,
        "js_errors": js_errors
    }, ensure_ascii=False, indent=2))

if __name__ == "__main__":
    main()
