"use client";

import { shortLabel } from "./ConnectionCheck";
import type { MachineCopy } from "./copy";
import type { Health } from "./health";
import { machineLabel } from "./machine-label";
import type { Machine } from "./machines";
import { useMachineOrder } from "./useMachineOrder";
import { Glyph, MachineIcon } from "./MachineIcon";
import styles from "./machines.module.css";

interface Props {
  copy: MachineCopy;
  order: Machine[];
  results: Health;
  dirty: boolean;
  error: string | null;
  onChange: (next: Machine[]) => void;
  onCancel: () => void;
  onSave: () => void;
}

export function MachineOrder({ copy, order, results, dirty, error, onChange, onSave, onCancel }: Props) {
  const { preview, start, move, dragging, highlighted, listProps } = useMachineOrder(order, onChange);
  const local: Machine = { name: copy.local, address: location.origin, icon: "laptop", mode: "embed" };

  return (
    <section className={styles.order}>
      <div className={styles.orderContent}>
        <h2>{copy.sortTitle}</h2>
        <p>{copy.sortHint}</p>
        <div className={styles.orderColumns}>
          <div className={styles.orderPreview}>
            <h3>{copy.preview}</h3>
            <div className={styles.previewRail}>
              {[local, ...preview].map((item) => (
                <div key={item.address} className={styles.preview} data-local={item === local}>
                  <MachineIcon icon={item.icon} state={results[item.address]?.state ?? "checking"} />
                  <span className={styles.shortName} dir="auto">{item === local ? copy.local : machineLabel(item)}</span>
                  <small data-state={results[item.address]?.state}>{shortLabel(copy, results[item.address])}</small>
                </div>
              ))}
            </div>
          </div>
          <div className={styles.orderList}>
            <h3>{copy.order}</h3>
            <div className={styles.orderRows} {...listProps}>
              <div className={styles.orderRow}>
                <span className={styles.lock}><Glyph name="lock" size={18} /></span>
                <MachineIcon icon={local.icon} />
                <span className={styles.rowInfo}><b>{copy.local}</b><small dir="ltr">{location.host}</small></span>
                <small>{copy.fixed}</small>
              </div>
              {preview.map((item, index) => (
                <div key={item.address} data-order-row="" className={styles.orderRow}
                  data-moved={highlighted === item.address}>
                  <span className={styles.grip} onPointerDown={(event) => start(event, index)}><Glyph name="grip" size={19} /></span>
                  <MachineIcon icon={item.icon} />
                  <span className={styles.rowInfo} title={item.address}>
                    <b dir="auto">{item.name}</b><small dir="ltr">{new URL(item.address).host}</small>
                  </span>
                  {(["up", "down"] as const).map((direction) => {
                    const target = index + (direction === "up" ? -1 : 1);
                    return (
                      <button key={direction} type="button" disabled={!order[target] || dragging}
                        aria-label={copy[direction] + " · " + item.name} onClick={() => move(index, target)}>
                        <Glyph name={direction} size={18} />
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
      {error && <p role="alert">{error}</p>}
      <footer className={styles.actions}>
        <button type="button" onClick={onCancel}>{copy.cancel}</button>
        <button type="button" className={styles.primary} disabled={!dirty || dragging} onClick={onSave}>{copy.saveOrder}</button>
      </footer>
    </section>
  );
}
