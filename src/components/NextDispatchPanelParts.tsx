import { matchAssistantIcon } from "./NextBoardStatus";

/** 派单面板的小零件：助手可用性文案、Orca 路径归一化、助手头像。 */
export const AVAILABILITY_LABELS: Record<string, string> = {
  available: "可用",
  not_installed: "未安装",
  unsupported: "未接入",
  unavailable: "不可用",
  unknown: "待确认",
};


export const normalizeOrcaPath = (path: string) => {
  const normalized = path.trim().replaceAll("\\", "/").replace(/\/+$/, "");
  return /^(?:[a-z]:|\/\/)/i.test(normalized) ? normalized.toLowerCase() : normalized;
};

export function AssistantAvatar({ name }: { name: string }) {
  const icon = matchAssistantIcon(name);
  if (!icon) return null;
  return (
    <span className="next-dp-avatar" aria-hidden="true">
      <img src={icon.src} alt="" className={icon.boosted ? "is-boosted" : undefined} />
    </span>
  );
}
