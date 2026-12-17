"""任务计步与中断注入的小工具：只连 19066 合成实例。"""
import json, os, subprocess, sqlite3, sys, time, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright

PORT = int(os.environ.get("UX_TASKS_PORT", "19066"))  # 并行的 worker 各用一个端口，不碰 19065
BASE = f"http://127.0.0.1:{PORT}/#/"
REPO = Path(__file__).resolve().parents[2]
HERE = Path(__file__).parent
OUT = REPO / ".workbench-patrol" / f"ux-tasks-{PORT}"  # 不入 git
OUT.mkdir(parents=True, exist_ok=True)
(OUT / "ws").mkdir(exist_ok=True)
WS_DIR = str((OUT / "ws").resolve())  # 派单用的执行目录（空目录）

def api(path):
    req = urllib.request.Request(f"http://127.0.0.1:{PORT}{path}")
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    with opener.open(req, timeout=10) as r:
        return json.loads(r.read().decode("utf-8"))

def reset():
    subprocess.run([sys.executable, "workbench/fixture_instance.py", "--background", "--reset", "--port", str(PORT)], cwd=REPO, check=True,
                   capture_output=True)
    health = api("/api/health"); assert health.get("mode") == "test", health

sys.path.insert(0, str(REPO / "workbench"))
import fixture_instance as _fi
FIXTURE_DIR = _fi.default_fixture_dir(PORT)
def data_dir():
    assert (FIXTURE_DIR / ".fixture_instance.json").is_file()
    return FIXTURE_DIR

class Rec:
    def __init__(self, task, page):
        self.task, self.pg = task, page
        self.n = {"click": 0, "keys": 0, "chars": 0, "select": 0, "page_switch": 0, "decide": 0, "recall": 0}
        self.steps, self.stuck, self.posts = [], [], []
        self._route = None
        page.on("request", lambda r: self.posts.append(r.url.split(str(PORT))[-1]) if r.method == "POST" and "/api/" in r.url else None)
        page.on("framenavigated", lambda f: self._nav(f.url) if f == page.main_frame else None)
    def _nav(self, url):
        route = url.split("#/")[-1].split("?")[0].split("/")[0]
        if self._route is not None and route != self._route:
            self.n["page_switch"] += 1; self.steps.append(("切页", route))
        self._route = route
    def goto(self, route):
        self.pg.goto(BASE + route); self.pg.wait_for_load_state("networkidle"); self.pg.wait_for_timeout(600)
    def loc(self, role, name, exact=False):
        return self.pg.get_by_role(role, name=name, exact=exact).first
    def click(self, role, name, exact=False, note=""):
        self.loc(role, name, exact).click(); self.n["click"] += 1; self.steps.append(("点", f"{role}:{name}", note)); self.pg.wait_for_timeout(350)
    def click_text(self, text, note=""):
        self.pg.get_by_text(text, exact=True).first.click(); self.n["click"] += 1; self.steps.append(("点", text, note)); self.pg.wait_for_timeout(350)
    def fill(self, role, name, value, note=""):
        el = self.loc(role, name); el.click(); el.fill(value)
        self.n["click"] += 1; self.n["chars"] += len(value); self.steps.append(("填", f"{role}:{name}", value, note))
    def select(self, role, name, label, note=""):
        self.loc(role, name).select_option(label=label); self.n["select"] += 1; self.steps.append(("选", f"{role}:{name}", label, note)); self.pg.wait_for_timeout(350)
    def press(self, key, note=""):
        self.pg.keyboard.press(key); self.n["keys"] += 1; self.steps.append(("按", key, note)); self.pg.wait_for_timeout(350)
    def decide(self, what):
        self.n["decide"] += 1; self.steps.append(("决定", what))
    def recall(self, what):
        self.n["recall"] += 1; self.steps.append(("要记住", what))
    def wait_for(self, fn, what, timeout=30):
        t0 = time.time()
        while time.time() - t0 < timeout:
            try:
                if fn(): break
            except Exception: pass
            self.pg.wait_for_timeout(250)
        else:
            raise AssertionError("等不到：" + what)
        dt = round(time.time() - t0, 1); self.steps.append(("等", what, f"{dt}s")); return dt
    def note_stuck(self, expected, actual, cost):
        self.stuck.append({"预期": expected, "实际": actual, "代价": cost})
    def shot(self, name):
        p = OUT / f"{self.task}-{name}.png"; self.pg.screenshot(path=str(p)); return str(p)
    def dump(self, extra=None):
        res = {"task": self.task, "counts": self.n, "posts": self.posts, "steps": self.steps, "stuck": self.stuck, **(extra or {})}
        (OUT / f"{self.task}.json").write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding="utf-8")
        return res

def run(task_fn, name, viewport=(1440, 900)):
    with sync_playwright() as p:
        b = p.chromium.launch(channel="msedge")
        ctx = b.new_context(viewport={"width": viewport[0], "height": viewport[1]})
        pg = ctx.new_page(); errors = []
        pg.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
        r = Rec(name, pg)
        try:
            extra = task_fn(r) or {}
        except Exception as exc:
            r.shot("FAIL"); extra = {"error": repr(exc)[:600]}
        extra["console_errors"] = errors[:10]
        res = r.dump(extra); b.close(); return res

def db_rows(sql, args=()):
    path = data_dir() / "workbench.db"
    con = sqlite3.connect(f"file:{path}?mode=ro", uri=True)
    try: return con.execute(sql, args).fetchall()
    finally: con.close()

def restart_server_keep_data():
    """不重置数据地重启 19066 服务（模拟软件重启/崩溃后再开）。"""
    fi = _fi
    d = data_dir()
    fi.stop_fixture_instance(d)
    env = fi._server_env(PORT, d)
    log = open(d / "01_state" / "fixture_server_restart.log", "wb")
    proc = subprocess.Popen([sys.executable, str(REPO / "workbench" / "server.py")], cwd=REPO, env=env, stdout=log,
                            stderr=subprocess.STDOUT, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0) | getattr(subprocess, "DETACHED_PROCESS", 0))
    (d / fi.PID_FILE).write_text(json.dumps({"pid": proc.pid, "port": PORT}), encoding="utf-8")
    for _ in range(120):
        try:
            if api("/api/health").get("ok"): break
        except Exception: time.sleep(0.5)
    assert api("/api/health").get("mode") == "test"
