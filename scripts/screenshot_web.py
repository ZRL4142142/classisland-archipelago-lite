import os, json
from playwright.sync_api import sync_playwright

OUT = "/workspace/classisland-archipelago/screenshots"
os.makedirs(OUT, exist_ok=True)
BASE = os.environ.get("BASE_URL", "http://127.0.0.1:50050")

def shot(page, name, full=True):
    page.wait_for_timeout(800)
    page.screenshot(path=os.path.join(OUT, name + ".png"), full_page=full)
    print("shot", name, flush=True)

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path="/usr/local/bin/chromium", args=["--no-sandbox", "--disable-dev-shm-usage"])
    ctx = browser.new_context(viewport={"width": 1440, "height": 960}, locale="zh-CN", device_scale_factor=1)
    page = ctx.new_page()
    errors = []
    page.on("console", lambda m: errors.append(f"console.{m.type}: {m.text[:300]}") if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(f"pageerror: {str(e)[:300]}"))

    page.goto(BASE + "/login", wait_until="networkidle")
    shot(page, "01-login")
    page.get_by_label("用户名").fill("admin")
    page.get_by_label("密码").fill("admin12345")
    page.get_by_role("button", name="登录").click()
    page.wait_for_timeout(3000)
    print("url after login:", page.url, flush=True)
    shot(page, "02-dashboard")

    routes = [
        ("instances", "03-instances"),
        ("groups", "04-groups"),
        ("profiles", "05-profiles"),
        ("distribution", "06-distribution"),
        ("management-files", "07-management-files"),
        ("commands", "08-commands"),
        ("audits", "09-audits"),
        ("uploads", "10-uploads"),
        ("users", "11-users"),
        ("settings", "12-settings"),
    ]
    for route, name in routes:
        page.goto(f"{BASE}/{route}", wait_until="networkidle")
        page.wait_for_timeout(1400)
        shot(page, name)

    print("ERRORS:", json.dumps(errors[:25], ensure_ascii=False), flush=True)
    browser.close()
