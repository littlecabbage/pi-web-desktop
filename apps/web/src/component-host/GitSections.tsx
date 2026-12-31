"use client";

import type { GitSectionProps } from "@pi-web-desktop/component-sdk/web";
import { ComponentBoundary, useComponentSettings } from "./ComponentHost";

export function useHasGitSection() {
  const { slots } = useComponentSettings();
  return slots.some(({ contributions }) => !!contributions?.GitSection);
}

export function GitSections(props: GitSectionProps) {
  const { slots } = useComponentSettings();
  return slots.map(({ id, contributions }) => {
    const Section = contributions?.GitSection;
    return Section ? (
      <ComponentBoundary key={id} id={id}>
        <Section {...props} />
      </ComponentBoundary>
    ) : null;
  });
}
