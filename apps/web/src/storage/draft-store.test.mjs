import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";

class MemoryStorage {
  constructor(initial = {}) {
    this.values = new Map(Object.entries(initial));
    this.failWrites = false;
  }
  get length() {
    return this.values.size;
  }
  key(index) {
    return [...this.values.keys()][index] ?? null;
  }
  getItem(key) {
    return this.values.has(key) ? this.values.get(key) : null;
  }
  setItem(key, value) {
    if (this.failWrites) throw new Error("QuotaExceededError");
    this.values.set(key, String(value));
  }
  removeItem(key) {
    this.values.delete(key);
  }
}

globalThis.window = new EventTarget();
globalThis.document = Object.assign(new EventTarget(), { visibilityState: "visible" });

function useStorage(initial) {
  const storage = new MemoryStorage(initial);
  Object.defineProperty(window, "localStorage", { configurable: true, get: () => storage });
  return storage;
}

const draftKey = (key) => `pi-web-desktop:draft:${key}`;
const stored = (storage, key) => JSON.parse(storage.getItem(draftKey(key)) ?? "null");

const jiti = createJiti(import.meta.url, { tsconfigPaths: true });
const store = await jiti.import("@web/storage/draft-store");

/** A reload: a fresh copy of the module, with empty memory, over the same storage. */
async function reload() {
  return createJiti(import.meta.url, { tsconfigPaths: true, moduleCache: false }).import("./draft-store.ts");
}

test("a session's draft text comes back after a reload, without its images", async () => {
  const storage = useStorage();
  store.setDraft("session-a", { value: "Hello", images: [{ data: "AAAA", mimeType: "image/png" }] });
  assert.equal(storage.getItem(draftKey("session-a")), null, "the write waits for the delay");
  store.flushStoredDrafts();
  assert.equal(stored(storage, "session-a").text, "Hello");
  assert.equal(JSON.stringify(stored(storage, "session-a")).includes("AAAA"), false);

  const reloaded = await reload();
  assert.deepEqual(reloaded.getDraft("session-a"), { value: "Hello", images: [] });
});

test("the delayed write still lands, and leaving the page writes at once", async () => {
  const storage = useStorage();
  store.setDraft("session-delay", { value: "typed", images: [] });
  await new Promise((resolve) => setTimeout(resolve, 350));
  assert.equal(stored(storage, "session-delay").text, "typed");

  store.setDraft("session-pagehide", { value: "before reload", images: [] });
  window.dispatchEvent(new Event("pagehide"));
  assert.equal(stored(storage, "session-pagehide").text, "before reload");

  store.setDraft("session-hidden", { value: "tab hidden", images: [] });
  document.visibilityState = "hidden";
  document.dispatchEvent(new Event("visibilitychange"));
  document.visibilityState = "visible";
  assert.equal(stored(storage, "session-hidden").text, "tab hidden");
});

test("clearing or emptying the text removes the stored copy at once", async () => {
  const storage = useStorage();
  store.setDraft("session-sent", { value: "send me", images: [] });
  store.flushStoredDrafts();
  store.clearDraft("session-sent");
  assert.equal(storage.getItem(draftKey("session-sent")), null);

  // A pending write is dropped with the draft.
  store.setDraft("session-pending", { value: "x", images: [] });
  store.clearDraft("session-pending");
  store.flushStoredDrafts();
  assert.equal(storage.getItem(draftKey("session-pending")), null);

  store.setDraft("session-images", { value: "caption", images: [] });
  store.flushStoredDrafts();
  store.setDraft("session-images", { value: "", images: [{ data: "AAAA", mimeType: "image/png" }] });
  assert.equal(storage.getItem(draftKey("session-images")), null);
  assert.equal(store.getDraft("session-images").images.length, 1, "memory keeps the images");

  const reloaded = await reload();
  assert.equal(reloaded.getDraft("session-sent"), null);
  assert.equal(reloaded.getDraft("session-images"), null);
});

