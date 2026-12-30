import json, urllib.request
from playwright.sync_api import sync_playwright

BASE = "http://127.0.0.1:50050"
API = BASE + "/api/v1"
OUT = "/workspace/classisland-archipelago/screenshots"

def api(path, token=None, method="GET", body=None):
    req = urllib.request.Request(API + path, method=method)
    if token: req.add_header("Authorization", "Bearer " + token)
    if body is not None:
        req.add_header("Content-Type", "application/json")
        req.data = json.dumps(body).encode()
    with urllib.request.urlopen(req) as resp:
        return json.loads(resp.read().decode())

token = api("/auth/login", method="POST", body={"username": "admin", "password": "admin12345"})["accessToken"]
instances = api("/instances?page=1&pageSize=50", token)["items"]
target = next(i for i in instances if i["clientId"] == "1-101")
cuid = target["cuid"]
print("target instance:", target["name"], target["id"], cuid[:8])

def client_state():
    manifest = api(f"/client/{cuid}/manifest")
    policy = api(f"/client/{cuid}/policy")
    return manifest["PolicySource"], policy

before_manifest, before_policy = client_state()
print("before: version", before_manifest["Version"], "DisableEasterEggs =", before_policy["DisableEasterEggs"])

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path="/usr/local/bin/chromium", args=["--no-sandbox"])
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

    page.goto(BASE + "/management-files", wait_until="networkidle")
    page.wait_for_timeout(1500)
    page.locator("button", has_text=target["name"]).first.click()
    page.wait_for_timeout(1500)

    policy_card = page.locator("div.rounded-xl").filter(has_text="policy").filter(has=page.get_by_role("button", name="编辑")).first
    print("policy card before:", " | ".join(policy_card.inner_text().split("\n")[:8]))
    policy_card.get_by_role("button", name="编辑").click()
    page.wait_for_timeout(800)
    page.screenshot(path=OUT + "/13-edit-policy-dialog.png")

    dialog = page.get_by_role("dialog")
    label = dialog.locator("label", has_text="禁用彩蛋")
    switch_btn = label.locator('button[role="switch"]')
    print("switch before aria-checked:", switch_btn.get_attribute("aria-checked"))
    switch_btn.click()
    print("switch after  aria-checked:", switch_btn.get_attribute("aria-checked"))
    page.screenshot(path=OUT + "/14-edit-policy-toggled.png")

    dialog.get_by_role("button", name="保存为实例覆盖").click()
    page.wait_for_timeout(2500)
    page.screenshot(path=OUT + "/15-policy-saved.png")

    policy_card = page.locator("div.rounded-xl").filter(has_text="policy").filter(has=page.get_by_role("button", name="编辑")).first
    card_text = " | ".join(policy_card.inner_text().split("\n")[:10])
    print("policy card after:", card_text)

    # 还原为平台生成
    policy_card.get_by_role("button", name="还原为平台生成").click()
    page.wait_for_timeout(600)
    page.get_by_role("dialog").get_by_role("button", name="确认还原").click()
    page.wait_for_timeout(2500)
    page.screenshot(path=OUT + "/16-policy-reset.png")
    policy_card = page.locator("div.rounded-xl").filter(has_text="policy").filter(has=page.get_by_role("button", name="编辑")).first
    print("policy card after reset:", " | ".join(policy_card.inner_text().split("\n")[:10]))

    print("UI ERRORS:", errors[:10])
    browser.close()

after_manifest, after_policy = client_state()
print("after: manifest version", after_manifest["Version"], "policy DisableEasterEggs =", after_policy["DisableEasterEggs"])
