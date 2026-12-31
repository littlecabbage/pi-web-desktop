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
import { MachineIcon, Glyph, StatusMark } from "./MachineIcon";
import { desktopTunnel, type Machine } from "./machines";
import styles from "./machines.module.css";

interface RailProps {
  machines: Machine[];
  results: Health;
  selected?: Machine;
  copy: MachineCopy;
  onLocal: () => void;
  onManage?: () => void;
  onOpen: (machine: Machine) => void;
}

function MachineRail({ machines, selected, results, copy, onLocal, onOpen, onManage }: RailProps) {
  const local: Machine = { address: location.origin, name: copy.local, icon: "laptop", mode: "embed" };
  const items = [local, ...machines];
  const details = useMachineDetails();
  const tipId = useId();
  const active = details.active;
  const target = items.find((item) => item.address === active?.address);
  const result = target && results[target.address];
  return (
    <nav className={styles.rail} aria-label={copy.title}>
      {onManage && <button type="button" className={styles.manage} title={copy.manage} aria-label={copy.manage} onClick={onManage} />}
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
          </>;
          return mode === "tab"
            ? <a key={address} {...props} href={address} target="_blank" rel="noreferrer">
                {label}<Glyph name="external" size={10} />
              </a>
            : <button key={address} {...props} type="button" aria-current={current ? "page" : undefined}
                onClick={machine === local ? onLocal : () => onOpen(machine)}>{label}</button>;
        })}
        {onManage && !machines.length && <button type="button" className={styles.add} title={copy.add} aria-label={copy.add} onClick={onManage} />}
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
export function MachineSidebar({ children, width, onHome, onManage }: {
  children: ReactNode;
  width: number;
  onHome: () => void;
  onManage: () => void;
}) {
  const { locale } = useI18n();
  const copy = machineCopy[locale];
  const railWidth = machineRailWidth();
  const { machines, results, recheck } = useMachines();
  const [active, setActive] = useState<string | null>(null);
  const selected = machines.find((machine) => machine.address === active && machine.mode === "embed");
  const activeResult = selected && results[selected.address];
  const goLocal = () => setActive(null);

  useEffect(() => {
    if (!selected) setActive(null);
  }, [selected]);

  if (!railWidth) return children;

  const railProps = {
    machines, copy, results,
    onOpen: ({ address }: Machine) => {
      const open = desktopTunnel(address);
      if (open) open(address);
      else setActive(address);
    },
  };

  return (
    <div className={styles.split} data-narrow={width < railWidth + 190}>
      <MachineRail {...railProps} onLocal={onHome} onManage={onManage} />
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
    </div>
  );
}
