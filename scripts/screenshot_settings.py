import os
from playwright.sync_api import sync_playwright

OUT = "/workspace/classisland-archipelago/screenshots"
BASE = "http://127.0.0.1:50050"
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path="/usr/local/bin/chromium", args=["--no-sandbox", "--disable-dev-shm-usage"])
    ctx = browser.new_context(viewport={"width": 1440, "height": 1000}, locale="zh-CN")
    page = ctx.new_page()
    errors = []
    page.on("console", lambda m: errors.append(m.text[:200]) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(str(e)[:200]))
    page.goto(BASE + "/login", wait_until="networkidle")
    page.get_by_label("用户名").fill("admin")
    page.get_by_label("密码").fill("admin12345")
    page.get_by_role("button", name="登录").click()
    page.wait_for_timeout(2500)
    page.goto(BASE + "/settings", wait_until="networkidle")
    page.wait_for_timeout(1800)
    page.screenshot(path=os.path.join(OUT, "12-settings.png"), full_page=True)
    print("settings screenshot done, errors:", errors[:5])
    browser.close()
