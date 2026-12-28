import { useEffect, useRef } from "react";
import type { MachineCopy } from "./copy";
import { probeMachine, TIMEOUT_MS, type Measurement } from "./health";
import { Glyph, StatusMark } from "./MachineIcon";
import { suggestedOrigin } from "./machines";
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
export function ConnectionCheck({ address, input, saved, reading, onDraft, recheck, copy, invalid, onInvalid, onCorrect, hintId }: {
  input: string;
  invalid: boolean;
  onInvalid: () => void;
  onCorrect: (address: string) => void;
  hintId: string;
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

  const correction = invalid ? suggestedOrigin(input) : null;
  const failure = state === "unreachable" || state === "timeout" || state === "blocked";
  async function test() {
    if (!address) {
      onInvalid();
      return;
    }
    if (saved) return recheck(address);
    const controller = new AbortController();
    request.current = controller;
    onDraft("checking");
    const measurement = await probeMachine(address, controller.signal);
    if (measurement && !controller.signal.aborted) onDraft(measurement);
  }

  return (
    <div className={styles.test}>
      <button type="button" onClick={test} disabled={checking}>
        {checking ? <StatusMark state="checking" /> : <Glyph name={failure ? "retry" : "pulse"} />}
        {checking ? copy.checking : failure ? copy.retry : copy.test}
      </button>
      {invalid ? (
        <div role="alert" id={hintId} className={styles.invalidAddress}>
          <p><Glyph name="alert" />{correction ? copy.removePath : copy.invalid}</p>
          {correction && <button type="button" onClick={() => onCorrect(correction)}>
            {copy.replace} <bdi dir="ltr">{correction}</bdi>
          </button>}
        </div>
      ) : (
        <div role="status" className={styles.feedback} data-state={state} title={copy.probeHint}>
          {state === "idle" ? copy.addressHint : <>
            <span className={styles.status} data-state={state}>
              <StatusMark state={state} />{state === "unreachable" ? copy.connectionFailed : healthLabel(copy, result)}
            </span>
            {result && <time dateTime={new Date(result.checkedAt).toISOString()}>
              {copy.lastCheck} {new Date(result.checkedAt).toTimeString().slice(0, 8)}
            </time>}
            {failure && <p>{state === "timeout" ? copy.timeoutHint.replace("{s}", String(TIMEOUT_MS / 1000))
              : state === "blocked" ? copy.blockedHint : copy.unreachableHint}</p>}
          </>}
        </div>
      )}
    </div>
  );
}
