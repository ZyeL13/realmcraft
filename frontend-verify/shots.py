#!/usr/bin/env python3
"""RealmCraft Phase 3 slice — screenshot verification (Playwright, local gnodev only).

Serves the new frontend (~/workspace/realmcraft/frontend) on 127.0.0.1:8891
and drives it against the local gnodev RPC (127.0.0.1:26659, built by
journey.sh). Captures 390px + 1280px screenshots of the map, character and
harvest screens, live and ?demo=1, plus a live Harvest -> Consult the chain
round trip. Fails loudly on any console error / page error.

Screenshots land in ~/workspace/realmcraft/docs/design/proto/screens/
with slice-* names (the prototype screenshots are never overwritten).
"""
import json
import subprocess
import sys
import time

from playwright.sync_api import sync_playwright

ROOT = "/home/hatch/workspace/realmcraft"
DEMO = "/home/hatch/workspace/realmcraft-demo"
RUN = DEMO + "/run"
CHROME = "/home/hatch/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome"
SHOTS = ROOT + "/docs/design/proto/screens"
FRONTEND = "http://127.0.0.1:8891/index.html?rpc=http://127.0.0.1:26659"
RPC = "127.0.0.1:26659"
GNOKEY = DEMO + "/gnokey-bin"
KEY_HOME = DEMO + "/gnokey"
WORLD = "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/world"

errors = []


def log(msg):
    print("[%s] %s" % (time.strftime("%H:%M:%S"), msg), flush=True)


def tx(key, pkg, func, *args):
    cmd = [GNOKEY, "-home", KEY_HOME, "-insecure-password-stdin",
           "-remote", RPC, "maketx", "call", "--pkgpath", pkg,
           "--func", func]
    for a in args:
        cmd += ["--args", a]
    cmd += ["--gas-fee", "100000ugnot", "--gas-wanted", "20000000",
            "--chainid", "dev", key]
    p = subprocess.run(cmd, input="\n", capture_output=True, text=True,
                       timeout=120)
    return p.returncode, p.stdout + p.stderr


def main():
    addrs = json.load(open(RUN + "/addrs.json"))
    wren = addrs["wren"]
    log("Wren = %s" % wren)

    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=CHROME, headless=True,
                                     args=["--no-sandbox"])

        def new_page(width, height):
            ctx = browser.new_context(viewport={"width": width, "height": height})
            page = ctx.new_page()
            page.on("console", lambda m: errors.append("console.%s: %s" % (m.type, m.text))
                    if m.type in ("error", "warning") else None)
            page.on("pageerror", lambda e: errors.append("pageerror: %s" % e))
            page.on("requestfailed", lambda r: errors.append(
                "requestfailed: %s %s" % (r.url, r.failure or "")))
            return ctx, page

        def wait_map(page):
            page.wait_for_selector("#map-frame .tile", timeout=30000)
            page.wait_for_function(
                "document.querySelector('#map-totals').textContent.indexOf('has not answered') === -1",
                timeout=30000)
            page.wait_for_selector("#map-frame .node", timeout=30000)
            time.sleep(1)

        def load_character(page):
            page.click("#map-character-btn")
            page.wait_for_selector("#char-addr-input", timeout=10000)
            page.fill("#char-addr-input", wren)
            page.click("[data-action='load-character']")
            page.wait_for_selector("#char-body .portrait-row", timeout=30000)
            page.wait_for_function(
                "document.querySelector('#char-body').textContent.indexOf('Qi Gathering') !== -1",
                timeout=30000)
            time.sleep(1)

        def open_location(page, loc_id):
            page.click("[data-id='%s']" % loc_id)
            time.sleep(0.5)
            page.click("#map-enter")
            page.wait_for_selector("#loc-body .cmd", timeout=10000)
            time.sleep(1)

        # ---- live, 1280 ----
        ctx, page = new_page(1280, 800)
        log("live map 1280")
        page.goto(FRONTEND)
        wait_map(page)
        log("banner: %s" % page.inner_text("#banner-head"))
        log("totals: %s" % page.inner_text("#map-totals"))
        page.screenshot(path=SHOTS + "/slice-map-live-1280.png", full_page=True)
        log("live character 1280")
        load_character(page)
        page.screenshot(path=SHOTS + "/slice-character-live-1280.png", full_page=True)
        log("live location 1280 (azure-river)")
        page.click("#char-back")
        wait_map(page)
        open_location(page, "azure-river")
        page.screenshot(path=SHOTS + "/slice-harvest-live-1280.png", full_page=True)
        # Live Harvest round trip: run the real tx, then Consult the chain.
        log("live Harvest azure-river via gnokey")
        rc, out = tx("demo-wren", WORLD, "Harvest", "azure-river")
        log("harvest rc=%d: %s" % (rc, out.strip().splitlines()[-1][:120] if out.strip() else ""))
        if rc != 0:
            raise SystemExit("live Harvest failed: %s" % out[-800:])
        page.click("[data-action='consult']")
        page.wait_for_function(
            "document.querySelector('#loc-consult-status').textContent.length > 0",
            timeout=30000)
        time.sleep(1)
        log("consult status: %s" % page.inner_text("#loc-consult-status"))
        page.screenshot(path=SHOTS + "/slice-harvest-consulted-1280.png", full_page=True)
        ctx.close()

        # ---- live, 390 ----
        ctx, page = new_page(390, 844)
        log("live map 390")
        page.goto(FRONTEND)
        wait_map(page)
        page.screenshot(path=SHOTS + "/slice-map-live-390.png", full_page=True)
        log("live character 390")
        load_character(page)
        page.screenshot(path=SHOTS + "/slice-character-live-390.png", full_page=True)
        log("live location 390 (azure-river)")
        page.click("#char-back")
        wait_map(page)
        open_location(page, "azure-river")
        page.screenshot(path=SHOTS + "/slice-harvest-live-390.png", full_page=True)
        ctx.close()

        # ---- demo, 1280 + 390 ----
        for width, height in ((1280, 800), (390, 844)):
            ctx, page = new_page(width, height)
            log("demo map %d" % width)
            page.goto(FRONTEND + "&demo=1")
            wait_map(page)
            log("demo banner: %s" % page.inner_text("#banner-head"))
            ribbon = page.is_visible("#demo-ribbon")
            log("demo ribbon visible: %s" % ribbon)
            page.screenshot(path=SHOTS + "/slice-map-demo-%d.png" % width, full_page=True)
            log("demo character %d" % width)
            page.click("#map-character-btn")
            page.wait_for_selector("#char-body .portrait-row", timeout=10000)
            time.sleep(1)
            page.screenshot(path=SHOTS + "/slice-character-demo-%d.png" % width, full_page=True)
            log("demo location %d" % width)
            page.click("#char-back")
            wait_map(page)
            open_location(page, "azure-river")
            page.screenshot(path=SHOTS + "/slice-harvest-demo-%d.png" % width, full_page=True)
            ctx.close()

        browser.close()

    if errors:
        print("CONSOLE/PAGE/REQUEST ERRORS (%d):" % len(errors))
        for e in errors:
            print("  - %s" % e)
        sys.exit(1)
    log("no console/page/request errors")
    log("shots done")


if __name__ == "__main__":
    main()
