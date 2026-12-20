from harness import *
import re, sys
from playwright.sync_api import sync_playwright
CARD = "整理季度产品路线图"
results = []
def cell(task, where, how, fn):
    reset()
    with sync_playwright() as p:
        b = p.chromium.launch(channel="msedge"); ctx = b.new_context(viewport={"width": 1440, "height": 900}); pg = ctx.new_page()
        dialogs = []
        pg.on("dialog", lambda d: (dialogs.append(d.type + ":" + d.message), d.accept()))
        try:
            out = fn(pg, ctx)
        except Exception as exc:
            out = {"结果": "脚本异常 " + repr(exc)[:200]}
            pg.screenshot(path=str(OUT) + f"/int-{task}-{how}-FAIL.png")
        out["浏览器离开确认"] = dialogs[:2]
        b.close()
    row = {"任务": task, "中断点": where, "中断": how, **out}; results.append(row); print(json.dumps(row, ensure_ascii=False))
def go(pg, r): pg.goto(BASE + r); pg.wait_for_load_state("networkidle"); pg.wait_for_timeout(700)
def open_card(pg):
    go(pg, ""); pg.get_by_role("article").filter(has_text=CARD).get_by_role("button", name="打开").click(); pg.wait_for_timeout(900)
def val(pg, role, name):
    l = pg.get_by_role(role, name=name); return l.first.input_value() if l.count() else None

# F1 改了目标没保存 → 点侧栏看板
def f1(pg, ctx):
    open_card(pg); pg.get_by_role("textbox", name="目标").fill("新目标-未保存"); pg.wait_for_timeout(300)
    pg.get_by_role("navigation", name="工作台区域").get_by_role("link", name="看板").click(); pg.wait_for_timeout(900)
    guard = pg.get_by_role("alertdialog").count() + pg.get_by_role("dialog").count()
    txt = pg.get_by_role("alertdialog").first.inner_text()[:150] if pg.get_by_role("alertdialog").count() else ""
    stayed = "/card/" in pg.url
    return {"结果": f"页内拦截弹窗={guard} 文案={txt!r} 仍在卡片页={stayed}"}
# F2 改了目标没保存 → 刷新
def f2(pg, ctx):
    open_card(pg); pg.get_by_role("textbox", name="目标").fill("新目标-未保存"); pg.wait_for_timeout(300)
    pg.reload(); pg.wait_for_timeout(1200)
    return {"结果": f"刷新后目标={val(pg,'textbox','目标')!r} 数据库={db_rows('select body like ? from cards where body like ?', ('%新目标-未保存%', '%'+CARD+'%'))}"}
# F3 快速记录打了字没回车 → 刷新
def f3(pg, ctx):
    open_card(pg); pg.get_by_role("textbox", name="快速记录进展").fill("半句进展"); pg.reload(); pg.wait_for_timeout(1200)
    return {"结果": f"刷新后快速记录={val(pg,'textbox','快速记录进展')!r}"}
# F4 卡片页断网改步骤状态
def f4(pg, ctx):
    open_card(pg); ctx.set_offline(True)
    pg.get_by_text("编写路线图对比表与风险说明", exact=True).first.click(); pg.wait_for_timeout(300)
    pg.get_by_role("combobox", name="步骤状态").select_option(label="已完成"); pg.wait_for_timeout(2500)
    msgs = pg.locator("[role=status],[role=alert]").all_inner_texts()
    shown = pg.get_by_role("combobox", name="步骤状态").input_value()
    near = pg.locator(".next-graph-editor-bar").get_by_role("alert").count()  # 提示在步骤编辑区内
    ctx.set_offline(False); pg.wait_for_timeout(1500)
    retry = pg.get_by_role("button", name="重试").first; retry.click(); pg.wait_for_timeout(2500)
    after_retry = pg.locator("[role=alert]").count()
    pg.reload(); pg.wait_for_timeout(1200)
    db = pg.get_by_role("button", name=re.compile("编写路线图对比表")).first.get_attribute("aria-label") or pg.get_by_role("button", name=re.compile("编写路线图对比表")).first.inner_text()
    pg.screenshot(path=str(OUT) + "/int-F-offline.png")
    return {"结果": f"断网时界面显示状态={shown} 提示={[m.strip()[:80] for m in msgs if m.strip()]} 提示在步骤编辑区内={bool(near)}；恢复网络后点「重试」，提示剩{after_retry}条；刷新后步骤显示={db}"}
# G1 新建日程填一半 → 按 Esc / 刷新
def g1(pg, ctx):
    go(pg, "calendar"); pg.get_by_role("button", name="新建日程").click(); pg.wait_for_timeout(400)
    pg.get_by_role("textbox", name="名称").fill("填了一半的日程"); pg.get_by_role("textbox", name="地点").fill("3号会议室")
    pg.keyboard.press("Escape"); pg.wait_for_timeout(500)
    closed = pg.get_by_role("dialog").count() == 0
    pg.get_by_role("button", name="新建日程").click(); pg.wait_for_timeout(400)
    return {"结果": f"Esc 后弹窗关闭={closed}，再开名称={val(pg,'textbox','名称')!r}"}
