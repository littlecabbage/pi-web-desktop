import { memo, useMemo, useRef, type RefObject } from "react";
import ReactMarkdown, { type Options as ReactMarkdownOptions } from "react-markdown";
import type { TurnRailProps } from "@pi-web-desktop/component-sdk/web";
import type { Translate } from "@pi-web-desktop/i18n/types";
import {
  markdownRemarkPlugins,
  normalizeDisplayMath,
  rehypeMath,
} from "@web/content/markdown/markdown";
import { isHiddenCustomMessage } from "@pi-web-desktop/session-content/message-display";
import type { AgentMessage, CustomMessage } from "@pi-web-desktop/session-content/types";
import { useI18n } from "@pi-web-desktop/component-sdk/i18n";
import { useLazyMarkdownPlugins } from "@web/content/markdown/useLazyMarkdownPlugins";
import { getUserPreview, useTurnNavigation, type NodeInfo } from "@web/chat/navigation/useTurnNavigation";
import styles from "./ChatMinimap.module.css";
import { EntryLabelIcon } from "@pi-web-desktop/ui/EntryLabelIcon";

export { countToolCalls } from "@web/chat/navigation/useTurnNavigation";

interface Props {
  Rail: React.ComponentType<TurnRailProps>;
  messages: AgentMessage[];
  /** The reply being streamed, read when the turns are measured: it never re-renders the minimap. */
  getStreamingMessage: () => Partial<AgentMessage> | null;
  scrollContainer: RefObject<HTMLDivElement | null>;
  messageRefs: RefObject<(HTMLDivElement | null)[]>;
  onRevealHistory: () => void;
  /** Turns of the branch the server has not sent yet: numbers continue from it (#791). */
  turnsBefore: number;
  /** ChatWindow's getTurnAnchors() over `messages`: the minimap groups and reads refs as it renders. */
  turnAnchors: readonly boolean[];
  /** Each message's entry labels, index for index with `messages`. */
  messageLabels?: readonly (readonly string[] | undefined)[];
}

function PreviewHeading({
  level,
  children,
  headingIndex,
  onClick,
  className,
}: {
  level: 1 | 2 | 3;
  children: React.ReactNode;
  headingIndex: number | null;
  onClick?: (headingIndex: number) => void;
  className: string;
}) {
  return (
    <button
      type="button"
      className={className}
      dir="auto"
      data-level={level}
      data-preview-heading-index={headingIndex ?? undefined}
      disabled={headingIndex === null || !onClick}
      onClick={(event) => {
        event.stopPropagation();
        if (headingIndex !== null) onClick?.(headingIndex);
      }}
    >
      {children}
    </button>
  );
}

interface PreviewAstNode {
  type?: string;
  depth?: number;
  value?: string;
  children?: PreviewAstNode[];
  data?: {
    hProperties?: Record<string, unknown>;
  };
}

/**
 * Each Markdown heading's place among the h1-h3 the transcript renders, which is
 * what a jump counts (`useTurnNavigation()`). Headings the outline leaves out
 * count too: one in a quote or a list, and a raw `<h2>`.
 */
function renderedHeadingIndexes(nodes: readonly PreviewAstNode[]): Map<PreviewAstNode, number> {
  const indexes = new Map<PreviewAstNode, number>();
  let next = 0;
  const visit = (node: PreviewAstNode) => {
    // A footnote's text renders at the reply's end.
    if (node.type === "footnoteDefinition") return;
    if (node.type === "heading" && typeof node.depth === "number" && node.depth <= 3) indexes.set(node, next++);
    else if (node.type === "html") next += node.value?.replace(/<!--[\s\S]*?-->/g, "").match(/<h[1-3](?=[\s/>])/gi)?.length ?? 0;
    node.children?.forEach(visit);
  };
  nodes.forEach(visit);
  return indexes;
}

function remarkPreviewOutline() {
  return (tree: { children?: PreviewAstNode[] }) => {
    if (!Array.isArray(tree.children)) return;
    const indexes = renderedHeadingIndexes(tree.children);
    const headings = tree.children.filter((node) => (
      node.type === "heading" && typeof node.depth === "number" && node.depth <= 3
    ));
    if (headings.length > 0) {
      headings.forEach((node) => {
        node.data = {
          ...node.data,
          hProperties: {
            ...node.data?.hProperties,
            "data-preview-heading-index": indexes.get(node),
          },
        };
      });
      tree.children = headings;
      return;
    }
    const firstParagraph = tree.children.find((node) => node.type === "paragraph");
    tree.children = firstParagraph ? [firstParagraph] : [];
  };
}

