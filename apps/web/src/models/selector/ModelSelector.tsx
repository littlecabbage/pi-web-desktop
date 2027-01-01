import { useEffect, useState } from "react";
import { useI18n } from "@pi-web-desktop/component-sdk/i18n";
import { useIsMobile } from "@/hooks/useIsMobile";
import {
  Button,
  Dialog,
  DialogBackdrop,
  DialogPopup,
  DialogPortal,
  Input,
  Popover,
  PopoverPopup,
  PopoverPortal,
  PopoverPositioner,
  PopoverTrigger,
  cn,
} from "@pi-web-desktop/ui/ui";
import { SelectorRow } from "./SelectorRow";

export interface ModelSelectorOption {
  provider: string;
  /** The provider's display name; falls back to `provider` in the group heading. */
  providerName?: string;
  modelId: string;
  name: string;
}

interface ModelSelectorGroup {
  provider: string;
  providerName: string;
  options: ModelSelectorOption[];
}

interface ModelSelectorProps {
  options: ModelSelectorOption[];
  value?: { provider: string; modelId: string } | null;
  onChange: (provider: string, modelId: string) => void;
  /** Live sessions can reapply saved metadata by choosing their current model again. */
  onReselect?: (provider: string, modelId: string) => void;
  onClear?: () => void;
  emptyLabel?: string;
  selectedLabel?: string;
  disabled?: boolean;
  busy?: boolean;
  isAutoSelection?: boolean;
  ariaLabel?: string;
  variant?: "toolbar" | "field";
  placement?: "up" | "auto";
  /** The model new sessions start with; its row gets a filled star. */
  defaultValue?: { provider: string; modelId: string } | null;
  /** Shows a star on every row that saves it as the default. */
  onSetDefault?: (provider: string, modelId: string) => void;
  /** Every available model, once loaded; listed under "all". */
  allOptions?: ModelSelectorOption[] | null;
  /** Set only while `enabledModels` narrows `options`: shows pi's `/model` "scoped | all" row and loads `allOptions`. */
  onShowAll?: () => void;
}

const MODEL_FILTER_THRESHOLD = 8;

export function filterModelOptions(options: ModelSelectorOption[], query: string): ModelSelectorOption[] {
  const normalizedQuery = query.trim().toLocaleLowerCase();
  if (!normalizedQuery) return options;

  return options.filter((option) => (
    `${option.name} ${option.providerName ?? ""} ${option.modelId} ${option.provider}/${option.modelId}`
      .toLocaleLowerCase()
      .includes(normalizedQuery)
  ));
}

/** Groups in first-appearance order; never re-sorts, so a models.json provider keeps its file's order (#783). */
export function groupModelOptions(options: ModelSelectorOption[]): ModelSelectorGroup[] {
  const groups: ModelSelectorGroup[] = [];
  for (const option of options) {
    const existing = groups.find((group) => group.provider === option.provider);
    if (existing) {
      existing.options.push(option);
      if (existing.providerName === existing.provider && option.providerName?.trim()) {
        existing.providerName = option.providerName.trim();
      }
    } else {
      groups.push({
        provider: option.provider,
        providerName: option.providerName?.trim() || option.provider,
        options: [option],
      });
    }
  }
  return groups;
}

/**
 * A picked row closes the menu. Another model, or any pick while the current one was chosen
 * automatically, changes the model; the current model again is reapplied where the owner can.
 */
export function chooseModelOption(
  option: ModelSelectorOption,
  selector: Pick<ModelSelectorProps, "value" | "isAutoSelection" | "onChange" | "onReselect"> & {
    setOpen: (open: boolean) => void;
    setFilter: (filter: string) => void;
  },
): void {
  const { value, isAutoSelection, setOpen, setFilter, onChange, onReselect } = selector;
  const active = option.modelId === value?.modelId && option.provider === value?.provider;
  setOpen(false);
  setFilter("");
  if (!active || isAutoSelection) onChange(option.provider, option.modelId);
  else onReselect?.(option.provider, option.modelId);
}

