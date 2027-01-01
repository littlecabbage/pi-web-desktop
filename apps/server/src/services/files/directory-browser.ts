import { createDirectoryBrowser } from "@pi-web-desktop/core/files/directories";
import { runtimeHome } from "@pi-web-desktop/core/config/runtime-home";

export {
  DirectoryInputError, getParentDirectory, getWindowsDriveCandidates, isHomeRelative, isValidDirectoryName,
  listDirectories, listWindowsDrives, shouldShowWindowsDrivePicker, type BrowsableDirectory,
} from "@pi-web-desktop/core/files/directories";

export const {
  getBrowseStartDirectory, normalizeDirectory, resolveDirectory, createDirectory, browseDirectory, selectDirectory,
} = createDirectoryBrowser(runtimeHome);
