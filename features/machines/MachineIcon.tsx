import type { Machine } from "./machines";
import type { HealthState } from "./health";
import styles from "./machines.module.css";

export function StatusMark({ state }: { state: HealthState }) {
  return (
    <svg className={styles.mark} data-state={state} aria-hidden="true" width="12" height="12"
      viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
      {state === "online" && <circle cx="6" cy="6" r="4" fill="currentColor" stroke="none" />}
      {state === "idle" && <circle cx="6" cy="6" r="3.6" />}
      {state === "checking" && <path d="M6 1.5a4.5 4.5 0 1 1-4.5 4.5" />}
      {state === "slow" && <>
        <path d="M5 1.7q1-1.8 2 0l4.5 8q.8 1.4-.9 1.4H1.4q-1.7 0-.9-1.4z" fill="currentColor" stroke="none" />
        <path d="M6 4.3v2.3M6 9v.01" stroke="var(--bg)" />
      </>}
      {state === "timeout" && <><circle cx="6" cy="6" r="4.8" /><path d="M6 3.5V6l1.6 1" /></>}
      {state === "blocked" && <><circle cx="6" cy="6" r="4.8" /><path d="M3 9l6-6" /></>}
      {state === "unreachable" && <>
        <circle cx="6" cy="6" r="5.5" fill="currentColor" stroke="none" />
        <path d="m4.3 4.3 3.4 3.4m-3.4 0 3.4-3.4" stroke="var(--bg)" />
      </>}
    </svg>
  );
}

export function MachineIcon({ icon, state }: { icon: Machine["icon"]; state?: HealthState }) {
  return (
    <span className={styles.device} aria-hidden="true">
      <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
        {icon === "server" && <>
          <rect x="3" y="3.5" width="18" height="7" rx="2" />
          <rect x="3" y="13.5" width="18" height="7" rx="2" />
          <path d="M6.5 7h.5m-.5 10h.5" strokeWidth="2" />
        </>}
        {icon === "desktop" && <>
          <rect x="2.5" y="3.5" width="19" height="13.5" rx="2" />
          <path d="M12 17v4m-4 0h8" />
        </>}
        {icon === "cloud" && <path d="M7 18.5h10a4.75 4.75 0 1 0-.2-9.5A6.5 6.5 0 0 0 4.2 11a4 4 0 0 0 2.8 7.5Z" />}
        {icon === "laptop" && <path d="M4 16.5V6a1.75 1.75 0 0 1 1.75-1.75h12.5A1.75 1.75 0 0 1 20 6v10.5M2 16.5h20l-1 2a2 2 0 0 1-1.8 1H4.8a2 2 0 0 1-1.8-1Z" />}
      </svg>
      {state && <StatusMark state={state} />}
    </span>
  );
}

const paths = {
  pulse: "M2 12h5l3-8 4 16 3-8h5",
  plus: "M12 5v14M5 12h14",
  close: "M6 6l12 12M6 18 18 6",
  settings: "M3 7h9m5 0h4M3 17h4m5 0h9M17 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0ZM12 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z",
  external: "M14 4h6v6m0-6L10 14M9 5H5a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1v-4",
  embed: "M4 4h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1ZM3 9h18M8 9v11",
  shield: "M12 3 4 6v6q0 6 8 10 8-4 8-10V6zM9 12l2 2 4-5",
  trash: "M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15m-9 5v5m4-5v5",
  check: "m5 12 4 4L19 6",
  back: "M20 12H4m7-7-7 7 7 7",
};
export function Glyph({ name, size = 16 }: { name: keyof typeof paths; size?: number }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]} /></svg>;
}
