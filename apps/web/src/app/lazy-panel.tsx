import { lazy, Suspense, type ComponentType } from "react";
import { loadPagePart } from "@web/app/page-part";

// Keep the rest of the workspace visible and mounted while this panel loads.
export function lazyPanel<Props extends object>(load: () => Promise<ComponentType<Props>>) {
  const Panel = lazy(async () => ({ default: await loadPagePart(load) }));
  return function PanelBoundary(props: Props) {
    return <Suspense fallback={null}><Panel {...props} /></Suspense>;
  };
}
