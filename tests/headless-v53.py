import sys, os, json, base64
from playwright.sync_api import sync_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8765/"
SHOT_DIR = "/workspace/power-slap-sim-shots"
os.makedirs(SHOT_DIR, exist_ok=True)
IS_LOCAL = "127.0.0.1" in URL or "localhost" in URL

CSV = """Nombre;Altura;Peso;Edad
Alba;168;62;26
Carlos;182;84;30
Gorka;192;110;31
Bruno;179;82;28"""

def main():
    errs = []
    with sync_playwright() as p:
        b = p.chromium.launch()
        ctx = b.new_context(viewport={"width": 1440, "height": 900}, locale="es-ES", timezone_id="Atlantic/Canary")
        page = ctx.new_page()
        page.on("pageerror", lambda e: errs.append(f"pageerror: {e}"))
        page.on("console", lambda m: errs.append(f"console: {m.text}") if m.type == "error" else None)

        page.goto(URL, wait_until="networkidle")
        page.wait_for_selector("#view-tourney.active", timeout=10000)

        # 1. Version badge, SW cache & hscroll
        badge = page.locator(".ver").first.inner_text().strip()
        assert badge.startswith("v5."), f"Expected v5.3, got {badge}"
        sw = page.evaluate("async () => (await fetch('sw.js', {cache:'no-store'})).text()")
        assert "power-slap-sim-v5." in sw and "compare.js?v=5." in sw, "sw.js missing v5.3 or compare.js"
        hs0 = page.evaluate("() => Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth)")
        assert hs0 == 0, f"Expected hscroll 0, got {hs0}"

        # Seed 4 fighters via Carga masiva
        page.click('[data-view="setup"]')
        page.click("#btn-bulk")
        page.wait_for_selector("#bulk-text")
        page.fill("#bulk-text", CSV)
        page.uncheck("#bulk-auto-t")
        page.click("#bulk-save")
        page.wait_for_selector("#library .lrow")

        # 2. Engine check: Flinching (1st warning+repeat, 2nd+ -1pt), 3 judges (10-9 / 10-8), Unanimous / Split / Majority decisions
        eng = page.evaluate("""() => {
            const SIM = window.PSim, list = window.PCareer.list();
            const a = list.find(x => x.data.name === 'Carlos').data;
            const b = list.find(x => x.data.name === 'Bruno').data;
            let flinchWarn = 0, flinchPen = 0, has108 = 0, decSeed = null;
            const methods = new Set();
            for (let seed = 1; seed <= 220; seed++) {
                const s = SIM.simulateFight(a, b, {rounds: 3, seed});
                for (const ev of s.events) {
                    if (ev.type === 'flinch') {
                        if (ev.penalty === 0 && ev.repeat) flinchWarn++;
                        if (ev.penalty === -1) flinchPen++;
                    }
                    if (ev.type === 'round') {
                        for (const c of ev.cards) if (Math.abs(c[0] - c[1]) >= 2) has108++;
                    }
                }
                if (s.result.detail === 'decision') {
                    methods.add(s.result.method);
                    if (!decSeed) decSeed = seed;
                }
            }
            return { flinchWarn, flinchPen, has108, methods: [...methods].sort(), decSeed };
        }""")
        assert eng["flinchWarn"] > 0, f"No 1st Flinching warning+repeat observed: {eng}"
        assert eng["flinchPen"] > 0, f"No 2nd+ Flinching -1pt penalty observed: {eng}"
        assert eng["has108"] > 0, f"No 10-8 round observed: {eng}"
        assert "Decisión unánime" in eng["methods"] and ("Decisión dividida" in eng["methods"] or "Decisión mayoritaria" in eng["methods"]), f"Missing decision variety: {eng['methods']}"
        assert eng["decSeed"] is not None, "No decision seed found"

        # 3. Radar Compare modal: 6 SVG axes + Red/Blue polygons + coin toss odds
        page.locator('#library .lrow', has_text="Gorka").locator('[data-a="red"]').click()
        page.locator('#library .lrow', has_text="Carlos").locator('[data-a="blue"]').click()
        page.click("#btn-radar-setup")
        page.wait_for_selector("#compare-overlay:not(.hidden) .radar-svg")
        axes_n = page.locator("#compare-overlay .rad-lbl").count()
        assert axes_n == 6, f"Expected 6 radar axes, got {axes_n}"
        assert page.locator("#compare-overlay .rad-poly-a").count() == 1 and page.locator("#compare-overlay .rad-poly-b").count() == 1
        toss_txt = page.locator("#cmp-toss-odds").inner_text()
        assert "Si golpea primero" in toss_txt and "%" in toss_txt, f"Coin toss odds missing: {toss_txt}"
        if IS_LOCAL:
            page.screenshot(path=os.path.join(SHOT_DIR, "v53-1-radar-compare.png"), full_page=False)
        page.keyboard.press("Escape")
        page.wait_for_selector("#compare-overlay", state="hidden")

        # 4. Run a decision fight (using decSeed) -> verify 3-judge table in Summary + PPV PNG 1200x675!
        page.locator('#library .lrow', has_text="Carlos").locator('[data-a="red"]').click()
        page.locator('#library .lrow', has_text="Bruno").locator('[data-a="blue"]').click()
        page.fill("#opt-seed", str(eng["decSeed"]))
        page.click("#btn-start")
        page.wait_for_selector("#view-fight.active")
        page.click("#btn-skip")
        page.wait_for_selector("#btn-skip[disabled]", timeout=8000)
        assert page.locator("#btn-ppv-fight:not(.hidden)").count() == 1, "PPV fight button not visible after fight"
        page.click("#btn-summary")
        page.wait_for_selector("#view-summary.active")
        page.wait_for_selector("#judges-panel .cardtab")
        j_txt = page.locator("#judges-panel").inner_text()
        assert "Juez 1" in j_txt and "Juez 2" in j_txt and "Juez 3" in j_txt and "TOTAL" in j_txt, f"3-judge table incomplete: {j_txt}"
        assert page.locator("#s-ppv").count() == 1, "Summary PPV PNG button missing"

        # Generate PPV PNG and check exact 1200x675 dimensions!
        ppv = page.evaluate("""async () => {
            const url = await window.__psim.generateCurrentFightCard();
            if (!url || !url.startsWith('data:image/png;base64,')) return { ok: false };
            const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
            return { ok: true, w: img.naturalWidth, h: img.naturalHeight, len: url.length };
        }""")
        assert ppv["ok"] and ppv["w"] == 1200 and ppv["h"] == 675 and ppv["len"] > 20000, f"Invalid PPV PNG: {ppv}"

        if IS_LOCAL:
            page.locator(".sum-head").scroll_into_view_if_needed()
            page.screenshot(path=os.path.join(SHOT_DIR, "v53-2-judges-ppv.png"), full_page=False)

        # 5. Web Audio v5.3 check (scaled slap, whistle, koBell, crowdOoh) without errors
        aud_ok = page.evaluate("""() => {
            const A = window.PAudio;
            A.set(true);
            A.slap(1500); A.slap(2500); A.slap(3600);
            A.whistle(); A.koBell(); A.crowdOoh();
            A.stopAll();
            return typeof A.whistle === 'function' && typeof A.koBell === 'function' && typeof A.crowdOoh === 'function';
        }""")
        assert aud_ok, "Audio v5.3 methods missing"

        hs1 = page.evaluate("() => Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth)")
        assert hs1 == 0, f"Expected hscroll 0, got {hs1}"
        b.close()

    assert not errs, f"JS errors: {errs}"
    print(json.dumps({
        "ok": True, "url": URL, "badge": badge, "hscroll": hs1,
        "engine": eng, "ppv_png": ppv, "audio_v53": aud_ok, "js_errors": errs
    }, ensure_ascii=False, indent=2))

if __name__ == "__main__":
    main()
