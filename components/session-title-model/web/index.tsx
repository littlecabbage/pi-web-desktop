"use client";

import type { WebComponent } from "@pi-web-desktop/component-sdk/web";
import { SessionTitleAction } from "./SessionTitleAction";
import { TitleModelSettings } from "./TitleModelSettings";

export default {
  activate({ signal }) {
    return {
      SessionTitleAction: (props) => <SessionTitleAction {...props} signal={signal} />,
      Personalization: { order: 10, Section: TitleModelSettings },
    };
  },
} satisfies WebComponent;
