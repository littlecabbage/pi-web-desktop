import { route } from "../../http/routes.ts";
import * as list from "./list.ts";
import * as defaultModel from "./default-model.ts";
import * as enabled from "./enabled.ts";
import * as refresh from "./refresh.ts";
import * as config from "./config.ts";
import * as catalog from "./catalog.ts";
import * as discover from "./discover.ts";
import * as test from "./test.ts";
import * as usage from "./usage.ts";

export const modelsRoutes = [
  route("/api/models", list),
  route("/api/models/default", defaultModel),
  route("/api/models/enabled", enabled),
  route("/api/models/refresh", refresh),
  route("/api/models-config", config),
  route("/api/models-config/catalog", catalog),
  route("/api/models-config/discover", discover),
  route("/api/models-config/test", test),
  route("/api/provider-usage/query", usage),
];
