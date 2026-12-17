import type { Overview, Setup } from "@/lib/model";
import type { CardOpenOptions } from "@/lib/routes";
import { overlayDefinition, type Overlay } from "@/lib/overlays";
import { NextCategoryDialog, NextCreateCardDialog } from "@/components/NextBoardDialogs";
import { NextBriefPanel, NextCommandPalette } from "@/components/NextOverlays";
import { NextSetupWizard } from "@/components/NextSetupWizard";
import { NextDialog, NextDrawer } from "@/components/next-ui";

interface Props {
  overlay?: Overlay; close: () => void;
  overview?: Overview; setup?: Setup;
  category: string;
  refresh: () => Promise<void>; changed: () => Promise<void>;
  openCard: (id: string, options?: CardOpenOptions) => void; openCreate: (tab?: "card" | "schedule") => void;
  openCalendarCreate?: () => void;
  routeTab?: string;
  setCategory: (category: string) => void;
  view: string; cardId?: string;
}

/** 侧边抽屉与模态弹窗。页面内容不放这里：它们属于五个固定区域。 */
export function WorkbenchOverlays({ overlay, close, overview, setup, category,
  refresh, changed, openCard, openCreate, openCalendarCreate, routeTab, setCategory, view, cardId }: Props) {
  const definition = overlayDefinition(overlay, { overview: !!overview });
  if (!overlay || !definition) return null;

  if (overlay === "create" && overview) {
    return <NextCreateCardDialog
      categories={overview.categories}
      initialCategory={category.startsWith("@") ? undefined : category}
      onClose={close}
      onDone={async id => { await refresh(); close(); openCard(id); }}
    />;
  }

  if (overlay === "category" && overview) {
    return <NextCategoryDialog
      categories={overview.categories}
      onClose={close}
      onDone={async () => { setCategory("@all"); await changed(); }}
    />;
  }

  const startWith = (next?: "card" | "schedule") => {
    close();
    if (next === "schedule") {
      if (openCalendarCreate) openCalendarCreate();
      else location.hash = "#/calendar";
    } else if (next === "card") {
      openCreate("card");
    }
  };

  if (overlay === "brief") {
    return <NextDrawer key={overlay} open title={definition.title} onClose={close} data-feature="SHELL-02.02 SHELL-03.01">
      <NextBriefPanel overview={overview} model={setup?.background_model_label} refresh={refresh} />
    </NextDrawer>;
  }
  if (overlay === "palette") {
    return <NextDialog key={overlay} title={definition.title} onClose={close} wide className="next-modal-dialog-palette" data-feature="SHELL-02.02 SHELL-04.01">
      <NextCommandPalette view={view} cardId={cardId} routeTab={routeTab} refresh={refresh} viewResult={id => openCard(id, { highlight: "progress" })} />
    </NextDialog>;
  }
  if (overlay === "setup") {
    return <NextDialog key={overlay} title={definition.title} onClose={close} wide data-feature="SHELL-02.02 SHELL-05.01">
      <NextSetupWizard setup={setup} refresh={refresh} startWith={startWith} />
    </NextDialog>;
  }

  return null;
}
