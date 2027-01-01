import { SLASH_SOURCE_GROUP_LABEL_KEYS, getSlashDescription, isDormantSkillCommand } from "@web/chat/composer/composer-slash-commands";
import type { Props } from "../composer-types";
import { paletteShellStyle, paletteHeaderStyle, paletteCardStyle } from "./palette-style";
import type { useComposerControls } from "../useComposerControls";
import type { useCompletionState } from "../useCompletionState";
import type { useComposerSubmit } from "../useComposerSubmit";
import type { useComposerActions } from "../useComposerActions";

export function SlashCommandMenu({ props, controls, completion, submission, actions }: {
  props: Props;
  controls: ReturnType<typeof useComposerControls>;
  completion: ReturnType<typeof useCompletionState>;
  submission: ReturnType<typeof useComposerSubmit>;
  actions: ReturnType<typeof useComposerActions>;
}) {
  const { slashCommandsLoading, extensionUiOpen = false } = props;
  const { t } = controls;
  const { slashMenuMaxHeight, skillDormancy, slashMenuRef, slashItemRefs } = completion;
  const {
    slashQuery, filteredSlashCommands, groupedSlashCommands, slashActiveIndex, setSlashActiveIndex,
    slashMenuOpen, slashCommandCountLabel,
  } = submission;
  const { applySlashCommand } = actions;
  return (
    <>
      {slashMenuOpen && slashQuery !== null && !extensionUiOpen && (
        <div
          ref={slashMenuRef}
          style={paletteShellStyle(slashMenuMaxHeight === null
            ? "min(72.8vh, 598px)"
            : `min(72.8vh, 598px, ${slashMenuMaxHeight}px)`)}
        >
          <div style={paletteHeaderStyle()}>
             <span>{slashCommandsLoading ? t("chat.loadingCommands") : t("chat.slashCommands", { label: slashCommandCountLabel })}</span>
             <span style={{ fontFamily: "var(--font-mono)" }}>{t("chat.tabEnter")}</span>
          </div>
          <div style={{ flex: "1 1 auto", minHeight: 0, overflowY: "auto", padding: 10 }}>
            {!slashCommandsLoading && filteredSlashCommands.length === 0 ? (
              <div style={{ padding: "2px 2px 4px", fontSize: 12, color: "var(--text-dim)" }}>
                 {t("chat.noCommands")}
              </div>
            ) : (
              groupedSlashCommands.map((group) => (
                <section key={group.source} style={{ marginBottom: 12 }}>
                  <div
                    style={{
                      position: "sticky",
                      top: -10,
                      zIndex: 1,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 8,
                      padding: "4px 0 6px",
                      background: "var(--bg)",
                      color: "var(--text-dim)",
                      fontSize: 10,
                      fontWeight: 600,
                      textTransform: "uppercase",
                    }}
                  >
                       <span>{t(SLASH_SOURCE_GROUP_LABEL_KEYS[group.source])}</span>
                    <span style={{ fontFamily: "var(--font-mono)", fontWeight: 500 }}>{group.items.length}</span>
                  </div>
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                      gap: 8,
                    }}
                  >
                    {group.items.map(({ command, index }) => {
                      const active = index === slashActiveIndex;
                      const dormant = isDormantSkillCommand(command, skillDormancy);
                      return (
                        <button
                          key={`${command.source}:${command.name}`}
                          ref={(node) => {
                            slashItemRefs.current[index] = node;
                          }}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            applySlashCommand(command);
                          }}
                          onMouseEnter={() => setSlashActiveIndex(index)}
                          style={{
                            width: "100%",
                            minWidth: 0,
                            minHeight: 58,
                            ...paletteCardStyle(active),
                          }}
                        >
                          <span style={{
                            fontSize: 13,
                            fontFamily: "var(--font-mono)",
                            overflowWrap: "anywhere",
                            wordBreak: "break-word",
                            color: dormant ? "var(--text-dim)" : undefined,
                          }}>
                            /{command.name}
                            {dormant && (
                              <span style={{
                                marginLeft: 6,
                                padding: "0 4px",
                                border: "1px solid var(--border)",
                                borderRadius: 3,
                                fontSize: 9,
                                color: "var(--text-dim)",
                                whiteSpace: "nowrap",
                              }}>
                                {t("chat.dormant")}
                              </span>
                            )}
                          </span>
                           {command.description && (
                            <span style={{
                              display: "-webkit-box",
                              WebkitBoxOrient: "vertical",
                              WebkitLineClamp: 2,
                              overflow: "hidden",
                              fontSize: 11,
                              lineHeight: 1.35,
                              color: "var(--text-dim)",
                            }}>
                               {getSlashDescription(command, t)}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </section>
              ))
            )}
          </div>
        </div>
      )}
    </>
  );
}
