import { useEffect, useRef, useState } from "react";

const HIGHLIGHT_MS = 3000;

/**
 * 带着「看结果」的意图进卡片页（`?highlight=progress`）：展开「进展记录」，滚动到最新一条并短暂高亮。
 * 没有进展可看时保持折叠；进来之后进展才追加（刷新晚到）时，条数一变会再触发一次。
 */
export function useProgressHighlight(active: boolean, count: number) {
  const [open, setOpen] = useState(false);
  const [mark, setMark] = useState(-1);
  const listRef = useRef<HTMLOListElement>(null);
  useEffect(() => {
    if (!active || count === 0) return;
    setOpen(true);
    setMark(count - 1);
    const reduce = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    const scroll = setTimeout(() => listRef.current?.lastElementChild?.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" }), 80);
    const fade = setTimeout(() => setMark(-1), HIGHLIGHT_MS);
    return () => { clearTimeout(scroll); clearTimeout(fade); };
  }, [active, count]);
  return { open, setOpen, mark, listRef };
}
