"use client";

import type { WebComponent } from "@pi-web-desktop/component-sdk/web";
import PromptOptimizer from "./PromptOptimizer";
import { PromptModelSettings } from "./PromptModelSettings";

export default {
  activate({ signal }) {
    return {
      ComposerAction: (props) => <PromptOptimizer {...props} signal={signal} />,
      Personalization: { order: 20, Section: PromptModelSettings },
    };
  },
} satisfies WebComponent;
