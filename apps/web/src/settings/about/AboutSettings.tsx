import { ConfigAddSourceHeading } from "@pi-web-desktop/ui/SettingsUi";
import { useI18n } from "@pi-web-desktop/component-sdk/i18n";
import { APP_NAME, ISSUES_URL, RELEASES_URL } from "@pi-web-desktop/contracts/brand";

export function AboutSettings() {
  const { t } = useI18n();
  const version = process.env.PI_WEB_DESKTOP_VERSION ?? "0.0.0";

  return (
    <section className="settings-general-section" aria-labelledby="settings-about">
      <h3 id="settings-about" className="settings-general-heading">{t("settings.about")}</h3>
      <ConfigAddSourceHeading
        title={`${APP_NAME} v${version}`}
        catalogs={[
          { label: t("about.releaseNotes"), href: RELEASES_URL },
          { label: t("about.issues"), href: ISSUES_URL },
        ]}
        target={
          <p className="settings-general-description">
            {t("about.upstream", { project: "Pi Web" })} · © 2026 agegr ·{" "}
            <a
              className="config-add-source-catalog"
              href="https://github.com/agegr/pi-web/blob/HEAD/LICENSE"
              target="_blank"
              rel="noopener noreferrer"
            >
              MIT
            </a>
          </p>
        }
      />
    </section>
  );
}
