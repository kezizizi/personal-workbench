"""卡片页待处理提示与「看结果」（#172）：提问待回答、回写待核验的提示条，点开命令面板的「派单进展」确认后回卡片
展开并高亮新进展；从收件箱「查看结果」进卡片同样展开；正常打开卡片时进展记录默认折叠。真实浏览器，只用临时数据目录。"""

import json
import os
import re
import sys
from datetime import datetime, timezone
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from live_server import live_server

PROGRESS = "风险说明已补齐（助手回写）"


def check(browser, url):
    page = browser.new_page(viewport={"width": 1440, "height": 900}, timezone_id="Asia/Shanghai")
    page.clock.set_fixed_time(datetime(2031, 5, 8, 3, 15, tzinfo=timezone.utc))
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(url)
    csrf = page.locator('meta[name="workbench-csrf"]').get_attribute("content")

    def api(path, body=None):
        response = (page.request.get(f"{url}{path}") if body is None else
                    page.request.post(f"{url}{path}", headers={"X-CSRF-Token": csrf}, data=body))
        assert response.ok, response.text()
        return response.json()

    def create(collection, **fields):
        return api(f"api/store/{collection}", {"op": "create", "fields": fields})["item"]

    category = create("categories", name="研究", color="mist")["id"]
    card = create("cards", name="路线图整理", category=category, status="in_progress")
    cid = card["id"]
    api("api/projects/upsert", {"action": "update", "id": cid, "add_progress": "先前的进展"})
    progress = page.locator("details", has_text="进展记录")

    # 1. 正常打开：没有提示条，进展记录默认折叠
    page.goto(f"{url}#/card/{cid}")
    expect(page.get_by_role("textbox", name="行动卡标题")).to_have_value("路线图整理")
    expect(page.get_by_role("group", name="待你处理")).to_have_count(0)
    assert progress.get_attribute("open") is None

    # 2. 助手回写登记一条待核验 → 提示条「1 条回写待核验」（页面每 5 秒重读，这里直接等）
    api("api/projects/upsert", {"action": "update", "actor": "agent", "id": cid, "agent": "Codex",
                                "dispatch_id": "run-ux", "session_id": "sess-ux", "add_progress": PROGRESS})
    chip = page.get_by_role("group", name="待你处理")
    expect(chip.get_by_role("button", name="1 条回写待核验")).to_be_visible(timeout=15000)
    expect(chip.get_by_role("button", name="助手提问待回答")).to_have_count(0)
    # 没有内置运行（Orca、MCP 回写）时，点提示条也要能在「派单进展」里看到并确认
    chip.get_by_role("button", name="1 条回写待核验").click()
    expect(page.get_by_role("dialog").get_by_role("region", name="派单进展").get_by_role("button", name="确认", exact=True)).to_be_visible()
    page.keyboard.press("Escape")
    expect(page.get_by_role("dialog")).to_have_count(0)

    # 3. 最近一次运行有没回答的提问（运行已「完成」但 open_question 还在）→ 第二个提示
    run = {"id": "run-ux", "agent": "Codex", "card_id": cid, "step_ids": [], "workspace_dir": "", "plan_mode": False,
           "state": "done", "native_session_id": "", "turn_index": 1, "pending_count": 0, "awaiting_answer": False,
           "error": "", "model": "", "effort": "", "prompt": "", "created_at": "2031-05-08T11:00:00",
           "updated_at": "2031-05-08T11:10:00", "finished_at": "2031-05-08T11:10:00", "open_question": "放哪个目录？"}
    page.route(re.compile(r".*/api/runs$"), lambda route: route.fulfill(
        status=200, content_type="application/json", body=json.dumps({"runs": [run]})))
    page.reload()
    expect(chip.get_by_role("button", name="助手提问待回答")).to_be_visible(timeout=15000)
    expect(chip.get_by_role("button", name="1 条回写待核验")).to_be_visible(timeout=15000)

    # 4. 点提示条 → 命令面板的「派单进展」，在那里回答和确认；确认后回卡片，进展记录展开并高亮新进展
    chip.get_by_role("button", name="1 条回写待核验").click()
    board = page.get_by_role("dialog").get_by_role("region", name="派单进展")
    expect(board).to_be_visible()
    expect(board.get_by_text("放哪个目录？")).to_be_visible()
    board.get_by_role("button", name="确认", exact=True).click()
    expect(page.get_by_role("dialog")).to_have_count(0)
    expect(progress).to_have_attribute("open", "")
    fresh = progress.locator(".next-card-new-progress")
    expect(fresh).to_have_count(1)
    expect(fresh).to_contain_text(PROGRESS)
    # 意图只生效一次：地址里的参数被去掉，刷新后不再展开；之后在本页追加进展也不再自动展开
    assert "highlight" not in page.url, page.url
    page.reload()
    expect(page.get_by_role("textbox", name="行动卡标题")).to_have_value("路线图整理")
    assert page.locator("details", has_text="进展记录").get_attribute("open") is None
    page.get_by_placeholder("记录进展，回车直接追加…").fill("之后追加的一条")
    page.get_by_role("button", name="记录", exact=True).click()
    expect(page.locator("details", has_text="进展记录")).to_contain_text("（2 条）")
    assert page.locator("details", has_text="进展记录").get_attribute("open") is None
    expect(chip.get_by_role("button", name=re.compile("回写待核验"))).to_have_count(0, timeout=15000)

    # 5. 收件箱候选点「查看结果」→ 进卡片并展开进展记录；之后正常打开仍然折叠
    candidate = create("candidates", summary="导师口头意见", mode="append", goal="结论部分需要补实验")
    api("api/inbox/candidates", {"action": "confirm", "items": [
        {"id": candidate["id"], "expected_revision": candidate["revision"],
         "landing": {"action": "append", "card_id": cid}}]})
    page.goto(f"{url}#/inbox")
    page.get_by_role("region", name="待我处理").get_by_role("tab", name="已处理").click()
    page.get_by_role("button", name="查看结果").first.click()
    expect(page).to_have_url(re.compile(rf"#/card/{cid}$"))
    expect(page.locator("details", has_text="进展记录")).to_have_attribute("open", "")
    page.goto(f"{url}#/card/{cid}")
    page.reload()
    expect(page.get_by_role("textbox", name="行动卡标题")).to_have_value("路线图整理")
    assert page.locator("details", has_text="进展记录").get_attribute("open") is None

    assert not errors, errors
    page.close()
    print("CARD_ATTENTION_OK chips palette-confirm highlight inbox-view-result default-collapsed")


def main():
    with live_server() as (port, data_dir, _), sync_playwright() as playwright:
        sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
        from config import DATA_DIR
        from onboarding import update_settings

        assert DATA_DIR == data_dir
        update_settings(complete=True, time_zone="Asia/Shanghai")
        edge = Path(os.environ.get("ProgramFiles(x86)", "")) / "Microsoft/Edge/Application/msedge.exe"
        use_edge = not Path(playwright.chromium.executable_path).is_file() and edge.is_file()
        browser = playwright.chromium.launch(executable_path=str(edge) if use_edge else None)
        check(browser, f"http://127.0.0.1:{port}/")
        browser.close()


if __name__ == "__main__":
    main()