test("a fresh composer's draft is stored as its cwd's parked draft and comes back after a reload", async () => {
  const storage = useStorage();
  const parked = store.parkedNewSessionDraftKey("/project");
  const fresh = store.newSessionDraftKeyFor("abc", "/project");
  store.setDraft(fresh, { value: "first prompt", images: [] });
  window.dispatchEvent(new Event("pagehide"));
  assert.equal(stored(storage, parked).text, "first prompt");

  // After a reload the next fresh composer there takes it back, as a parked draft.
  const reloaded = await reload();
  const next = reloaded.newSessionDraftKeyFor("def", "/project");
  assert.equal(reloaded.getDraft(next), null, "a fresh key never reads the stored copy itself");
  assert.deepEqual(reloaded.rekeyDraft(reloaded.parkedNewSessionDraftKey("/project"), next), { value: "first prompt", images: [] });
  reloaded.flushStoredDrafts();
  assert.equal(stored(storage, parked).text, "first prompt", "the rekey keeps the shared stored copy");
  // Read once per page: a second fresh composer in that cwd starts empty.
  reloaded.clearDraft(next);
  assert.equal(storage.getItem(draftKey(parked)), null, "a send removes it at once");
  const second = reloaded.newSessionDraftKeyFor("ghi", "/project");
  assert.equal(reloaded.rekeyDraft(reloaded.parkedNewSessionDraftKey("/project"), second), null);

  // A key not made for a cwd stays in memory only.
  store.setDraft("new:draft", { value: "memory only", images: [] });
  store.flushStoredDrafts();
  assert.equal(storage.getItem(draftKey("new:draft")), null);
  store.clearDraft("new:draft");
});

test("parking a fresh composer's draft keeps its stored copy; the composer left behind does not remove it", async () => {
  const storage = useStorage();
  const parked = store.parkedNewSessionDraftKey("/park");
  const fresh = store.newSessionDraftKeyFor("a", "/park");
  store.setDraft(fresh, { value: "half a thought", images: [] });
  store.flushStoredDrafts();
  // A session pick parks the draft, then the composer's unmount clears its own key.
  store.rekeyDraft(fresh, parked);
  store.clearDraft(fresh);
  store.flushStoredDrafts();
  assert.equal(stored(storage, parked).text, "half a thought");

  // Back to a fresh composer there: the same copy, now the new key's.
  const back = store.newSessionDraftKeyFor("b", "/park");
  store.rekeyDraft(parked, back);
  assert.equal(stored(storage, parked).text, "half a thought", "nothing is removed between the two keys' writes");
  store.clearDraft(parked);
  store.flushStoredDrafts();
  assert.equal(stored(storage, parked).text, "half a thought");
  assert.equal((await reload()).getDraft(parked).value, "half a thought");
  store.clearDraft(back);
});

test("New in the same cwd leaves the old draft behind for good", async () => {
  const storage = useStorage();
  const parked = store.parkedNewSessionDraftKey("/same");
  const left = store.newSessionDraftKeyFor("left", "/same");
  store.setDraft(left, { value: "abandoned", images: [] });
  // handleNewSession: nothing parked comes back, then the old composer's unmount clears its key.
  const next = store.newSessionDraftKeyFor("next", "/same");
  assert.equal(store.getDraft(next), null);
  assert.equal(store.rekeyDraft(parked, next), null);
  store.clearDraft(left);
  store.flushStoredDrafts();
  assert.equal(storage.getItem(draftKey(parked)), null, "a pending write goes with it");
  assert.equal((await reload()).getDraft(parked), null);

  // What the new composer types is the cwd's copy; the old key's clear leaves it.
  store.setDraft(left, { value: "abandoned", images: [] });
  store.setDraft(next, { value: "kept", images: [] });
  store.clearDraft(left);
  store.flushStoredDrafts();
  assert.equal(stored(storage, parked).text, "kept");
  store.clearDraft(next);
});

test("a fresh composer carried to another cwd moves its stored copy; the target's earlier copy stays parked", () => {
  const storage = useStorage({
    [draftKey("parked-new:/to")]: JSON.stringify({ text: "older in target", at: 1 }),
  });
  const from = store.newSessionDraftKeyFor("from", "/from");
  store.setDraft(from, { value: "carried", images: [] });
  store.flushStoredDrafts();
  const to = store.newSessionDraftKeyFor("to", "/to");
  store.rekeyDraft(from, to);
  store.flushStoredDrafts();
  assert.equal(storage.getItem(draftKey("parked-new:/from")), null);
  assert.equal(stored(storage, "parked-new:/to").text, "carried");
  assert.equal(store.getDraft(to).value, "carried", "never merged with the target's copy");
  assert.equal(store.getDraft("parked-new:/to").value, "older in target", "which this page still holds as parked");
  store.clearDraft(to);
  store.clearDraft("parked-new:/to");
});

test("a held fresh composer's draft stays out of storage until released", () => {
  const storage = useStorage();
  const fresh = store.newSessionDraftKeyFor("held", "/held");
  store.setDraft(fresh, { value: "/compact", images: [] });
  store.flushStoredDrafts();
  const release = store.holdStoredDraft(fresh);
  assert.equal(storage.getItem(draftKey("parked-new:/held")), null);
  release();
  store.flushStoredDrafts();
  assert.equal(stored(storage, "parked-new:/held").text, "/compact");
  store.clearDraft(fresh);
});

