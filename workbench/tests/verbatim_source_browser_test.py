"""#81 / ADR 0042、0051：收件箱候选默认展开原文、只读仅供核对、落卡不带原文（桌面与窄屏），真实浏览器。

只用 live_server 的临时数据目录和非默认端口。设 VERBATIM_TEST_ARTIFACTS 指向目录可保存桌面与窄屏截图。
"""

import json
import os
import re
import sys
from datetime import datetime, timezone
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from live_server import live_server

FEEDBACK = "- [2031-05-07 10:05] 王老师: 第三章的实验部分要补三组对照，下周一前发我，数据表单独成文件"
REPLY = "- [2031-05-07 10:09] 我: 收到，周日晚上发您"
FOLLOW = "- [2031-05-07 10:12] 王老师: 好，另外附上 [文件] 对照表.xlsx"


def check(browser, url, shots, narrow):
    size = {"width": 390, "height": 844} if narrow else {"width": 1440, "height": 960}
    page = browser.new_page(viewport=size, timezone_id="Asia/Shanghai")
    page.clock.set_fixed_time(datetime(2031, 5, 8, 3, 15, tzinfo=timezone.utc))
    errors, http_errors = [], []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("console", lambda message: errors.append(message.text) if message.type == "error" else None)
    page.on("response", lambda response: http_errors.append(f"{response.status} {response.url}")
            if response.status >= 400 else None)
    page.goto(url)
    csrf = page.locator('meta[name="workbench-csrf"]').get_attribute("content")

    def api(path, body=None):
        if body is None:
            response = page.request.get(f"{url}{path}")
        else:
            response = page.request.post(f"{url}{path}", headers={"X-CSRF-Token": csrf}, data=body)
        assert response.ok, response.text()
        return response.json()

    def create(collection, **fields):
        return api(f"api/store/{collection}", {"op": "create", "fields": fields})["item"]

    tag = "窄" if narrow else "宽"
    plain, edited = f"补实验对照{tag}", f"改过的反馈{tag}"
    create("candidates", summary=plain, kind="task", background="老师反馈修改稿",
           goal="补三组对照", source_text="\n".join([FEEDBACK, REPLY, FOLLOW]))
    create("candidates", summary=edited, kind="task", background="老师反馈",
           goal="按反馈修改", source_text="\n".join([FEEDBACK, REPLY]))
    create("candidates", summary=f"没有原文{tag}", kind="task", goal="自己办")

    page.get_by_role("link", name=re.compile("^收件箱")).click()
    queue = page.get_by_role("region", name="待我处理")

    # 展开编辑查看原文：有原文的带只读框，没有的不出现
    card = queue.get_by_role("article", name=plain)
    card.get_by_role("button", name="编辑").click()
    box = card.get_by_role("textbox", name="原文")
    expect(box).to_be_visible()
    expect(box).not_to_be_editable()
    for line in (FEEDBACK, REPLY, FOLLOW):
        expect(box).to_contain_text(line)
    no_src = queue.get_by_role("article", name=f"没有原文{tag}")
    no_src.get_by_role("button", name="编辑").click()
    expect(no_src.get_by_role("textbox", name="原文")).to_have_count(0)
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    if shots:
        page.screenshot(path=shots / f"verbatim-inbox-{'narrow' if narrow else 'desktop'}.png", full_page=True)

    # 确认：日程备注只有概括，不带原文（ADR 0051）
    card.get_by_role("button", name="确认：建为日程").click()
    expect(queue.get_by_role("article", name=plain)).to_have_count(0)
    created = next(item for item in api("api/store/calendar-entries")["items"] if item["title"] == plain)
    assert "老师反馈修改稿" in created["notes"] and "原文：" not in created["notes"], created["notes"]
    for line in (FEEDBACK, REPLY, FOLLOW):
        assert line not in created["notes"], created["notes"]
    edited_card = queue.get_by_role("article", name=edited)
    edited_card.get_by_role("button", name="编辑").click()
    expect(edited_card.get_by_role("textbox", name="原文")).not_to_be_editable()

    # 已处理里原文只读
    queue.get_by_role("tab", name="已处理").click()
    handled = queue.get_by_role("article", name=plain)
    expect(handled).to_contain_text("第三章的实验部分要补三组对照")
    expect(handled.get_by_role("textbox", name="原文")).to_have_count(0)

    assert not errors, errors
    assert not http_errors, http_errors
    page.close()


def main():
    artifacts = os.environ.get("VERBATIM_TEST_ARTIFACTS")
    shots = Path(artifacts) if artifacts else None
    if shots:
        shots.mkdir(parents=True, exist_ok=True)
    with live_server() as (port, data_dir, _), sync_playwright() as playwright:
        sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
        from config import DATA_DIR
        from onboarding import update_settings

        assert DATA_DIR == data_dir
        update_settings(complete=True, time_zone="Asia/Shanghai")
        edge = Path(os.environ.get("ProgramFiles(x86)", "")) / "Microsoft/Edge/Application/msedge.exe"
        use_edge = not Path(playwright.chromium.executable_path).is_file() and edge.is_file()
        browser = playwright.chromium.launch(executable_path=str(edge) if use_edge else None)
        for narrow in (False, True):
            check(browser, f"http://127.0.0.1:{port}/", shots, narrow)
        browser.close()
    print("VERBATIM_SOURCE_BROWSER_OK desktop narrow expanded editable landed")


if __name__ == "__main__":
    main()
