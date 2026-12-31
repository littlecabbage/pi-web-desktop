"use client";

import type { ComposerActionProps } from "@pi-web-desktop/component-sdk/web";
import { ComponentBoundary, useComponentSettings } from "./ComponentHost";

export function ComposerActions(props: ComposerActionProps) {
  const { slots } = useComponentSettings();
  return slots.map(({ id, contributions }) => {
    const Action = contributions?.ComposerAction;
    return Action ? <ComponentBoundary id={id} key={id}><Action {...props} /></ComponentBoundary> : null;
  });
}
