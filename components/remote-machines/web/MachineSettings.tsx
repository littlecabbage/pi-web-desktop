import { useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { useConfigDetailNavigation } from "@pi-web-desktop/ui/SettingsUi";
import { useI18n } from "@pi-web-desktop/component-sdk/i18n";
import { getLastSettingsSelection, setLastSettingsSelection } from "@pi-web-desktop/component-sdk/settings-navigation";
import { ConnectionCheck, healthLabel, shortLabel } from "./ConnectionCheck";
import { HEARTBEAT_MS, type Measurement } from "./health";
import { Dialog } from "./Dialog";
import { blankMachine, machineOpening, icons, machineDirty, machineError, machineOrigin, sameMachines, type Machine } from "./machines";
import { aliasIssue, machineLabel } from "./machine-label";
import { Glyph, MachineIcon } from "./MachineIcon";
import { MachineOrder } from "./MachineOrder";
import type { MachineSession } from "./session";
import { machineCopy } from "./copy";
import styles from "./machines.module.css";

function selectedMachine(items: Machine[], address: string | null): Machine | null {
  return items.find((item) => item.address === address) ?? items[0] ?? null;
}

interface Props {
  session: MachineSession;
  openTunnel?: (address: string) => void;
  active: boolean;
  onDirtyChange: (dirty: boolean) => void;
}

export function MachineSettings({ active, onDirtyChange, session, openTunnel }: Props) {
  const { machines, results } = useSyncExternalStore(session.subscribe, session.snapshot);
  const { recheck, commit } = session;
  const { locale } = useI18n();
  const copy = machineCopy[locale];
  const { detailOpen, openDetail, closeDetail, reportDetailTitle } = useConfigDetailNavigation();
  const [base, setBase] = useState(machines);
  const [editing, setEditing] = useState(() => selectedMachine(machines, getLastSettingsSelection("component:machines")));
  const [draft, setDraft] = useState(editing ?? blankMachine);
  const [order, setOrder] = useState<Machine[] | null>(null);
  const [error, setError] = useState<ReturnType<typeof machineError> | "failed" | "changed">(null);
  const saveError = error === "failed" || error === "changed" ? copy[error] : null;
  const [confirm, setConfirm] = useState<{ action: "discard" | "remove"; proceed: () => void } | null>(null);
  const nameField = useRef<HTMLInputElement>(null);
  const aliasField = useRef<HTMLInputElement>(null);
  const hintId = useId();
  const [composing, setComposing] = useState(false);
  const addressField = useRef<HTMLInputElement>(null);
  const addressHintId = useId();
  const address = machineOrigin(draft.address);
  const { mode: selectedMode, openWindow } = machineOpening(draft, { location, openPiTunnel: openTunnel });
  const isSaved = address === location.origin || machines.some((item) => item.address === address);
  const dirty = order ? !sameMachines(order, base) : machineDirty(draft, editing ?? blankMachine);
  const others = base.filter((item) => item !== editing);
  const issue = composing ? null : aliasIssue(draft, others, copy.local);
  const invalidAlias = issue?.kind === "duplicate" || issue?.kind === "invalid";
  const aliasHint = issue && issue.kind !== "invalid"
    ? (invalidAlias ? copy.aliasDuplicate : copy.aliasCollision).replace("{name}", () => issue.name)
    : !draft.alias?.trim() && machineLabel(draft) !== draft.name.trim() ? copy.aliasFallback : copy.aliasLimit;
  const [manual, setManual] = useState<Measurement | "checking">();
  const reading = isSaved && address ? results[address] ?? "checking" : manual;
  const measurement = reading === "checking" ? undefined : reading;

  const title = order ? copy.sortTitle : editing?.name ?? copy.add;
  useLayoutEffect(() => {
    if (active && detailOpen) reportDetailTitle(title);
  }, [active, detailOpen, reportDetailTitle, title]);

  useLayoutEffect(() => {
    onDirtyChange(dirty);
    return () => onDirtyChange(false);
  }, [dirty, onDirtyChange]);

  function reset(items: Machine[], item: Machine | null) {
    setBase(items);
    setOrder(null);
    setEditing(item);
    setDraft(item ?? blankMachine);
    setManual(undefined);
    setError(null);
    setComposing(false);
  }

  // Adopt other tabs' changes only when there is no unsaved edit.
  if (base !== machines && !dirty) {
    reset(machines, selectedMachine(machines, editing?.address ?? null));
  }

  function leave(proceed: () => void) {
    if (dirty) setConfirm({ action: "discard", proceed });
    else proceed();
  }

  function select(item: Machine | null) {
    if (!order && item === editing) {
      openDetail();
      return;
    }
    leave(() => {
      reset(machines, item);
      if (item) setLastSettingsSelection("component:machines", item.address);
      openDetail();
    });
  }

  function sort() {
    if (order) return openDetail();
    leave(() => {
      reset(machines, selectedMachine(machines, editing?.address ?? null));
      setOrder(machines);
      openDetail();
    });
  }

  function cancel() {
    reset(machines, selectedMachine(machines, editing?.address ?? null));
    closeDetail();
  }

  function update(fields: Partial<Machine>) {
    if (fields.address !== undefined && machineOrigin(fields.address) !== address) setManual(undefined);
    setDraft({ ...draft, ...fields });
    if (fields.address !== undefined || (error !== "invalid" && error !== "duplicate")) setError(null);
  }

  function persist(next: Machine[], selected: string | null = editing?.address ?? null) {
    const saved = commit(base, next);
    if (typeof saved === "string") {
      setError(saved);
      return;
    }
    const item = selectedMachine(saved, selected);
    reset(saved, item);
    setLastSettingsSelection("component:machines", item?.address ?? null);
    closeDetail();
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
    const next = { ...draft, mode: selectedMode };
    persist(editing ? base.map((item) => item === editing ? next : item) : [...base, next], address);
  }

  return (
    <div className={styles.settings} data-detail={detailOpen} data-sorting={!!order}>
      <nav className={styles.index} aria-label={copy.manage}>
        <div className={styles.tools}>
          <button className={styles.addRow} type="button" onClick={() => select(null)} aria-current={!editing && !order ? "page" : undefined}>
            <Glyph name="plus" size={18} />{copy.add}
          </button>
          <button className={styles.addRow} type="button" onClick={sort} disabled={machines.length < 2 && !order}>
            <Glyph name="sort" />{copy.sort}
          </button>
        </div>
        <div className={styles.listHeading}>{copy.manage}<span>{machines.length}</span></div>
        <div className={styles.machines}>
          {machines.map((item) => (
            <button key={item.address} type="button" aria-current={editing?.address === item.address && !order ? "page" : undefined}
              onClick={() => select(item)} aria-label={item.name + " · " + item.address + " · " + healthLabel(copy, results[item.address])}
              title={item.name + " · " + item.address}>
              <MachineIcon icon={item.icon} state={results[item.address]?.state ?? "checking"} />
              <span><b dir="auto">{item.name}</b><small dir="ltr">{new URL(item.address).host}</small></span>
              <small data-state={results[item.address]?.state}>{shortLabel(copy, results[item.address])}</small>
            </button>
          ))}
        </div>
        <div className={styles.heartbeat} title={copy.probeHint}>
          <Glyph name="pulse" />{copy.heartbeat.replace("{s}", String(HEARTBEAT_MS / 1000))}
        </div>
      </nav>
      {order ? (
        <MachineOrder copy={copy} order={order} results={results} onChange={setOrder} error={saveError}
          dirty={dirty} onCancel={cancel} onSave={() => persist(order)} />
      ) : (
        <form className={styles.form} key={editing?.address ?? "add"} onSubmit={(e) => { e.preventDefault(); save(); }} autoComplete="off" noValidate>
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
                <input ref={addressField} type="text" dir="ltr" inputMode="url" required spellCheck={false}
                  placeholder="dev.example.com:30141" value={draft.address}
                  aria-invalid={error === "invalid" || error === "duplicate"}
                  aria-describedby={error === "invalid" || error === "duplicate" ? addressHintId : undefined} onChange={(e) => update({ address: e.target.value })} />
              </label>
              {error === "duplicate" && <p role="alert" id={addressHintId}>{copy.duplicate}</p>}
              <ConnectionCheck key={address} address={address} input={draft.address} saved={isSaved}
                invalid={error === "invalid"} hintId={addressHintId} reading={reading} onDraft={setManual}
                onInvalid={() => { setError("invalid"); addressField.current?.focus(); }}
                onCorrect={(value) => { update({ address: value }); addressField.current?.focus(); }}
                recheck={recheck} copy={copy} />
            </div>
            <fieldset>
              <legend>{copy.icon}</legend>
              <div className={styles.icons}>
                {icons.map((icon) => (
                  <label key={icon} title={copy[icon]}>
                    <input type="radio" name="icon" aria-label={copy[icon]} checked={draft.icon === icon} onChange={() => update({ icon })} />
                    <MachineIcon icon={icon} /><span>{copy[icon]}</span>
                    {draft.icon === icon && <Glyph name="check" size={14} />}
                  </label>
                ))}
              </div>
            </fieldset>
            <fieldset>
              <legend>{copy.mode}</legend>
              <div className={styles.options}>
                {(["embed", "desktopWindow", "tab"] as const).map((mode) => (mode !== "desktopWindow" || openWindow) && (
                  <label key={mode}>
                    <input type="radio" name="mode" checked={selectedMode === mode} onChange={() => update({ mode })} />
                    <Glyph name={mode === "tab" ? "external" : mode} />{copy[mode]}
                    {selectedMode === mode && <Glyph name="check" />}
                  </label>
                ))}
              </div>
              {selectedMode === "embed" && !openWindow && <p>{copy.hint}</p>}
            </fieldset>
            <div className={styles.notes}>
              <p className={styles.storage}><Glyph name="shield" size={15} />{copy.storage}</p>
            </div>
          </div>
          {saveError && <p role="alert">{saveError}</p>}
          <footer className={styles.actions}>
            {editing && <button type="button" className={styles.danger}
              onClick={() => setConfirm({ action: "remove", proceed: () => persist(base.filter((item) => item !== editing)) })}>
              <Glyph name="trash" />{copy.remove}
            </button>}
            <button type="button" onClick={() => leave(cancel)}>{copy.cancel}</button>
            <button type="submit" className={styles.primary} disabled={(!!editing && !dirty) || error === "invalid" || reading === "checking"}>{copy.save}</button>
          </footer>
        </form>
      )}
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
    </div>
  );
}
