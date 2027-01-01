import type { McpConfigFieldRef } from "@pi-web-desktop/contracts/api-types";
import { useI18n } from "@pi-web-desktop/component-sdk/i18n";
import { mcpFieldLabel } from "@web/settings/mcp/mcp-server-display";

export function McpFieldChips({ fields }: { fields: readonly McpConfigFieldRef[] }) {
  const { t } = useI18n();
  return (
    <span className="mcp-config-chips">
      {fields.map((field) => {
        const label = mcpFieldLabel(field);
        return (
          <code key={`${field.kind}\0${field.name ?? ""}`} className="mcp-config-chip">
            {t(label.key, label.params)}
          </code>
        );
      })}
    </span>
  );
}
