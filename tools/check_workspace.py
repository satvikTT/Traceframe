"""Browser acceptance checks. Set CHROMIUM to a local Chromium executable or install Playwright Chromium."""

import hashlib, json, os, tempfile, sys
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parent
if root.name == "tools":
    root = root.parent
elif (root / "Traceframe").is_dir():
    root = root / "Traceframe"
doc = Path(sys.argv[1]) if len(sys.argv) > 1 else root / "docs/index.html"
with tempfile.TemporaryDirectory() as work, sync_playwright() as pw:
    b = pw.chromium.launch(
        executable_path=os.getenv("CHROMIUM") or None,
        headless=True,
        args=["--no-sandbox"],
    )
    p = b.new_page(viewport={"width": 1440, "height": 900}, accept_downloads=True)
    p.set_default_timeout(8000)
    err = []
    p.on("pageerror", lambda e: err.append(str(e)))
    p.on("console", lambda m: print(m.type, m.text[:160], flush=True))
    p.on(
        "request",
        lambda r: err.append(r.url[:80]) if r.url.startswith("http") else None,
    )
    p.goto(doc.resolve().as_uri())
    p.wait_for_selector(".kpi")
    L = p.locator

    def action(k):
        L('[data-do="' + k + '"]:visible').first.click()

    def goto(k):
        L('nav [data-nav="' + k + '"]').click()

    def file(k):
        return str(root / "samples" / k)

    def read(s):
        return L(s).first.inner_text()

    def load(field, files):
        L("#" + field).set_input_files(files)
        L("#progress").wait_for(state="hidden")

    def download(what):
        with p.expect_download() as task:
            action(what)
        target = Path(work) / task.value.suggested_filename
        task.value.save_as(target)
        return json.loads(target.read_text())

    assert L(".number").first.inner_text().strip() == "16"
    assert "93.6" in read(".readout")
    assert "2,046" in read(".stats")
    assert L(".stick").count() == 16
    assert L(".hot").count() == 2
    L('[data-focus="2"].stick').click()
    assert "77.7" in read(".readout")
    L("#chart").select_option("size")
    assert "KiB" in read(".chartkey")
    L('tr[data-focus="1"] button').first.click()
    assert "93.6" in read(".readout")
    action("next")
    assert "EV-006" in read(".reg")
    action("prev")
    L('button[data-view="1"]').click()
    assert "996" in read("#mapLead")
    L("#grid").focus()
    p.keyboard.press("ArrowRight")
    assert "Row" in read("#mapLead")
    action("flip")
    assert "AC density" in read("#mapTitle")
    L('[data-variant="Cover"]').click()
    assert "0 coefficient changes" in read("#mapLead")
    L('[data-variant="JUNIWARD"]').click()
    L("#limit").select_option("5")
    assert "Below threshold" in read("#verdict")
    L("#limit").select_option("10")
    assert "Review suggested" in read("#verdict")
    action("note")
    L("textarea").fill('No determination <tag> & "quote"')
    L("button[type=submit]").click()
    action("done")
    d = download("single")
    assert (
        d["comparison"]["changed"] == 996
        and d["reviewed"]
        and len(d["changed_coefficients_per_block"]) == 256
    )
    assert (
        d["sha256"]
        == hashlib.sha256(Path(file("astronaut-JUNIWARD.jpg")).read_bytes()).hexdigest()
    )
    goto("queue")
    assert L("tbody tr:visible").count() == 1
    p.keyboard.press("Control+k")
    L("#q").fill("rocket")
    assert L(".reg tbody tr").count() == 4
    L("#sort").select_option("rank")
    L("#filter").select_option("flag")
    assert "No matching" in read("#rows")
    goto("activity")
    assert "Review completed" in read(".timeline")
    goto("reports")
    assert "<tag>" in read(".report")
    case = download("json")
    assert len(case["evidence"]) == 16
    p.evaluate("window.print=()=>{window.didPrint=true}")
    action("print")
    assert p.evaluate("window.didPrint")
    p.emulate_media(media="print")
    assert L("#print").is_visible()
    p.pdf(path=str(Path(work) / "report.pdf"), format="A4")
    p.emulate_media(media="screen")
    goto("results")
    assert "533" in read("#effects")
    L("#budgets button").last.click()
    assert "2,175" in read("#effects")
    goto("research")
    assert "MIRFLICKR" in read("#protocol")
    print(
        "PASS · dashboard, inspection, case notes, review, PDF/JSON, model views",
        flush=True,
    )
    goto("home")
    load("file", [file("rocket-UERD.jpg"), file("rocket-Cover.jpg")])
    assert "2" == L(".number").first.inner_text().strip()
    assert p.evaluate("cas.limit===5&&!cas.demo")
    L('button[data-view="1"]').click()
    load("ref", file("rocket-Cover.jpg"))
    assert "coefficient changes" in read("#mapLead")
    action("note")
    L("textarea").fill("Compare to source.")
    L("[type=submit]").click()
    action("done")
    action("cases")
    arc = download("archive")
    assert len(arc["evidence"]) == 2
    data = Path(work) / "case.json"
    data.write_text(json.dumps(arc))
    load("restore", str(data))
    assert p.evaluate(
        "files().length===2&&active().done&&active().note==='Compare to source.'"
    )
    arc["evidence"][0]["sha256"] = "00"
    data.write_text(json.dumps(arc))
    load("restore", str(data))
    assert "Hash mismatch" in read("#message")
    load("file", str(root / "README.md"))
    assert "Expected a JPEG" in read("#message")
    from PIL import Image

    img = Path(work) / "out.jpg"
    Image.new("RGB", (320, 230), (241, 150, 39)).save(img)
    load("file", str(img))
    assert "Outside model scope" in read("#verdict")
    load("ref", file("rocket-Cover.jpg"))
    assert "identical dimensions" in read("#message")
    goto("home")
    assert L(".stick.unscored").count() == 1
    goto("queue")
    assert "Unscored" in read(".reg")
    action("cases")
    action("new")
    L("input[name=title]").fill("File intake test")
    L("#modal [type=submit]").click()
    assert "No evidence" in read(".empty")
    action("settings")
    L("input[name=analyst]").fill("Analyst One")
    L("select[name=budget]").select_option("1")
    L("[type=submit]").click()
    assert p.evaluate("analyst==='Analyst One'&&cas.limit===1")
    action("settings")
    action("font")
    load("font", str(root / "web/vendor/display.ttf"))
    p.wait_for_function(
        "document.documentElement.style.getPropertyValue('--display').includes('UserDisplay')"
    )
    action("cases")
    action("switch0")
    print(
        "PASS · imports, comparisons, archive integrity, unsupported inputs, settings and font",
        flush=True,
    )
    for width in [1440, 1100, 1024, 850, 768, 640, 390, 360, 320]:
        p.set_viewport_size({"width": width, "height": 844})
        for view in [
            "home",
            "evidence",
            "queue",
            "inspect",
            "activity",
            "reports",
            "results",
            "research",
        ]:
            p.evaluate('go("' + view + '")')
            sw = p.evaluate("document.documentElement.scrollWidth")
            if sw > width:
                err.append((width, view, sw))
    p.set_viewport_size({"width": 390, "height": 844})
    action("side")
    goto("home")
    assert L(".charts").is_visible()
    assert not err, err
    print(
        "PASS · no network requests or page errors, responsive checks at nine widths",
        flush=True,
    )
    b.close()
