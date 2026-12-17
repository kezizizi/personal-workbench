import { useId } from "react";
import { FolderOpen } from "lucide-react";
import { useAction } from "./shared";
import { NextButton } from "./next-ui";

/**
 * 派单面板里就地填执行目录（DISPATCH-06.01）：缺目录的卡在生成指令之前就能填，不用跑去右栏。
 * 和右栏是同一个卡片字段、同一套保存逻辑（输入走卡片的未保存修改，选择工作区直接保存）。
 */
export function NextDispatchWorkdir({ value, onChange, onPick }: {
  value: string;
  onChange: (value: string) => void;
  onPick: () => Promise<string>;
}) {
  const inputId = useId();
  const action = useAction();
  return (
    <div data-feature="DISPATCH-06.01" className="next-dp-workdir">
      <label className="next-dp-label" htmlFor={inputId}>执行目录</label>
      <div className="next-dp-workdir-row">
        <input
          id={inputId}
          type="text"
          className="next-field-input"
          placeholder="选择或输入工作目录，派给本机助手时必填"
          title={value || undefined}
          value={value}
          onChange={(event) => onChange(event.target.value)}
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
