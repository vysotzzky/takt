"""End-to-end test on a dedicated synthetic employee account. See docs/tydzien-2.md."""

import argparse
import json, threading, os, tempfile
from uuid import uuid4
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from functools import partial
from pathlib import Path
from urllib.request import Request, urlopen
from urllib.error import HTTPError
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
base = Path(os.environ.get("TAKT_E2E_OUTPUT") or tempfile.mkdtemp(prefix="takt-test-"))
shots = base / "shots"
shots.mkdir(exist_ok=True, parents=True)
login, pw = os.environ["TAKT_TEST_EMAIL"], os.environ["TAKT_TEST_PASSWORD"]
host = os.environ["TAKT_SUPABASE_URL"].rstrip("/")
origin = "http://127.0.0.1:8785"


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


server = ThreadingHTTPServer(
    ("127.0.0.1", 8785), partial(Quiet, directory=str(root / "dist"))
)
threading.Thread(target=server.serve_forever, daemon=True).start()
expect.set_options(timeout=60000)
fault = {"lost": False, "block": False, "ids": []}


def forward(route):
    r = route.request
    if fault["block"]:
        return route.abort("internetdisconnected")
    headers = {
        k: v
        for k, v in r.all_headers().items()
        if k
        not in (
            "host",
            "accept-encoding",
            "content-length",
            "origin",
            "referer",
            "connection",
        )
    }
    try:
        res = urlopen(
            Request(r.url, data=r.post_data_buffer, headers=headers, method=r.method),
            timeout=35,
        )
    except HTTPError as e:
        res = e
    with res:
        body = res.read()
        code = res.status
        if "/rpc/record_captured_shift" in r.url:
            event = json.loads(r.post_data_buffer)
            print("RPC", event["event_kind"], code, flush=True)
            if code == 200:
                fault["ids"].append(event["event_id"])
                fault.setdefault("shifts", {})[event["event_kind"]] = json.loads(body)
                if event["event_kind"] == "start":
                    fault["start_time"] = event["captured"]
                (base / "ids.json").write_text(json.dumps(fault["ids"]))
            elif code != 200:
                print("RPC error", body[:240], flush=True)
            if code == 200 and not fault["lost"]:
                fault["lost"] = fault["block"] = True
                return route.abort("internetdisconnected")
        if code >= 400:
            print("HTTP", code, r.url.split(".co/")[1].split("?")[0][:40], flush=True)
        route.fulfill(
            status=code,
            body=body,
            headers={
                **{
                    k: v
                    for k, v in res.headers.items()
                    if k.lower()
                    in (
                        "content-type",
                        "access-control-expose-headers",
                        "content-range",
                    )
                },
                "access-control-allow-origin": origin,
                "access-control-allow-headers": "*",
                "access-control-allow-methods": "*",
            },
        )


def shot(p, name):
    p.evaluate("window.scrollTo(0,0)")
    p.screenshot(path=str(shots / (name + ".png")), full_page=True)


def proof(p, label):
    p.get_by_role("button", name=label).click()
    p.locator("#photo").click()
    expect(p.locator("#photo")).to_have_text("Zrób zdjęcie")
    p.locator("video").evaluate(
        '(v)=>v.videoWidth || new Promise(r=>v.addEventListener("loadeddata",r,{once:true}))'
    )
    p.locator("#photo").click()
    expect(p.locator(".preview")).to_be_visible()
    p.locator("#geo").click()
    expect(p.locator("#geo-status")).to_contain_text("9 m")
    shot(p, "02-camera" if label.startswith("Roz") else "05-stop")
    p.locator("#save-proof").click()
    expect(p.locator(".proof")).to_have_count(0)


