"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { machineLabel } from "./machine-label";
import { useMachineDetails } from "./useMachineDetails";
import { useI18n } from "@/hooks/useI18n";
import { getBrowserStorage } from "@/lib/browser-storage";
import { machineCopy, type MachineCopy } from "./copy";
import { healthLabel, shortLabel } from "./ConnectionCheck";
import type { Health } from "./health";
import { useMachineHealth } from "./useMachineHealth";
import { Dialog } from "./Dialog";
import { MachineIcon, Glyph, StatusMark } from "./MachineIcon";
import { MachineSettings } from "./MachineSettings";
import { MACHINE_KEY, readMachines, storeMachines, type Machine } from "./machines";
import styles from "./machines.module.css";

const MACHINE_RAIL_WIDTH = 60;

// A Pi Web shown inside another Pi Web already has the parent's machine rail.
export function machineRailWidth() {
  return typeof window !== "undefined" && window.self === window.top ? MACHINE_RAIL_WIDTH : 0;
}

interface RailProps {
  machines: Machine[];
  results: Health;
  selected?: Machine;
  copy: MachineCopy;
  onLocal: () => void;
  onOpen: (machine: Machine) => void;
  onSettings: (item: Machine | null) => void;
}

function MachineRail({ machines, selected, results, copy, onLocal, onOpen, onSettings }: RailProps) {
  const local: Machine = { address: location.origin, name: copy.local, icon: "laptop", mode: "embed" };
  const items = [local, ...machines];
  const details = useMachineDetails();
  const tipId = useId();
  const active = details.active;
  const target = items.find((item) => item.address === active?.address);
  const result = target && results[target.address];
  return (
    <nav className={styles.rail} aria-label={copy.title}>
      <button type="button" className={styles.manage} title={copy.manage} aria-label={copy.manage} onClick={() => onSettings(selected ?? machines[0] ?? null)}>
        <Glyph name="settings" size={20} />
      </button>
      <div className={styles.shortcuts}>
        {items.map((machine) => {
          const { address, name, mode } = machine;
          const reading = results[address];
          const current = selected ? selected === machine : machine === local;
          const props = {
            ...details.bind(address),
            "aria-label": [machine === local && selected ? copy.back : name, address, healthLabel(copy, reading),
              mode === "tab" ? copy.external : null].filter(Boolean).join(" · "),
            "aria-describedby": target === machine ? tipId : undefined,
          };
          const label = <>
            <MachineIcon icon={machine.icon} state={reading?.state ?? "checking"} />
            <span className={styles.shortName} dir="auto">{machine === local ? name : machineLabel(machine)}</span>
            <small data-state={reading?.state}>{shortLabel(copy, reading)}</small>
          </>;
          return mode === "tab"
            ? <a key={address} {...props} href={address} target="_blank" rel="noreferrer">
                {label}<Glyph name="external" size={10} />
              </a>
            : <button key={address} {...props} type="button" aria-current={current ? "page" : undefined}
                onClick={machine === local ? onLocal : () => onOpen(machine)}>{label}</button>;
        })}
      </div>
      <button type="button" className={styles.plus} title={copy.add} aria-label={copy.add} onClick={() => onSettings(null)}>
        <Glyph name="plus" size={20} />
      </button>
      {active && target && createPortal(
        <div ref={details.card} role="tooltip" id={tipId} className={styles.details}
          onPointerEnter={details.onCardEnter} onPointerLeave={details.onCardLeave}>
          <div className={styles.detailTitle}>
            <strong dir="auto">{target.name}</strong>
            <span className={styles.status} data-state={result?.state ?? "checking"}>
              <StatusMark state={result?.state ?? "checking"} />{healthLabel(copy, result)}
            </span>
          </div>
          <div dir="ltr" className={styles.origin}>{target.address}</div>
          {result && <time dateTime={new Date(result.checkedAt).toISOString()}>
            <Glyph name="pulse" />{copy.lastCheck} {new Date(result.checkedAt).toTimeString().slice(0, 8)}
          </time>}
        </div>,
        active.anchor.closest("dialog") ?? document.body,
      )}
    </nav>
  );
}

// Probes share no session state. Only an explicit selection creates a frame.
export function MachineSidebar({ children, width, onHome }: {
  children: ReactNode;
  width: number;
  onHome: () => void;
}) {
  const { locale } = useI18n();
  const copy = machineCopy[locale];
  const standalone = machineRailWidth() > 0;
  const [machines, setMachines] = useState(() => standalone ? readMachines(getBrowserStorage(), location.origin) : []);
  const [active, setActive] = useState<string | null>(null);
  const [editor, setEditor] = useState<{ item: Machine | null } | null>(null);
  const selected = machines.find((machine) => machine.address === active && machine.mode === "embed");
  const { results, recheck } = useMachineHealth(machines, standalone);
  const activeResult = selected && results[selected.address];
  const goLocal = () => setActive(null);

  useEffect(() => {
    if (!standalone || editor) return;
    const sync = () => {
      const next = readMachines(getBrowserStorage(), location.origin);
      setMachines(next);
      setActive((current) => next.some((machine) => machine.address === current && machine.mode === "embed") ? current : null);
    };
    const onStorage = (event: StorageEvent) => {
      if (!event.key || event.key === MACHINE_KEY) sync();
    };
    sync();
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [editor, standalone]);

  if (!standalone) return children;

  function commit(next: Machine[]) {
    return storeMachines(getBrowserStorage(), next);
  }
  const railProps = {
    machines, copy, results, onOpen: (machine: Machine) => setActive(machine.address),
    onSettings: (item: Machine | null) => setEditor({ item }),
  };

  return (
    <div className={styles.split} data-narrow={width < MACHINE_RAIL_WIDTH + 190}>
      <MachineRail {...railProps} onLocal={onHome} />
      <div className={styles.original}>{children}</div>
      {selected && (
        <Dialog className={styles.remote} label={selected.name} onCancel={goLocal}>
          <MachineRail {...railProps} selected={selected} onLocal={goLocal} />
          <div className={styles.remoteView}>
            <header className={styles.header}>
              <button type="button" onClick={goLocal} className={styles.round} title={copy.back} aria-label={copy.back}><Glyph name="back" /></button>
              <strong dir="auto">{selected.name}</strong>
              <span dir="ltr">{selected.address}</span>
              <button type="button" className={styles.status} title={copy.test}
                data-state={activeResult?.state ?? "checking"}
                disabled={!activeResult} onClick={() => recheck(selected.address)}>
                <StatusMark state={activeResult?.state ?? "checking"} />
                {healthLabel(copy, activeResult)}
              </button>
              <a href={selected.address} target="_blank" rel="noreferrer" aria-label={copy.external} title={copy.external}>
                <Glyph name="external" /><b>{copy.external}</b>
              </a>
            </header>
            {location.protocol === "https:" && selected.address.startsWith("http:")
              ? <p>{copy.unavailable}</p>
              : <iframe key={selected.address} src={selected.address} title={selected.name} referrerPolicy="no-referrer"
                  sandbox="allow-scripts allow-same-origin allow-forms allow-downloads allow-modals allow-popups allow-popups-to-escape-sandbox" />}
          </div>
        </Dialog>
      )}
      {editor && (
        <MachineSettings copy={copy} results={results} recheck={recheck} initial={editor.item} machines={machines} commit={commit} close={() => setEditor(null)}
          onLocal={() => { setEditor(null); goLocal(); }} />
      )}
    </div>
  );
}
