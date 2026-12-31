"use client";

import { Component, Suspense, useEffect, useSyncExternalStore, type ReactNode } from "react";
import { createComponentHost } from "./client";
import { webComponents } from "./manifest.generated";

const host = createComponentHost(webComponents);

export function useComponentSettings() {
  const slots = useSyncExternalStore(host.subscribe, host.snapshot, host.serverSnapshot);
  return { slots, setEnabled: host.setEnabled };
}

class PanelBoundary extends Component<{ id: string; children: ReactNode }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    host.fail(this.props.id);
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export function ComponentHost() {
  const { slots } = useComponentSettings();
  useEffect(() => host.start(), []);
  return slots.map(({ id, Panel }) => Panel ? (
    <PanelBoundary key={id} id={id}>
      <Suspense fallback={null}><Panel /></Suspense>
    </PanelBoundary>
  ) : null);
}
