import type { MouseEvent } from "react";
import { sessionRowTitle } from "@pi-web-desktop/session-content/session-title";
import { useI18n } from "@pi-web-desktop/component-sdk/i18n";
import { shortenPath } from "@pi-web-desktop/component-sdk/display-path";
import { formatRelativeTime } from "@pi-web-desktop/i18n/format";
import type { Locale } from "@pi-web-desktop/i18n/types";
import { sessionDeepLink } from "@pi-web-desktop/component-sdk/session-links";
import type { HomeProject } from "./home-projects";
import styles from "./home.module.css";

function relativeTime(modified: string, locale: Locale, now: Date): string | null {
  const timestamp = Date.parse(modified);
  if (!Number.isFinite(timestamp)) return null;
  if (Math.abs(timestamp - now.getTime()) < 60_000) {
    return new Intl.RelativeTimeFormat(locale, { numeric: "auto" }).format(0, "second");
  }
  return formatRelativeTime(new Date(timestamp), locale, now);
}

interface Props {
  project: HomeProject;
  pinned: boolean;
  pinPending: boolean;
  opening: boolean;
  now: Date;
  onPin: (project: HomeProject, pinned: boolean, opener: HTMLButtonElement) => void;
  onStart: (root: string, opener: HTMLButtonElement) => void;
  onOpenSession: (event: MouseEvent<HTMLAnchorElement>, id: string) => void;
}

export function HomeProjectCard({ project, pinned, pinPending, opening, now, onPin, onStart, onOpenSession }: Props) {
  const { t, locale } = useI18n();
  return (
    <article className={styles.project}>
      <div className={styles.projectHeader}>
        <h3 dir="auto" title={project.name}><span>{project.name}</span></h3>
        <button
          type="button"
          className={styles.pin}
          data-home-pin={project.key}
          aria-label={`${t(pinned ? "sidebar.unpinProject" : "sidebar.pinProject")} · ${project.name}`}
          aria-pressed={pinned}
          aria-disabled={pinPending || undefined}
          title={pinned ? t("sidebar.unpinProject") : t("sidebar.pinProject")}
          onClick={(event) => onPin(project, !pinned, event.currentTarget)}
        >
          <svg width="15" height="15" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path fill={pinned ? "currentColor" : "none"} d="M16 3l5 5-2 2-2-1-4 4 1 3-1 1-6-6 1-1 3 1 4-4-1-2z" />
            <path fill="none" d="M10 14l-6 6" />
          </svg>
        </button>
        <button
          type="button"
          className={styles.newAction}
          title={t("sidebar.newSessionTitle", { path: project.root })}
          aria-label={t("sidebar.newSessionTitle", { path: project.root })}
          aria-disabled={opening || undefined}
          onClick={(event) => onStart(project.root, event.currentTarget)}
        />
        <bdi className={styles.projectPath} title={project.root}>{shortenPath(project.root)}</bdi>
      </div>
      {project.sessions.length === 0 ? <p className={styles.status}>{t("sidebar.noSessions")}</p> : (
        <ul className={styles.sessionList}>
          {project.sessions.map((session) => {
            const title = sessionRowTitle(session);
            const updated = relativeTime(session.modified, locale, now);
            return (
              <li key={session.id}>
                <a className={styles.session} href={sessionDeepLink(session.id)} title={title} onClick={(event) => onOpenSession(event, session.id)}>
                  <span className={styles.sessionTitle} dir="auto">{title}</span>
                  {updated && <time dateTime={session.modified}>{updated}</time>}
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </article>
  );
}