const previewRemarkPlugins = [
  ...(markdownRemarkPlugins ?? []),
  remarkPreviewOutline,
];
const previewRehypePlugins: ReactMarkdownOptions["rehypePlugins"] = [
  rehypeMath,
];

function getPreviewHeadingIndex(node: unknown): number | null {
  const properties = (node as { properties?: Record<string, unknown> } | undefined)?.properties;
  const value = properties?.dataPreviewHeadingIndex ?? properties?.["data-preview-heading-index"];
  if (typeof value === "number") return value;
  if (typeof value === "string" && /^\d+$/.test(value)) return Number(value);
  return null;
}

export const AssistantOutline = memo(function AssistantOutline({
  markdown,
  onHeadingClick,
  onAnswerClick,
}: {
  markdown: string;
  onHeadingClick?: (headingIndex: number) => void;
  onAnswerClick?: () => void;
}) {
  const normalizedMarkdown = useMemo(() => normalizeDisplayMath(markdown), [markdown]);
  const rehypePlugins = useLazyMarkdownPlugins(previewRehypePlugins);
  if (!markdown) return null;
  return (
    <div className={styles.outline}>
      <ReactMarkdown
        remarkPlugins={previewRemarkPlugins}
        rehypePlugins={rehypePlugins}
        components={{
          h1: ({ children, node }) => <PreviewHeading className={styles.heading} level={1} headingIndex={getPreviewHeadingIndex(node)} onClick={onHeadingClick}>{children}</PreviewHeading>,
          h2: ({ children, node }) => <PreviewHeading className={styles.heading} level={2} headingIndex={getPreviewHeadingIndex(node)} onClick={onHeadingClick}>{children}</PreviewHeading>,
          h3: ({ children, node }) => <PreviewHeading className={styles.heading} level={3} headingIndex={getPreviewHeadingIndex(node)} onClick={onHeadingClick}>{children}</PreviewHeading>,
          h4: () => null,
          h5: () => null,
          h6: () => null,
          p: ({ children }) => (
            <button
              type="button"
              className={styles.paragraph}
              dir="auto"
              onClick={onAnswerClick}
            >
              {children}
            </button>
          ),
          blockquote: () => null,
          ul: () => null,
          ol: () => null,
          pre: () => null,
          table: () => null,
          hr: () => null,
          a: ({ children }) => <>{children}</>,
          code: ({ children }) => <>{children}</>,
        }}
      >
        {normalizedMarkdown}
      </ReactMarkdown>
    </div>
  );
});

function turnTitle(turn: NodeInfo["targetTurn"], t: Translate) {
  return isHiddenCustomMessage(turn.userMessage)
    ? t("chatMinimap.extensionTurn", { type: (turn.userMessage as CustomMessage).customType })
    : getUserPreview(turn.userMessage);
}

interface ChatMinimapTurnsListProps {
  nodes: readonly NodeInfo[];
  turnsBefore: number;
  activeIndex: number | null;
  emptyLabel?: string;
  onEarlier: () => void;
  onSelectTurn: (node: NodeInfo) => void;
  onSelectAssistant: (node: NodeInfo, assistantIndex: number) => void;
  onSelectHeading: (node: NodeInfo, assistantIndex: number, headingIndex: number) => void;
}

