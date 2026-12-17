"""G：结束时间早于开始时间时，保存前是否拦下。"""
from harness import *
def q(t):
    t.goto("calendar"); t.click("button","新建日程"); t.fill("textbox","名称","倒序测试")
    tm=t.loc("combobox","开始时间"); tm.click(); tm.fill("10:00"); t.press("Enter"); t.click("button","+1 小时")
    tm=t.loc("combobox","开始时间"); tm.click(); tm.fill("12:00"); t.press("Enter")
    # 开始改到 12:00 后结束会跟着平移到 13:00（#173）；再手动把结束改到 11:00，才构成「结束早于开始」
    en=t.loc("combobox","结束时间"); en.click(); en.fill("11:00"); t.press("Enter")
    sv=t.loc("button","保存",exact=True)
    t.steps.append(("观察", f"保存前：提示={t.pg.get_by_text('结束时间不能早于开始时间').count()}处 保存可用={sv.is_enabled()}"))
    if not sv.is_enabled(): t.steps.append(("观察", "保存已禁用，不点击"))
    else:
        t.click("button","保存",exact=True); t.pg.wait_for_timeout(1500)
    msgs=[m.strip()[:120] for m in t.pg.locator("[role=status],[role=alert]").all_inner_texts() if m.strip()]
    t.steps.append(("观察", f"弹窗仍开={t.pg.get_by_role('dialog').count()} 提示={msgs} 库={db_rows('select json_extract(body,\"$.start_at\"), json_extract(body,\"$.end_at\") from schedules where body like ?', ('%倒序测试%',))}"))
if __name__ == "__main__":
    reset(); r = run(q, "check_end"); print(r["steps"][-1])
