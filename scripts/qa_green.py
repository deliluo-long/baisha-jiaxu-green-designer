#!/usr/bin/env python3
"""End-to-end QA for the Baisha Jiaxu Green Appliance Lab.

Run from the project root:
    uv run --python 3.13 --with playwright python scripts/qa_green.py

The script exercises the generated single-file HTML in headless Chrome, captures
evidence screenshots and writes docs/qa/green_qa_report.json. Exit code is 1
when any check fails.
"""
import asyncio
import json
import os
import re
import sys
from pathlib import Path

from playwright.async_api import async_playwright


ROOT = Path(__file__).resolve().parents[1]
HTML = ROOT / "baisha-jiaxu-green-designer.html"
OUT = ROOT / "docs" / "qa"
SHOTS = OUT / "screenshots"
CHROME = os.environ.get("CHROME_PATH") or r"C:\Program Files\Google\Chrome\Application\chrome.exe"


class Checks:
    def __init__(self):
        self.rows = []

    def add(self, name, ok, details=None):
        ok = bool(ok)
        self.rows.append({"name": name, "pass": ok, "details": details})
        print(("[PASS]" if ok else "[FAIL]"), name, "" if details is None else str(details)[:240])
        return ok

    @property
    def failed(self):
        return [row["name"] for row in self.rows if not row["pass"]]


async def new_page(browser, viewport, mobile=False):
    context = await browser.new_context(
        viewport=viewport,
        device_scale_factor=1,
        locale="zh-CN",
        is_mobile=mobile,
        has_touch=mobile,
    )
    await context.add_init_script(
        "() => { try { localStorage.removeItem('house-green-lab:v1'); } catch (e) {} }"
    )
    page = await context.new_page()
    errors = []
    page.on("pageerror", lambda err: errors.append("pageerror: " + str(err)))
    page.on(
        "console",
        lambda msg: errors.append("console: " + msg.text)
        if msg.type == "error" and not re.search(r"favicon|ERR_FILE_NOT_FOUND.*\\.ico", msg.text)
        else None,
    )
    await page.goto(HTML.as_uri(), wait_until="load", timeout=60000)
    await page.wait_for_function(
        "window.__designer && window.__greenLab && document.querySelector('#gxOpenBtn')",
        timeout=60000,
    )
    await page.wait_for_timeout(1800)
    return context, page, errors


async def open_lab(page):
    await page.locator("#gxOpenBtn").click()
    await page.wait_for_selector("#gxLabLayer.is-open", timeout=10000)
    await page.wait_for_timeout(420)


async def snapshot(page):
    return await page.evaluate("window.__greenLab.snapshot()")


async def big_value(page):
    text = await page.locator(".gx-big-value").inner_text()
    return int(re.sub(r"[^0-9]", "", text))


async def check_overflow(page, sheet_selector="#gxLabLayer .gx-sheet"):
    return await page.evaluate(
        """(sheetSel) => {
            const sheet = document.querySelector(sheetSel);
            const sr = sheet.getBoundingClientRect();
            const bad = [];
            for (const el of sheet.querySelectorAll('*')) {
                if (el.closest('.gx-chip-row') || el.closest('svg')) continue;
                const cs = getComputedStyle(el);
                if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) continue;
                const r = el.getBoundingClientRect();
                if (r.width <= 0 || r.height <= 0) continue;
                if (r.left < sr.left - 1 || r.right > sr.right + 1) {
                    bad.push({tag: el.tagName, cls: el.className && String(el.className).slice(0,80),
                              left: Math.round(r.left), right: Math.round(r.right)});
                }
            }
            return {
                view: innerWidth, doc: document.documentElement.scrollWidth,
                sheetWidth: Math.round(sr.width), sheetLeft: Math.round(sr.left),
                scrollWidth: document.querySelector('#gxScroll').scrollWidth,
                clientWidth: document.querySelector('#gxScroll').clientWidth,
                bad: bad.slice(0, 8)
            };
        }""",
        sheet_selector,
    )


