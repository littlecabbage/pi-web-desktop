import { apiFetch as fetch, readJsonOrThrow } from "@pi-web-desktop/component-sdk/client";
import { useState, useEffect, useCallback, useMemo, useRef, type ButtonHTMLAttributes, type DragEvent } from "react";
import { useI18n } from "@pi-web-desktop/component-sdk/i18n";
import type { DiscoveredModel } from "@pi-web-desktop/contracts/models";
import { ContextWindowError, normalizeContextWindowOverrides, withContextWindowOverride } from "@pi-web-desktop/contracts/model-context";
import { sameModelsConfigDraft } from "@web/settings/settings-draft";
import { checkProviderEntries, isOverridesOnly, ProviderEntryError } from "@pi-web-desktop/contracts/model-provider-check";
import { checkImageMaxBytes, ImageMaxBytesError } from "@pi-web-desktop/contracts/model-image-limits";
import { checkSamplingParams, SamplingParamsError } from "@pi-web-desktop/contracts/model-sampling-params";
import type { ModelContextSettings } from "@web/models/context/ModelContextWindow";
import { setLastSettingsSelection, type ModelsSettingsTarget } from "@pi-web-desktop/component-sdk/settings-navigation";
import {
  modelDropIndex,
  moveModelEntry,
  savedModelIds,
  savedProviderNames,
  sortModelEntries,
  trackAddedModels,
  collectModelRenames,
  deleteProviderEntry,
  extendModelSelection,
  renameProviderEntry,
  removeModelEntries,
  toggleModelSelection,
  type ModelOrderChange,
} from "./models-config-helpers";
import { useConfigDetailNavigation } from "@pi-web-desktop/ui/SettingsUi";
import { useEnabledModels } from "./EnabledModelsSection";
import { errorMessage } from "@pi-web-desktop/contracts/errors";
import {
  type OAuthProvider,
  type ApiKeyProvider,
  type ModelEntry,
  type ProviderEntry,
  type ModelsJson,
  type Selection,
  readRememberedSelection,
  customSelectionExists,
  PROVIDER_ENTRY_MESSAGES,
} from "./model-editor";

// ── Main component ────────────────────────────────────────────────────────────

export interface ModelsConfigProps {
  onClose: () => void; embedded?: boolean; cwd?: string | null;
  /** The pane to open on instead of the remembered one, or the Add provider picker. */
  initialTarget?: ModelsSettingsTarget | null;
  /** Reports whether closing Settings would discard a models.json draft. */
  onDirtyChange?: (dirty: boolean) => void;
}

