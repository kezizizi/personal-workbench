from harness import *
NAME = "合成周会"
def open_entry(t):
    t.pg.get_by_role("button", name=re.compile(NAME)).first.click(); t.n["click"] += 1; t.steps.append(("点", "日历上的" + NAME)); t.pg.wait_for_timeout(600)
import re
def task_g(t):
    t.goto("calendar")
    t.click("button", "新建日程", exact=True)
    t.fill("textbox", "名称", NAME)
    t.decide("分类")
    t.select("combobox", "分类", "工作")
    t.decide("开始日期与时间")
    tm = t.loc("combobox", "开始时间"); tm.click(); tm.fill("10:00"); t.n["click"] += 1; t.n["chars"] += 5; t.steps.append(("填", "开始时间", "10:00"))
    t.press("Enter")
    t.decide("结束时间")
    t.click("button", "+1 小时")
    t.shot("dialog-filled")
    t.click("button", "保存", exact=True)
    t.wait_for(lambda: t.pg.get_by_role("dialog").count() == 0, "弹窗关闭")
    t.wait_for(lambda: t.pg.get_by_role("button", name=re.compile(NAME)).count() > 0, "日历上出现")
    t.shot("saved")
    t.steps.append(("观察", "日历按钮名=" + t.pg.get_by_role("button", name=re.compile(NAME)).first.get_attribute("aria-label") if t.pg.get_by_role("button", name=re.compile(NAME)).first.get_attribute("aria-label") else t.pg.get_by_role("button", name=re.compile(NAME)).first.inner_text()))
    # 改期：打开 → 改开始时间 11:00 → 保存
    open_entry(t)
    t.decide("改到几点")
    tm = t.loc("combobox", "开始时间"); tm.click(); tm.fill("11:00"); t.n["click"] += 1; t.n["chars"] += 5; t.steps.append(("填", "开始时间", "11:00"))
    t.press("Enter")
    end_val = t.loc("combobox", "结束时间").input_value()
    t.steps.append(("观察", "改开始后结束时间=" + end_val))
    if end_val.startswith("11:00") or end_val < "11:00":
        t.note_stuck("改开始时间后，结束时间跟着平移", f"结束时间仍为 {end_val}", "要再改一次结束时间")
        t.click("button", "+1 小时")
    t.click("button", "保存", exact=True)
    t.wait_for(lambda: t.pg.get_by_role("dialog").count() == 0, "弹窗关闭")
    # 设为行动卡
    open_entry(t)
    t.click("button", "设为行动卡")
    t.pg.wait_for_timeout(800)
    t.shot("after-make-card")
    open(str(OUT) + "/G-after-make-card.txt", "w", encoding="utf-8").write(t.pg.url + "\n" + "\n".join(d.aria_snapshot() for d in t.pg.get_by_role("dialog").all()))
    return {"db": db_rows("select kind,start_day,body from schedules where body like ?", (f"%{NAME}%",))}
if __name__ == "__main__":
    reset(); print(json.dumps(run(task_g, "G"), ensure_ascii=False, indent=1)[:4000])
