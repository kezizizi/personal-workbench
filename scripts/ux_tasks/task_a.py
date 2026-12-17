from harness import *
import re
def art(t, title): return t.pg.get_by_role("article").filter(has_text=title).first
def task_a(t):
    t.goto("inbox")
    # A1 有时间的候选 → 建为日程
    t1 = "确认下周版本验收会议时间"
    t.decide("这条候选是真事吗、建为日程还是追加到卡（系统已给建议）")
    a = art(t, t1)
    a.get_by_role("button", name="确认：建为日程").click(); t.n["click"] += 1; t.steps.append(("点", "确认：建为日程"))
    t.pg.wait_for_timeout(1200)
    t.shot("a1-after-confirm")
    toast = t.pg.locator("[role=status],[role=alert]").all_inner_texts()
    t.steps.append(("观察", "确认后提示=" + " | ".join(x.strip() for x in toast if x.strip())[:200]))
    t.steps.append(("观察", "候选仍在待处理列表=" + str(art(t, t1).count())))
    # 查看结果
    view = t.pg.get_by_role("button", name=re.compile("^(查看结果|查看)$"))
    t.steps.append(("观察", "页面上可见「查看结果」数=" + str(view.count())))
    if view.count() == 0:
        t.note_stuck("确认后就地看到「查看结果」", "条目从待处理消失，需切到「已处理」找", "多一次切换+在列表里找")
        t.click("tab", "已处理")
        t.pg.wait_for_timeout(800)
        a = art(t, t1)
        a.get_by_role("button", name=re.compile("查看结果")).click(); t.n["click"] += 1; t.steps.append(("点", "查看结果"))
    else:
        view.first.click(); t.n["click"] += 1; t.steps.append(("点", "查看结果"))
    t.pg.wait_for_timeout(1200)
    t.shot("a1-result")
    t.steps.append(("观察", "落到 URL=" + t.pg.url.split("#")[-1] + " 弹窗=" + str(t.pg.get_by_role("dialog").count())))
    # A2 追加到某张卡
    t.goto("inbox")
    t2 = "整理巡检脚本使用说明"
    a = art(t, t2)
    t.decide("追加到哪张卡")
    a.get_by_role("combobox", name="落地方式").select_option(label="追加到某张卡"); t.n["select"] += 1; t.steps.append(("选", "落地方式=追加到某张卡"))
    t.pg.wait_for_timeout(500)
    open(str(OUT) + "/A2-form.txt", "w", encoding="utf-8").write(art(t, t2).aria_snapshot())
    tgt = a.get_by_role("combobox", name=re.compile("目标行动卡"))
    if tgt.count():
        t.recall("目标卡的名字（下拉里按名字找）")
        tgt.first.select_option(label="整理季度产品路线图"); t.n["select"] += 1; t.steps.append(("选", "目标行动卡"))
    t.pg.wait_for_timeout(400)
    btn = a.get_by_role("button", name=re.compile("^确认"))
    t.steps.append(("观察", "确认按钮=" + btn.first.inner_text()))
    btn.first.click(); t.n["click"] += 1; t.steps.append(("点", "确认"))
    t.pg.wait_for_timeout(1200)
    view = t.pg.get_by_role("button", name=re.compile("^(查看结果|查看)$"))
    if view.count() == 0:
        t.click("tab", "已处理"); t.pg.wait_for_timeout(800)
        art(t, t2).get_by_role("button", name=re.compile("查看结果")).click(); t.n["click"] += 1; t.steps.append(("点", "查看结果"))
    else:
        view.first.click(); t.n["click"] += 1; t.steps.append(("点", "查看结果"))
    t.pg.wait_for_timeout(1200)
    t.shot("a2-result")
    visible = t.pg.get_by_text(re.compile("补全命令示例|整理巡检脚本")).first.is_visible() if t.pg.get_by_text(re.compile("补全命令示例|整理巡检脚本")).count() else False
    t.steps.append(("观察", "落到 URL=" + t.pg.url.split("#")[-1] + " 追加内容首屏可见=" + str(visible)))
    return {"cands": db_rows("select state, substr(body,1,80) from candidates")}
if __name__ == "__main__":
    reset(); print(json.dumps(run(task_a, "A"), ensure_ascii=False, indent=1)[:5000])
