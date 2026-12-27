"use client";

import type { MouseEvent } from "react";
import { ClockIcon, FolderIcon, MessageIcon, PlusIcon } from "@/components/SidebarIcons";
import { sessionRowTitle } from "@/components/SessionTree";
import { useI18n } from "@/hooks/useI18n";
import { shortenPath } from "@/lib/display-path";
import { formatRelativeTime, interpolateMessage } from "@/lib/i18n/format";
import type { Locale } from "@/lib/i18n/types";
import { sessionDeepLink } from "@/lib/session-links";
import { homeCopy } from "./copy";
import { homeProjectTone, type HomeProject } from "./home-projects";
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
  const copy = homeCopy[locale];
  const changed = project.modified ? relativeTime(project.modified, locale, now) : null;
  const sessionCount = project.sessionCount === 1 ? copy.oneSession ?? copy.sessionCount : copy.sessionCount;

  return (
    <article className={styles.project} data-tone={homeProjectTone(project.key)}>
      <div className={styles.projectHeader}>
        <h3 dir="auto" title={project.name}>{project.name}</h3>
        <button
          type="button"
          className={styles.pin}
          data-home-pin={project.key}
          aria-label={`${t("sidebar.pinProject")} · ${project.name}`}
          aria-pressed={pinned}
          aria-disabled={pinPending || undefined}
          title={pinned ? t("sidebar.unpinProject") : t("sidebar.pinProject")}
          onClick={(event) => onPin(project, !pinned, event.currentTarget)}
        >
          <svg width="19" height="19" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path fill={pinned ? "currentColor" : "none"} d="M16 3l5 5-2 2-2-1-4 4 1 3-1 1-6-6 1-1 3 1 4-4-1-2z" />
            <path fill="none" d="M10 14l-6 6" />
          </svg>
        </button>
        <span className={styles.projectPath} title={project.root}>
          <FolderIcon size={16} />
          <bdi dir="auto">{shortenPath(project.root)}</bdi>
        </span>
        <div className={styles.projectMeta}>
          <span><MessageIcon size={16} />{interpolateMessage(sessionCount, { count: project.sessionCount.toLocaleString(locale) })}</span>
          {changed && project.modified && (
            <span><ClockIcon size={16} /><time dateTime={project.modified}>{interpolateMessage(copy.updated, { time: changed })}</time></span>
          )}
        </div>
      </div>
      <div className={styles.projectBody}>
        <div className={styles.sessionHeading}>
          <h4>{copy.recentSessions}</h4>
          <button
            type="button"
            className={styles.newAction}
            title={t("sidebar.newSessionTitle", { path: project.root })}
            aria-label={t("sidebar.newSessionTitle", { path: project.root })}
            aria-disabled={opening || undefined}
            onClick={(event) => onStart(project.root, event.currentTarget)}
          >
            <PlusIcon size={15} />
            <span>{copy.newSession}</span>
          </button>
        </div>
        {project.sessions.length === 0 ? <p className={styles.status}>{t("sidebar.noSessions")}</p> : (
          <ul className={styles.sessionList}>
            {project.sessions.map((session) => {
              const title = sessionRowTitle(session);
              const updated = relativeTime(session.modified, locale, now);
              return (
                <li key={session.id}>
                  <a className={styles.session} href={sessionDeepLink(session.id)} title={title} onClick={(event) => onOpenSession(event, session.id)}>
                    <MessageIcon size={17} />
                    <span className={styles.sessionTitle} dir="auto">{title}</span>
                    {updated && <time dateTime={session.modified}>{updated}</time>}
                  </a>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </article>
  );
}
