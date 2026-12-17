import type { PointerEvent as ReactPointerEvent, ReactNode } from "react";
import type { ActiveDrag, DragPayload } from "@/components/BoardDrag";
import type { Agent, Category, Overview, Project, Setup } from "@/lib/model";
import type { Overlay } from "@/lib/overlays";
import type { CardHighlight, CardOpenOptions, Region } from "@/lib/routes";

export interface ShellPageProps {
  title: string;
  back?: boolean;
  headerActions?: ReactNode;
  activeRegion: Region;
  cardId?: string;
  candidateCount?: number;
  openTool: (id: Overlay) => void;
  error?: string;
  loading?: boolean;
  refresh: () => Promise<void>;
  children: ReactNode;
}

export interface BoardPageProps {
  overview: Overview;
  pins: string[];
  ordering: string[];
  ongoingOrdering: string[];
  category: string;
  setCategory: (value: string) => void;
  status: string;
  search: string;
  openCard: (id: string, options?: CardOpenOptions) => void;
  pinCard: (id: string) => void;
  unpinCard: (id: string) => void;
  completeCard: (card: Project) => void;
  openCreate: (tab?: "card" | "schedule") => void;
  openCategoryOverlay: () => void;
  activeDrag?: ActiveDrag;
  beginDrag: (payload: DragPayload, event: ReactPointerEvent<HTMLElement>) => void;
  onMoveCard?: (kind: "pins" | "ongoing", ids: string[], from: number, to: number) => void;
}

export interface CardPageProps {
  card?: Project;
  overview: Overview;
  openDesk: (id?: string, runId?: string) => void;
  selectedAssistantKeys?: string[];
  dispatchFirst?: boolean;
  /** 每次带着「看结果」意图（?highlight=progress）到达，序号加一；0 表示没有。展开进展记录并高亮新加的那条。 */
  highlightSeq?: number;
  /** 打开命令面板（里面有「派单进展」，回答提问、确认回写都在那里）。 */
  openPalette?: () => void;
  calendarRevision: number;
  dispatchRevision: number;
  openCalendarEntry: (entryId: string) => void;
  refresh: () => Promise<void>;
  refreshDispatch: () => Promise<void>;
  close: () => void;
  pinned: boolean;
  pinDisabled: boolean;
  onPin: (checked: boolean) => void;
  headerSlot?: HTMLDivElement | null;
}

export interface DispatchPageProps {
  projects: Project[];
  /** 助手目录（模型、推理强度选项），时间线「下一轮换模型」用。 */
  agents?: Agent[];
  cardId: string;
  runId: string;
  open: (id?: string, runId?: string) => void;
  openCard: (id: string, options?: CardOpenOptions) => void;
  /** 刷新总览：在时间线里确认回写后，行动卡跟着更新。 */
  refresh: () => Promise<void>;
}

export interface CalendarPageProps {
  categories: Category[];
  cards: Project[];
  zone?: string;
  revision: number;
  creating: boolean;
  closeCreate: () => void;
  locate: string;
  clearLocation: () => void;
  openCard: (id: string) => void;
  categoryDeleted: () => Promise<void>;
}

export interface InboxPageProps {
  overview: Overview;
  setup?: Setup;
  candidateMessage: string;
  setCandidateMessage: (message: string) => void;
  refresh: () => Promise<void>;
  openCard: (id: string, options?: CardOpenOptions) => void;
  openEntry: (id: string) => void;
  openSettings: () => void;
  headerSlot?: HTMLDivElement | null;
}

export interface SettingsPageProps {
  setup?: Setup;
  refresh: () => Promise<void>;
  tab?: string;
}
