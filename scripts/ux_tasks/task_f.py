from harness import *
CARD = "整理季度产品路线图"
def task_f(t):
    t.goto("")
    t.decide("从持续推进里认出要推进的卡")
    t.pg.get_by_role("article").filter(has_text=CARD).get_by_role("button", name="打开").click(); t.n["click"] += 1; t.steps.append(("点", "打开卡"))
    t.pg.wait_for_timeout(800)
    t.fill("textbox", "快速记录进展", "路线图对比表初稿已完成")
    t.press("Enter")
    t.wait_for(lambda: t.pg.get_by_text("路线图对比表初稿已完成").count() > 0, "进展出现在页面上")
    t.click_text("编写路线图对比表与风险说明")
    t.decide("步骤状态改成什么")
    t.select("combobox", "步骤状态", "已完成")
    t.shot("after-step")
    save = t.loc("button", "保存修改")
    t.steps.append(("观察", "保存修改按钮可用=" + str(save.is_enabled()), t.pg.get_by_text("未保存").first.inner_text() if t.pg.get_by_text("未保存").count() else ""))
    if save.is_enabled():
        t.click("button", "保存修改", note="改步骤状态后要另外点保存")
        t.wait_for(lambda: not t.loc("button", "保存修改").is_enabled(), "保存完成")
    t.click("button", "标记完成", exact=True)
    t.pg.wait_for_timeout(600)
    dialogs = t.pg.get_by_role("dialog").count() + t.pg.get_by_role("alertdialog").count()
    t.steps.append(("观察", f"标记完成后弹窗数={dialogs}"))
    if dialogs:
        t.shot("complete-dialog")
        open(str(OUT) + "/F-dialog.txt", "w", encoding="utf-8").write((t.pg.get_by_role("alertdialog").first if t.pg.get_by_role("alertdialog").count() else t.pg.get_by_role("dialog").first).aria_snapshot())
        return {"paused": "complete dialog"}
    t.shot("after-complete")
    t.click("link", "返回看板")
    t.wait_for(lambda: t.pg.get_by_role("region", name="持续推进").get_by_text(CARD).count() == 0, "卡片离开持续推进")
    t.shot("end")
    row = db_rows("select status from cards where body like ?", (f'%{CARD}%',))
    return {"end_db": row}
if __name__ == "__main__":
    reset(); print(json.dumps(run(task_f, "F"), ensure_ascii=False, indent=1)[:3000])
