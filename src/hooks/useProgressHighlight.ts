import { useEffect, useRef, useState } from "react";
import { stripHighlight } from "@/lib/routes";

const HIGHLIGHT_MS = 3000;

/**
 * 带着「看结果」的意图进卡片页（`?highlight=progress`）：展开「进展记录」，滚动到最新一条并短暂高亮。
 * `seq` 每次带着意图到达就加一，只在它变化时处理一次，并把参数从地址里去掉：刷新、后退、之后在本页追加进展都不再触发。
 * 没有进展可看时保持折叠。
 */
export function useProgressHighlight(seq: number, count: number) {
  const [open, setOpen] = useState(false);
  const [mark, setMark] = useState(-1);
  const listRef = useRef<HTMLOListElement>(null);
  const countRef = useRef(count);
  countRef.current = count;
  useEffect(() => {
    if (!seq) return;
    const stripped = stripHighlight(location.hash);
    if (stripped !== location.hash) history.replaceState(history.state, "", stripped);
    const total = countRef.current;
    if (total === 0) return;
    setOpen(true);
    setMark(total - 1);
    const reduce = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    const scroll = setTimeout(() => listRef.current?.lastElementChild?.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" }), 80);
    const fade = setTimeout(() => setMark(-1), HIGHLIGHT_MS);
    return () => { clearTimeout(scroll); clearTimeout(fade); };
  }, [seq]);
  return { open, setOpen, mark, listRef };
}
