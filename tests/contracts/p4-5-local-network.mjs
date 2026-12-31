// Loaded only in the isolated child processes. Keep release checks off the public network,
// even when undici or the Next host replaces global fetch during initialization.
function local(fetch) {
  return function request(input, init) {
    const url = new URL(input.url ?? input);
    if (url.hostname === "api.github.com" && url.pathname.endsWith("/releases/latest")) {
      return fetch(process.env.TEST_RELEASE_ORIGIN + "/release", init);
    }
    if (url.hostname !== "127.0.0.1" && url.hostname !== "localhost") {
      return Promise.reject(new Error("Unexpected external test request to " + url.hostname));
    }
    return fetch(input, init);
  };
}

let current = local(globalThis.fetch);
Object.defineProperty(globalThis, "fetch", {
  configurable: true,
  get() { return current; },
  set(fetch) { current = local(fetch); },
});
