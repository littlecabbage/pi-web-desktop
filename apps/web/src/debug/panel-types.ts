import type { Ref } from "react";
import type { SessionInfo } from "@pi-web-desktop/session-content/types";
import type { DebugPageReading, DebugServerReading } from "./state/poller";
import type { DebugSamples } from "./state/samples";
import type { DebugServerClock } from "./state/time";
import type { DebugTitleOf } from "./state/debug-panel-state";
import type { Translate } from "@pi-web-desktop/i18n/types";

export interface HeldView {
  page: DebugPageReading | null;
  server: DebugServerReading;
  samples: DebugSamples;
}

export interface ViewProps {
  page: DebugPageReading | null;
  server: DebugServerReading;
  /** Round trips of the panel's poll and the sidebar's running poll, newest last. */
  samples?: DebugSamples;
  selectedSessionId: string | null;
  sessions: readonly SessionInfo[];
  copied: boolean;
  onCopy(): void;
  t: Translate;
  /** The panel's element, for the Escape that closes it to tell whether focus was inside. */
  sectionRef?: Ref<HTMLElement>;
}

/** What every part of the view reads. */
export interface Ctx {
  t: Translate;
  /** The browser's clock when the page was read: the page's own times count from it. */
  now: number;
  /** Server times, on the server's clock; null before an answer. */
  clock: DebugServerClock | null;
  /** This page's id: its streams are the filled ones. */
  myHolder: string | null;
  titleOf: DebugTitleOf;
}
