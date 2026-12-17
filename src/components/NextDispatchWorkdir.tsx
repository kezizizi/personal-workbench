import { useEffect, useId, useState } from "react";
import { FolderOpen } from "lucide-react";
import { useAction } from "./shared";
import { NextButton } from "./next-ui";

/**
 * 派单面板里就地填执行目录（DISPATCH-06.01）：本机运行时卡片缺执行目录，在生成指令之前就能填，不用跑去右栏。
 * 和右栏是同一个卡片字段、同一套保存逻辑；输入在失焦（或回车）时才写入卡片，选择工作区直接保存，
 * 所以提示词里的「执行目录：」那一行不会每敲一个字就改一次。填过之后输入框保留，不会因为有了第一个字就消失。
 */
export function NextDispatchWorkdir({ local, value, onChange, onPick }: {
  local: boolean;
  value: string;
  onChange: (value: string) => void;
  onPick: () => Promise<string>;
}) {
  const inputId = useId();
  const action = useAction();
  const [shown, setShown] = useState(() => local && !value.trim());
  const [text, setText] = useState(value);
  useEffect(() => { if (local && !value.trim()) setShown(true); }, [local, value]);
  useEffect(() => { setText(value); }, [value]);
  if (!local || !shown) return null;
  const commit = () => { if (text !== value) onChange(text); };
  return (
    <div data-feature="DISPATCH-06.01" className="next-dp-workdir">
      <label className="next-dp-label" htmlFor={inputId}>执行目录</label>
      <div className="next-dp-workdir-row">
        <input
          id={inputId}
          type="text"
          className="next-field-input"
          placeholder="选择或输入工作目录，派给本机助手时必填"
          title={text || undefined}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => { if (event.key === "Enter") commit(); }}
        />
        <NextButton variant="secondary" size="sm" disabled={action.busy}
          onClick={() => void action.run(async () => {
            const error = await onPick();
            if (error) throw new Error(error);
          })}>
          <FolderOpen className="size-3.5" aria-hidden="true" />
          <span>{action.busy ? "选择中…" : "选择工作区"}</span>
        </NextButton>
      </div>
      {action.error && <p className="next-dp-notice-error" role="alert">{action.error}</p>}
    </div>
  );
}