async def main():
    OUT.mkdir(parents=True, exist_ok=True)
    SHOTS.mkdir(parents=True, exist_ok=True)
    checks = Checks()
    report = {"html": HTML.name, "checks": checks.rows, "errors": [], "screenshots": [], "evidence": {}}
    if not HTML.exists():
        raise FileNotFoundError(HTML)

    async with async_playwright() as pw:
        browser = await pw.chromium.launch(
            executable_path=CHROME if Path(CHROME).exists() else None,
            headless=True,
            args=["--ignore-gpu-blocklist", "--enable-webgl", "--enable-unsafe-swiftshader",
                  "--allow-file-access-from-files", "--disable-dev-shm-usage"],
        )

        context, page, errors = await new_page(browser, {"width": 1600, "height": 960})
        await page.screenshot(path=str(SHOTS / "01-designer-desktop.png"))
        report["screenshots"].append("01-designer-desktop.png")
        checks.add("designer_ready_without_debug_query",
                   await page.evaluate("!!window.__designer && !!window.__greenLab && !location.search.includes('debug')"))
        issues = await page.evaluate("window.__designer.runChecks().issues")
        blocking = [issue for issue in issues if issue["level"] in ("error", "warn")]
        checks.add("official_spec_checks_zero_error_warn", len(blocking) == 0,
                   {"infoCount": len(issues) - len(blocking), "blocking": blocking})
        context_info = await page.evaluate(
            """() => ({
                rooms: window.__designer.app.rooms.regions.filter(r=>r.labels?.length && r.area >= .6)
                    .map(r=>[r.labels.map(l=>l.name).join(' / '), Math.round(r.area*100)/100]),
                furniture: window.__designer.app.plan.furniture.length,
                elec: window.__designer.app.plan.elec.length,
                openBtn: (()=>{const r=document.querySelector('#gxOpenBtn').getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}})(),
                topButtons: [...document.querySelectorAll('#gxOpenBtn, #quoteBtn, #saveBtn')].map(b=>({
                    id:b.id, r:(()=>{const r=b.getBoundingClientRect();return [r.left,r.right]})()
                }))
            })"""
        )
        report["evidence"]["designer"] = context_info
        checks.add("six_rooms_42_furniture_loaded",
                   len(context_info["rooms"]) == 6 and context_info["furniture"] == 42, context_info["rooms"])
        checks.add("open_button_inside_desktop_viewport",
                   0 <= context_info["openBtn"]["x"] and context_info["openBtn"]["x"] + context_info["openBtn"]["w"] <= 1600,
                   context_info["openBtn"])
        overlaps = False
        buttons = context_info["topButtons"]
        for i in range(len(buttons)):
            for j in range(i + 1, len(buttons)):
                if buttons[i]["r"][1] > buttons[j]["r"][0] + 1 and buttons[j]["r"][1] > buttons[i]["r"][0] + 1:
                    overlaps = True
        checks.add("open_button_does_not_overlap_topbar_controls", not overlaps, buttons)

        await open_lab(page)
        await page.screenshot(path=str(SHOTS / "02-green-overview-desktop.png"))
        report["screenshots"].append("02-green-overview-desktop.png")
        geometry = await page.evaluate(
            """() => {
                const q = s => document.querySelector(s).getBoundingClientRect();
                return {title:q('#gxTitle'), subtitle:q('.gx-subtitle'), ribbon:q('.gx-ribbon'), sheet:q('.gx-sheet')};
            }"""
        )
        checks.add("header_title_sits_above_ribbon",
                   geometry["subtitle"]["bottom"] <= geometry["ribbon"]["top"] + 1,
                   {"subtitleBottom": geometry["subtitle"]["bottom"], "ribbonTop": geometry["ribbon"]["top"]})
        checks.add("panel_uses_full_viewport_height",
                   geometry["sheet"]["height"] <= 960 and geometry["sheet"]["height"] >= 930,
                   geometry["sheet"])
        base_snap = await snapshot(page)
        report["evidence"]["green_default"] = base_snap["totals"]
        checks.add("snapshot_schema_and_scenario",
                   base_snap["schema"] == "house-green-appliance-lab/1.0"
                   and base_snap["scenario"] == "green"
                   and len(base_snap["devices"]) == 19,
                   {"scenario": base_snap["scenario"], "devices": len(base_snap["devices"])})
        checks.add("green_preset_saves_more_than_baseline",
                   base_snap["greenAnnualKwh"] < base_snap["baselineAnnualKwh"] * 0.8,
                   {"green": base_snap["greenAnnualKwh"], "base": base_snap["baselineAnnualKwh"]})
        checks.add("big_number_matches_snapshot",
                   await big_value(page) == round(base_snap["totals"]["annualKwh"]),
                   {"dom": await big_value(page), "snapshot": base_snap["totals"]["annualKwh"]})
        checks.add("overview_has_eight_room_rows",
                   await page.locator("#gxRooms .gx-room").count() == 8,
                   await page.locator("#gxRooms .gx-room").all_inner_texts())
        layer_text = await page.locator("#gxLabLayer").inner_text()
        checks.add("no_nan_or_undefined_in_ui",
                   not re.search(r"\bNaN\b|\bundefined\b|\[object Object\]", layer_text))

        await page.locator('[data-gx-scenario="base"]').click()
        await page.wait_for_timeout(180)
        snap_base = await snapshot(page)
        report["evidence"]["base_default"] = snap_base["totals"]
        checks.add("switch_to_base_updates_metrics",
                   snap_base["scenario"] == "base"
                   and snap_base["totals"]["annualKwh"] == snap_base["baselineAnnualKwh"]
                   and await big_value(page) == round(snap_base["totals"]["annualKwh"]),
                   {"scenario": snap_base["scenario"], "kwh": snap_base["totals"]["annualKwh"]})
        await page.locator('[data-gx-scenario="green"]').click()
        await page.wait_for_timeout(180)

        before_pv = await snapshot(page)
        await page.locator("#gxPv").evaluate(
            "(el) => { el.value = '2400'; el.dispatchEvent(new Event('input', {bubbles:true})); }"
        )
        await page.wait_for_timeout(160)
        with_pv = await snapshot(page)
        checks.add("solar_slider_updates_energy_cost_carbon",
                   with_pv["assumptions"]["pvKwh"] == 2400
                   and with_pv["totals"]["annualKwh"] == before_pv["totals"]["annualKwh"]
                   and with_pv["totals"]["annualCostCny"] < before_pv["totals"]["annualCostCny"]
                   and with_pv["totals"]["annualCarbonKgCo2e"] < before_pv["totals"]["annualCarbonKgCo2e"]
                   and with_pv["totals"]["cleanSharePct"] > 0,
                   {"beforeCost": before_pv["totals"]["annualCostCny"], "afterCost": with_pv["totals"]["annualCostCny"],
                    "cleanSharePct": with_pv["totals"]["cleanSharePct"]})
        report["evidence"]["with_2400kwh_pv"] = with_pv["totals"]

        await page.locator('[data-gx-tab="appliances"]').click()
        await page.wait_for_timeout(180)
        checks.add("appliance_tab_lists_all_devices",
                   await page.locator(".gx-appliance").count() == 19
                   and await page.locator('[data-gx-pane="appliances"]').is_visible())
        await page.screenshot(path=str(SHOTS / "03-green-appliances-desktop.png"))
        report["screenshots"].append("03-green-appliances-desktop.png")

        await page.locator(".gx-chip").filter(has_text="生活阳台").click()
        await page.wait_for_timeout(140)
        filtered_names = await page.locator(".gx-app-main strong").all_inner_texts()
        checks.add("room_filter_limits_to_living_balcony",
                   len(filtered_names) == 3 and all(name in ("洗衣机", "烘干机", "照明") for name in filtered_names),
                   filtered_names)
        await page.locator(".gx-chip").filter(has_text="全部").click()
        await page.wait_for_timeout(140)

        washer_row = page.locator(".gx-appliance").filter(has_text="洗衣机").first
        washer_before = await snapshot(page)
        washer_power = washer_row.locator('[data-gx-field="powerW"]')
        await washer_power.fill("2000")
        await washer_power.press("Tab")
        await page.wait_for_timeout(250)
        washer_after = await snapshot(page)
        washer_device = next(d for d in washer_after["devices"] if d["label"] == "洗衣机")
        checks.add("editing_washer_power_recomputes",
                   washer_device["powerW"] == 2000
                   and washer_device["annualKwh"] > next(d for d in washer_before["devices"] if d["label"] == "洗衣机")["annualKwh"]
                   and await big_value(page) > round(washer_before["totals"]["annualKwh"]),
                   {"power": washer_device["powerW"], "annualBefore": washer_before["totals"]["annualKwh"],
                    "annualAfter": washer_after["totals"]["annualKwh"]})
        checks.add("device_customisation_marked",
                   "已微调" in await page.locator(".gx-appliance").filter(has_text="洗衣机").first.inner_text())
        await page.screenshot(path=str(SHOTS / "04-green-appliance-edited-desktop.png"))
        report["screenshots"].append("04-green-appliance-edited-desktop.png")

        dryer_row = page.locator(".gx-appliance").filter(has_text="烘干机").first
        await dryer_row.locator('input[data-gx-field="enabled"]').uncheck()
        await page.wait_for_timeout(240)
        dryer_off = await snapshot(page)
        dryer_device = next(d for d in dryer_off["devices"] if d["label"] == "烘干机")
        checks.add("unchecking_device_removes_its_energy",
                   dryer_device["enabled"] is False
                   and dryer_off["totals"]["annualKwh"] < washer_after["totals"]["annualKwh"],
                   {"annual": dryer_off["totals"]["annualKwh"]})
        await page.locator(".gx-appliance").filter(has_text="烘干机").first.locator('input[data-gx-field="enabled"]').check()
        await page.wait_for_timeout(180)

        await page.locator('[data-gx-tab="parameters"]').click()
        await page.wait_for_timeout(160)
        await page.locator("#gxResetScenario").click()
        await page.wait_for_timeout(180)
        reset_snap = await snapshot(page)
        checks.add("reset_scenario_restores_green_preset",
                   abs(reset_snap["totals"]["annualKwh"] - base_snap["totals"]["annualKwh"]) < 0.2
                   and all("powerW" not in d or d["powerW"] != 2000 or d["label"] != "洗衣机" for d in reset_snap["devices"]),
                   {"annual": reset_snap["totals"]["annualKwh"]})

        price = page.locator("#gxPrice")
        await price.fill("1.00")
        await price.press("Tab")
        await page.wait_for_timeout(200)
        price_snap = await snapshot(page)
        checks.add("tariff_field_updates_cost_not_consumption",
                   abs(price_snap["totals"]["annualCostCny"] - price_snap["totals"]["netPurchasedKwh"]) < 0.05
                   and price_snap["totals"]["annualKwh"] == reset_snap["totals"]["annualKwh"],
                   {"cost": price_snap["totals"]["annualCostCny"], "netKwh": price_snap["totals"]["netPurchasedKwh"]})
        await page.screenshot(path=str(SHOTS / "05-green-parameters-desktop.png"))
        report["screenshots"].append("05-green-parameters-desktop.png")

        await page.locator("#gxResetGlobals").click()
        await page.wait_for_timeout(200)
        reset_globals = await snapshot(page)
        checks.add("reset_globals_restores_defaults",
                   reset_globals["assumptions"] == {"price": 0.65, "carbonFactor": 0.5568, "pvKwh": 0, "pvSelfUseRatio": 0.9},
                   reset_globals["assumptions"])

        async with page.expect_download() as dl_info:
            await page.locator("#gxExport").click()
        download = await dl_info.value
        export_path = OUT / "exported-scenario.json"
        await download.save_as(str(export_path))
        exported = json.loads(export_path.read_text(encoding="utf-8"))
        checks.add("export_download_is_valid_scenario_json",
                   exported.get("schema") == "house-green-appliance-lab/1.0"
                   and len(exported.get("devices", [])) == 19
                   and len(exported.get("rooms", [])) == 8,
                   {"path": "docs/qa/exported-scenario.json", "devices": len(exported.get("devices", []))})

        await price.fill("0.80")
        await price.press("Tab")
        await page.wait_for_timeout(180)
        await page.keyboard.press("Escape")
        await page.wait_for_timeout(330)
        checks.add("escape_closes_dialog", await page.locator("#gxLabLayer").is_hidden())
        await open_lab(page)
        persisted_before_reload = await snapshot(page)
        checks.add("state_persists_after_reopen", persisted_before_reload["assumptions"]["price"] == 0.8,
                   persisted_before_reload["assumptions"])
        await page.reload(wait_until="load")
        await page.wait_for_function(
            "window.__designer && window.__greenLab && document.querySelector('#gxOpenBtn')", timeout=60000
        )
        await page.wait_for_timeout(1200)
        await open_lab(page)
        persisted = await snapshot(page)
        checks.add("state_persists_after_reload", persisted["assumptions"]["price"] == 0.8,
                   persisted["assumptions"])
        await page.evaluate("document.querySelector('#gxResetAll').click()")
        await page.wait_for_timeout(220)

        await page.locator('[data-gx-tab="overview"]').click()
        await page.wait_for_timeout(160)
        await page.screenshot(path=str(SHOTS / "06-green-overview-after-reset.png"))
        report["screenshots"].append("06-green-overview-after-reset.png")
        before_sync = await snapshot(page)
        await page.evaluate(
            """() => {
                const D = window.__designer, p = D.app.plan;
                const f = JSON.parse(JSON.stringify(p.furniture.find(x => x.key === 'fridge')));
                Object.assign(f, {id:'qa-microwave', key:'microwave', type:'microwave', name:'微波炉',
                    x:2400, y:3600, w:480, d:380, h:280, z:900, rot:0, color:'#d4d8dd'});
                p.furniture.push(f);
                D.replacePlan(p);
            }"""
        )
        await page.wait_for_timeout(1800)
        after_sync = await snapshot(page)
        checks.add("green_lab_syncs_added_designer_appliance",
                   len(after_sync["devices"]) == len(before_sync["devices"]) + 1
                   and any(d["label"] == "微波炉" for d in after_sync["devices"])
                   and after_sync["totals"]["annualKwh"] > before_sync["totals"]["annualKwh"],
                   {"before": len(before_sync["devices"]), "after": len(after_sync["devices"]),
                    "newKwh": round(after_sync["totals"]["annualKwh"] - before_sync["totals"]["annualKwh"], 1)})
        await page.keyboard.press("Escape")
        await page.wait_for_timeout(300)
        report["evidence"]["main_errors"] = errors
        checks.add("desktop_console_error_count_zero", len(errors) == 0, errors[:5])
        await context.close()

        # 1280 × 800 desktop layout.
        ctx, p1280, errors1280 = await new_page(browser, {"width": 1280, "height": 800})
        await open_lab(p1280)
        g1280 = await p1280.evaluate(
            """() => {
                const q = s => document.querySelector(s).getBoundingClientRect();
                return {title:q('#gxTitle'), ribbon:q('.gx-ribbon'), open:q('#gxOpenBtn'),
                    sheet:q('.gx-sheet'), sw:document.querySelector('#gxScroll').scrollWidth,
                    cw:document.querySelector('#gxScroll').clientWidth,
                    doc:document.documentElement.scrollWidth, view:innerWidth};
            }"""
        )
        checks.add("desktop_1280_no_overflow_and_header_clear",
                   g1280["doc"] <= 1280 and g1280["sw"] <= g1280["cw"] + 1
                   and g1280["title"]["bottom"] <= g1280["ribbon"]["top"] + 1
                   and g1280["open"]["left"] >= 0 and g1280["open"]["right"] <= 1280,
                   g1280)
        await p1280.screenshot(path=str(SHOTS / "07-green-overview-1280.png"))
        report["screenshots"].append("07-green-overview-1280.png")
        checks.add("desktop_1280_console_error_count_zero", len(errors1280) == 0, errors1280[:5])
        await ctx.close()

        # Mobile 390 × 844 layout and controls.
        ctx, pm, errors_m = await new_page(browser, {"width": 390, "height": 844}, mobile=True)
        entry_rect = await pm.evaluate(
            "(() => {const r=document.querySelector('#gxOpenBtn').getBoundingClientRect(); return {x:r.x,y:r.y,w:r.width,h:r.height,vw:innerWidth,vh:innerHeight};})()"
        )
        checks.add("open_button_visible_on_mobile",
                   entry_rect["x"] >= 0 and entry_rect["y"] >= 0
                   and entry_rect["x"] + entry_rect["w"] <= entry_rect["vw"] + 1
                   and entry_rect["y"] + entry_rect["h"] <= entry_rect["vh"] + 1,
                   entry_rect)
        await pm.evaluate("window.__greenLab.open()")
        await pm.wait_for_selector("#gxLabLayer.is-open")
        await pm.wait_for_timeout(420)
        overflow_m = await check_overflow(pm)
        gm = await pm.evaluate(
            """() => {
                const q = s => document.querySelector(s).getBoundingClientRect();
                return {title:q('#gxTitle'), ribbon:q('.gx-ribbon'), sheet:q('.gx-sheet')};
            }"""
        )
        checks.add("mobile_390_no_horizontal_overflow",
                   overflow_m["doc"] <= 390 and overflow_m["sheetWidth"] <= 390
                   and overflow_m["scrollWidth"] <= overflow_m["clientWidth"] + 1
                   and not overflow_m["bad"],
                   overflow_m)
        checks.add("mobile_header_not_overlapped",
                   gm["title"]["bottom"] <= gm["ribbon"]["top"] + 1, gm)
        await pm.screenshot(path=str(SHOTS / "08-green-overview-mobile.png"))
        report["screenshots"].append("08-green-overview-mobile.png")
        await pm.locator('[data-gx-tab="appliances"]').click()
        await pm.wait_for_timeout(180)
        await pm.screenshot(path=str(SHOTS / "09-green-appliances-mobile.png"))
        report["screenshots"].append("09-green-appliances-mobile.png")
        overflow_m_app = await check_overflow(pm)
        checks.add("mobile_appliance_table_fits",
                   overflow_m_app["scrollWidth"] <= overflow_m_app["clientWidth"] + 1 and not overflow_m_app["bad"],
                   overflow_m_app)
        await pm.locator('[data-gx-tab="parameters"]').click()
        await pm.wait_for_timeout(180)
        await pm.screenshot(path=str(SHOTS / "10-green-parameters-mobile.png"))
        report["screenshots"].append("10-green-parameters-mobile.png")
        overflow_m_params = await check_overflow(pm)
        checks.add("mobile_parameters_fit",
                   overflow_m_params["scrollWidth"] <= overflow_m_params["clientWidth"] + 1
                   and not overflow_m_params["bad"], overflow_m_params)
        checks.add("mobile_console_error_count_zero", len(errors_m) == 0, errors_m[:5])
        await ctx.close()

        await browser.close()

    report["errors"] = errors
    report["summary"] = {"passed": sum(1 for row in checks.rows if row["pass"]), "failed": len(checks.failed)}
    (OUT / "green_qa_report.json").write_text(
        json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print("report:", OUT / "green_qa_report.json")
    print("failed:", checks.failed if checks.failed else "none")
    return 1 if checks.failed else 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
