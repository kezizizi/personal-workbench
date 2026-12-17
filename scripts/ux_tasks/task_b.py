from harness import *
import re, sys
CARD = "整理季度产品路线图"
SCEN = sys.argv[1] if len(sys.argv) > 1 else "basic"
def open_card(t):
    t.goto("")
    t.pg.get_by_role("article").filter(has_text=CARD).get_by_role("button", name="打开").click(); t.n["click"] += 1; t.steps.append(("点", "打开卡")); t.pg.wait_for_timeout(800)
def task_b(t):
    open_card(t)
    t.click("tab", "派单")
    t.decide("派给哪个助手（默认已选 1 位）")
    # 改后：缺执行目录时，派单面板在生成之前就地显示输入框（改前没有，要等发送被拦下后去右栏找）
    in_panel = t.pg.get_by_role("tabpanel").get_by_role("textbox", name="执行目录").count() > 0
    if in_panel:
        t.recall("执行目录的路径")
        t.fill("textbox", "执行目录", WS_DIR)
    t.fill("textbox", "补充交付要求", f"[[{SCEN}]] 补一份风险说明")
    t.click("button", "生成指令")
    t.wait_for(lambda: t.loc("textbox", "派单提示词").count() and t.loc("textbox", "派单提示词").input_value(), "指令生成")
    send = t.loc("button", "发给助手")
    if not send.is_enabled():
        hint = t.pg.get_by_text(re.compile("先在右侧填写执行目录")).first.inner_text() if t.pg.get_by_text(re.compile("执行目录")).count() else ""
        t.note_stuck("生成指令后可以直接发", "「发给助手」禁用，提示：" + hint, "回到右栏找执行目录，填完再回来")
        t.recall("执行目录的路径")
        t.fill("textbox", "执行目录", WS_DIR)
        t.pg.wait_for_timeout(600)
        if t.pg.get_by_text("派单条件已变更").count():
            t.note_stuck("填完执行目录就能发", "刚生成的指令被作废：「派单条件已变更，点击「生成指令」更新提示词」，发送按钮消失", "再生成一次；若手改过提示词会被覆盖")
            t.click("button", "生成指令")
            t.wait_for(lambda: t.loc("button", "发给助手").count() and t.loc("button", "发给助手").is_enabled(), "重新生成后可发送")
    t.shot("before-send")
    t.click("button", "发给助手")
    t.wait_for(lambda: "/dispatch/" in t.pg.url, "跳到派单工作台", 20)
    t.pg.wait_for_timeout(1500)
    t.wait_for(lambda: not t.pg.get_by_role("button", name=re.compile("^中断$")).count(), "运行结束", 60)
    t.pg.wait_for_timeout(1500)
    t.shot("run-end")
    open(str(OUT) + f"/B-{SCEN}-timeline.txt", "w", encoding="utf-8").write(t.pg.url + "\n" + t.pg.locator("main").aria_snapshot())
    return {"runs": db_rows("select state, card_id from runs order by updated_at desc limit 3"),
            "verif": db_rows("select state, card_id, substr(body,1,120) from verifications")}
if __name__ == "__main__":
    reset(); print(json.dumps(run(task_b, "B-" + SCEN), ensure_ascii=False, indent=1)[:5000])