export function ModelSelector({
  options,
  value,
  onChange,
  onReselect,
  onClear,
  emptyLabel,
  selectedLabel,
  disabled = false,
  busy = false,
  isAutoSelection = false,
  ariaLabel,
  variant = "toolbar",
  placement = "up",
  defaultValue,
  onSetDefault,
  allOptions,
  onShowAll,
}: ModelSelectorProps) {
  const { t } = useI18n();
  const isMobile = useIsMobile();
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState("");
  // pi's /model starts on the scope; Tab on the filter or a tap switches.
  const [showAll, setShowAll] = useState(false);
  const locked = disabled || busy;
  const listed = showAll ? allOptions : options;
  // Options arrive in pi's /model order (orderSelectorModels()); never re-sort
  // them, or a models.json provider loses the order its file gives (#783).
  const filteredOptions = filterModelOptions(listed ?? [], filter);
  const showFilter = Boolean(onShowAll) || options.length > MODEL_FILTER_THRESHOLD;
  const isListed = (list: ModelSelectorOption[] | null | undefined, ref: { provider: string; modelId: string }) => (
    list?.find((option) => option.modelId === ref.modelId && option.provider === ref.provider)
  );
  const switchScope = () => {
    if (!showAll) onShowAll?.();
    setShowAll(!showAll);
  };
  const modelsByProvider = groupModelOptions(filteredOptions);

  const currentName = selectedLabel ?? (value
    ? (isListed(options, value) ?? isListed(allOptions, value))?.name ?? value.modelId
    : emptyLabel ?? (options.length > 0 ? t("chat.selectModel") : t("chat.noModels")));

  useEffect(() => {
    if (!locked) return;
    setOpen(false);
    setFilter("");
  }, [locked]);

  const handleOpenChange = (nextOpen: boolean) => {
    if (locked && nextOpen) return;
    setOpen(nextOpen);
    if (nextOpen) setShowAll(false);
    else setFilter("");
  };

  const triggerClassName = variant === "field"
    ? cn(
        "flex h-[34px] w-full min-w-0 items-center gap-[7px] overflow-hidden rounded-[5px] border border-border px-[9px] text-left text-xs transition-colors outline-none focus-visible:outline-2 focus-visible:outline-ring",
        locked
          ? "cursor-default bg-bg-panel text-text-dim"
          : "cursor-pointer bg-background text-foreground hover:bg-muted",
      )
    : cn(
        "flex items-center gap-1.5 overflow-hidden rounded-[9px] border-0 font-medium leading-4 transition-colors outline-none focus-visible:outline-2 focus-visible:outline-ring",
        "text-[calc(12px+var(--ui-font-size-offset,0px))]",
        isMobile ? "h-11 w-full max-w-full justify-start px-2.5 py-2" : "h-8 max-w-[220px] px-3 py-2",
        open ? "bg-muted text-foreground" : "bg-transparent text-muted-foreground hover:bg-muted hover:text-foreground",
        locked && "cursor-not-allowed opacity-50 hover:bg-transparent hover:text-muted-foreground",
      );

  const choose = (option: ModelSelectorOption) => chooseModelOption(option, {
    value, isAutoSelection, setOpen, setFilter, onChange, onReselect,
  });

  const saveDefault = (option: ModelSelectorOption) => {
    setOpen(false);
    setFilter("");
    onSetDefault?.(option.provider, option.modelId);
  };

  const triggerContent = (
    <>
      {busy ? (
        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" className="shrink-0 animate-spin" aria-hidden="true">
          <path d="M21 12a9 9 0 1 1-2.64-6.36" />
        </svg>
      ) : (
        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0">
          <rect x="4" y="4" width="16" height="16" rx="2" />
          <rect x="9" y="9" width="6" height="6" />
          <line x1="9" y1="1" x2="9" y2="4" /><line x1="15" y1="1" x2="15" y2="4" />
          <line x1="9" y1="20" x2="9" y2="23" /><line x1="15" y1="20" x2="15" y2="23" />
          <line x1="20" y1="9" x2="23" y2="9" /><line x1="20" y1="14" x2="23" y2="14" />
          <line x1="1" y1="9" x2="4" y2="9" /><line x1="1" y1="14" x2="4" y2="14" />
        </svg>
      )}
      <span className="min-w-0 flex-1 truncate">{currentName}</span>
      {variant === "field" && (
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0 text-text-dim">
          <polyline points="6 9 12 15 18 9" />
        </svg>
      )}
    </>
  );

  const triggerTitle = busy ? t("chat.switchingModel") : locked ? currentName : options.length > 0 || onClear ? t("chat.changeModel") : t("chat.noAvailableModels");

  const listBody = (
    <>
      {onShowAll && (
        <div className="flex items-center gap-1 px-2 pt-1.5 text-[11px]">
          {[false, true].map((all) => (
            <Button
              key={String(all)}
              variant={showAll === all ? "secondary" : "ghost"}
              size="xs"
              aria-pressed={showAll === all}
              onClick={() => { if (showAll !== all) switchScope(); }}
              className="h-6 px-2 text-[11px]"
            >
              {t(all ? "chat.modelScopeAll" : "chat.modelScopeScoped")}
            </Button>
          ))}
          {!isMobile && <span className="ml-auto font-mono text-[10px] text-text-dim">Tab</span>}
        </div>
      )}
      {showFilter && (
        <div className="shrink-0 border-b border-border px-2 py-1.5">
          <Input
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            onKeyDown={(event) => {
              if (!onShowAll || event.key !== "Tab") return;
              event.preventDefault();
              switchScope();
            }}
            placeholder={t("chat.filterModels")}
            aria-label={t("chat.filterModels")}
            autoFocus={!isMobile}
            autoComplete="off"
            spellCheck={false}
            className={cn("h-7 bg-background font-mono text-[11px]", !isMobile && "min-w-[220px]")}
          />
        </div>
      )}
      <div className="min-h-0 overflow-y-auto">
        {onClear && !filter.trim() && (
          <SelectorRow active={!value} gutter={Boolean(onSetDefault)} onSelect={() => {
            setOpen(false);
            setFilter("");
            onClear();
          }}>
            <OptionLabel label={emptyLabel ?? t("i18n.default")} />
          </SelectorRow>
        )}
        {modelsByProvider.length === 0 ? (
          <div className="px-3 py-2 text-xs whitespace-nowrap text-text-dim">
            {!listed ? t("agents.modelsLoading") : filter.trim() ? t("chat.noMatchingModels") : t("chat.noAvailableModels")}
          </div>
        ) : modelsByProvider.map((group, index) => (
          <div key={group.provider}>
            {modelsByProvider.length > 1 && (
              <div
                title={group.providerName === group.provider ? undefined : group.provider}
                className={cn(
                  "px-3 pt-1.5 pb-1 text-[10px] font-semibold text-text-dim",
                  (index > 0 || onClear) && "border-t border-border",
                  group.providerName === group.provider && "uppercase",
                )}
              >
                {group.providerName}
              </div>
            )}
            {group.options.map((option) => (
              <SelectorRow
                key={`${option.provider}:${option.modelId}`}
                active={option.modelId === value?.modelId && option.provider === value?.provider}
                onSelect={() => choose(option)}
                star={onSetDefault && (!showAll || isListed(options, option)) ? {
                  isDefault: option.modelId === defaultValue?.modelId && option.provider === defaultValue?.provider,
                  saveLabel: t("chat.saveDefaultModel"),
                  defaultLabel: t("chat.defaultModel"),
                  onSave: () => saveDefault(option),
                } : undefined}
              >
                <OptionLabel label={option.name} />
              </SelectorRow>
            ))}
          </div>
        ))}
      </div>
    </>
  );

  return (
    <div
      className={cn(
        `model-selector is-${variant}`,
        locked && "is-disabled",
        "relative min-w-0",
        (variant === "field" || isMobile) && "w-full",
        variant === "toolbar" && isMobile && "flex-auto",
      )}
    >
      {isMobile ? (
        <>
          <button
            type="button"
            aria-label={ariaLabel}
            aria-haspopup="listbox"
            aria-expanded={open}
            aria-busy={busy || undefined}
            disabled={locked}
            title={triggerTitle}
            className={triggerClassName}
            onClick={() => handleOpenChange(!open)}
          >
            {triggerContent}
          </button>
          <Dialog open={open} onOpenChange={handleOpenChange}>
            <DialogPortal>
              <DialogBackdrop className="z-[500] bg-black/35" />
              <DialogPopup
                role="listbox"
                aria-label={ariaLabel}
                viewportClassName="inset-[var(--visual-viewport-inset,0)] z-[500] p-2"
                onKeyDown={(event) => {
                  if (event.key === "Escape") event.stopPropagation();
                }}
                className="flex max-h-[min(60dvh,100%)] w-full max-w-[420px] flex-col overflow-hidden rounded-lg border border-border bg-popover p-0 text-popover-foreground shadow-lg"
              >
                {listBody}
              </DialogPopup>
            </DialogPortal>
          </Dialog>
        </>
      ) : (
        <Popover open={open} onOpenChange={handleOpenChange}>
          <PopoverTrigger
            nativeButton
            render={<button type="button" />}
            aria-label={ariaLabel}
            aria-haspopup="listbox"
            aria-busy={busy || undefined}
            disabled={locked}
            title={triggerTitle}
            className={triggerClassName}
          >
            {triggerContent}
          </PopoverTrigger>
          <PopoverPortal>
            <PopoverPositioner
              side={placement === "up" ? "top" : "bottom"}
              align="start"
              sideOffset={6}
              className="z-[500]"
            >
              <PopoverPopup
                role="listbox"
                aria-label={ariaLabel}
                onKeyDown={(event) => {
                  if (event.key === "Escape") event.stopPropagation();
                }}
                className="flex max-h-[60dvh] w-max min-w-[var(--anchor-width)] max-w-[calc(100vw-16px)] flex-col overflow-hidden rounded-lg border border-border bg-popover p-0 text-popover-foreground shadow-lg"
              >
                {listBody}
              </PopoverPopup>
            </PopoverPositioner>
          </PopoverPortal>
        </Popover>
      )}
    </div>
  );
}

function OptionLabel({ label }: { label: string }) {
  return <span title={label} className="min-w-0 truncate">{label}</span>;
}
