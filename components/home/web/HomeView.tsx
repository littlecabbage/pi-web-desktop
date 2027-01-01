import { useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { useI18n } from "@pi-web-desktop/component-sdk/i18n";
import type { WorkspaceContentProps } from "@pi-web-desktop/component-sdk/web";
import { isPlainActivation } from "@pi-web-desktop/component-sdk/session-links";
import { HomeProjectCard } from "./HomeProjectCard";
import { homeCopy } from "./copy";
import {
  EMPTY_PINNED_SLOTS,
  arrangeHomeProjects,
  projectPinChange,
  readHomePinnedSlots,
  reconcileHomePinnedSlots,
  rollbackPinnedSlot,
  samePinnedSlots,
  updatePinnedSlot,
  writeHomePinnedSlots,
  homeCatalog,
  type HomePinnedSlots,
  type HomeProject,
} from "./home-projects";
import { useHomeProjectOpening } from "./use-home-project-opening";
import styles from "./home.module.css";

export function HomeHeading() {
  const { locale } = useI18n();
  return <h2 className={styles.prompt}><span className="pi-mark" aria-hidden="true" />{homeCopy[locale].prompt}</h2>;
}

export function HomeView({ catalog: source, freshCwd, onOpenSession, onNewSession, onPickFolder, searchRef, onSearch, onPinProject, onAllProjects, onReturn }: WorkspaceContentProps) {
  const catalog = useMemo(() => source && homeCatalog(source), [source]);
  const { t, locale } = useI18n();
  const copy = homeCopy[locale];
  const view = useRef<HTMLElement>(null);
  const pinFocus = useRef<{ key: string; button: HTMLButtonElement } | null>(null);
  const projects = useHomeProjectOpening({ freshCwd, onNewSession, onPickFolder, onSearch, onReturn });
  useImperativeHandle(searchRef, () => projects.search);
  const [pinFailed, setPinFailed] = useState(false);
  const [pendingPins, setPendingPins] = useState<ReadonlySet<string>>(() => new Set());
  const [pinnedSlots, setPinnedSlots] = useState<HomePinnedSlots>(EMPTY_PINNED_SLOTS);
  const pinnedSlotsRef = useRef<HomePinnedSlots>(EMPTY_PINNED_SLOTS);
  const slotsLoadedRef = useRef(false);
  const [now, setNow] = useState(() => new Date());

  const saveSlots = (next: HomePinnedSlots) => {
    pinnedSlotsRef.current = next;
    setPinnedSlots(next);
    writeHomePinnedSlots(next);
  };

  useLayoutEffect(() => {
    const loaded = readHomePinnedSlots();
    slotsLoadedRef.current = true;
    pinnedSlotsRef.current = loaded;
    if (!samePinnedSlots(EMPTY_PINNED_SLOTS, loaded)) setPinnedSlots(loaded);
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const displayed = useMemo(
    () => (catalog ? arrangeHomeProjects(catalog.pinned, catalog.recent, pinnedSlots) : []),
    [catalog, pinnedSlots],
  );

  useEffect(() => {
    if (!slotsLoadedRef.current || !catalog || catalog.error || pendingPins.size > 0) return;
    const reconciled = reconcileHomePinnedSlots(pinnedSlotsRef.current, catalog.pinned, catalog.recent);
    if (!samePinnedSlots(pinnedSlotsRef.current, reconciled)) saveSlots(reconciled);
  }, [catalog, pendingPins.size]);

  useLayoutEffect(() => {
    const previous = pinFocus.current;
    if (!previous || previous.button.isConnected) return;
    pinFocus.current = null;
    // Keep focus on the toggled card's pin control when a slot change re-renders it.
    if (document.activeElement && document.activeElement !== document.body) return;
    const replacement = Array.from(view.current?.querySelectorAll<HTMLButtonElement>("[data-home-pin]") ?? [])
      .find((element) => element.dataset.homePin === previous.key && element.getClientRects().length > 0);
    if (replacement) pinFocus.current = { key: previous.key, button: replacement };
    (replacement ?? document.getElementById("home-heading"))?.focus();
  }, [displayed]);

  function openSession(event: MouseEvent<HTMLAnchorElement>, id: string) {
    if (!isPlainActivation(event) || !onOpenSession(id)) return;
    event.preventDefault();
    projects.cancel();
  }

  async function pinProject(project: HomeProject, pinned: boolean, opener: HTMLButtonElement, slotIndex: number) {
    if (pendingPins.has(project.key)) return;
    setPinFailed(false);
    setPendingPins((keys) => new Set(keys).add(project.key));
    pinFocus.current = document.activeElement === opener ? { key: project.key, button: opener } : null;
    const nextSlots = updatePinnedSlot(displayed, pinnedSlotsRef.current, project.key, slotIndex, pinned);
    saveSlots(nextSlots);
    const revert = () => saveSlots(rollbackPinnedSlot(pinnedSlotsRef.current, project.key, slotIndex, pinned));
    try {
      // The sidebar owns the optimistic update, persistence and rollback.
      if (!await onPinProject(projectPinChange(project, pinned))) {
        revert();
        setPinFailed(true);
      }
    } catch {
      revert();
      setPinFailed(true);
    } finally {
      setPendingPins((keys) => {
        const next = new Set(keys);
        next.delete(project.key);
        return next;
      });
    }
  }

  const openFolder = (
    <div className={styles.sectionActions}>
      <button type="button" className={styles.openAction} onClick={(event) => projects.openFolder(event.currentTarget)}>
        {copy.openProject}
      </button>
      {onAllProjects && (
        <button type="button" className={styles.allProjectsAction} onClick={onAllProjects}>
          <span>{copy.allProjects}</span>
        </button>
      )}
    </div>
  );
  const latest = displayed[0];
  return (
    <section ref={view} className={styles.content} aria-labelledby="home-heading">
      {!freshCwd && (
        <div className={styles.start}>
          {latest && <button type="button" disabled={projects.opening} onClick={(event) => projects.openProject(latest.root, event.currentTarget)}>
            {copy.newSession} · {latest.name}
          </button>}
          {openFolder}
        </div>
      )}
      <div className={styles.sections}>
        {freshCwd && !displayed.length && openFolder}
        {!catalog && <p className={styles.status} role="status">{t("sidebar.loading")}</p>}
        {catalog?.error && <p className={styles.status} role="status">{copy.loadError}</p>}
        {(projects.failed || pinFailed) && (
          <div className={styles.actionErrors} role="alert">
            {projects.failed && <p>{copy.folderError}</p>}
            {pinFailed && <p>{copy.pinFailed}</p>}
          </div>
        )}
        {catalog && !catalog.error && !displayed.length && <p className={styles.status}>{t("sidebar.noSessions")}</p>}
        {displayed.length > 0 && (
          <section aria-labelledby="home-recent-title">
            <div className={styles.sectionHeader}>
              <h2 id="home-recent-title">
                {copy.recentProjects}
                <span className={styles.sectionCount}>{displayed.length.toLocaleString(locale)}</span>
              </h2>
              {freshCwd && openFolder}
            </div>
            <div className={styles.grid}>
              {displayed.map((project, index) => (
                <HomeProjectCard key={project.key} project={project} pinned={project.pinned} pinPending={pendingPins.has(project.key)}
                  opening={projects.opening} now={now}
                  onPin={(target, nextPinned, opener) => pinProject(target, nextPinned, opener, index)}
                  onStart={projects.openProject} onOpenSession={openSession} />
              ))}
            </div>
          </section>
        )}
      </div>
    </section>
  );
}