def go(admin_credentials=None):
    with sync_playwright() as play:
        opts = dict(
            executable_path=os.environ.get("TAKT_TEST_CHROMIUM") or None,
            args=[
                "--no-sandbox",
                "--use-gl=angle",
                "--use-angle=swiftshader",
                "--use-fake-ui-for-media-stream",
                "--use-fake-device-for-media-stream",
                "--autoplay-policy=no-user-gesture-required",
            ],
        )
        b = play.chromium.launch(**opts)
        ctx = b.new_context(
            viewport={"width": 390, "height": 844},
            is_mobile=True,
            has_touch=True,
            geolocation={"latitude": 52.01234, "longitude": 19.01234, "accuracy": 9},
            permissions=["geolocation"],
        )
        ctx.route(host + "/**", forward)
        p = ctx.new_page()
        p.goto(origin)
        expect(p.locator("#email")).to_be_visible()
        shot(p, "00-login")
        p.locator("#email").fill(login)
        if admin_credentials:
            p.locator("#password").fill(str(uuid4()))
            p.get_by_role("button", name="Zaloguj się").click()
            expect(p.locator(".message")).to_contain_text("Sprawdź e-mail i hasło")
        p.locator("#password").fill(pw)
        p.get_by_role("button", name="Zaloguj się").click()
        expect(p.locator("#shift-action")).to_be_enabled()
        expect(p.locator("#shift-status")).to_have_text("Poza pracą")
        p.evaluate("navigator.serviceWorker.ready")
        p.wait_for_function("navigator.serviceWorker.controller !== null")
        cdp = ctx.new_cdp_session(p)
        assert cdp.send("Page.getInstallabilityErrors")["installabilityErrors"] == []
        assert cdp.send("Page.getAppManifest")["errors"] == []
        for width in [360, 390, 768, 1366]:
            p.set_viewport_size({"width": width, "height": 844})
            assert p.evaluate("document.documentElement.scrollWidth <= innerWidth")
        shot(p, "01-desktop-shift")
        p.set_viewport_size({"width": 390, "height": 844})
        shot(p, "01-ready")
        ctx.set_offline(True)
        fault["block"] = True
        proof(p, "Rozpocznij zmianę")
        expect(p.locator("#queue-status")).to_contain_text(
            "oczekujące potwierdzenia: 1"
        )
        expect(p.locator("#shift-status")).to_have_text("W pracy")
        shot(p, "03-offline")
        p.close()
        p = ctx.new_page()
        p.goto(origin)
        expect(p.locator("#shift-status")).to_have_text("W pracy")
        expect(p.locator("#elapsed")).not_to_have_text("00:00:00")
        shot(p, "04-reopen")
        proof(p, "Zakończ zmianę")
        expect(p.locator("#queue-status")).to_contain_text(
            "oczekujące potwierdzenia: 2"
        )
        shot(p, "06-pending")
        fault["block"] = False
        ctx.set_offline(False)
        expect(p.locator("#queue-status")).to_contain_text(
            "Ponów synchronizację", timeout=90000
        )
        assert fault["lost"]
        fault["block"] = False
        p.locator("#queue-retry").click()
        expect(p.locator("#queue-status")).to_have_text("", timeout=90000)
        expect(p.locator("#recent-proof a")).to_have_count(2)
        expect(p.locator("#shift-status")).to_have_text("Poza pracą")
        shot(p, "07-synced")
        p.reload()
        expect(p.locator("#recent-proof a")).to_have_count(2)
        employee_name = p.locator("#profile-title").inner_text()
        if admin_credentials:
            p.get_by_role("button", name="Historia", exact=True).click()
            expect(p.locator(".history-results article").first).to_be_visible()
            expect(p.get_by_role("button", name="Zespół")).to_have_count(0)
            expect(p.locator("[name=employee]")).to_be_hidden()
        p.locator("#sign-out").click()
        expect(p.locator("#email")).to_be_visible()
        print(
            "PASS offline cold open, queued start/stop, lost RPC response, successful replay, viewport, logout",
            flush=True,
        )
        if admin_credentials:
            from acceptance import verify_admin
            admin_ctx = b.new_context(viewport={"width": 1000, "height": 900})
            admin_ctx.route(host + "/**", forward)
            verify_admin(admin_ctx, origin, admin_credentials, employee_name, fault, base)
            admin_ctx.close()
        b.close()
        print("Zrzuty i identyfikatory kontrolne:", base)


try:
    parser = argparse.ArgumentParser()
    parser.add_argument("--odbior", action="store_true", help="Sprawdź również historię i CSV na koncie testowego administratora.")
    final = parser.parse_args().odbior
    credentials = (os.environ["TAKT_ADMIN_EMAIL"], os.environ["TAKT_ADMIN_PASSWORD"]) if final else None
    go(credentials)
except Exception as e:
    print("TEST FAILED", type(e).__name__, flush=True)
    # Do not dump credentials from browser snapshots.
    print(str(e).split("Aria snapshot:")[0][:1700], flush=True)
    raise SystemExit(1)