test("promotion stores a fresh composer's draft under the session id", () => {
  const storage = useStorage();
  const fresh = store.newSessionDraftKeyFor("promote", "/promote");
  store.setDraft(fresh, { value: "typed while the first send runs", images: [] });
  store.rekeyDraft(fresh, "session-promoted");
  store.flushStoredDrafts();
  assert.equal(stored(storage, "session-promoted").text, "typed while the first send runs");
  assert.equal(storage.getItem(draftKey("parked-new:/promote")), null);
});

test("a failed send's text restored into a session's draft is stored, merged with the stored text", async () => {
  const storage = useStorage({ [draftKey("session-restore")]: JSON.stringify({ text: "typed since", at: 1 }) });
  store.restoreDraftSubmission("session-restore", "sent text");
  store.flushStoredDrafts();
  assert.equal(stored(storage, "session-restore").text, "sent text\n\ntyped since");
});

test("text over the length cap stays in memory and its older stored copy is removed", () => {
  const storage = useStorage();
  store.setDraft("session-long", { value: "short", images: [] });
  store.flushStoredDrafts();
  const long = "x".repeat(store.MAX_STORED_DRAFT_LENGTH + 1);
  store.setDraft("session-long", { value: long, images: [] });
  store.flushStoredDrafts();
  assert.equal(storage.getItem(draftKey("session-long")), null);
  assert.equal(store.getDraft("session-long").value, long);
});

test("only the most recently written drafts are kept", () => {
  const initial = {};
  for (let index = 0; index < store.MAX_STORED_DRAFTS; index++) {
    initial[draftKey(`old-${index}`)] = JSON.stringify({ text: `old ${index}`, at: index + 1 });
  }
  initial["pi-web:other-preference"] = "kept";
  const storage = useStorage(initial);
  store.setDraft("session-newest", { value: "newest", images: [] });
  store.flushStoredDrafts();
  assert.equal(storage.getItem(draftKey("old-0")), null);
  assert.notEqual(storage.getItem(draftKey("old-1")), null);
  assert.equal(stored(storage, "session-newest").text, "newest");
  assert.equal(storage.getItem("pi-web:other-preference"), "kept");
  assert.equal([...storage.values.keys()].filter((key) => key.startsWith(draftKey(""))).length, store.MAX_STORED_DRAFTS);
});

function useFullStorage(legacy) {
  const initial = {};
  for (const key of legacy) initial["pi-web:draft:" + key] = JSON.stringify({ text: "deferred", at: 100 });
  for (let i = 0; i < store.MAX_STORED_DRAFTS; i++) initial[draftKey(`s${i}`)] = JSON.stringify({ text: "current", at: i });
  return useStorage(initial);
}

test("ChatInput's empty mount sync does not discard a skipped draft; a freed slot restores it on this page", async () => {
  const storage = useFullStorage(["legacy"]);
  const page = await reload();
  assert.equal(page.getDraft("legacy"), null);
  page.setDraft("legacy", { value: "", images: [], references: [] });
  page.clearDraft("s0");
  assert.equal(stored(storage, "legacy")?.text, "deferred", "refilled without a reload or JSON import");
  assert.equal(page.getDraft("legacy")?.value, "deferred");
  page.setDraft("legacy", { value: "", images: [], references: [] }); // Now the user emptied an existing draft.
  assert.equal((await reload()).getDraft("legacy"), null);
  assert.ok(storage.getItem("pi-web:draft:legacy"));
});

test("explicit deletion before a draft fits and clearing a local conflict both retire the old draft", async () => {
  useFullStorage(["s0", "discard"]);
  const page = await reload();
  assert.equal(page.getDraft("discard"), null);
  page.clearDraft("discard");
  assert.equal(page.getDraft("s0").value, "current");
  page.clearDraft("s0");
  const next = await reload();
  for (const key of ["discard", "s0"]) assert.equal(next.getDraft(key), null);
});

test("opening an empty new composer does not consume a parked draft still waiting for space", async () => {
  const parked = store.parkedNewSessionDraftKey("/pending");
  useFullStorage([parked]);
  const page = await reload();
  const fresh = page.newSessionDraftKeyFor("first", "/pending");
  assert.equal(page.rekeyDraft(parked, fresh), null);
  page.setDraft(fresh, { value: "", images: [], references: [] });
  page.clearDraft("s0");
  const next = page.newSessionDraftKeyFor("next", "/pending");
  assert.equal(page.rekeyDraft(parked, next)?.value, "deferred");
  page.clearDraft(next);
});

