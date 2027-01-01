import { isHiddenRelation } from "@pi-web-desktop/contracts/session-family";
import type { CSSProperties } from "react";
import { DirectoryPicker } from "@web/platform/DirectoryPicker";
import { GetStarted } from "@web/models/onboarding/GetStarted";
import { ComponentBoundary } from "../component-host/ComponentHost";
import { ChatMinimap } from "./navigation/ChatMinimap";
import { MobileMinimap } from "./navigation/MobileMinimap";
import { QuoteSelectionPopover } from "./composer/QuoteSelectionPopover";
import { ExtensionStatusBar } from "./extensions/ExtensionStatusBar";
import { showsPluginUiCard } from "./extensions/PluginUiCard";
import { APP_NAME } from "@pi-web-desktop/contracts/brand";
import { WebCardContext } from "@web/chat/extensions/web-card-context";
import { NewSessionUpdateLink } from "./NewSessionUpdateLink";
import { NoticeShelf } from "./notices/NoticeShelf";
import { ExtensionDialog } from "./extensions/ExtensionDialog";
import { ExtensionCustomPanel } from "./extensions/ExtensionCustomPanel";
import type { Props } from "./chat-types";
import { useChatSession } from "./useChatSession";
import { useExtensionPanels } from "./extensions/useExtensionPanels";
import { useForkActions } from "./side-chat/useForkActions";
import { useTranscriptHistory } from "./transcript/useTranscriptHistory";
import { useHistoryPaging } from "./transcript/useHistoryPaging";
import { useToolbarReports } from "./useToolbarReports";
import { useChatUploads } from "./composer/useChatUploads";
import { useDisplayedTurns } from "./transcript/useDisplayedTurns";
import { useTranscriptOverview } from "./transcript/useTranscriptOverview";
import { useRailLayout } from "./navigation/useRailLayout";
import { useCardContext } from "./extensions/useCardContext";
import { usePromptAnchor } from "./transcript/usePromptAnchor";
import { useSessionComposer } from "./composer/useSessionComposer";
import { DropOverlay } from "./composer/DropOverlay";
import { Transcript } from "./transcript/Transcript";
import { LiveTurn } from "./transcript/LiveTurn";

const CHAT_COLUMN_PADDING = 16;
const noop = () => {};

