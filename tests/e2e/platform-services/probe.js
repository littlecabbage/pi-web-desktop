import { appendFileSync } from "node:fs";
import { join } from "node:path";

// A real pi command. No provider call or UI-specific extension option.
export default function probe(pi) {
  pi.registerCommand("probe", {
    description: "Ask for a numbered reply",
    async handler(id, ctx) {
      const requestedAt = Date.now();
      const answer = id === "card"
        ? await ctx.ui.custom((_tui, _theme, _keys, done) => {
          pi.events.emit("pi-web/v1/claim-ui", {
            entry: "./web/reply.js",
            props: () => ({ id }),
            onMessage: message => done(message),
          });
          return { render: () => ["Card not loaded"], invalidate() {} };
        })
        : await ctx.ui.select("Platform probe", ["Reply " + id, "Skip"]);
      appendFileSync(join(process.env.HOME, "responses.jsonl"), JSON.stringify({ id, answer, requestedAt }) + "\n");
    },
  });
}
