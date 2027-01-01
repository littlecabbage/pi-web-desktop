import { useSyncExternalStore } from "react";
import type { WebComponent } from "@pi-web-desktop/component-sdk/web";
import { ConfigSwitch } from "@pi-web-desktop/ui/SettingsUi";
import { useI18n } from "@pi-web-desktop/component-sdk/i18n";
import { MACHINE_KEY } from "./machines";
import { MachineSidebar } from "./MachineSidebar";
import { MachineSettings } from "./MachineSettings";
import { Glyph } from "./MachineIcon";
import { machineCopy } from "./copy";
import { createMachineSession } from "./session";

export default {
  activate({ signal, openTunnel }) {
    // An embedded Pi Web already has its parent's navigation.
    if (window !== window.top) return {};
    const session = createMachineSession(signal);
    return {
      importKeys: [MACHINE_KEY],
      Sidebar: ({ onLocal }) => <MachineSidebar session={session} onLocal={onLocal} openTunnel={openTunnel} />,
      GeneralSetting() {
        const { quiet } = useSyncExternalStore(session.subscribe, session.snapshot);
        const label = machineCopy[useI18n().locale].quiet;
        return (
          <div className="settings-chat-option settings-chat-switch-option">
            <span>{label}</span>
            <ConfigSwitch checked={quiet} label={label} onChange={session.setQuiet} />
          </div>
        );
      },
      settings: {
        id: "component:machines",
        labels: Object.fromEntries(Object.entries(machineCopy).map(([locale, copy]) => [locale, copy.manage])),
        Icon: ({ size }) => <Glyph name="remote" size={size} />,
        Section: props => <MachineSettings {...props} session={session} openTunnel={openTunnel} />,
      },
    };
  },
} satisfies WebComponent;
