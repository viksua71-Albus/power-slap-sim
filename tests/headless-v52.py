import sys, os, json, math
from playwright.sync_api import sync_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8765/"
DAY = 86400000
INIT = """(() => { const off = +localStorage.getItem('__dtOff') || 0; if (off) { const _n = Date.now.bind(Date); Date.now = () => _n() + off; } })();"""

def state(page, name):
    return page.evaluate("""(n) => { const c = PCareer.list().find(x => x.data.name === n);
        return { dmg: c.damage, cur: PCareer.currentDamage(c), days: PCareer.suspendedDays(c), ch: PCareer.chronic(c), lastHealTs: c.lastHealTs }; }""", name)

def profile(page, name):
    page.evaluate("(n) => window.__psim.openFighterProfile(n)", name)
    page.wait_for_selector("#profile-overlay:not(.hidden)")
    txt = page.locator("#profile-overlay").inner_text()
    page.keyboard.press("Escape")
    return txt

def main():
    errs = []
    with sync_playwright() as p:
        b = p.chromium.launch()
        ctx = b.new_context(viewport={"width": 1440, "height": 900}, locale="es-ES", timezone_id="Atlantic/Canary")
        ctx.add_init_script(INIT)
        page = ctx.new_page()
        page.on("pageerror", lambda e: errs.append(f"pageerror: {e}"))
        page.on("console", lambda m: errs.append(f"console: {m.text}") if m.type == "error" else None)
        page.goto(URL, wait_until="networkidle")
        page.wait_for_selector("#view-tourney.active")
        assert page.locator(".ver").first.inner_text().strip().startswith("v5.")
        assert "power-slap-sim-v5." in page.evaluate("async () => (await fetch('sw.js', {cache:'no-store'})).text()")
        # Fight that leaves 25% damage and a 10-day medical suspension
        page.evaluate("""() => {
            const C = PCareer;
            const a = C.upsert({name:'Rival', sex:'M', age:30, height:185, weight:90, exp:'pro'});
            const c = C.upsert({name:'Tester', sex:'M', age:29, height:180, weight:84, exp:'pro'});
            C.applyFight(c.id, { damage: 25, initDamage: 0, suspensionDays: 10, maxForce: 3000, maxG: 30,
                inj: { concEvents: 0, loc: false, lacMax: 0, eardrum: false, fracture: false, tmj: 0, dental: 0, cervMax: 0 } },
                { winner: 0, method: 'Decisión unánime' }, 1, 'Rival', 'Test');
            window.__psim && window.__psim.refreshAll && window.__psim.refreshAll();
        }""")
        page.wait_for_timeout(800)
        s0 = state(page, "Tester"); t0 = profile(page, "Tester")
        assert s0["days"] == 10 and abs(s0["cur"] - 25) < 0.1, s0
        res = {"t0": s0}
        for label, d in (("plus3", 3), ("plus30", 30)):
            page.evaluate(f"localStorage.setItem('__dtOff', String({d * DAY}))")
            page.reload(wait_until="networkidle"); page.wait_for_timeout(500)
            s = state(page, "Tester"); txt = profile(page, "Tester")
            exp_dmg = s0["ch"] + (25 - s0["ch"]) * math.exp(-d / 21)
            if exp_dmg - s0["ch"] < 0.05: exp_dmg = s0["ch"]
            assert abs(s["dmg"] - exp_dmg) < 0.1, (label, s, exp_dmg)
            dmg_txt = f"{s['cur']:.1f}".replace(".", ",") + " %"
            assert dmg_txt in txt, (label, dmg_txt, txt[:400])
            if d == 3:
                assert s["days"] == 7 and "Baja 7 d" in txt, (s, txt[:400])
            else:
                assert s["days"] == 0 and "Apto" in txt, (s, txt[:400])
            # Library row also matches
            page.click('[data-view="setup"]')
            row = page.locator('#library .lrow', has_text="Tester").inner_text()
            assert ("7 d" in row) if d == 3 else ("Apto" in row), row
            res[label] = dict(s, expected=exp_dmg, profile_dmg=dmg_txt)
        hs = page.evaluate("() => document.documentElement.scrollWidth - document.documentElement.clientWidth")
        b.close()
    assert not errs, errs
    print(json.dumps({"ok": True, "url": URL, "hscroll": max(0, hs), "js_errors": errs, **res}, ensure_ascii=False, indent=1))

main()
