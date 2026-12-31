"use client";

import { lazy } from "react";
import type { WebComponent } from "@pi-web-desktop/component-sdk/web";

const TurnRail = lazy(() => import("./TurnNavRail").then(module => ({ default: module.TurnNavRail })));

export default {
  activate() {
    return { TurnRail };
  },
} satisfies WebComponent;
