"""B 后半段补测：真实派单结束后，按助手回写接口（projects/upsert, actor=agent）登记一条与该运行挂钩的待核验，
再看各页有没有提示，并量两条确认路径：收件箱、卡片页命令面板。"""
from harness import *
from task_b import task_b, CARD
import task_b as tb, re
tb.SCEN = "basic"
PROG = "风险说明已补齐（助手回写）"
def report(t):
    run_id = t.pg.url.rstrip("/").split("/")[-1]
    card_id = t.pg.url.split("/dispatch/")[1].split("/")[0]
    csrf = t.pg.locator('meta[name="workbench-csrf"]').get_attribute("content")
    r = t.pg.request.post(f"http://127.0.0.1:{PORT}/api/projects/upsert", headers={"X-CSRF-Token": csrf},
                          data={"action": "update", "actor": "agent", "id": card_id, "agent": "Codex",
                                "dispatch_id": run_id, "session_id": "sess-ux", "add_progress": PROG})
    assert r.ok, r.text()
def signals(t, where):
    t.pg.wait_for_timeout(1500)
    hits = t.pg.get_by_text(re.compile("待核验|核验")).all_inner_texts()
    t.steps.append(("观察", f"{where} 提到待核验：{[h.strip()[:40] for h in hits][:4]}"))
def task(t):
    task_b(t)
    report(t)
    t.steps.append(("—", "助手回写已登记；以下量确认路径"))
    base = dict(t.n)
    t.pg.reload(); signals(t, "派单工作台（刷新后）")
    # 改后：在派单台时间线末尾就地确认，不切页
    tl = t.pg.get_by_role("region", name=re.compile("运行时间线")).first
    confirm = tl.get_by_role("button", name="确认", exact=True)
    t.steps.append(("观察", "时间线末尾有确认按钮=" + str(confirm.count())))
    t.shot("timeline-verify")
    if confirm.count():
        t.decide("回写可信吗")
        confirm.first.click(); t.n["click"] += 1; t.steps.append(("点", "时间线·确认")); t.pg.wait_for_timeout(1200)
        applied = tl.get_by_text("已应用到行动卡").count()
        t.steps.append(("观察", f"确认后原地显示「已应用到行动卡」={applied}"))
        t.shot("timeline-applied")
        t.click("button", "查看", exact=True, note="跳到卡片并高亮进展")
        t.pg.wait_for_timeout(1200)
        vis = t.pg.get_by_text(PROG).first.is_visible() if t.pg.get_by_text(PROG).count() else False
        t.steps.append(("观察", f"点「查看」后回写首屏可见={vis}"))
    return {"after_report": {k: t.n[k] - base[k] for k in t.n},
            "verif": db_rows("select state, json_extract(body,'$.dispatch_id') from verifications where json_extract(body,'$.session_id')='sess-ux'")}
if __name__ == "__main__":
    reset(); r = run(task, "B2L")
    print(json.dumps([s for s in r["steps"] if s[0] in ("观察", "点", "决定")][-12:], ensure_ascii=False, indent=1), r.get("after_report"), r.get("verif"), r.get("error", ""))