export const ChatMinimapTurnsList = memo(function ChatMinimapTurnsList({
  nodes,
  turnsBefore,
  activeIndex,
  emptyLabel,
  onEarlier,
  onSelectTurn,
  onSelectAssistant,
  onSelectHeading,
}: ChatMinimapTurnsListProps) {
  const { t } = useI18n();
  return (
    <div className={styles.list}>
      {turnsBefore > 0 && (
        <button
          type="button"
          className={styles.earlier}
          data-turn-earlier=""
          onClick={onEarlier}
        >
          {t("chatMinimap.earlierTurns", { count: turnsBefore })}
        </button>
      )}
      {nodes.length === 0 && turnsBefore === 0 && emptyLabel ? (
        <div className={styles.empty}>{emptyLabel}</div>
      ) : nodes.map((node) => {
        const isActive = activeIndex === node.index;
        return (
          <div
            key={node.index}
            className={styles.turn}
            data-turn-index={node.index}
            data-turn-active={isActive ? "" : undefined}
          >
            <span className={styles.number}>
              <span aria-hidden="true">
                {String(turnsBefore + node.index + 1).padStart(2, "0")}
              </span>
              {node.targetTurn.toolCount > 0 && (
                <span
                  className={styles.toolBadge}
                  role="img"
                  title={t("chatMinimap.toolCalls", { count: node.targetTurn.toolCount })}
                  aria-label={t("chatMinimap.toolCalls", { count: node.targetTurn.toolCount })}
                >
                  {node.targetTurn.toolCount > 99 ? "99+" : node.targetTurn.toolCount}
                </span>
              )}
            </span>
            <div className={styles.content}>
              <button
                type="button"
                className={styles.user}
                aria-current={isActive ? "location" : undefined}
                onClick={() => onSelectTurn(node)}
              >
                <span className={styles.userText}>
                  {turnTitle(node.targetTurn, t)}
                </span>
              </button>
              {node.targetTurn.labels.map((label, labelIndex) => (
                <div key={labelIndex} className={styles.label} data-turn-label="" title={t("chat.entryLabel", { label })}>
                  <EntryLabelIcon size={10} />
                  <span dir="auto">{label}</span>
                </div>
              ))}
              {node.targetTurn.assistantPreviews.map((assistant, assistantIndex) => (
                <div
                  key={assistantIndex}
                  className={styles.assistant}
                  data-turn-assistant={`${node.index}-${assistantIndex}`}
                >
                  <button
                    type="button"
                    className={styles.assistantJump}
                    onClick={() => onSelectAssistant(node, assistantIndex)}
                    aria-label={t("chatMinimap.locateAssistant")}
                    title={t("chatMinimap.locateAssistant")}
                  >
                    A
                  </button>
                  <AssistantOutline
                    markdown={assistant.markdown}
                    onAnswerClick={() => onSelectAssistant(node, assistantIndex)}
                    onHeadingClick={(headingIndex) => (
                      onSelectHeading(node, assistantIndex, headingIndex)
                    )}
                  />
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
});

/**
 * Whether the minimap has anything to list: a loaded turn, or turns above the
 * loaded page. A page that starts inside a long turn has only the latter (#2157).
 */
export function minimapHasRows(loadedTurns: number, turnsBefore: number): boolean {
  return loadedTurns > 0 || turnsBefore > 0;
}

export const ChatMinimap = memo(function ChatMinimap({
  Rail,
  messages,
  getStreamingMessage,
  scrollContainer,
  messageRefs,
  onRevealHistory,
  turnsBefore,
  turnAnchors,
  messageLabels,
}: Props) {
  const {
    allNodes,
    activeIndex,
    visible,
    scrollToNode,
  } = useTurnNavigation({
    messages,
    turnAnchors,
    messageRefs,
    scrollContainer,
    getStreamingMessage,
    onRevealHistory,
    messageLabels,
  });

  const { t } = useI18n();
  const turns = useMemo(() => allNodes.map(({ targetTurn }) => ({
    labels: targetTurn.labels,
    timestamp: targetTurn.timestamp,
    preview: () => ({
      title: turnTitle(targetTurn, t),
      replies: targetTurn.assistantPreviews.map(reply => reply.markdown),
    }),
  })), [allNodes, t]);

  return visible ? (
    <Rail
      turns={turns}
      activeIndex={activeIndex}
      turnsBefore={turnsBefore}
      onSelectTurn={(index, behavior) => scrollToNode(allNodes[index], behavior)}
      onEarlier={behavior => scrollContainer.current?.scrollTo({ top: 0, behavior })}
    />
  ) : null;
});

// Hook to create a stable array of refs for messages
export function useMessageRefs(count: number): RefObject<(HTMLDivElement | null)[]> {
  const refs = useRef<(HTMLDivElement | null)[]>([]);
  refs.current = Array(count).fill(null).map((_, i) => refs.current[i] ?? null);
  return refs;
}
