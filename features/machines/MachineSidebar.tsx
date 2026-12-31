"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { machineLabel } from "./machine-label";
import { useMachineDetails } from "./useMachineDetails";
import { useI18n } from "@/hooks/useI18n";
import { machineRailWidth, useMachines } from "./MachineProvider";
import { machineCopy, type MachineCopy } from "./copy";
import { healthLabel } from "./ConnectionCheck";
import type { Health } from "./health";
import { Dialog } from "./Dialog";
import { Glyph, StatusMark } from "./MachineIcon";
import { machineOpening, type Machine } from "./machines";
import styles from "./machines.module.css";

interface RailProps {
  machines: Machine[];
  results: Health;
  selected?: Machine;
  copy: MachineCopy;
  onLocal: () => void;
  onOpen: (machine: Machine) => void;
}

function MachineRail({ machines, selected, results, copy, onLocal, onOpen }: RailProps) {
  const local: Machine = { address: location.origin, name: copy.local, icon: "laptop", mode: "embed" };
  const items = [local, ...machines];
  const details = useMachineDetails();
  const tipId = useId();
  const active = details.active;
  const target = items.find((item) => item.address === active?.address);
  const result = target && results[target.address];
  const single = items.length === 1;
  return (
    <nav className={styles.rail} data-single={single ? "true" : undefined} aria-label={copy.title}>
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
            <StatusMark state={reading?.state ?? "checking"} />
            <span className={styles.shortName} dir="auto">{machine === local ? name : machineLabel(machine)}</span>
          </>;
          return mode === "tab"
            ? <a key={address} {...props} href={address} target="_blank" rel="noreferrer">
                {label}<Glyph name="external" size={10} />
              </a>
            : <button key={address} {...props} type="button" aria-current={current ? "page" : undefined}
                onClick={machine === local ? onLocal : () => onOpen(machine)}>{label}</button>;
        })}
      </div>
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
export function MachineSidebar({ children, onHome }: {
  children: ReactNode;
  width?: number;
  onHome: () => void;
  onManage?: () => void;
}) {
  const { locale } = useI18n();
  const copy = machineCopy[locale];
  const railWidth = machineRailWidth();
  const { machines, results, recheck } = useMachines();
  const [active, setActive] = useState<string | null>(null);
  const current = machines.find((machine) => machine.address === active);
  const opening = current && machineOpening(current);
  const selected = opening?.mode === "embed" ? current : undefined;
  const openWindow = opening?.openWindow;
  const activeResult = selected && results[selected.address];
  const goLocal = () => setActive(null);

  useEffect(() => {
    if (!selected) setActive(null);
  }, [selected]);

  if (!railWidth) return children;

  const railProps = {
    machines, copy, results,
    onOpen: (machine: Machine) => {
      const opening = machineOpening(machine);
      if (opening.mode === "desktopWindow" && opening.openWindow) opening.openWindow();
      else setActive(machine.address);
    },
  };

  const single = machines.length === 0;
  return (
    <div className={styles.split} data-single={single ? "true" : undefined}>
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
              {/* Cross-origin framing failures need not fire an iframe error event. */}
              {openWindow && (
                <button type="button" className={styles.openWindow} onClick={openWindow}
                  title={copy.desktopWindow} aria-label={copy.desktopWindow}>
                  <Glyph name="desktopWindow" /><b>{copy.desktopWindow}</b>
                </button>
              )}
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
    </div>
  );
}
