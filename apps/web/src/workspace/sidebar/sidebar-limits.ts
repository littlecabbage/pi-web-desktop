/** "Archive sessions older than 7 days" in a project's menu. */
export const ARCHIVE_OLDER_THAN_MS = 7 * 24 * 60 * 60 * 1000;
/** The archive bar's "Delete archived over 30 days ago", by archive time. */
export const ARCHIVED_DELETE_AFTER_MS = 30 * 24 * 60 * 60 * 1000;
export const TOAST_TITLE_MAX = 28;

/** `title` cut to `max` code points and an ellipsis: an emoji is never cut in half. */
export function shortTitle(title: string, max: number): string {
  const points = Array.from(title);
  return points.length > max ? `${points.slice(0, max).join("")}…` : title;
}
