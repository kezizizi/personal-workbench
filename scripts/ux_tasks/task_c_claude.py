"""C 补测：Claude 假助手提问（进程不退出），在回答之前看各页有没有「等你回答」的信号；再用命令面板走一遍。"""
from harness import *
from task_b import open_card, CARD
import re
def snap(t, name):
    open(str(OUT) + f"/Cc-{name}.txt", "w", encoding="utf-8").write(t.pg.url + "\n" + t.pg.locator("body").aria_snapshot())
def task(t):
    open_card(t); t.click("tab", "派单")
    t.click("button", re.compile("已选 \d 位助手"))
    snap(t, "picker")
    t.pg.get_by_role("checkbox", name=re.compile("Claude")).first.check(); t.pg.get_by_role("checkbox", name=re.compile("Codex")).first.uncheck()
    t.press("Escape")
    t.fill("textbox", "执行目录", WS_DIR)
    t.fill("textbox", "补充交付要求", "[[question]] 补一份风险说明")
    t.click("button", "生成指令"); t.wait_for(lambda: t.loc("button", "发给助手").is_enabled(), "可发送")
    t.click("button", "发给助手")
    t.wait_for(lambda: t.pg.get_by_text("用哪个分支？").count() > 0, "提问出现", 40)
    t.pg.wait_for_timeout(1500)
    head = t.pg.get_by_role("region", name=re.compile("运行时间线")).first.inner_text()[:80].replace("\n", " ")
    t.steps.append(("观察", "时间线头部=" + head)); snap(t, "timeline"); t.shot("timeline")
    t.steps.append(("观察", "数据库 awaiting_answer=" + str(db_rows("select json_extract(body,'$.awaiting_answer'), state from runs where id not like 'run-fixture%'"))))
    # 回答之前：看板、导航
    t.pg.get_by_role("navigation", name="工作台区域").get_by_role("link", name="看板").click(); t.pg.wait_for_timeout(1200)
    summ = t.pg.get_by_role("region", name="待处理摘要").inner_text().replace("\n", " ")
    nav = t.pg.get_by_role("navigation", name="工作台区域").inner_text().replace("\n", " ")
    card_badge = t.pg.get_by_role("article").filter(has_text=CARD).first.inner_text().replace("\n", " ")
    t.steps.append(("观察", f"看板摘要={summ!r} 导航={nav!r} 卡片={card_badge!r}")); t.shot("board-awaiting")
    # 卡片页 + 命令面板
    t.pg.get_by_role("article").filter(has_text=CARD).get_by_role("button", name="打开").click(); t.pg.wait_for_timeout(1000)
    t.steps.append(("观察", "卡片页提到提问=" + str(t.pg.get_by_text(re.compile("提问|等你回答|用哪个分支")).count())))
    t.pg.keyboard.press("Control+k"); t.pg.wait_for_timeout(1500)
    snap(t, "palette"); t.shot("palette")
    ans = t.pg.get_by_role("textbox", name=re.compile("回答"))
    t.steps.append(("观察", "命令面板里有回答框=" + str(ans.count())))
    return {}
if __name__ == "__main__":
    reset(); r = run(task, "Cc"); print(json.dumps([s for s in r["steps"] if s[0] == "观察"], ensure_ascii=False, indent=1), r.get("error", ""))