export function ChatWindow(props: Props) {
  const chatSession = useChatSession(props);
  const extensionPanels = useExtensionPanels(props, chatSession);
  const forkActions = useForkActions(props, chatSession, extensionPanels);
  const historyView = useTranscriptHistory(props, chatSession);
  useHistoryPaging(props, chatSession, historyView);
  useToolbarReports(chatSession);
  const uploads = useChatUploads(props, chatSession);
  const turns = useDisplayedTurns(chatSession, historyView);
  const overview = useTranscriptOverview({ props, chatSession, historyView, turns });
  const railLayout = useRailLayout(props, chatSession, overview);
  const cards = useCardContext(props, chatSession);
  const anchor = usePromptAnchor(chatSession, historyView);
  const composer = useSessionComposer({ props, chatSession, extensionPanels, forkActions, uploads, turns, overview });

  const {
    session, newSessionContextBar, panel = false, mobileMinimapOpen = false, onMobileMinimapClose,
    onSideSession, chatInputRef, bottomBarLeading, bottomBarRef, onOpenSettings, workspaceFile,
    fileActive = false, quoteSelectionEnabled = false,
  } = props;
  const {
    t, isMobile, pendingScrollRestore, scrollContainerRef, showScrollToBottom, scrollToLatest,
    getStreamingMessage, sessionBusy,
  } = chatSession;
  const {
    history: { loading, error },
    runtime: { commandSessionId },
    navigation: { startSideChat },
    prompt: { handleSend },
    feedback: { notices, dismissNotice, setNoticePaused },
    extensions: {
      extensionDialog, waitingExtensionDialogCount, extensionStatuses, extensionWidgets, extensionFooter,
      respondToExtensionUi, sendExtensionCustomInput, resizeExtensionCustomUi, resizeExtensionFooter,
    },
    cards: { webCardFallbacks, answerWebCard, messageWebCard, fallBackWebCard },
  } = chatSession.agent;
  const { extensionCustomUi, waitingExtensionCustomUiCount } = extensionPanels;
  const {
    forkPickerOpen, setForkPickerOpen, forkPickerBusy, forkPickerError, setForkPickerError, handleForkPick,
  } = forkActions;
  const { messageContentRef } = historyView;
  const { handleDragEnter, handleDragOver, handleDragLeave, handleDrop } = uploads;
  const { displayMessages, turnAnchors, displayMessageLabels } = turns;
  const { messageRefs, revealHistoryForMinimap, visibleEarlierTurnCount, isEmptyNew, offerProviders } = overview;
  const { chatRootRef, transcriptShown, desktopRail, railWidth, rail } = railLayout;
  const { webCardContext } = cards;
  const { promptAnchorSpacerRef } = anchor;
  const { chatInputElement } = composer;

  if (loading && !fileActive) {
    return (
      <div className="flex h-full items-center justify-center text-text-muted">
         {t("chat.loadingSession")}
      </div>
    );
  }

  if (error && !fileActive) {
    return (
      <div className="flex h-full items-center justify-center text-red-400">
        {error}
      </div>
    );
  }

  return (
    <WebCardContext.Provider value={webCardContext}>
    <div
      ref={chatRootRef}
      className="chat-content relative flex h-full min-w-0 flex-col overflow-hidden"
      style={{ paddingBottom: "env(safe-area-inset-bottom)", "--chat-rail-width": `${railWidth}px` } as CSSProperties}
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <DropOverlay uploads={uploads} />

      <div className="relative flex min-h-0 min-w-0 flex-1 overflow-hidden">
        {workspaceFile && (
          <div hidden={!fileActive} className="absolute inset-0 isolate bg-bg">
            {workspaceFile}
          </div>
        )}
        {/* Inside the transcript's box, not the whole column: the shelf ends
            above the composer and scrolls there instead of covering it (#1780). */}
        <div
          style={{
            position: "absolute",
            top: 12,
            bottom: 12,
            left: 0,
            right: railWidth,
            zIndex: 40,
            display: "flex",
            // Toasts live in the top-right corner
            justifyContent: "flex-end",
            alignItems: "flex-start",
            padding: `0 ${CHAT_COLUMN_PADDING}px`,
            pointerEvents: "none",
          }}
        >
          <NoticeShelf notices={notices} floating onPauseChange={setNoticePaused} onClose={dismissNotice} closeLabel={t("chat.close")} />
        </div>
        {extensionDialog && (
          <ExtensionDialog key={extensionDialog.id} request={extensionDialog} waitingCount={waitingExtensionDialogCount} onRespond={respondToExtensionUi} />
        )}
        {extensionCustomUi && (
          <ExtensionCustomPanel
            key={extensionCustomUi.id}
            request={extensionCustomUi}
            waitingCount={waitingExtensionCustomUiCount}
            onInput={sendExtensionCustomInput}
            onResize={resizeExtensionCustomUi}
            card={commandSessionId && showsPluginUiCard(extensionCustomUi, webCardFallbacks)
              ? { sessionId: commandSessionId, onAnswer: answerWebCard, onMessage: messageWebCard, onFallBack: fallBackWebCard }
              : null}
          />
        )}
        {transcriptShown && <>
        <div
          ref={scrollContainerRef}
          // Preserve the scroll box and its measured rows while the agent continues streaming.
          inert={fileActive}
          // The message list is the one place long output has to be dragged through,
          // so it shows its scrollbar instead of hiding it behind the minimap (#788).
          // A stable gutter keeps the centred column from shifting when a short
          // session grows past one screen. Process details' sticky header offsets `pt-4`.
          className="scrollbar-subtle min-w-0 flex-1 overflow-x-hidden overflow-y-auto pt-4 [scrollbar-gutter:stable]"
          style={{ visibility: fileActive || pendingScrollRestore ? "hidden" : undefined }}
        >
          <div style={{ minWidth: 0, padding: `0 ${CHAT_COLUMN_PADDING}px` }}>
            <div ref={messageContentRef} className="chat-transcript" style={{ width: "100%", minWidth: 0, maxWidth: "var(--chat-content-max-width, 740px)", margin: "0 auto" }}>
            <Transcript
              props={props} chatSession={chatSession} forkActions={forkActions} historyView={historyView}
              turns={turns} overview={overview} cards={cards}
             />
            <LiveTurn props={props} chatSession={chatSession} turns={turns} cards={cards} anchor={anchor} />

            <div ref={promptAnchorSpacerRef} aria-hidden="true" />
            </div>
          </div>
        </div>
        {/* Keep an enabled rail's space through scroll restores and short transcripts (#1991). */}
        {desktopRail && <div aria-hidden="true" style={{ width: railWidth, flexShrink: 0 }} />}
        </>}
      </div>

      {quoteSelectionEnabled && !fileActive && (
        <QuoteSelectionPopover
          rootRef={messageContentRef}
          chatInputRef={chatInputRef}
          startSideChat={onSideSession && !isHiddenRelation(session?.relation) ? startSideChat : undefined}
        />
      )}

      <div className="relative flex min-h-0 flex-col">
        {!isEmptyNew && !fileActive && (
          <div
            style={{
              position: "absolute",
              bottom: "100%",
              left: 0,
              // Centred over the transcript's column: the minimap and the scrollbar's gutter stay out.
              right: `calc(${railWidth}px + var(--chat-scrollbar, 0px))`,
              display: "flex",
              justifyContent: "center",
              paddingBottom: 10,
              pointerEvents: "none",
              zIndex: 20,
            }}
          >
            <button
              type="button"
              className={`chat-scroll-to-bottom${showScrollToBottom && !pendingScrollRestore ? " is-visible" : ""}`}
              title={t("chat.scrollToLatest")}
              aria-label={t("chat.scrollToLatest")}
              onClick={scrollToLatest}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 5v14M5 12l7 7 7-7" />
              </svg>
            </button>
          </div>
        )}
        {/* The brand (the logo, name and versions line), then the
            project/worktree row right above the composer, all on the
            composer's left edge (.new-session-brand, .new-session-meta and
            .new-session-context in apps/web/src/chat/new-session.css; the side padding and
            width are inline here). */}
        {isEmptyNew && !fileActive && (
          <div className="new-session-hero" style={{ paddingInline: CHAT_COLUMN_PADDING }}>
            <div className="new-session-hero-inner" style={{ maxWidth: "var(--chat-content-max-width, 740px)" }}>
              {offerProviders ? (
                // "Get started" goes on here: the folder is picked, a model is the step left.
                <GetStarted
                  project={{ kind: "done", folder: newSessionContextBar }}
                  model={{ onOpenModelsSettings: (target) => onOpenSettings?.("models", target) }}
                />
              ) : (
                <>
                  <div className="new-session-brand">
                    <img src="/icons/icon-192.png" width={40} height={40} alt="" fetchPriority="high" className="new-session-logo" />
                    <div className="new-session-brand-text">
                      <span className="new-session-brand-name">{APP_NAME}</span>
                      <span className="new-session-meta">
                        <span>v{process.env.PI_WEB_DESKTOP_VERSION ?? "0.0.0"}</span>
                        <NewSessionUpdateLink label={(version) => t("appUpdate.releaseNotes", { version })} />
                        <span aria-hidden="true">·</span>
                        <span className="new-session-meta-pi">pi v{process.env.PI_WEB_DESKTOP_PI_VERSION ?? "0.0.0"}</span>
                      </span>
                    </div>
                  </div>
                  {newSessionContextBar}
                </>
              )}
            </div>
          </div>
        )}
        {chatInputElement}
      </div>
      {isEmptyNew && !fileActive && <div className="min-h-0 flex-1" />}
      {/* The status shelf stays anchored to the bottom edge (even on a new
          session, below the centering spacer) and ends at the minimap's rail,
          as the composer does. */}
      <div style={{ flexShrink: 0, minWidth: 0, marginRight: rail ? railWidth : 0 }}>
        <ExtensionStatusBar
          barRef={panel ? undefined : bottomBarRef}
          leadingActions={panel ? undefined : bottomBarLeading}
          statuses={extensionStatuses}
          widgets={extensionWidgets}
          footer={extensionFooter}
          onFooterResize={resizeExtensionFooter}
          onCommand={handleSend}
          commandsDisabled={sessionBusy}
        />
      </div>
      {/* The minimap's rail runs the chat's full height, beside the composer
          as well as the transcript (#2088): the composer's right padding and
          the transcript's spacer above keep its room. */}
      {rail && !pendingScrollRestore && (
        <div style={{ position: "absolute", top: 0, right: 0, bottom: 0, display: "flex", width: railWidth }}>
          <ComponentBoundary key={rail.id} id={rail.id}>
            <ChatMinimap
              Rail={rail.Rail}
              messages={displayMessages}
              getStreamingMessage={getStreamingMessage}
              scrollContainer={scrollContainerRef}
              messageRefs={messageRefs}
              onRevealHistory={revealHistoryForMinimap}
              turnsBefore={visibleEarlierTurnCount}
              turnAnchors={turnAnchors}
              messageLabels={displayMessageLabels}
            />
          </ComponentBoundary>
        </div>
      )}
      {isMobile && !panel && (
        <MobileMinimap
          open={mobileMinimapOpen}
          onClose={onMobileMinimapClose ?? noop}
          messages={displayMessages}
          getStreamingMessage={getStreamingMessage}
          scrollContainer={scrollContainerRef}
          messageRefs={messageRefs}
          onRevealHistory={revealHistoryForMinimap}
          turnsBefore={visibleEarlierTurnCount}
          turnAnchors={turnAnchors}
          messageLabels={displayMessageLabels}
        />
      )}
      {forkPickerOpen && (
        <DirectoryPicker
          busy={forkPickerBusy}
          error={forkPickerError}
          onCancel={() => {
            setForkPickerOpen(false);
            setForkPickerError(null);
          }}
          onSelect={(path) => void handleForkPick(path)}
        />
      )}
    </div>
    </WebCardContext.Provider>
  );
}
