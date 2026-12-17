import { useRef, useState, type ReactNode } from "react";
import { AlertCircle } from "lucide-react";
import { uiText } from "@/lib/utils";

export function Notice({ children, error }: { children: ReactNode; error?: boolean }) {
  return <p role={error ? "alert" : "status"} className={error ? "flex items-start gap-2 rounded-md bg-danger-soft px-3 py-2 text-sm text-danger" : "rounded-md bg-fill px-3 py-2 text-sm text-ink-secondary"}>
    {error && <AlertCircle className="mt-0.5 size-4 shrink-0" />}{typeof children === "string" ? uiText(children) : children}
  </p>;
}

export function useAction<Operation extends string = never>() {
  const running = useRef(false);
  const [busy, setBusy] = useState(false);
  const [operation, setOperation] = useState<Operation>();
  const [error, setError] = useState("");
  const run = async (action: () => Promise<void>, operation?: Operation) => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setOperation(operation);
    setError("");
    try { await action(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
    finally { running.current = false; setBusy(false); setOperation(undefined); }
  };
  return { busy, operation, error, run };
}
