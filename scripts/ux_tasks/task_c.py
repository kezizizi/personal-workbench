from harness import *
from task_b import task_b, open_card
import re, task_b as tb
tb.SCEN = "question"
def task_c(t):
    task_b(t)  # 发出一条会提问的派单，停在时间线
    t.steps.append(("—", "以下为 C：回答提问"))
    base = dict(t.n)
    open(str(OUT) + "/C-question-timeline.txt", "w", encoding="utf-8").write(t.pg.locator("main").aria_snapshot())
    q_visible = t.pg.get_by_text("用哪个分支？").count()
    t.steps.append(("观察", f"提问在时间线可见={q_visible}"))
    status = t.pg.get_by_role("region", name=re.compile("运行时间线")).first.inner_text()[:200]
    t.steps.append(("观察", "时间线头部=" + status.replace("\n", " ")))
    def chip_on_card(when):  # 不计入点击数：只是观察卡片页有没有「助手提问待回答」
        back = t.pg.get_by_role("button", name="回行动卡派单")
        if back.count():
            back.first.click(); t.pg.wait_for_timeout(2500)
        n = t.pg.get_by_role("button", name="助手提问待回答").count()
        t.steps.append(("观察", f"{when}：卡片页「助手提问待回答」提示条={n}"))
        t.pg.go_back(); t.pg.wait_for_timeout(1500)
    chip_on_card("回答前")
    t.fill("textbox", "追加一句话", "用 main 分支")
    t.press("Enter")
    t.wait_for(lambda: t.pg.get_by_text("用 main 分支").count() > 0, "回答出现在时间线")
    t.pg.wait_for_timeout(4000)
    t.shot("after-answer")
    chip_on_card("回答后")
    open(str(OUT) + "/C-after-answer.txt", "w", encoding="utf-8").write(t.pg.url + "\n" + t.pg.locator("main").aria_snapshot())
    # 关掉标签页后重新找回这次运行
    url = t.pg.url
    t.pg.goto("about:blank"); t.pg.wait_for_timeout(300)
    t.goto("")
    t.steps.append(("观察", "看板上有运行/提问提示=" + str(t.pg.get_by_text(re.compile("提问|等你回答|运行中")).count())))
    t.click("link", "派单")
    t.pg.wait_for_timeout(1000)
    t.steps.append(("观察", "派单页默认 URL=" + t.pg.url.split('#')[-1] + " 是否即原运行=" + str(t.pg.url == url)))
    t.shot("refind")
    open(str(OUT) + "/C-refind.txt", "w", encoding="utf-8").write(t.pg.url + "\n" + t.pg.locator("main").aria_snapshot())
    return {"c_only": {k: t.n[k] - base[k] for k in t.n}, "runs": db_rows("select id, state from runs order by updated_at desc limit 4")}
if __name__ == "__main__":
    reset(); print(json.dumps(run(task_c, "C"), ensure_ascii=False, indent=1)[-2500:])
