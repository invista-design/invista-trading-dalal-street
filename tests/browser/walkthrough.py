"""Browser walkthrough of the running site: organiser, broker, team and market board.
Usage: python3 walkthrough.py <base_url> <seed_output.txt> <screenshot_dir>"""
import re, sys, os, json
from playwright.sync_api import sync_playwright, expect

BASE, SEED, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
os.makedirs(OUT, exist_ok=True)
seed = open(SEED).read()
codes = dict(re.findall(r"(Team \d\d)\s+Portfolio \d\d\s+password (\w\d\d)", seed))
errors = []

def shot(page, name):
    page.screenshot(path=os.path.join(OUT, name + ".png"), full_page=True)

with sync_playwright() as p:
    b = p.chromium.launch()
    org = b.new_context(viewport={"width": 1440, "height": 1000})
    o = org.new_page()
    o.on("console", lambda m: m.type == "error" and errors.append(("organiser", m.text)))
    o.goto(BASE + "/")
    shot(o, "01_landing")
    o.goto(BASE + "/staff")
    o.fill("#u", "organiser"); o.fill("#p", "organiser-test-1"); o.click("button[type=submit]")
    o.wait_for_url("**/admin")
    expect(o.get_by_text("Before the competition")).to_be_visible()
    # rename Team 01 after the draw
    o.get_by_role("button", name="Teams and portfolios", exact=True).click()
    name_inputs = o.locator("input[aria-label='Team name']")
    name_inputs.nth(0).fill("Bull Run Capital")
    o.get_by_role("button", name="Save").first.click()
    expect(o.get_by_text("Bull Run Capital saved")).to_be_visible()
    shot(o, "02_admin_teams")
    o.get_by_role("button", name="News", exact=True).click()
    expect(o.get_by_text("Confidential news key: Phase 1")).to_be_visible()
    shot(o, "03_admin_news")
    o.get_by_role("button", name="Prices and rules", exact=True).click()
    shot(o, "04_admin_rules")
    o.get_by_role("button", name="Control centre", exact=True).click()
    o.get_by_role("button", name="Start the competition").click()
    o.get_by_role("dialog").get_by_role("button", name="Start the competition").click()
    expect(o.get_by_text("Competition started")).to_be_visible()
    o.get_by_role("button", name="Release news").first.click()
    o.get_by_role("dialog").get_by_role("button", name="Release news").click()
    expect(o.get_by_text("news released to all teams")).to_be_visible()
    o.get_by_role("button", name="Start trading").first.click()
    o.get_by_role("dialog").get_by_role("button", name="Start trading").click()
    expect(o.get_by_text("trading is open")).to_be_visible()

    # team signs in, on a phone
    tctx = b.new_context(viewport={"width": 390, "height": 844}, is_mobile=True)
    t = tctx.new_page()
    t.on("console", lambda m: m.type == "error" and errors.append(("team", m.text)))
    t.goto(BASE + "/login")
    t.fill("#n", "bull run capital"); t.fill("#c", codes["Team 01"].lower()); t.click("button[type=submit]")
    t.wait_for_url("**/team")
    expect(t.get_by_text("My holdings")).to_be_visible()
    shot(t, "05_team_mobile_portfolio")

    # broker A registers a slip
    bctx = b.new_context(viewport={"width": 1440, "height": 1000})
    k = bctx.new_page()
    k.on("console", lambda m: m.type == "error" and errors.append(("broker", m.text)))
    k.goto(BASE + "/staff")
    k.fill("#u", "desk-a"); k.fill("#p", "broker-test-1"); k.click("button[type=submit]")
    k.wait_for_url("**/broker")
    k.select_option("#buyer", label="Team 02")
    k.select_option("#seller", label="Bull Run Capital")
    k.get_by_label("Dilliance Industries").check()
    k.fill("#lots", "10"); k.fill("#price", "1400")
    expect(k.get_by_text("₹14,000.00")).to_be_visible()
    k.get_by_role("button", name="Check slip").click()
    expect(k.get_by_text("Check against the slip")).to_be_visible()
    shot(k, "06_broker_review")
    k.get_by_role("button", name="Register trade").click()
    expect(k.get_by_text("A1-001", exact=True)).to_be_visible()
    shot(k, "07_broker_ticket")
    # a rejected slip: price outside the circuit
    k.get_by_role("button", name="Next slip").click()
    k.select_option("#buyer", label="Team 02"); k.select_option("#seller", label="Bull Run Capital")
    k.get_by_label("InfoBhai Systems").check(); k.fill("#lots", "5"); k.fill("#price", "1500")
    k.get_by_role("button", name="Check slip").click()
    expect(k.get_by_text("Price outside the circuit")).to_be_visible()
    shot(k, "08_broker_rejected")

    # the team sees the trade appear without refreshing
    expect(t.get_by_text("Trade executed: you sold 10 lots of Dilliance Industries to Team 02")).to_be_visible(timeout=8000)
    expect(t.locator("text=110").first).to_be_visible()
    shot(t, "09_team_mobile_toast")
    t.get_by_role("button", name="News").click()
    expect(t.get_by_text("Unlimited support from the central bank")).to_be_visible()
    shot(t, "10_team_mobile_news")

    # desktop team view
    t2ctx = b.new_context(viewport={"width": 1440, "height": 1000})
    t2 = t2ctx.new_page()
    t2.goto(BASE + "/login")
    t2.fill("#n", "Team 02"); t2.fill("#c", codes["Team 02"]); t2.click("button[type=submit]")
    t2.wait_for_url("**/team")
    t2.get_by_role("button", name="Trades").click()
    expect(t2.get_by_text("Bull Run Capital").first).to_be_visible()
    shot(t2, "11_team_desktop_trades")

    # move to Phase 2 and fire the black swan through the organiser actions
    def act(action, **kw):
        r = o.evaluate("""async ([a, kw]) => { const r = await fetch('/api/admin/action', {method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({action:a, ...kw})}); return [r.status, await r.json()]; }""", [action, kw])
        if r[0] != 200: raise SystemExit(f"{action} failed: {r}")
        return r[1]
    for a in ("closeTrading", "computePrices"):
        act(a)
    o.reload()
    expect(o.get_by_text("ready to publish")).to_be_visible()
    shot(o, "12_admin_prices_computed")
    for a in ("publishPrices", "releaseNews", "startTrading", "armBlackSwan"):
        act(a)
    o.reload()
    expect(o.get_by_text("Step 2: fire the black swan")).to_be_visible()
    shot(o, "13_admin_swan_armed")

    board = b.new_context(viewport={"width": 1920, "height": 1080}).new_page()
    board.on("console", lambda m: m.type == "error" and errors.append(("board", m.text)))
    board.goto(BASE + "/board")
    expect(board.get_by_text("Stocks")).to_be_visible()
    act("fireBlackSwan")
    expect(board.get_by_text("Market crash")).to_be_visible(timeout=8000)
    board.wait_for_timeout(800)
    shot(board, "14_board_black_swan")
    expect(t.get_by_text("Market crash")).to_be_visible(timeout=8000)
    shot(t, "15_team_mobile_black_swan")
    act("resumeTrading")
    board.reload(); board.wait_for_timeout(500)
    board.keyboard.press("Escape")
    board.mouse.click(10, 10)
    board.wait_for_timeout(500)
    shot(board, "16_board_trading")
    o.reload(); o.wait_for_timeout(800)
    shot(o, "17_admin_control_after_swan")
    print(json.dumps({"console_errors": errors}, indent=1))
    b.close()
