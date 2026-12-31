"use client";

import type { WebComponent } from "@pi-web-desktop/component-sdk/web";
import { GitGraph } from "./GitGraph";

export default {
  activate({ signal }) {
    return { GitSection: props => <GitGraph key={props.cwd} {...props} signal={signal} /> };
  },
} satisfies WebComponent;
