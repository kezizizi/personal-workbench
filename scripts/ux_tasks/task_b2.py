from harness import *
import re
V = "已完成三篇论文的方法与局限对比表"; CARD = "整理文献阅读摘要"
def task_b2(t):
    t.goto("dispatch")  # 起点：运行刚结束，用户在派单工作台
    t.steps.append(("观察", "派单台上提到待核验=" + str(t.pg.get_by_text(re.compile("待核验|核验")).count())))
    t.recall("回写要去收件箱确认（派单页没有提示）")
    t.click("link", re.compile("收件箱"))
    a = t.pg.get_by_role("article").filter(has_text=V).first
    t.decide("回写内容是否可信、应用还是退回")
    t.steps.append(("观察", "核验条目在首屏=" + str(a.bounding_box()["y"] < 900)))
    a.get_by_role("button", name="确认：应用到行动卡").click(); t.n["click"] += 1; t.steps.append(("点", "确认：应用到行动卡"))
    t.pg.wait_for_timeout(1200)
    toast = t.pg.locator("[role=status],[role=alert]").all_inner_texts()
    t.steps.append(("观察", "提示=" + " | ".join(x.strip() for x in toast if x.strip())[:200]))
    t.click("tab", "已处理"); t.pg.wait_for_timeout(800)
    open(str(OUT) + "/B2-handled.txt", "w", encoding="utf-8").write(t.pg.locator("main").aria_snapshot())
    a = t.pg.get_by_role("article").filter(has_text=V).first
    if a.count() and a.get_by_role("button", name=CARD).count():
        a.get_by_role("button", name=CARD).click(); t.n["click"] += 1; t.steps.append(("点", "卡名"))
    else:
        t.note_stuck("已处理里能点回卡片", "已处理列表里找不到该核验或没有卡片链接", "回看板再找卡")
        t.goto(""); t.n["page_switch"] += 1
        t.pg.get_by_role("article").filter(has_text=CARD).get_by_role("button", name="打开").click(); t.n["click"] += 1
    t.pg.wait_for_timeout(1200)
    vis = t.pg.get_by_text(V).first.is_visible() if t.pg.get_by_text(V).count() else False
    t.steps.append(("观察", "卡片页上回写内容首屏可见=" + str(vis)))
    if not vis:
        t.note_stuck("打开卡片就看到刚确认的进展", "进展记录默认折叠", "多展开一次")
        t.click_text("进展记录") if t.pg.get_by_text("进展记录").count() else None
    t.shot("end")
    return {}
if __name__ == "__main__":
    reset(); print(json.dumps(run(task_b2, "B2"), ensure_ascii=False, indent=1)[-2500:])
