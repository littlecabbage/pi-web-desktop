"use client";

import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { ChevronIcon } from "@/components/SidebarIcons";
import { useI18n } from "@/hooks/useI18n";
import type { NewSessionTarget } from "@/lib/new-session-context";
import { isPlainActivation } from "@/lib/session-links";
import { HomeBanner, HomeSortLabel } from "./HomeBanner";
import { HomeProjectCard } from "./HomeProjectCard";
import { homeCopy } from "./copy";
import { projectPinChange, type HomeCatalog, type HomeProject, type HomeProjectPinRequest } from "./home-projects";
import { useHomeProjectOpening, type HomeFolderPicker } from "./use-home-project-opening";
import styles from "./home.module.css";

interface Props {
  catalog: HomeCatalog | null;
  freshCwd: string | null;
  onOpenSession: (id: string) => boolean;
  onNewSession: (target: NewSessionTarget) => void;
  onPickFolder: HomeFolderPicker;
  onSearch: () => void;
  onPinProject: (request: HomeProjectPinRequest) => Promise<boolean>;
  onReturn: () => void;
}

export function HomeSurface({ open, children, ...props }: Props & { open: boolean; children: ReactNode }) {
  return (
    <>
      <div className={styles.workspace} hidden={open}>{children}</div>
      {open && <HomeView {...props} />}
    </>
  );
}

function HomeView({ catalog, freshCwd, onOpenSession, onNewSession, onPickFolder, onSearch, onPinProject, onReturn }: Props) {
  const { t, locale } = useI18n();
  const copy = homeCopy[locale];
  const view = useRef<HTMLElement>(null);
  const pinnedToggle = useRef<HTMLButtonElement>(null);
  const pinFocus = useRef<{ key: string; button: HTMLButtonElement } | null>(null);
  const projects = useHomeProjectOpening({ freshCwd, onNewSession, onPickFolder, onSearch, onReturn });
  const [pinFailed, setPinFailed] = useState(false);
  const [pendingPins, setPendingPins] = useState<ReadonlySet<string>>(() => new Set());
  const [pinnedExpanded, setPinnedExpanded] = useState(true);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  useLayoutEffect(() => {
    const previous = pinFocus.current;
    if (!previous || previous.button.isConnected) return;
    pinFocus.current = null;
    // A pin can move to another section, including during rollback. Keep
    // focus on the moved control when it still exists and the user stayed.
    if (document.activeElement && document.activeElement !== document.body) return;
    const replacement = Array.from(view.current?.querySelectorAll<HTMLButtonElement>("[data-home-pin]") ?? [])
      .find((element) => element.dataset.homePin === previous.key && element.getClientRects().length > 0);
    if (replacement) pinFocus.current = { key: previous.key, button: replacement };
    (replacement ?? pinnedToggle.current ?? document.getElementById("home-heading"))?.focus();
  }, [catalog, pinnedExpanded]);

  function openSession(event: MouseEvent<HTMLAnchorElement>, id: string) {
    if (!isPlainActivation(event) || !onOpenSession(id)) return;
    event.preventDefault();
    projects.cancel();
  }

  async function pinProject(project: HomeProject, pinned: boolean, opener: HTMLButtonElement) {
    if (pendingPins.has(project.key)) return;
    setPinFailed(false);
    setPendingPins((keys) => new Set(keys).add(project.key));
    pinFocus.current = document.activeElement === opener ? { key: project.key, button: opener } : null;
    try {
      // The sidebar owns the optimistic update, persistence and rollback.
      if (!await onPinProject(projectPinChange(project, pinned))) setPinFailed(true);
    } catch {
      setPinFailed(true);
    } finally {
      setPendingPins((keys) => {
        const next = new Set(keys);
        next.delete(project.key);
        return next;
      });
    }
  }

  function cards(items: readonly HomeProject[], pinned: boolean) {
    return (
      <div className={styles.grid}>
        {items.map((project) => (
          <HomeProjectCard key={project.key} project={project} pinned={pinned} pinPending={pendingPins.has(project.key)}
            opening={projects.opening} now={now} onPin={pinProject} onStart={projects.openProject} onOpenSession={openSession} />
        ))}
      </div>
    );
  }

  const pinned = catalog?.pinned ?? [];
  const recent = catalog?.recent ?? [];
  return (
    <section ref={view} className={styles.view} aria-labelledby="home-heading">
      <div className={styles.content}>
        <HomeBanner onSearch={projects.search} onOpenFolder={projects.openFolder} />
        {!catalog && <p className={styles.status} role="status">{t("sidebar.loading")}</p>}
        {catalog?.error && <p className={styles.status} role="status">{copy.loadError}</p>}
        {(projects.failed || pinFailed) && (
          <div className={styles.actionErrors} role="alert">
            {projects.failed && <p>{copy.folderError}</p>}
            {pinFailed && <p>{copy.pinFailed}</p>}
          </div>
        )}
        {catalog && !catalog.error && !pinned.length && !recent.length && <p className={styles.status}>{t("sidebar.noSessions")}</p>}
        {pinned.length > 0 && (
          <section aria-labelledby="home-pinned-title">
            <div className={styles.sectionHeader}>
              <h2 id="home-pinned-title">
                <button type="button" className={styles.sectionToggle} ref={pinnedToggle} aria-expanded={pinnedExpanded}
                  aria-controls="home-pinned-projects" onClick={() => setPinnedExpanded((value) => !value)}>
                  <ChevronIcon size={18} className={styles.sectionChevron} />
                  <span>{copy.pinnedProjects}</span>
                  <span className={styles.sectionCount}>{pinned.length.toLocaleString(locale)}</span>
                </button>
              </h2>
              <HomeSortLabel />
            </div>
            <div id="home-pinned-projects" hidden={!pinnedExpanded}>{cards(pinned, true)}</div>
          </section>
        )}
        {recent.length > 0 && (
          <section aria-labelledby="home-recent-title">
            <div className={styles.sectionHeader}>
              <h2 id="home-recent-title">
                {copy.recentProjects}
                <span className={styles.sectionCount}>{recent.length.toLocaleString(locale)}</span>
              </h2>
              {pinned.length === 0 && <HomeSortLabel />}
            </div>
            {cards(recent, false)}
          </section>
        )}
      </div>
    </section>
  );
}
