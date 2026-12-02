"""Administrative half of the two-role acceptance test. Run test_offline.py --odbior."""

import csv
import re
from datetime import datetime
from pathlib import Path
from urllib.parse import parse_qs, urlparse
from zoneinfo import ZoneInfo

from playwright.sync_api import expect


def verify_admin(context, origin, credentials, employee_name, run, output):
    shift_id = run["shifts"]["start"]
    assert run["shifts"]["stop"] == shift_id and len(set(run["ids"])) == 2
    warsaw = ZoneInfo("Europe/Warsaw")
    month = datetime.fromisoformat(run["start_time"].replace("Z", "+00:00")).astimezone(warsaw).strftime("%Y-%m")
    page = context.new_page()
    page.goto(origin)
    expect(page.locator("#wall-time")).to_have_text(re.compile(r"\d{2}:\d{2}:\d{2}"))
    page.screenshot(path=output / "shots/00-desktop-login.png")
    page.locator("#email").fill(credentials[0])
    page.locator("#password").fill(credentials[1])
    page.get_by_role("button", name="Zaloguj się").click()
    expect(page.locator("#account-role")).to_have_text("Administrator")
    select = page.locator("[name=employee]")
    expect(select).to_be_enabled()
    page.locator("[name=month]").fill(month)
    with page.expect_response(lambda r: r.url.endswith("/rpc/shift_history")
                              and r.request.post_data_json.get("employee_filter") is not None) as response:
        select.select_option(label=employee_name)
    rows = response.value.json()
    row = next(item for item in rows if item["id"] == shift_id)
    assert row["employee_id"] == select.input_value() and row["ended_at"]
    proofs = row["proofs"]
    assert {p["kind"] for p in proofs} == {"start", "stop"} and len(proofs) == 2
    assert {Path(p["photo_path"]).stem for p in proofs} == set(run["ids"])
    for proof in proofs:
        assert (proof["latitude"], proof["longitude"], proof["accuracy_m"]) == (52.01234, 19.01234, 9)
    card = page.locator(".history-results article").nth(next(i for i, item in enumerate(rows) if item["id"] == shift_id))
    expect(card.locator("h3")).to_have_text(employee_name)
    for link in card.get_by_role("link", name="Google Maps").all():
        parsed = urlparse(link.get_attribute("href"))
        assert parsed.hostname == "www.google.com" and parse_qs(parsed.query)["query"] == ["52.01234,19.01234"]
    page.screenshot(path=output / "shots/08-history.png")
    for number, button in enumerate(card.get_by_role("button", name="Zdjęcie").all()):
        with page.expect_response(lambda r: "/storage/v1/object/" in r.url) as received:
            button.click()
        photo = received.value
        assert photo.ok and photo.body().startswith(b"\xff\xd8") and photo.body().endswith(b"\xff\xd9")
        page.locator("dialog img").evaluate("(img) => img.decode()")
        if number == 0:
            page.screenshot(path=output / "shots/09-photo.png")
        page.get_by_role("button", name="Zamknij").click()
    with page.expect_download() as downloading:
        page.get_by_role("button", name="Pobierz CSV").click()
    downloaded = downloading.value
    assert downloaded.suggested_filename == f"Takt-zmiany-{month}.csv"
    exported = output / downloaded.suggested_filename
    downloaded.save_as(exported)
    assert exported.read_bytes().startswith(b"\xef\xbb\xbf")
    with exported.open(encoding="utf-8-sig", newline="") as stream:
        header, *records = csv.reader(stream, delimiter=";")
    assert len(header) == 9 and all(len(rec) == 9 and rec[0] == employee_name for rec in records)
    times = card.locator("p").inner_text().split(" – ")
    duration = card.locator("strong").inner_text().split(" · ")[1]
    matches = [rec for rec in records if rec[1:5] == [*times, duration, "Zakończona"]]
    assert len(matches) == 1 and matches[0][6] == matches[0][8] == "9"
    for field in (5, 7):
        assert parse_qs(urlparse(matches[0][field]).query)["query"] == ["52.01234,19.01234"]
    expect(page.locator(".view-status")).to_contain_text(f"Liczba zmian: {len(records)}.")
    page.screenshot(path=output / "shots/10-csv.png")
    for width in (360, 768, 1366):
        page.set_viewport_size({"width":width, "height":880})
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.get_by_role("button", name="Zespół").click()
    expect(page.locator(".people article").first).to_be_visible()
    page.screenshot(path=output / "shots/11-team.png")
    page.set_viewport_size({"width":390, "height":844})
    page.get_by_role("button", name="Dodaj pracownika").click()
    expect(page.get_by_role("dialog")).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.get_by_role("button", name="Anuluj").click()
    page.locator("#sign-out").click()
    expect(page.locator("#email")).to_be_visible()
    print("PASS admin login, employee/month filter, both private JPEGs, GPS, matching completed CSV row, logout", flush=True)
