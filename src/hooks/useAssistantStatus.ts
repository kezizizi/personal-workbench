import type { AssistantStatus } from "@/lib/apiTypes";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";

const providers = ["Codex", "Antigravity", "DeepSeek"];

export function hasAssistantStatus(name: string) {
  return providers.includes(name);
}

export function useAssistantStatus(agents: string[], channel?: "orca") {
  const params = new URLSearchParams([...new Set(agents)].filter(name => providers.includes(name)).sort()
    .map(name => ["agent", name]));
  if (channel && params.has("agent")) params.set("channel", channel);
  const query = params.toString();
  const [statuses, setStatuses] = useState<Record<string, AssistantStatus>>({});
  const [loading, setLoading] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (!query) return;
    let current = true;
    const load = () => {
      setLoading(true);
      return api.assistantStatus(query)
        .then(result => { if (current) setStatuses(result); })
        .catch(() => { if (current) setStatuses({}); })
        .finally(() => { if (current) setLoading(false); });
    };
    void load();
    const timer = window.setInterval(load, 30000);
    const update = () => { void load(); };
    window.addEventListener("assistant-account-changed", update);
    window.addEventListener("focus", update);
    return () => {
      current = false;
      window.clearInterval(timer);
      window.removeEventListener("assistant-account-changed", update);
      window.removeEventListener("focus", update);
    };
  }, [query, revision]);
  return { statuses, loading, reload: () => setRevision(value => value + 1) };
}
