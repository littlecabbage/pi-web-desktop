import { desktopEnv } from "../../../../bin/desktop-env.js";

// A site framing the app could steer clicks and drops into an agent that
// runs commands. Only the app's own origin may frame it unless the user
// explicitly allows a launcher or portal via PI_WEB_DESKTOP_FRAME_ANCESTORS.

// One CSP source expression: a scheme (`https:`), `*`, or a host with an
// optional scheme, wildcard subdomain and port, e.g. `https://portal.example`,
// `http://localhost:*`, `*.example.com`. Nothing that could end the directive
// (`;`, `,`, whitespace) or add a keyword.
const SOURCE_EXPRESSION = /^(?:\*|[a-z][a-z0-9+.-]*:|(?:[a-z][a-z0-9+.-]*:\/\/)?(?:\*|(?:\*\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*|\[[0-9a-f:.]+\])(?::(?:\d{1,5}|\*))?\/?)$/i;

let warnedValue: string | undefined;

export function frameAncestorSources(value = desktopEnv("FRAME_ANCESTORS")): string[] {
  const entries = (value ?? "").split(",").map((entry) => entry.trim()).filter(Boolean);
  const valid = entries.filter((entry) => SOURCE_EXPRESSION.test(entry));
  if (valid.length !== entries.length && warnedValue !== value) {
    warnedValue = value;
    const invalid = entries.filter((entry) => !valid.includes(entry));
    console.warn(`[pi-web] PI_WEB_DESKTOP_FRAME_ANCESTORS: ignoring ${invalid.map((entry) => JSON.stringify(entry)).join(", ")}`);
  }
  return valid;
}

// Documents Pi Web serves for its own frames (the DOCX preview, an SVG
// opened as a document) name the same ancestors: frame-ancestors checks every ancestor up to the top page, so
// 'self' alone blanks them once a launcher embeds Pi Web.
export function frameAncestorsDirective(value = desktopEnv("FRAME_ANCESTORS")): string {
  return ["frame-ancestors", "'self'", ...frameAncestorSources(value)].join(" ");
}

export function pageFramingHeaders(value = desktopEnv("FRAME_ANCESTORS")): [string, string][] {
  const sources = frameAncestorSources(value);
  const headers: [string, string][] = [
    ["Content-Security-Policy", frameAncestorsDirective(value)],
  ];
  // X-Frame-Options cannot name another origin. Browsers that know
  // frame-ancestors ignore it, so it only guards older ones, and only when
  // there is no other origin to let through.
  if (sources.length === 0) headers.push(["X-Frame-Options", "SAMEORIGIN"]);
  return headers;
}
