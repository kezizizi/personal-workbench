/** 五个固定区域与卡片详情页的哈希路由。地址是唯一的导航状态：刷新、前进后退都能回到同一处。 */
export const regions = ["board", "calendar", "inbox", "dispatch", "settings"] as const;
/** 带着「看结果」的意图进卡片页：展开进展记录并高亮新加的那条。 */
export type CardHighlight = "progress";
export type CardOpenOptions = { dispatch?: boolean; highlight?: CardHighlight };
export type Region = typeof regions[number];

export type Route =
  | { region: "board"; cardId?: string; dispatch?: boolean; highlight?: CardHighlight }
  | { region: "calendar" | "inbox" }
  | { region: "dispatch"; cardId?: string; runId?: string }
  | { region: "settings"; tab?: string };

function decode(value?: string) {
  try { return value ? decodeURIComponent(value) : ""; } catch { return ""; }
}

export function parseRoute(hash: string): Route {
  const path = hash.replace(/^#/, "");
  const card = /^\/card\/([^/?]+)(?:\?(dispatch|highlight=progress))?$/.exec(path);
  // `?highlight=progress`：从别处带着「看结果」的意图进卡片，展开进展记录并高亮新加的那条。
  if (card) return { region: "board", cardId: decode(card[1]), dispatch: card[2] === "dispatch", ...(card[2] === "highlight=progress" && { highlight: "progress" as CardHighlight }) };
  // `/workspace` 是旧的派单工作台地址，保留为别名。
  const desk = /^\/(?:dispatch|workspace)(?:\/([^/?]+)(?:\/([^/?]+))?)?$/.exec(path);
  if (desk) return { region: "dispatch", cardId: decode(desk[1]), runId: decode(desk[2]) };
  const settings = /^\/settings(?:\/([^/?]+))?$/.exec(path);
  if (settings) return { region: "settings", tab: decode(settings[1]) || undefined };
  if (path === "/calendar") return { region: "calendar" };
  if (path === "/inbox") return { region: "inbox" };
  return { region: "board" };
}

export function routeHash(route: Route): string {
  const part = (value?: string) => value ? `/${encodeURIComponent(value)}` : "";
  switch (route.region) {
    case "board": return route.cardId ? `#/card/${encodeURIComponent(route.cardId)}${route.dispatch ? "?dispatch" : route.highlight ? `?highlight=${route.highlight}` : ""}` : "#/";
    case "dispatch": return `#/dispatch${part(route.cardId)}${route.cardId ? part(route.runId) : ""}`;
    case "settings": return `#/settings${part(route.tab)}`;
    default: return `#/${route.region}`;
  }
}

/** 高亮意图只生效一次：处理完后把 `?highlight=…` 从地址里去掉（刷新、后退都不再触发）。 */
export function stripHighlight(hash: string): string {
  return hash.replace(/\?highlight=[^&#]*$/, "");
}
