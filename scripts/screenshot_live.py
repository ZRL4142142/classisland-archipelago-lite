import os, json
from playwright.sync_api import sync_playwright

OUT = "/workspace/classisland-archipelago/screenshots"
BASE = "http://127.0.0.1:50050"

def shot(page, name, full=True):
    page.wait_for_timeout(800)
    page.screenshot(path=os.path.join(OUT, name + ".png"), full_page=full)
    print("shot", name, flush=True)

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
    page.wait_for_timeout(3000)
    shot(page, "20-dashboard-online")

    # 实例详情抽屉（在线会话 + 生效对象）
    page.goto(BASE + "/instances", wait_until="networkidle")
    page.wait_for_timeout(1200)
    page.locator("tr", has_text="1-101 教室屏").first.click()
    page.wait_for_timeout(1800)
    shot(page, "21-instance-detail-online")
    page.keyboard.press("Escape")
    page.wait_for_timeout(500)

    for route, name in [("commands", "22-commands"), ("audits", "23-audits"), ("uploads", "24-uploads")]:
        page.goto(f"{BASE}/{route}", wait_until="networkidle")
        page.wait_for_timeout(1400)
        shot(page, name)

    # 上传详情
    page.goto(BASE + "/uploads", wait_until="networkidle")
    page.wait_for_timeout(1200)
    page.locator("tbody tr").first.click()
    page.wait_for_timeout(1600)
    shot(page, "25-upload-detail", full=False)

    print("ERRORS:", json.dumps(errors[:15], ensure_ascii=False), flush=True)
    browser.close()
