import type { AssistantStatus } from "./apiTypes.ts";

/** 一行额度文字：订阅额度剩余百分比，或自带接入点的余额；读不到时给原因或「额度未接入」。 */
export function assistantQuotaText(status: AssistantStatus | undefined, loading: boolean): string {
  if (loading && !status) return "正在核实额度…";
  if (status?.quota.length) {
    return status.quota.map((quota) => `${quota.label} · 剩余 ${Math.round(quota.remaining)}%`).join(" · ");
  }
  if (status?.endpoint) {
    const endpoint = status.endpoint;
    return [
      `${endpoint.label}${endpoint.model ? ` · ${endpoint.model}` : ""}`,
      endpoint.balance.available
        ? endpoint.balance.lines
            .map((line) => `${line.label} ${line.unit ? `${line.unit} ` : ""}${Number.isInteger(line.amount) ? line.amount : line.amount.toFixed(2)}`)
            .join(" · ")
        : `余额未知${endpoint.balance.error ? `（${endpoint.balance.error}）` : ""}`,
    ].join(" · ");
  }
  return status?.error ? status.error : "额度未接入";
}
