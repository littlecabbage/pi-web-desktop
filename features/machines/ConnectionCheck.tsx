import { useEffect, useRef } from "react";
import type { MachineCopy } from "./copy";
import { probeMachine, type Measurement } from "./health";
import { StatusMark } from "./MachineIcon";
import styles from "./machines.module.css";

// Keep the number and its Latin unit together in right-to-left labels.
function latencyLabel(latency: number) {
  return "\u2066" + latency + " ms\u2069";
}

export function healthLabel(copy: MachineCopy, result?: Measurement) {
  if (!result) return copy.checking;
  return copy[result.state] + (result.latency ? " · " + latencyLabel(result.latency) : "");
}

export function shortLabel(copy: MachineCopy, result?: Measurement) {
  return result?.latency ? latencyLabel(result.latency) : healthLabel(copy, result);
}

// Remount on address changes so a draft can never display another host's result.
export function ConnectionCheck({ address, saved, reading, onDraft, recheck, copy }: {
  address: string | null;
  saved: boolean;
  reading?: Measurement | "checking";
  onDraft: (result: Measurement | "checking") => void;
  recheck: (address: string) => void;
  copy: MachineCopy;
}) {
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  const result = reading === "checking" ? undefined : reading;
  const checking = reading === "checking";
  const state = result?.state ?? (checking ? "checking" : "idle");

  async function test() {
    if (!address) return;
    if (saved) return recheck(address);
    const controller = new AbortController();
    request.current = controller;
    onDraft("checking");
    const measurement = await probeMachine(address, controller.signal);
    if (measurement && !controller.signal.aborted) onDraft(measurement);
  }

  return (
    <div className={styles.test}>
      <div role="status" title={copy.probeHint}>
        <span className={styles.status} data-state={state}>
          <StatusMark state={state} />{result ? healthLabel(copy, result) : copy[state]}
        </span>
        {result && <time dateTime={new Date(result.checkedAt).toISOString()}>
          {copy.lastCheck} {new Date(result.checkedAt).toTimeString().slice(0, 8)}
        </time>}
      </div>
      <button type="button" onClick={test} disabled={!address || checking}>{copy.test}</button>
    </div>
  );
}