def g2(pg, ctx):
    go(pg, "calendar"); pg.get_by_role("button", name="新建日程").click(); pg.wait_for_timeout(400)
    pg.get_by_role("textbox", name="名称").fill("填了一半的日程"); pg.reload(); pg.wait_for_timeout(1000)
    pg.get_by_role("button", name="新建日程").click(); pg.wait_for_timeout(400)
    return {"结果": f"刷新后再开名称={val(pg,'textbox','名称')!r}"}
# A1 候选改了落地方式和目标卡 → 刷新
def a1(pg, ctx):
    go(pg, "inbox"); a = pg.get_by_role("article").filter(has_text="整理巡检脚本使用说明").first
    a.get_by_role("combobox", name="落地方式").select_option(label="追加到某张卡"); pg.wait_for_timeout(300)
    a.get_by_role("combobox", name="目标行动卡").select_option(label=CARD); pg.reload(); pg.wait_for_timeout(1200)
    a = pg.get_by_role("article").filter(has_text="整理巡检脚本使用说明").first
    return {"结果": f"刷新后落地方式={a.get_by_role('combobox', name='落地方式').input_value()!r}"}
def a2(pg, ctx):
    go(pg, "inbox"); a = pg.get_by_role("article").filter(has_text="整理巡检脚本使用说明").first
    a.get_by_role("button", name="编辑").click(); pg.wait_for_timeout(400)
    tb = a.get_by_role("textbox", name=re.compile("标题|名称")).first; tb.fill("改过的标题")
    pg.get_by_role("navigation", name="工作台区域").get_by_role("link", name="看板").click(); pg.wait_for_timeout(600); go(pg, "inbox")
    a = pg.get_by_role("article").filter(has_text="整理巡检脚本使用说明").first
    hint = a.get_by_text("已保留你对这条的修改").count()
    a.get_by_role("button", name="编辑").click(); pg.wait_for_timeout(300)
    kept = a.get_by_role("textbox", name=re.compile("标题|名称")).first.input_value() == "改过的标题"
    return {"结果": f"编辑候选标题后切走再回来，改动还在={kept}（回来后有「已保留」提示={bool(hint)}）"}
# B1 派单草稿：手改提示词 → 刷新
def b1(pg, ctx):
    open_card(pg); pg.get_by_role("tab", name="派单").click(); pg.wait_for_timeout(300)
    pg.get_by_role("textbox", name="执行目录").first.fill(WS_DIR); pg.wait_for_timeout(300)
    pg.get_by_role("textbox", name="补充交付要求").fill("[[basic]] 草稿要求"); pg.get_by_role("button", name="生成指令").click(); pg.wait_for_timeout(1500)
    pp = pg.get_by_role("textbox", name="派单提示词"); pp.fill(pp.input_value() + "\n手改的一句"); pg.wait_for_timeout(500)
    pg.reload(); pg.wait_for_timeout(1500)
    tab = "/card/" in pg.url
    if pg.get_by_role("tab", name="派单").get_attribute("aria-selected") != "true":
        pg.get_by_role("tab", name="派单").click(); pg.wait_for_timeout(500)
    return {"结果": f"刷新后：补充要求={val(pg,'textbox','补充交付要求')!r} 提示词含手改={('手改的一句' in (val(pg,'textbox','派单提示词') or ''))} 执行目录保留={bool(val(pg,'textbox','执行目录'))}"}
# B2 双击发给助手
def b2(pg, ctx):
    open_card(pg); pg.get_by_role("tab", name="派单").click(); pg.get_by_role("textbox", name="执行目录").first.fill(WS_DIR)
    pg.get_by_role("textbox", name="补充交付要求").fill("[[slow]] x"); pg.get_by_role("button", name="生成指令").click(); pg.wait_for_timeout(1500)
    pg.get_by_role("button", name="发给助手").dblclick(); pg.wait_for_timeout(3000)
    n = db_rows("select count(*) from runs where id not like 'run-fixture%'")[0][0]
    return {"结果": f"双击发送后新建运行数={n}"}
# B3 运行中重启服务
def b3(pg, ctx):
    open_card(pg); pg.get_by_role("tab", name="派单").click(); pg.get_by_role("textbox", name="执行目录").first.fill(WS_DIR)
    pg.get_by_role("textbox", name="补充交付要求").fill("[[slow]] x"); pg.get_by_role("button", name="生成指令").click(); pg.wait_for_timeout(1500)
    pg.get_by_role("button", name="发给助手").click(); pg.wait_for_timeout(3000)
    before = db_rows("select state from runs where id not like 'run-fixture%'")
    near = pg.locator(".next-graph-editor-bar").get_by_role("alert").count()
    restart_server_keep_data(); pg.wait_for_timeout(4000)
    pg.get_by_role("button", name="重试").first.click(); pg.wait_for_timeout(2500)
    after_retry = pg.locator("[role=alert]").count()
    pg.reload(); pg.wait_for_timeout(1500)
    after = db_rows("select state, json_extract(body,'$.error') from runs where id not like 'run-fixture%'")
    pg.screenshot(path=str(OUT) + "/int-B-restart.png")
    head = pg.get_by_role("region", name=re.compile("运行时间线")).first.inner_text()[:160].replace("\n", " ") if pg.get_by_role("region", name=re.compile("运行时间线")).count() else ""
    acts = [x for x in ["中断", "继续", "恢复会话", "再来一轮"] if pg.get_by_role("button", name=x, exact=True).count()]
    return {"结果": f"重启前={before} 重启后={after} 页面不刷新时显示={head!r} 可用按钮={acts}"}
