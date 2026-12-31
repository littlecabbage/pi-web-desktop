"use client";

import type { SessionTitleActionProps } from "@pi-web-desktop/component-sdk/web";
import { ComponentBoundary, useComponentSettings } from "./ComponentHost";

export function SessionTitleActions(props: SessionTitleActionProps) {
  const { slots } = useComponentSettings();
  return slots.map(({ id, contributions }) => {
    const Action = contributions?.SessionTitleAction;
    return Action ? (
      <ComponentBoundary key={id} id={id}>
        <Action {...props} />
      </ComponentBoundary>
    ) : null;
  });
}