export function useModelsConfig({ cwd = null, initialTarget = null, onDirtyChange }: ModelsConfigProps) {
  const { t } = useI18n();
  const { openDetail, closeDetail } = useConfigDetailNavigation();
  // `enabledModels` lives in pi's settings, not models.json, so these switches
  // apply immediately instead of waiting for this panel's Save button.
  const enabledModels = useEnabledModels(cwd);
  const [config, setConfig] = useState<ModelsJson>({ providers: {} });
  /** models.json as last loaded or saved; the draft is dirty once it differs. */
  const [savedConfig, setSavedConfig] = useState<ModelsJson | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  // Set when models.json could not be read. Saving stays disabled: the draft
  // would not contain the file's providers, and a save replaces the whole file.
  const [loadError, setLoadError] = useState<string | null>(null);
  const [savedOk, setSavedOk] = useState(false);
  const [selection, setSelection] = useState<Selection | null>(() => initialTarget && initialTarget.type !== "add-provider"
    ? { type: initialTarget.type, providerId: initialTarget.providerId }
    : readRememberedSelection());
  const [oauthProviders, setOauthProviders] = useState<OAuthProvider[]>([]);
  const [apiKeyProviders, setApiKeyProviders] = useState<ApiKeyProvider[]>([]);
  /** Runtime display names of every provider, including ones with no chat models. */
  const [providerNames, setProviderNames] = useState<Record<string, string>>({});
  /** Each provider's models.json `name` as saved, which pi also reports as its runtime name. */
  const [savedNames, setSavedNames] = useState<Map<string, string>>(() => new Map());
  /** Set once the provider lists have answered; until then an overrides-only entry may be a managed provider's. */
  const [authListed, setAuthListed] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(initialTarget?.type === "add-provider");
  // A provider's pane asked for is the detail, on a phone too, as a row's click opens it.
  const openTargetDetailRef = useRef(initialTarget !== null && initialTarget.type !== "add-provider");
  useEffect(() => {
    if (!openTargetDetailRef.current) return;
    openTargetDetailRef.current = false;
    openDetail();
  }, [openDetail]);
  /** Provider ids as models.json has them on disk, and where renames moved them. */
  const savedProvidersRef = useRef<Set<string>>(new Set());
  const renamesRef = useRef<Map<string, string>>(new Map());
  /**
   * Per provider, the model id saved at each slot, or null for a model added
   * since. Mirroring the draft's array moves is what lets a save tell a rename
   * from an unrelated edit without guessing.
   */
  const savedModelIdsRef = useRef<Map<string, (string | null)[]>>(new Map());
  /** Sidebar row keys by model object: a moved row stays mounted, and keeps focus. */
  const modelKeysRef = useRef(new WeakMap<ModelEntry, string>());
  const modelKeySequenceRef = useRef(0);
  /** The model row being dragged, and the row its drop line is on. */
  const draggedModelRef = useRef<{ providerName: string; index: number } | null>(null);
  const [modelDrop, setModelDrop] = useState<{ providerName: string; index: number; after: boolean } | null>(null);
  /**
   * Models picked for bulk deletion, scoped to one provider's footer. Entering
   * closes a model detail; switching to another row leaves the mode.
   */
  const [modelSelection, setModelSelection] = useState<{ providerName: string; indices: Set<number> } | null>(null);
  const selectionAnchorRef = useRef<number | null>(null);
  /** Receives the focus a removed Select button cannot keep, so Escape still reaches the panel. */
  const selectAllModelsRef = useRef<HTMLButtonElement | null>(null);
  const selectingProviderRef = useRef<string | null>(null);
  /**
   * The provider name field while it differs from the provider's id. Save
   * applies it like every other visible edit; Rename applies it right away.
   */
  const [providerNameDraft, setProviderNameDraft] = useState<{ provider: string; name: string } | null>(null);

  /** Resolves true once the lists and runtime names have been replaced. */
  const refreshAuthProviders = useCallback(() => fetch("/api/auth/providers")
    .then((r) => r.json())
    .then((d: { oauthProviders?: OAuthProvider[]; apiKeyProviders?: ApiKeyProvider[]; providerNames?: Record<string, string> }) => {
      if (Array.isArray(d.oauthProviders)) setOauthProviders(d.oauthProviders);
      if (Array.isArray(d.apiKeyProviders)) setApiKeyProviders(d.apiKeyProviders);
      setProviderNames(d.providerNames ?? {});
      return true;
    })
    .catch(() => false)
    .finally(() => setAuthListed(true)), []);

  // A key or a sign-in decides which providers have models, so the switches are read again too.
  const { refresh: refreshEnabledModels } = enabledModels;
  const refreshAfterAuthChange = useCallback(() => {
    void refreshAuthProviders();
    refreshEnabledModels();
  }, [refreshAuthProviders, refreshEnabledModels]);

  useEffect(() => {
    fetch("/api/models-config")
      .then((r) => readJsonOrThrow<ModelsJson>(r))
      .then((d) => {
        const normalized = d.providers ? d : { ...d, providers: {} };
        setConfig(normalized);
        setSavedConfig(normalized);
        savedProvidersRef.current = new Set(Object.keys(normalized.providers ?? {}));
        savedModelIdsRef.current = savedModelIds(normalized);
        setSavedNames(savedProviderNames(normalized));
        const keys = Object.keys(normalized.providers ?? {});
        setSelection((current) => current && customSelectionExists(normalized, current)
          ? current
          : keys[0]
            ? { type: "provider", name: keys[0] }
            : null);
      })
      .catch((e: unknown) => setLoadError(errorMessage(e)))
      .finally(() => setLoading(false));
    refreshAuthProviders();
  }, [refreshAuthProviders]);

  useEffect(() => {
    if (selection) setLastSettingsSelection("models", JSON.stringify(selection));
  }, [selection]);

  // A provider name typed but not applied is part of the draft, as Save writes it.
  const pendingProviderName = providerNameDraft?.name.trim() ?? "";
  const dirty = useMemo(() => {
    if (loading || loadError || !savedConfig) return false;
    if (providerNameDraft && config.providers?.[providerNameDraft.provider]
      && pendingProviderName && pendingProviderName !== providerNameDraft.provider) return true;
    return !sameModelsConfigDraft(config, savedConfig);
  }, [config, loadError, loading, pendingProviderName, providerNameDraft, savedConfig]);

  useEffect(() => {
    onDirtyChange?.(dirty);
    return () => onDirtyChange?.(false);
  }, [dirty, onDirtyChange]);

  // A provider switch, or any other row opening its detail, leaves selection mode.
  useEffect(() => {
    if (!modelSelection) return;
    if (selection?.type === "provider" && selection.name === modelSelection.providerName) return;
    setModelSelection(null);
    selectionAnchorRef.current = null;
    draggedModelRef.current = null;
    setModelDrop(null);
  }, [modelSelection, selection]);

  // Entering replaces the Select button that had focus with the selection footer.
  useEffect(() => {
    const providerName = modelSelection?.providerName ?? null;
    if (providerName && providerName !== selectingProviderRef.current) {
      // A row click keeps focus on that row; only a removed Select button needs a new target.
      const active = document.activeElement;
      if (!active || active === document.body || !active.isConnected) {
        selectAllModelsRef.current?.focus({ preventScroll: true });
      }
    }
    selectingProviderRef.current = providerName;
  }, [modelSelection]);

  // An overrides-only entry belongs to its managed provider, not a duplicate custom provider.
  useEffect(() => {
    if (selection?.type !== "provider") return;
    const entry = config.providers?.[selection.name];
    // Clearing a saved display name leaves only overrides: keep the panel until the name is saved away.
    if (!entry || !isOverridesOnly(entry) || savedNames.has(selection.name)) return;
    if (oauthProviders.some((provider) => provider.id === selection.name)) {
      setSelection({ type: "oauth", providerId: selection.name });
    } else if (apiKeyProviders.some((provider) => provider.id === selection.name)) {
      setSelection({ type: "apikey", providerId: selection.name });
    }
  }, [apiKeyProviders, config.providers, oauthProviders, savedNames, selection]);

  const contextSettings = (providerId: string): ModelContextSettings => ({
    overrides: config.providers?.[providerId]?.modelOverrides,
    disabled: loading || saving || loadError !== null,
    onChange: (modelId, value) => {
      try {
        setConfig(withContextWindowOverride(config, providerId, modelId, value));
        setSavedOk(false);
        setSaveError(null);
      } catch (error) {
        setSaveError(errorMessage(error));
      }
    },
  });

  const addCustomProvider = useCallback(() => {
    let finalName = "new-provider";
    let n = 1;
    while (config.providers?.[finalName]) finalName = `new-provider-${n++}`;
    setConfig((prev) => ({ ...prev, providers: { ...(prev.providers ?? {}), [finalName]: { api: "openai-completions" } } }));
    setSelection({ type: "provider", name: finalName });
  }, [config.providers]);

  const updateProvider = useCallback((name: string, p: ProviderEntry) => {
    setConfig((prev) => ({ ...prev, providers: { ...(prev.providers ?? {}), [name]: p } }));
  }, []);

  /** Moves a provider in `draft`; returns the moved config, or null when the id is taken. */
  const applyProviderRename = useCallback((draft: ModelsJson, oldName: string, newName: string): ModelsJson | null => {
    // Remember where each saved provider ended up, so the enabledModels entries
    // can follow it on save instead of pointing at an id that no longer exists.
    const next = renameProviderEntry(draft, {
      savedProviders: savedProvidersRef.current,
      renames: renamesRef.current,
      slots: savedModelIdsRef.current,
    }, oldName, newName);
    if (!next) return null;
    setConfig(next);
    setProviderNameDraft(null);
    setSelection((prev) => {
      if (!prev) return prev;
      if (prev.type === "provider" && prev.name === oldName) return { type: "provider", name: newName };
      if (prev.type === "model" && prev.providerName === oldName) return { ...prev, providerName: newName };
      return prev;
    });
    return next;
  }, []);

  const renameProvider = useCallback((oldName: string, newName: string) => {
    if (applyProviderRename(config, oldName, newName)) setSaveError(null);
    else setSaveError(t("models.providerIdTaken", { name: newName }));
  }, [applyProviderRename, config, t]);

  const deleteProvider = useCallback((name: string) => {
    const next = deleteProviderEntry(config, {
      savedProviders: savedProvidersRef.current,
      renames: renamesRef.current,
      slots: savedModelIdsRef.current,
    }, name);
    const remaining = Object.keys(next.providers ?? {});
    setProviderNameDraft((prev) => prev?.provider === name ? null : prev);
    setConfig(next);
    setSelection(remaining.length > 0 ? { type: "provider", name: remaining[0] } : null);
    // A phone goes back to the list the provider left, not to another provider's detail.
    closeDetail();
  }, [config, closeDetail]);

  const addModel = useCallback((providerName: string) => {
    trackAddedModels(savedModelIdsRef.current, providerName, 1);
    setConfig((prev) => {
      const provider = prev.providers?.[providerName] ?? {};
      const models = [...(provider.models ?? []), { id: "" }];
      return { ...prev, providers: { ...(prev.providers ?? {}), [providerName]: { ...provider, models } } };
    });
    setConfig((prev) => {
      const idx = (prev.providers?.[providerName]?.models?.length ?? 1) - 1;
      setSelection({ type: "model", providerName, index: idx });
      return prev;
    });
  }, []);

  const addDiscoveredModels = useCallback((providerName: string, discovered: DiscoveredModel[]) => {
    setConfig((prev) => {
      const known = new Set((prev.providers?.[providerName]?.models ?? []).map((model) => model.id));
      trackAddedModels(
        savedModelIdsRef.current,
        providerName,
        discovered.filter((model) => !known.has(model.id)).length,
      );
      const provider = prev.providers?.[providerName] ?? {};
      const models = [...(provider.models ?? [])];
      const existingIds = new Set(models.map((model) => model.id));
      for (const discoveredModel of discovered) {
        if (existingIds.has(discoveredModel.id)) continue;
        existingIds.add(discoveredModel.id);
        // Keeps the capabilities the upstream published (#856).
        models.push({ ...discoveredModel });
      }
      return { ...prev, providers: { ...(prev.providers ?? {}), [providerName]: { ...provider, models } } };
    });
  }, []);

  const updateModel = useCallback((providerName: string, index: number, m: ModelEntry) => {
    setConfig((prev) => {
      const provider = prev.providers?.[providerName] ?? {};
      const models = [...(provider.models ?? [])];
      // The edited model keeps its row key, so its sidebar row is not remounted on every keystroke.
      const key = modelKeysRef.current.get(models[index]);
      if (key) modelKeysRef.current.set(m, key);
      models[index] = m;
      return { ...prev, providers: { ...(prev.providers ?? {}), [providerName]: { ...provider, models } } };
    });
  }, []);

  const applyModelOrder = useCallback((change: ModelOrderChange<ModelsJson> | null) => {
    if (!change) return;
    setConfig(change.config);
    setSavedOk(false);
    setSaveError(null);
    setSelection((current) => current?.type === "model" && current.providerName === change.providerName
      ? { ...current, index: change.order.indexOf(current.index) }
      : current);
  }, []);

  const moveModel = useCallback((providerName: string, from: number, to: number) => {
    if (saving || loadError) return;
    applyModelOrder(moveModelEntry(config, savedModelIdsRef.current, providerName, from, to));
  }, [applyModelOrder, config, loadError, saving]);

  /**
   * Native drag and drop of a model row within its provider, as the right
   * panel's tabs do: desktop only (iOS never starts it from a touch), with the
   * browser's own edge scrolling.
   */
  const modelDragProps = (providerName: string, index: number, modelId: string): ButtonHTMLAttributes<HTMLButtonElement> => {
    // Rows toggle instead of moving while the provider's models are being picked.
    if (modelSelection) return {};
    const target = (event: DragEvent<HTMLButtonElement>) => {
      const dragged = draggedModelRef.current;
      if (dragged?.providerName !== providerName) return null;
      const rect = event.currentTarget.getBoundingClientRect();
      const after = event.clientY >= rect.top + rect.height / 2;
      return { from: dragged.index, to: modelDropIndex(dragged.index, index, after), after };
    };
    const endDrag = () => {
      draggedModelRef.current = null;
      setModelDrop(null);
    };
    return {
      draggable: !saving && !loadError,
      onDragStart: (event) => {
        draggedModelRef.current = { providerName, index };
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", modelId);
      },
      onDragOver: (event) => {
        const drop = target(event);
        if (!drop) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        // No line where the drop would leave the order as it is.
        const next = drop.to === drop.from ? null : { providerName, index, after: drop.after };
        setModelDrop((prev) => prev?.providerName === next?.providerName && prev?.index === next?.index && prev?.after === next?.after ? prev : next);
      },
      onDragLeave: (event) => {
        if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
        setModelDrop((prev) => prev?.providerName === providerName && prev.index === index ? null : prev);
      },
      onDrop: (event) => {
        const drop = target(event);
        if (!drop) return;
        event.preventDefault();
        moveModel(providerName, drop.from, drop.to);
        endDrag();
      },
      onDragEnd: endDrag,
    };
  };

  const sortModels = useCallback((providerName: string) => {
    if (saving || loadError) return;
    applyModelOrder(sortModelEntries(config, savedModelIdsRef.current, providerName));
  }, [applyModelOrder, config, loadError, saving]);

  const removeModel = useCallback((providerName: string, index: number) => {
    savedModelIdsRef.current.get(providerName)?.splice(index, 1);
    setConfig((prev) => {
      const provider = prev.providers?.[providerName] ?? {};
      const models = [...(provider.models ?? [])];
      models.splice(index, 1);
      return { ...prev, providers: { ...(prev.providers ?? {}), [providerName]: { ...provider, models: models.length ? models : undefined } } };
    });
    setSelection({ type: "provider", name: providerName });
    closeDetail();
  }, [closeDetail]);

  const startModelSelection = useCallback((providerName: string, indices: Iterable<number> = [], anchor: number | null = null) => {
    // Entering closes the model detail and leaves no drag state behind.
    setSelection({ type: "provider", name: providerName });
    setModelSelection({ providerName, indices: new Set(indices) });
    selectionAnchorRef.current = anchor;
    draggedModelRef.current = null;
    setModelDrop(null);
  }, []);

  const exitModelSelection = useCallback(() => {
    setModelSelection(null);
    selectionAnchorRef.current = null;
    draggedModelRef.current = null;
    setModelDrop(null);
  }, []);

  const toggleSelectedModel = (providerName: string, index: number, shiftKey: boolean) => {
    if (!modelSelection || modelSelection.providerName !== providerName) return;
    const anchor = selectionAnchorRef.current;
    if (shiftKey && anchor !== null) {
      setModelSelection({ providerName, indices: extendModelSelection(modelSelection.indices, anchor, index) });
      return;
    }
    selectionAnchorRef.current = index;
    setModelSelection({ providerName, indices: toggleModelSelection(modelSelection.indices, index) });
  };

  const selectAllModels = (providerName: string) => {
    const count = config.providers?.[providerName]?.models?.length ?? 0;
    setModelSelection({ providerName, indices: new Set(Array.from({ length: count }, (_, index) => index)) });
    selectionAnchorRef.current = null;
  };

  const clearModelSelection = () => {
    setModelSelection((current) => current ? { ...current, indices: new Set() } : current);
    selectionAnchorRef.current = null;
  };

  const deleteSelectedModels = useCallback((providerName: string) => {
    if (saving || loadError || !modelSelection || modelSelection.providerName !== providerName) return;
    const next = removeModelEntries(config, savedModelIdsRef.current, providerName, [...modelSelection.indices]);
    if (!next) return;
    setConfig(next);
    setModelSelection({ providerName, indices: new Set() });
    selectionAnchorRef.current = null;
    setSavedOk(false);
    setSaveError(null);
    // The Delete button may have just disabled itself; keep focus inside the panel for Escape.
    selectAllModelsRef.current?.focus({ preventScroll: true });
  }, [config, loadError, modelSelection, saving]);

  const handleSave = useCallback(async () => {
    if (loadError) return;
    setSaving(true);
    setSaveError(null);
    setSavedOk(false);
    // A provider name typed but not applied with Rename is still a visible
    // edit: move the provider before writing, like every other field.
    let draft = config;
    const pendingName = providerNameDraft?.name.trim();
    if (providerNameDraft && pendingName && config.providers?.[providerNameDraft.provider]) {
      const renamed = applyProviderRename(config, providerNameDraft.provider, pendingName);
      if (!renamed) {
        setSaveError(t("models.providerIdTaken", { name: pendingName }));
        setSaving(false);
        return;
      }
      draft = renamed;
    }
    try {
      draft = normalizeContextWindowOverrides(draft);
      checkProviderEntries(draft);
      checkImageMaxBytes(draft);
      checkSamplingParams(draft);
      const res = await fetch("/api/models-config", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(draft),
      });
      await readJsonOrThrow(res);
      setSavedOk(true);
      setSavedConfig(draft);
      setTimeout(() => setSavedOk(false), 2000);
      // models.json just changed under the switches: providers may have been
      // renamed, models added, deleted or renamed. Re-verify the stored
      // patterns against the new catalog and re-read.
      const renames = [...renamesRef.current].map(([from, to]) => ({ from, to }));
      const modelRenames = collectModelRenames(draft, savedModelIdsRef.current, renamesRef.current);
      savedProvidersRef.current = new Set(Object.keys(draft.providers ?? {}));
      savedModelIdsRef.current = savedModelIds(draft);
      renamesRef.current.clear();
      enabledModels.resync(renames, modelRenames);
      // Runtime names follow the saved ids and `name`s. Until they arrive, the old runtime
      // name still equals the old saved `name`, so both move together.
      const nextSavedNames = savedProviderNames(draft);
      void refreshAuthProviders().then((refreshed) => { if (refreshed) setSavedNames(nextSavedNames); });
    } catch (e) {
      if (e instanceof ProviderEntryError) {
        setSaveError(t(PROVIDER_ENTRY_MESSAGES[e.problem], { provider: e.provider }));
        // pi would not load the entry: show it, to be filled in or deleted.
        setSelection({ type: "provider", name: e.provider });
      } else if (e instanceof ContextWindowError) setSaveError(t("models.contextInvalid", { model: e.model }));
      else if (e instanceof SamplingParamsError) {
        setSaveError(t(e.field === "samplingParams" ? "models.samplingParamsInvalid" : "models.samplingByLevelInvalid", { model: e.model }));
      } else setSaveError(e instanceof ImageMaxBytesError ? t("models.imageMaxBytesInvalid", { model: e.model }) : errorMessage(e));
    } finally {
      setSaving(false);
    }
  }, [applyProviderRename, config, enabledModels, loadError, providerNameDraft, refreshAuthProviders, t]);

  return {
    t, openDetail, enabledModels, config, loading, saving, saveError, loadError, savedOk, selection,
    setSelection, oauthProviders, apiKeyProviders, providerNames, savedNames, authListed, pickerOpen,
    setPickerOpen, modelKeysRef, modelKeySequenceRef, modelDrop, modelSelection, selectAllModelsRef,
    providerNameDraft, setProviderNameDraft, refreshAfterAuthChange, dirty, contextSettings, addCustomProvider,
    updateProvider, renameProvider, deleteProvider, addModel, addDiscoveredModels, updateModel, moveModel,
    modelDragProps, sortModels, removeModel, startModelSelection, exitModelSelection, toggleSelectedModel,
    selectAllModels, clearModelSelection, deleteSelectedModels, handleSave,
  };
}