# C1 回答写了一半 → 刷新
def c1(pg, ctx):
    open_card(pg); pg.get_by_role("tab", name="派单").click(); pg.get_by_role("textbox", name="执行目录").first.fill(WS_DIR)
    pg.get_by_role("textbox", name="补充交付要求").fill("[[question]] x"); pg.get_by_role("button", name="生成指令").click(); pg.wait_for_timeout(1500)
    pg.get_by_role("button", name="发给助手").click(); pg.wait_for_timeout(4000)
    pg.get_by_role("textbox", name="追加一句话").fill("写了一半的回答"); pg.reload(); pg.wait_for_timeout(1500)
    return {"结果": f"刷新后追加框={val(pg,'textbox','追加一句话')!r}"}
# C2 断网时发送回答
def c2(pg, ctx):
    open_card(pg); pg.get_by_role("tab", name="派单").click(); pg.get_by_role("textbox", name="执行目录").first.fill(WS_DIR)
    pg.get_by_role("textbox", name="补充交付要求").fill("[[question]] x"); pg.get_by_role("button", name="生成指令").click(); pg.wait_for_timeout(1500)
    pg.get_by_role("button", name="发给助手").click(); pg.wait_for_timeout(4000)
    ctx.set_offline(True)
    pg.get_by_role("textbox", name="追加一句话").fill("断网时的回答"); pg.keyboard.press("Enter"); pg.wait_for_timeout(2500)
    msgs = [m.strip()[:100] for m in pg.locator("[role=status],[role=alert]").all_inner_texts() if m.strip()]
    kept = val(pg, "textbox", "追加一句话"); shown = pg.get_by_text("断网时的回答").count()
    ctx.set_offline(False); pg.wait_for_timeout(3000)
    pg.screenshot(path=str(OUT) + "/int-C-offline.png")
    return {"结果": f"断网发送：提示={msgs} 输入框保留={kept!r} 时间线显示={shown}"}
CELLS = {"F1": ("F", "改了目标未保存", "点侧栏切页", f1), "F2": ("F", "改了目标未保存", "刷新", f2),
         "F3": ("F", "快速记录打字未回车", "刷新", f3), "F4": ("F", "改步骤状态", "断网", f4),
         "G1": ("G", "新建日程填一半", "Esc 关闭", g1), "G2": ("G", "新建日程填一半", "刷新", g2),
         "A1": ("A", "选了落地方式与目标卡", "刷新", a1), "A2": ("A", "编辑候选标题", "切页再回来", a2),
         "B1": ("B", "手改过提示词", "刷新", b1), "B2": ("B", "发送", "双击", b2), "B3": ("B", "运行中", "服务重启", b3),
         "C1": ("C", "回答写一半", "刷新", c1), "C2": ("C", "发送回答", "断网", c2)}

# F5 服务停掉时改步骤状态（真实情形：工作台进程崩溃或被关），再起服务
def f5(pg, ctx):
    import harness; open_card(pg); harness._fi.stop_fixture_instance(data_dir()); pg.wait_for_timeout(1500)
    pg.get_by_text("编写路线图对比表与风险说明", exact=True).first.click(); pg.wait_for_timeout(300)
    pg.get_by_role("combobox", name="步骤状态").select_option(label="已完成"); pg.wait_for_timeout(2500)
    msgs = [m.strip()[:80] for m in pg.locator("[role=status],[role=alert]").all_inner_texts() if m.strip()]
    shown = pg.get_by_role("combobox", name="步骤状态").input_value()
    pg.screenshot(path=str(OUT) + "/int-F-server-down.png")
    near = pg.locator(".next-graph-editor-bar").get_by_role("alert").count()
    restart_server_keep_data(); pg.wait_for_timeout(4000)
    pg.get_by_role("button", name="重试").first.click(); pg.wait_for_timeout(2500)
    after_retry = pg.locator("[role=alert]").count()
    pg.reload(); pg.wait_for_timeout(1500)
    after = pg.get_by_role("button", name=re.compile("编写路线图对比表")).first.inner_text().replace(chr(10), " ")
    return {"结果": f"服务停掉时界面状态={shown} 提示={msgs}；提示在步骤编辑区内={bool(near)}；服务恢复后点「重试」，提示剩{after_retry}条；刷新后步骤显示={after!r}"}
CELLS["F5"] = ("F", "改步骤状态", "服务停掉", f5)

if __name__ == "__main__":
    for k in (sys.argv[1:] or CELLS):
        t, w, h, fn = CELLS[k]; cell(t, w, h, fn)
    json.dump(results, open(str(OUT) + "/interrupt-" + "-".join(sys.argv[1:] or ["all"]) + ".json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
