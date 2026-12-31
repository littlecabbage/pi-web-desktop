"use client";

import { Component, Suspense, useEffect, useSyncExternalStore, type ReactNode } from "react";
import { createComponentHost } from "./client";
import { webComponents } from "./manifest.generated";

const host = createComponentHost(webComponents);

export function useComponentSettings() {
  const slots = useSyncExternalStore(host.subscribe, host.snapshot, host.serverSnapshot);
  return { slots, setEnabled: host.setEnabled };
}

function activeTurnRail() {
  return host.snapshot().find(slot => slot.contributions?.TurnRail);
}

export function useTurnRail() {
  const slot = useSyncExternalStore(host.subscribe, activeTurnRail, () => undefined);
  const Rail = slot?.contributions?.TurnRail;
  return slot && Rail ? { id: slot.id, Rail } : undefined;
}

export function activeSettingsPages(slots = host.snapshot()) {
  return slots.flatMap(({ id, contributions }) => contributions?.settings
    ? [{ componentId: id, ...contributions.settings }]
    : []);
}

export function canImportComponentData(key: string) {
  return host.snapshot().some(slot => slot.contributions?.importKeys?.includes(key));
}

export class ComponentBoundary extends Component<{ id: string; children: ReactNode }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    host.fail(this.props.id);
  }

  render() {
    return this.state.failed ? null : <Suspense fallback={null}>{this.props.children}</Suspense>;
  }
}

export function ComponentSidebar({ onLocal }: { onLocal(): void }) {
  const { slots } = useComponentSettings();
  return slots.map(({ id, contributions }) => {
    const Sidebar = contributions?.Sidebar;
    return Sidebar ? <ComponentBoundary key={id} id={id}><Sidebar onLocal={onLocal} /></ComponentBoundary> : null;
  });
}

export function ComponentGeneralSettings() {
  const { slots } = useComponentSettings();
  return slots.map(({ id, contributions }) => {
    const Setting = contributions?.GeneralSetting;
    return Setting ? <ComponentBoundary key={id} id={id}><Setting /></ComponentBoundary> : null;
  });
}

export function ComponentHost() {
  const { slots } = useComponentSettings();
  useEffect(() => host.start(), []);
  return slots.map(({ id, contributions }) => {
    const Panel = contributions?.Panel;
    return Panel ? <ComponentBoundary key={id} id={id}><Panel /></ComponentBoundary> : null;
  });
}
