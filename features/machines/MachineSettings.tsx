"use client";

import { useId, useRef, useState } from "react";
import { ConnectionCheck, healthLabel, shortLabel } from "./ConnectionCheck";
import { HEARTBEAT_MS, type Health, type Measurement } from "./health";
import { Dialog } from "./Dialog";
import { blankMachine, icons, machineDirty, machineError, machineOrigin, type Machine } from "./machines";
import { aliasIssue, machineLabel } from "./machine-label";
import { Glyph, MachineIcon } from "./MachineIcon";
import type { MachineCopy } from "./copy";
import styles from "./machines.module.css";

interface Props {
  copy: MachineCopy;
  results: Health;
  recheck: (address: string) => void;
  machines: Machine[];
  initial: Machine | null;
  close: () => void;
  onLocal: () => void;
  commit: (next: Machine[]) => boolean;
}

export function MachineSettings({ machines, initial, copy, close, onLocal, commit, results, recheck }: Props) {
  const [editing, setEditing] = useState(initial);
  const [draft, setDraft] = useState(initial ?? blankMachine);
  const [error, setError] = useState<ReturnType<typeof machineError> | "failed">(null);
  const [confirm, setConfirm] = useState<{ action: "discard" | "remove"; proceed: () => void } | null>(null);
  const nameField = useRef<HTMLInputElement>(null);
  const aliasField = useRef<HTMLInputElement>(null);
  const hintId = useId();
  const [composing, setComposing] = useState(false);
  const addressField = useRef<HTMLInputElement>(null);
  const local = results[location.origin];
  const address = machineOrigin(draft.address);
  const isSaved = address === location.origin || machines.some((item) => item.address === address);
  const dirty = machineDirty(draft, editing ?? blankMachine);
  const others = machines.filter((item) => item !== editing);
  const issue = composing ? null : aliasIssue(draft, others, copy.local);
  const invalidAlias = issue?.kind === "duplicate" || issue?.kind === "invalid";
  const aliasHint = issue && issue.kind !== "invalid"
    ? (invalidAlias ? copy.aliasDuplicate : copy.aliasCollision).replace("{name}", () => issue.name)
    : !draft.alias?.trim() && machineLabel(draft) !== draft.name.trim() ? copy.aliasFallback : copy.aliasLimit;
  const [manual, setManual] = useState<Measurement | "checking">();
  const reading = isSaved && address ? results[address] ?? "checking" : manual;
  const measurement = reading === "checking" ? undefined : reading;

  const heartbeat = (
    <div className={styles.heartbeat} title={copy.probeHint}>
      <Glyph name="pulse" />{copy.heartbeat.replace("{s}", String(HEARTBEAT_MS / 1000))}
    </div>
  );

  function leave(proceed: () => void) {
    if (dirty) setConfirm({ action: "discard", proceed });
    else proceed();
  }
  function select(item: Machine | null) {
    if (item === editing) return;
    leave(() => {
      setManual(undefined);
      setEditing(item);
      setDraft(item ?? blankMachine);
      setError(null);
      nameField.current?.focus();
    });
  }
  function update(fields: Partial<Machine>) {
    if (fields.address !== undefined && machineOrigin(fields.address) !== address) setManual(undefined);
    setDraft({ ...draft, ...fields });
    setError(null);
  }
  function persist(next: Machine[]) {
    if (commit(next)) close();
    else setError("failed");
  }
  function save() {
    if (composing) return;
    const problem = machineError(draft, others, location.origin);
    if (invalidAlias && problem !== "missingName") {
      aliasField.current?.focus();
      return;
    }
    if (problem) {
      setError(problem);
      (problem === "missingName" ? nameField : addressField).current?.focus();
      return;
    }
    persist(editing ? machines.map((item) => item === editing ? draft : item) : [...machines, draft]);
  }
  function cancel() {
    if (confirm) setConfirm(null);
    else leave(close);
  }

  return (
    <Dialog label={copy.manage} onCancel={cancel} className={styles.settings}>
      <header className={styles.header}>
        <h1>{copy.manage}</h1>
        <button className={styles.round} type="button" aria-label={copy.close} onClick={cancel}><Glyph name="close" size={19} /></button>
      </header>
      <div className={styles.panels}>
        <nav className={styles.index} aria-label={copy.title}>
          <button className={styles.addRow} aria-label={copy.add} type="button" aria-current={!editing ? "page" : undefined} onClick={() => select(null)}>
            <Glyph name="plus" size={18} /><span>{copy.add}</span>
          </button>
          <div className={styles.machines}>
            <button type="button" onClick={() => leave(onLocal)} title={copy.back + " · " + healthLabel(copy, local)}>
              <MachineIcon icon="laptop" state={local?.state ?? "checking"} />
              <span><b>{copy.local}</b><small dir="ltr">{location.host}</small></span>
              <small data-state={local?.state}>{shortLabel(copy, local)}</small>
            </button>
            {machines.map((item) => (
              <button key={item.address} type="button" aria-current={editing === item ? "page" : undefined} onClick={() => select(item)}
                aria-label={item.name + " · " + item.address + " · " + healthLabel(copy, results[item.address])}
                title={item.name + " · " + item.address}>
                <MachineIcon icon={item.icon} state={results[item.address]?.state ?? "checking"} />
                <span><b dir="auto" className={styles.fullName}>{item.name}</b>
                  <b dir="auto" className={styles.compactName}>{machineLabel(item)}</b><small dir="ltr">{new URL(item.address).host}</small></span>
                <small data-state={results[item.address]?.state}>{shortLabel(copy, results[item.address])}</small>
              </button>
            ))}
          </div>
          {heartbeat}
        </nav>
        <form className={styles.form} onSubmit={(e) => { e.preventDefault(); save(); }} autoComplete="off" noValidate>
          <div className={styles.fields}>
            <h2>{editing ? copy.edit : copy.add}</h2>
            <div className={styles.names}>
              <div>
                <label>
                  {copy.name}
                  <input ref={nameField} dir="auto" type="text" name="name" required maxLength={40} placeholder={copy.example}
                    value={draft.name} aria-invalid={error === "missingName"} onChange={(e) => update({ name: e.target.value })} />
                </label>
                {error === "missingName" && <p role="alert">{copy[error]}</p>}
              </div>
              <div className={styles.aliasField}>
                <div>
                  <label>
                    {copy.alias} <span>{copy.optional}</span>
                    <input ref={aliasField} type="text" name="alias" dir="auto" placeholder={copy.aliasExample}
                      value={draft.alias ?? ""} aria-invalid={invalidAlias} aria-describedby={hintId}
                      onCompositionStart={() => setComposing(true)} onCompositionEnd={() => setComposing(false)}
                      onChange={(e) => update({ alias: e.target.value })} />
                  </label>
                  <p id={hintId} aria-live="polite" data-issue={issue?.kind}>{aliasHint}</p>
                </div>
                <div className={styles.preview} title={copy.preview} aria-hidden="true" data-invalid={invalidAlias || undefined}>
                  {invalidAlias ? <>
                    <Glyph name="close" size={20} />
                    <span>{issue.kind === "duplicate" ? copy.aliasTaken : copy.aliasInvalid}</span>
                  </> : <>
                    <MachineIcon icon={draft.icon} state={reading === "checking" ? "checking" : reading?.state} />
                    <span className={styles.shortName} dir="auto">{machineLabel(draft) || "—"}</span>
                    {reading && <small data-state={measurement?.state}>{shortLabel(copy, measurement)}</small>}
                  </>}
                </div>
              </div>
            </div>
            <div className={styles.addressField}>
              <label>
                {copy.address}
                <input ref={addressField} type="url" dir="ltr" inputMode="url" required spellCheck={false}
                  placeholder="https://dev.example.com" value={draft.address}
                  aria-invalid={error === "invalid" || error === "duplicate"} onChange={(e) => update({ address: e.target.value })} />
              </label>
              {(error === "invalid" || error === "duplicate") && <p role="alert">{copy[error]}</p>}
              <ConnectionCheck key={address} address={address} saved={isSaved} reading={reading} onDraft={setManual}
                recheck={recheck} copy={copy} />
            </div>
            <fieldset>
              <legend>{copy.icon}</legend>
              <div className={styles.icons}>
                {icons.map((icon) => (
                  <label key={icon} title={copy[icon]}>
                    <input type="radio" name="icon" aria-label={copy[icon]} checked={draft.icon === icon} onChange={() => update({ icon })} />
                    <MachineIcon icon={icon} />
                  </label>
                ))}
              </div>
            </fieldset>
            <fieldset>
              <legend>{copy.mode}</legend>
              <div className={styles.options}>
                {(["embed", "tab"] as const).map((mode) => (
                  <label key={mode}>
                    <input type="radio" name="mode" checked={draft.mode === mode} onChange={() => update({ mode })} />
                    <Glyph name={mode === "embed" ? "embed" : "external"} />{copy[mode]}
                    {draft.mode === mode && <Glyph name="check" />}
                  </label>
                ))}
              </div>
              {draft.mode === "embed" && <p>{copy.hint}</p>}
            </fieldset>
            <div className={styles.notes}>
              {heartbeat}
              <p className={styles.storage}><Glyph name="shield" size={15} />{copy.storage}</p>
            </div>
          </div>
          {error === "failed" && <p role="alert">{copy.failed}</p>}
          <footer className={styles.actions}>
            {editing && <button type="button" className={styles.danger}
              onClick={() => setConfirm({ action: "remove", proceed: () => persist(machines.filter((item) => item !== editing)) })}>
              <Glyph name="trash" />{copy.remove}
            </button>}
            <button type="button" onClick={cancel}>{copy.cancel}</button>
            <button type="submit" className={styles.primary} disabled={!!editing && !dirty}>{copy.save}</button>
          </footer>
        </form>
      </div>
      {confirm && (
        <Dialog className={styles.confirm} label={confirm.action === "remove" ? copy.removePrompt : copy.discard} onCancel={() => setConfirm(null)}>
          <h2>{confirm.action === "remove" ? copy.removePrompt : copy.discard}</h2>
          <footer className={styles.actions}>
            <button type="button" onClick={() => setConfirm(null)}>{copy.cancel}</button>
            <button type="button" className={styles.danger} onClick={() => { setConfirm(null); confirm.proceed(); }}>
              {confirm.action === "remove" ? copy.remove : copy.discardAction}
            </button>
          </footer>
        </Dialog>
      )}
    </Dialog>
  );
}
