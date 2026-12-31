import { route } from "../../http/routes.ts";
import * as browse from "./browse.ts";
import * as fileIndex from "./file-index.ts";
import * as content from "./content.ts";
import * as htmlPreview from "./html-preview.ts";

export const fileRoutes = [
  route("/api/file-index/browse", browse),
  route("/api/file-index", fileIndex),
  route("/api/files/[...path]", content),
  route("/api/html-preview/[token]/[...path]", htmlPreview),
];
