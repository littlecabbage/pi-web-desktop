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
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        {icon === "server" && <>
          <rect x="3" y="3.5" width="18" height="7" rx="1.8" fill="var(--soft)" />
          <rect x="3" y="13.5" width="18" height="7" rx="1.8" fill="var(--soft)" />
          <path d="M6.6 7h.1m-.1 10h.1M14 7h3.4M14 17h3.4" />
        </>}
        {icon === "desktop" && <>
          <rect x="2.8" y="3.5" width="18.4" height="13.4" rx="1.8" fill="var(--soft)" />
          <path d="M12 17v4m-4 0h8" />
        </>}
        {icon === "cloud" && <>
          <path fill="var(--soft)" d="M7 19h10a5 5 0 0 0 .2-10A6.5 6.5 0 0 0 4.6 10 4.7 4.7 0 0 0 7 19Z" />
          <path d="m9 10 2.5 2.5L9 15m4 0h3" />
        </>}
        {icon === "laptop" && <>
          <rect x="3.5" y="3.5" width="17" height="13" rx="1.8" fill="var(--soft)" />
          <path d="m4 16.5-2.3 3A.7.7 0 0 0 2.3 21h19.4a.7.7 0 0 0 .6-1.5l-2.3-3M8 8l2.5 2.5L8 13m5 0h3" />
        </>}
      </svg>
      {state && <StatusMark state={state} />}
    </span>
  );
}

const paths = {
  pulse: "M2 12h5l3-8 4 16 3-8h5",
  plus: "M12 5v14M5 12h14",
  close: "M6 6l12 12M6 18 18 6",
  remote: "M8 15H3a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v3M7 18H4m2-3v3M10 9h11a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H10a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1ZM15.5 19v3M12 22h7",
  sort: "M6.5 20V4M2 8.5 6.5 4 11 8.5M17.5 4v16M13 15.5l4.5 4.5 4.5-4.5",
  grip: "M9 5h.1M15 5h.1M9 12h.1M15 12h.1M9 19h.1M15 19h.1",
  up: "m6 15 6-6 6 6",
  down: "m6 9 6 6 6-6",
  lock: "M6 10h12a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1ZM8 10V7a4 4 0 0 1 8 0v3m-4 4v3",
  retry: "M20 10a8 8 0 1 0-.6 6M20 4v6h-6",
  alert: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 7v6m0 3.5v.1",
  external: "M14 4h6v6m0-6L10 14M9 5H5a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1v-4",
  desktopWindow: "M9 3h11a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1ZM8 7h13M5 8H4a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1v-1",
  embed: "M4 4h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1ZM3 9h18M8 9v11",
  shield: "M12 3 4 6v6q0 6 8 10 8-4 8-10V6zM9 12l2 2 4-5",
  trash: "M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15m-9 5v5m4-5v5",
  check: "m5 12 4 4L19 6",
  back: "M20 12H4m7-7-7 7 7 7",
};
export function Glyph({ name, size = 16 }: { name: keyof typeof paths; size?: number }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={name === "grip" ? 3 : 1.8} strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]} /></svg>;
}