test("a refused write keeps the draft in memory and drops the stale stored copy", () => {
  const storage = useStorage({ [draftKey("session-full")]: JSON.stringify({ text: "stale", at: 1 }) });
  assert.equal(store.getDraft("session-full").value, "stale");
  storage.failWrites = true;
  store.setDraft("session-full", { value: "current", images: [] });
  assert.doesNotThrow(() => store.flushStoredDrafts());
  assert.equal(storage.getItem(draftKey("session-full")), null);
  assert.equal(store.getDraft("session-full").value, "current");
});

test("unavailable or corrupt storage falls back to memory", () => {
  Object.defineProperty(window, "localStorage", {
    configurable: true,
    get: () => { throw new Error("SecurityError"); },
  });
  store.setDraft("session-private", { value: "private mode", images: [] });
  assert.doesNotThrow(() => store.flushStoredDrafts());
  assert.equal(store.getDraft("session-private").value, "private mode");
  assert.doesNotThrow(() => store.clearDraft("session-private"));

  useStorage({
    [draftKey("session-corrupt")]: "{not json",
    [draftKey("session-wrong")]: JSON.stringify({ text: 42 }),
  });
  assert.equal(store.getDraft("session-corrupt"), null);
  assert.equal(store.getDraft("session-wrong"), null);
});

test("typing that goes on is still written at the interval", async () => {
  const storage = useStorage();
  store.setDraft("session-typing", { value: "a", images: [] });
  await new Promise((resolve) => setTimeout(resolve, 200));
  store.setDraft("session-typing", { value: "ab", images: [] });
  await new Promise((resolve) => setTimeout(resolve, 150));
  assert.equal(stored(storage, "session-typing").text, "ab");
});

test("a held key stays out of storage until every hold is released", async () => {
  const storage = useStorage({ [draftKey("session-held")]: JSON.stringify({ text: "/compact", at: 1 }) });
  assert.equal(store.getDraft("session-held").value, "/compact");
  const releaseEdit = store.holdStoredDraft("session-held");
  assert.equal(storage.getItem(draftKey("session-held")), null, "the stored copy goes at once");
  const releaseCommand = store.holdStoredDraft("session-held");
  store.setDraft("session-held", { value: "rewritten", images: [] });
  store.flushStoredDrafts();
  assert.equal(storage.getItem(draftKey("session-held")), null);

  releaseCommand();
  releaseCommand();
  store.flushStoredDrafts();
  assert.equal(storage.getItem(draftKey("session-held")), null, "another hold remains");
  assert.equal((await reload()).getDraft("session-held"), null);

  releaseEdit();
  store.flushStoredDrafts();
  assert.equal(stored(storage, "session-held").text, "rewritten", "the release stores the draft again");

  const releaseCleared = store.holdStoredDraft("session-held");
  store.clearDraft("session-held");
  releaseCleared();
  store.flushStoredDrafts();
  assert.equal(storage.getItem(draftKey("session-held")), null);
});

test("the stored copy seeds a key once; the page's own changes win after that", () => {
  const storage = useStorage({ [draftKey("session-once")]: JSON.stringify({ text: "from storage", at: 1 }) });
  assert.equal(store.getDraft("session-once").value, "from storage");
  store.clearDraft("session-once");
  storage.setItem(draftKey("session-once"), JSON.stringify({ text: "another tab", at: 2 }));
  assert.equal(store.getDraft("session-once"), null);
});

test("rekeyDraft preserves reference-only target drafts when the current composer is empty", () => {
  useStorage();
  const ref = { id: "ref-1", title: "Ref" };
  store.setDraft("session-ref-only", { value: "", images: [], references: [ref] });

  const result = store.rekeyDraft("new:empty:/project", "session-ref-only", { value: "", images: [] });
  assert.deepEqual(result, { value: "", images: [], references: [ref] });
  assert.deepEqual(store.getDraft("session-ref-only"), { value: "", images: [], references: [ref] });
});

test("rekeyDraft and restoreDraftSubmission preserve and deduplicate references", () => {
  useStorage();
  const refA = { id: "ref-a", title: "Alpha" };
  const refB = { id: "ref-b", title: "Beta" };
  store.setDraft("session-merge-refs", { value: "existing", images: [], references: [refA] });

  const merged = store.rekeyDraft("new:carry:/project", "session-merge-refs", {
    value: "carried",
    images: [],
    references: [refA, refB],
  });
  assert.deepEqual(merged, {
    value: "existing\n\ncarried",
    images: [],
    references: [refA, refB],
  });
  assert.deepEqual(store.getDraft("session-merge-refs"), merged);

  const restored = store.restoreDraftSubmission("session-merge-refs", "failed send");
  assert.deepEqual(restored, {
    value: "failed send\n\nexisting\n\ncarried",
    images: [],
    references: [refA, refB],
  });
});
