import { isOverridesOnly } from "@pi-web-desktop/contracts/model-provider-check";
import { modelSidebarLabel, providerRuntimeName, providerSidebarLabel, modifierClickSelection } from "./models-config-helpers";
import {
  ConfigButton,
  ConfigDetail,
  ConfigDetailStack,
  ConfigEmptyState,
  ConfigFooter,
  ConfigListAction,
  ConfigPanelShell,
  ConfigSidebar,
  ConfigSidebarItem,
  ConfigSidebarList,
  ConfigSidebarText,
  ConfigSplitView,
} from "@pi-web-desktop/ui/SettingsUi";
import { EnabledModelsBanner } from "./EnabledModelsSection";
import { providerBadgeLabel } from "./enabled-models-helpers";
import { ProviderIcon } from "@web/models/providers/ProviderIcon";
import type { ProviderEntry } from "./model-editor";
import { ProviderDetail } from "./ProviderDetail";
import { ModelDetail } from "./ModelDetail";
import { OAuthDetail } from "./OAuthDetail";
import { ApiKeyDetail } from "./ApiKeyDetail";
import { AddProviderPicker } from "./AddProviderPicker";
import { type ModelsConfigProps, useModelsConfig } from "./useModelsConfig";

export function ModelsConfig(props: ModelsConfigProps) {
  const { onClose, embedded = false } = props;
  const {
    t, openDetail, enabledModels, config, loading, saving, saveError, loadError, savedOk, selection,
    setSelection, oauthProviders, apiKeyProviders, providerNames, savedNames, authListed, pickerOpen,
    setPickerOpen, modelKeysRef, modelKeySequenceRef, modelDrop, modelSelection, selectAllModelsRef,
    providerNameDraft, setProviderNameDraft, refreshAfterAuthChange, dirty, contextSettings, addCustomProvider,
    updateProvider, renameProvider, deleteProvider, addModel, addDiscoveredModels, updateModel, moveModel,
    modelDragProps, sortModels, removeModel, startModelSelection, exitModelSelection, toggleSelectedModel,
    selectAllModels, clearModelSelection, deleteSelectedModels, handleSave,
  } = useModelsConfig(props);

  const providers = Object.entries(config.providers ?? {}).filter(([id, entry]) => {
    if (!isOverridesOnly(entry) || savedNames.has(id)) return true;
    const managed = oauthProviders.some((provider) => provider.id === id) || apiKeyProviders.some((provider) => provider.id === id);
    return authListed && !managed;
  });
  const customProviderLabel = (providerId: string, entry: ProviderEntry) => providerSidebarLabel(
    providerId,
    entry,
    providerRuntimeName(
      providerNames[providerId] ?? enabledModels.view?.providers.find((provider) => provider.id === providerId)?.name,
      savedNames.get(providerId),
    ),
  );
  // `12/40` next to a provider makes a narrowed selector visible at a glance.
  const scopeBadge = (providerId: string) => {
    const label = providerBadgeLabel(enabledModels.view, providerId);
    return label ? <span className="models-sidebar-badge">{label}</span> : null;
  };
  const activeOAuth = oauthProviders.filter((p) => p.loggedIn);
  // An unresolved stored key still owns its provider, so it is listed with the configured ones.
  const activeApiKey = apiKeyProviders.filter((p) => p.configured || p.unresolved);

  // Resolve current detail
  const detailContent = (() => {
    if (!selection) return null;
    if (selection.type === "oauth") {
      const p = oauthProviders.find((p) => p.id === selection.providerId);
      if (!p) return null;
      return <OAuthDetail key={p.id} provider={p} onRefresh={refreshAfterAuthChange} enabledModels={enabledModels} contextSettings={contextSettings(p.id)} />;
    }
    if (selection.type === "apikey") {
      const p = apiKeyProviders.find((p) => p.id === selection.providerId);
      if (!p) return null;
      return <ApiKeyDetail key={p.id} provider={p} onRefresh={refreshAfterAuthChange} enabledModels={enabledModels} contextSettings={contextSettings(p.id)} />;
    }
    if (selection.type === "provider") {
      const provider = config.providers?.[selection.name];
      // Only an entry the list shows as custom: an overrides-only one waits for the provider lists.
      if (!provider || !providers.some(([id]) => id === selection.name)) return null;
      return (
        <ProviderDetail
          key={selection.name}
          name={selection.name}
          editingName={providerNameDraft?.provider === selection.name ? providerNameDraft.name : selection.name}
          fallbackLabel={customProviderLabel(selection.name, {})}
          provider={provider}
          onChange={(p) => updateProvider(selection.name, p)}
          onEditingNameChange={(n) => setProviderNameDraft(n === selection.name ? null : { provider: selection.name, name: n })}
          onRename={(n) => renameProvider(selection.name, n)}
          onDelete={() => deleteProvider(selection.name)}
          onAddModels={(models) => addDiscoveredModels(selection.name, models)}
          enabledModels={enabledModels}
        />
      );
    }
    const provider = config.providers?.[selection.providerName];
    const model = provider?.models?.[selection.index];
    if (!model) return null;
    return (
      <ModelDetail
        key={`${selection.providerName}-${selection.index}`}
        providerName={selection.providerName}
        provider={provider}
        model={model}
        onChange={(m) => updateModel(selection.providerName, selection.index, m)}
        onDelete={() => removeModel(selection.providerName, selection.index)}
      />
    );
  })();

  return (
    <>
    <ConfigPanelShell embedded={embedded} title={t("common.models")} subtitle="~/.pi/agent/models.json" closeLabel={t("i18n.close")} onClose={onClose}>
      <div
        style={{ display: "contents" }}
        onKeyDown={(event) => {
          // Escape leaves selection mode before Settings' own Escape closes the panel.
          if (!modelSelection || event.key !== "Escape" || event.defaultPrevented) return;
          if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
          event.preventDefault();
          exitModelSelection();
        }}
      >

        <EnabledModelsBanner controller={enabledModels} />

        {/* Body */}
        <ConfigSplitView>

          {/* Left: tree */}
          <ConfigSidebar>
            <ConfigSidebarList>
              {/* Active OAuth subscriptions */}
              {activeOAuth.map((p) => {
                const isSelected = selection?.type === "oauth" && selection.providerId === p.id;
                return (
                  <ConfigSidebarItem
                    key={p.id}
                    active={isSelected}
                    onClick={() => setSelection({ type: "oauth", providerId: p.id })}
                  >
                    <ProviderIcon id={p.id} size={16} />
                    <ConfigSidebarText className="is-grow">{p.name}</ConfigSidebarText>
                    {scopeBadge(p.id)}
                  </ConfigSidebarItem>
                );
              })}

              {/* Active API key providers */}
              {activeApiKey.map((p) => {
                const isSelected = selection?.type === "apikey" && selection.providerId === p.id;
                return (
                  <ConfigSidebarItem
                    key={p.id}
                    active={isSelected}
                    onClick={() => setSelection({ type: "apikey", providerId: p.id })}
                  >
                    <ProviderIcon id={p.id} size={16} />
                    <ConfigSidebarText className="is-grow">{p.displayName}</ConfigSidebarText>
                    {p.unresolved && (
                      <span role="img" aria-label={t("models.storedKeyUnresolved")} title={t("models.storedKeyUnresolved")}
                        style={{ width: 7, height: 7, borderRadius: "50%", background: "#f87171", flexShrink: 0 }} />
                    )}
                    {scopeBadge(p.id)}
                  </ConfigSidebarItem>
                );
              })}

              {/* Divider before custom providers, only when there are active managed providers */}
              {(activeOAuth.length > 0 || activeApiKey.length > 0) && providers.length > 0 && (
                <div style={{ margin: "4px 8px", borderTop: "1px solid var(--border)" }} />
              )}

              {/* Custom providers */}
              {loading ? (
                 <div style={{ padding: "10px 8px", fontSize: 12, color: "var(--text-muted)" }}>{t("i18n.loading")}</div>
              ) : providers.map(([pName, pData]) => {
                const isProviderSelected = selection?.type === "provider" && selection.name === pName;
                const models = pData.models ?? [];
                const selecting = modelSelection?.providerName === pName;
                const selectedCount = selecting ? modelSelection.indices.size : 0;
                return (
                  <div key={pName} style={{ marginBottom: 2 }}>
                    {/* Provider row */}
                    <ConfigSidebarItem
                      onClick={() => setSelection({ type: "provider", name: pName })}
                      active={isProviderSelected}
                    >
                      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: "var(--text-dim)", flexShrink: 0 }}>
                        <rect x="4" y="4" width="16" height="16" rx="2" /><rect x="9" y="9" width="6" height="6" />
                        <line x1="9" y1="1" x2="9" y2="4" /><line x1="15" y1="1" x2="15" y2="4" />
                        <line x1="9" y1="20" x2="9" y2="23" /><line x1="15" y1="20" x2="15" y2="23" />
                        <line x1="20" y1="9" x2="23" y2="9" /><line x1="20" y1="14" x2="23" y2="14" />
                        <line x1="1" y1="9" x2="4" y2="9" /><line x1="1" y1="14" x2="4" y2="14" />
                      </svg>
                      <ConfigSidebarText className="is-grow">
                        {customProviderLabel(pName, pData)}
                      </ConfigSidebarText>
                      {scopeBadge(pName)}
                    </ConfigSidebarItem>

                    {/* Model rows */}
                    {models.map((m, i) => {
                      const isModelSelected = selection?.type === "model" && selection.providerName === pName && selection.index === i;
                      const isChecked = selecting && modelSelection.indices.has(i);
                      let modelKey = modelKeysRef.current.get(m);
                      if (!modelKey) {
                        modelKey = `model-${++modelKeySequenceRef.current}`;
                        modelKeysRef.current.set(m, modelKey);
                      }
                      const drop = modelDrop?.providerName === pName && modelDrop.index === i ? modelDrop : null;
                      return (
                        <ConfigSidebarItem
                          key={modelKey}
                          active={!selecting && isModelSelected}
                          aria-pressed={selecting ? isChecked : undefined}
                          className={`models-sidebar-indented-item${isChecked ? " is-model-selected" : ""}`}
                          style={drop ? { boxShadow: `inset 0 ${drop.after ? "-2px" : "2px"} 0 var(--accent)` } : undefined}
                          aria-keyshortcuts={selecting ? undefined : "Alt+ArrowUp Alt+ArrowDown"}
                          onClick={(event) => {
                            if (selecting) {
                              // Toggle the row instead of opening the model detail.
                              event.preventDefault();
                              toggleSelectedModel(pName, i, event.shiftKey);
                              return;
                            }
                            const openModel = selection?.type === "model" && selection.providerName === pName
                              ? selection.index
                              : null;
                            if (openModel !== null && (event.shiftKey || event.ctrlKey || event.metaKey)) {
                              // A modified click on a second row starts selection mode from the open model.
                              event.preventDefault();
                              startModelSelection(pName, modifierClickSelection(openModel, i, event.shiftKey), i);
                              return;
                            }
                            setSelection({ type: "model", providerName: pName, index: i });
                          }}
                          onKeyDown={(event) => {
                            if (modelSelection || !event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
                            const direction = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : null;
                            if (direction === null) return;
                            event.preventDefault();
                            moveModel(pName, i, i + direction);
                          }}
                          {...modelDragProps(pName, i, m.id)}
                        >
                          <ConfigSidebarText className="is-grow" style={{ color: m.id ? "var(--text-muted)" : "var(--text-dim)" }}>
                            {modelSidebarLabel(m) || t("i18n.newModel")}
                          </ConfigSidebarText>
                          {isChecked && (
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ color: "var(--accent)", flexShrink: 0 }}>
                              <polyline points="20 6 9 17 4 12" />
                            </svg>
                          )}
                          {m.reasoning && (
                            <span style={{ fontSize: 9, padding: "1px 4px", background: "rgba(99,102,241,0.12)", color: "rgba(99,102,241,0.8)", borderRadius: 3, flexShrink: 0 }}>T</span>
                          )}
                        </ConfigSidebarItem>
                      );
                    })}

                    {/* Keyed apart, so the Select button unmounts instead of becoming Delete and keeping the focus. */}
                    {selecting ? (
                      <div key="selecting" className="models-sidebar-model-footer models-sidebar-selection-footer">
                        <button
                          type="button"
                          ref={selectAllModelsRef}
                          className="models-sidebar-selection-action is-grow"
                          onClick={() => selectAllModels(pName)}
                        >
                          {t("models.selectAll")}
                        </button>
                        <button
                          type="button"
                          className="models-sidebar-selection-action"
                          onClick={clearModelSelection}
                        >
                          {t("models.clearSelection")}
                        </button>
                        <button
                          type="button"
                          className="models-sidebar-selection-action is-danger"
                          disabled={saving || loadError !== null || selectedCount === 0}
                          onClick={() => deleteSelectedModels(pName)}
                        >
                          {t("models.deleteSelected", { count: selectedCount })}
                        </button>
                        <button
                          type="button"
                          className="models-sidebar-selection-action"
                          onClick={exitModelSelection}
                        >
                          {t("models.done")}
                        </button>
                      </div>
                    ) : (
                      <div key="footer" className="models-sidebar-model-footer">
                        <ConfigSidebarItem
                          className="models-sidebar-indented-item models-sidebar-add-item"
                          onClick={(e) => { e.stopPropagation(); addModel(pName); }}
                        >
                          <ConfigSidebarText>+ {t("i18n.model")}</ConfigSidebarText>
                        </ConfigSidebarItem>
                        <button
                          type="button"
                          className="models-sidebar-sort-button"
                          aria-label={t("models.sortByName")}
                          title={t("models.sortByName")}
                          disabled={saving || loadError !== null || models.length < 2}
                          onClick={() => sortModels(pName)}
                        >
                          A–Z
                        </button>
                        <button
                          type="button"
                          className="models-sidebar-select-button"
                          disabled={saving || loadError !== null || models.length === 0}
                          onClick={() => startModelSelection(pName)}
                        >
                          {t("models.select")}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </ConfigSidebarList>

            {/* Add provider */}
            {/* The picker chooses first; its choice opens the detail on a phone. */}
            <ConfigListAction onClick={(event) => { event.preventDefault(); setPickerOpen(true); }}>{t("i18n.addProvider")}</ConfigListAction>
          </ConfigSidebar>

          {/* Right: detail */}
          <ConfigDetail>
            <ConfigDetailStack className="is-fill">
              {loading ? null : detailContent ?? (
                <ConfigEmptyState>{t("i18n.selectProviderModel")}</ConfigEmptyState>
              )}
            </ConfigDetailStack>
          </ConfigDetail>
        </ConfigSplitView>

        {/* Footer */}
        <ConfigFooter status={(loadError || saveError) ? (
          <span style={{ color: "var(--danger)" }}>
            {loadError ? t("models.configUnreadable", { error: loadError }) : saveError}
          </span>
        ) : t("models.applyHelp")}>
          {!embedded && <ConfigButton onClick={onClose}>{t("i18n.cancel")}</ConfigButton>}
          <ConfigButton
            variant="primary"
            onClick={handleSave}
            disabled={saving || savedOk || !dirty}
            className={savedOk ? "is-success" : undefined}
          >
            {savedOk && (
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"
                className="config-button-success-icon">
                <polyline points="20 6 9 17 4 12" />
              </svg>
            )}
             <span>{savedOk ? t("i18n.saved") : saving ? t("i18n.saving") : t("i18n.save")}</span>
          </ConfigButton>
        </ConfigFooter>
      </div>
    </ConfigPanelShell>
    {pickerOpen && (
      <AddProviderPicker
        oauthProviders={oauthProviders}
        apiKeyProviders={apiKeyProviders}
        onSelectOAuth={(id) => { setSelection({ type: "oauth", providerId: id }); openDetail(); }}
        onSelectApiKey={(id) => { setSelection({ type: "apikey", providerId: id }); openDetail(); }}
        onAddCustom={() => { addCustomProvider(); openDetail(); }}
        onClose={() => setPickerOpen(false)}
      />
    )}
    </>
  );
}
