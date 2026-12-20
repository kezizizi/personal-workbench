"""B：填执行目录后重新生成是否冲掉手改的提示词；G：改开始时间后结束时间是否平移。"""
from harness import *
import re
def q1(t):
    t.goto(""); t.pg.get_by_role("article").filter(has_text="整理季度产品路线图").get_by_role("button", name="打开").click(); t.pg.wait_for_timeout(800)
    t.click("tab","派单"); t.fill("textbox","补充交付要求","[[basic]] x"); t.click("button","生成指令"); t.pg.wait_for_timeout(1500)
    pp = t.loc("textbox","派单提示词"); pp.fill(pp.input_value()+"\n我手改的一句"); t.pg.wait_for_timeout(400)
    t.fill("textbox","执行目录",WS_DIR); t.loc("textbox","执行目录").blur(); t.pg.wait_for_timeout(800)
    if t.pg.get_by_role("button", name="生成指令").count():  # 改前：填目录会作废指令，要再生成一次；改后只替换目录那一行
        t.click("button","生成指令"); t.pg.wait_for_timeout(1500)
    kept = "我手改的一句" in t.loc("textbox","派单提示词").input_value()
    t.steps.append(("观察", f"填执行目录→重新生成后，手改内容保留={kept}"))
    t.steps.append(("观察", f"提示词里的执行目录已换成新目录={WS_DIR in t.loc('textbox','派单提示词').input_value()}"))
    # 派单面板里填的执行目录和右栏一样算未保存的卡片修改，先保存再去日历，避免离开提醒拦住
    if t.loc("button", "保存修改").is_enabled(): t.click("button", "保存修改"); t.pg.wait_for_timeout(800)
    # 日历：开始改到结束之后能否保存
    t.goto("calendar"); t.click("button","新建日程"); t.fill("textbox","名称","零时长测试")
    tm=t.loc("combobox","开始时间"); tm.click(); tm.fill("10:00"); t.press("Enter"); t.click("button","+1 小时")
    tm=t.loc("combobox","开始时间"); tm.click(); tm.fill("12:00"); t.press("Enter")
    end=t.loc("combobox","结束时间").input_value(); save=t.loc("button","保存",exact=True).is_enabled()
    hint=" ".join(x for x in t.pg.get_by_role("dialog").inner_text().split("\n") if "结束" in x)[:120]
    t.steps.append(("观察", f"开始改到12:00后 结束={end} 保存可用={save} 提示={hint!r}"))
if __name__ == "__main__":
    reset(); r = run(q1, "check_prompt"); print([x for x in r["steps"] if x[0] == "观察"])
