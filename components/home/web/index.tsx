import type { WebComponent } from "@pi-web-desktop/component-sdk/web";
import { HomeToolbar } from "./HomeBanner";
import { HomeEntry, ProjectsAction } from "./HomeEntry";
import { HomeHeading, HomeView } from "./HomeView";
import { homePreference } from "./preference";
import styles from "./home.module.css";

export default {
  activate() {
    return {
      WorkspaceView: {
        ...homePreference,
        Entry: HomeEntry,
        FooterAction: ProjectsAction,
        Toolbar: HomeToolbar,
        Heading: HomeHeading,
        Content: HomeView,
        containerClass: styles.view,
        composerClass: styles.composer,
      },
    };
  },
} satisfies WebComponent;
