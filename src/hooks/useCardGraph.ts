import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import type { Graph, Project } from "@/lib/model";

const emptyGraph: Graph = { version: 1, nodes: [], edges: [] };

export function useCardGraph(card: Project, refresh: () => Promise<void>) {
  const [graph, setGraph] = useState<Graph>(card.action_graph || emptyGraph);
  const [saving, setSaving] = useState(false);
  const [graphError, setGraphError] = useState("");
  /** 保存失败后，界面上还留着用户选的值；在重试成功前不用服务器旧值覆盖，也不假装已保存。 */
  const [unsaved, setUnsaved] = useState(false);
  const graphQueue = useRef(Promise.resolve());
  const graphFailed = useRef(false);
  const graphRef = useRef(graph);
  const graphRevision = useRef(0);

  useEffect(() => {
    if (saving || unsaved) return;
    graphRef.current = card.action_graph || emptyGraph;
    setGraph(graphRef.current);
  }, [card.action_graph, saving, unsaved]);

  function saveGraph(change: (graph: Graph) => Graph) {
    const next = change(graphRef.current);
    graphRef.current = next;
    setGraph(next);
    setSaving(true);
    setGraphError("");
    const revision = ++graphRevision.current;
    graphQueue.current = graphQueue.current.then(async () => {
      try {
        await api.saveProject({ action: "update", id: card.id, action_graph: next });
        graphFailed.current = false;
        if (revision === graphRevision.current) { setGraphError(""); setUnsaved(false); }
      } catch (error) {
        graphFailed.current = true;
        setGraphError(error instanceof Error ? error.message : String(error));
        if (revision === graphRevision.current) setUnsaved(true);
      } finally {
        if (revision === graphRevision.current) {
          // 失败时不刷新：服务器上还是旧值，刷新只会再报一次错并把界面退回去。
          if (!graphFailed.current) await refresh();
          if (revision === graphRevision.current) setSaving(false);
        }
      }
    });
  }

  /** 重试提交用户刚才选的值（界面上现有的图），不是服务器上的旧值。 */
  const retrySave = () => saveGraph(() => graphRef.current);
  const waitForSave = () => graphQueue.current;
  const ensureSaved = async () => {
    await waitForSave();
    if (graphFailed.current) throw new Error("步骤保存失败，请先修正步骤再派单。");
  };
  return { graph, saving, graphError, retrySave, saveGraph, waitForSave, ensureSaved };
}
