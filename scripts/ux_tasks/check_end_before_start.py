"""G：结束时间早于开始时间时，保存前是否拦下。"""
from harness import *
def q(t):
    t.goto("calendar"); t.click("button","新建日程"); t.fill("textbox","名称","倒序测试")
    tm=t.loc("combobox","开始时间"); tm.click(); tm.fill("10:00"); t.press("Enter"); t.click("button","+1 小时")
    tm=t.loc("combobox","开始时间"); tm.click(); tm.fill("12:00"); t.press("Enter")
    t.click("button","保存",exact=True); t.pg.wait_for_timeout(1500)
    msgs=[m.strip()[:120] for m in t.pg.locator("[role=status],[role=alert]").all_inner_texts() if m.strip()]
    t.steps.append(("观察", f"弹窗仍开={t.pg.get_by_role('dialog').count()} 提示={msgs} 库={db_rows('select json_extract(body,\"$.start_at\"), json_extract(body,\"$.end_at\") from schedules where body like ?', ('%倒序测试%',))}"))
if __name__ == "__main__":
    reset(); r = run(q, "check_end"); print(r["steps"][-1])
