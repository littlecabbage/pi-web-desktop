import { serviceLifecycle } from "@pi-web-desktop/core/events/service-lifecycle";
import fs from "node:fs";
import path from "node:path";
import { samePath } from "@pi-web-desktop/core/security/paths";
import { registerFileWatch } from "../services/files/file-watch-registry.ts";
import { FILE_WATCH_HEARTBEAT_MS } from "@pi-web-desktop/contracts/file-version";
import { pageStreamLabel, registerPageStream } from "./page-stream-registry.ts";

export function watchFile(request: Request, filePath: string, stat: fs.Stats | undefined): Response {
  const signal = AbortSignal.any([request.signal, serviceLifecycle().signal]);
  let watcher: fs.FSWatcher | null = null;
  // The debug panel's count of open watches; released when the watcher fails or the client cancels.
  let releaseWatch: (() => void) | null = null;
  let lastMtimeMs = stat?.mtimeMs ?? 0;
  let lastCtimeMs = stat?.ctimeMs ?? 0;
  let lastIno = stat?.ino ?? 0;
  let lastSize = stat?.size ?? 0;
  let lastExists = stat !== undefined;
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  const stream = new ReadableStream({
    start(controller) {
      const send = (eventName: string, data: Record<string, unknown>) => {
        const payload = `event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`;
        try {
          controller.enqueue(new TextEncoder().encode(payload));
        } catch {
          // client disconnected
          clearInterval(heartbeat);
        }
      };
      try {
        const watchedDirectory = path.dirname(filePath);
        watcher = fs.watch(watchedDirectory, (_eventType, changedName) => {
          if (
            changedName != null
            && !samePath(path.join(watchedDirectory, changedName.toString()), filePath)
          ) return;
          try {
            const s = fs.statSync(filePath);
            // Some platforms emit watch events for file reads/attribute
            // access. Ignore those or the client's refresh read loops.
            if (
              lastExists
              && s.mtimeMs === lastMtimeMs
              && s.ctimeMs === lastCtimeMs
              && s.ino === lastIno
              && s.size === lastSize
            ) return;
            lastExists = true;
            lastMtimeMs = s.mtimeMs;
            lastCtimeMs = s.ctimeMs;
            lastIno = s.ino;
            lastSize = s.size;
            send("change", { mtime: s.mtime.toISOString(), size: s.size });
          } catch {
            if (!lastExists) return;
            lastExists = false;
            send("change", { mtime: new Date().toISOString(), size: 0 });
          }
        });
        watcher.on("error", () => {
          clearInterval(heartbeat);
          try { watcher?.close(); } catch { /* ignore */ }
          watcher = null;
          releaseWatch?.();
          try { controller.close(); } catch { /* ignore */ }
        });
        // Counted, and listed under the page that opened it (`?holder=`).
        const releaseCount = registerFileWatch();
        const releasePage = registerPageStream(pageStreamLabel("file-watch", request));
        releaseWatch = () => {
          signal.removeEventListener("abort", onAbort);
          releaseCount();
          releasePage();
        };
        // A client gone without a cancel (a phone off the network) would keep
        // the watcher, and its place in the debug panel's count, forever.
        const onAbort = () => {
          clearInterval(heartbeat);
          try { watcher?.close(); } catch { /* ignore */ }
          watcher = null;
          releaseWatch?.();
          try { controller.close(); } catch { /* ignore */ }
        };
        if (signal.aborted) {
          onAbort();
          return;
        }
        signal.addEventListener("abort", onAbort, { once: true });
        // The client snapshots only after this event, so emit it after the
        // watcher exists to avoid dropping changes between those steps.
        send("connected", { filePath });
        heartbeat = setInterval(() => send("ping", {}), FILE_WATCH_HEARTBEAT_MS);
      } catch {
        send("error", { message: "Failed to watch file" });
        controller.close();
      }
    },
    cancel() {
      clearInterval(heartbeat);
      try { watcher?.close(); } catch { /* ignore */ }
      releaseWatch?.();
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
