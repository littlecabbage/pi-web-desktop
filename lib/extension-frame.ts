import type { Theme } from "@earendil-works/pi-coding-agent";
import { createHeadlessCustomUiTui, DEFAULT_CUSTOM_UI_COLUMNS, MIN_CUSTOM_UI_COLUMNS, type HeadlessCustomUiTui } from "./custom-ui-terminal";
import { extensionUiTheme } from "./extension-ui-theme";

// `ctx.ui.setFooter()` and `ctx.ui.setHeader()`: a component that replaces pi's own footer or
// header. The page has neither, so it draws the component's lines where pi's would be: the
// footer under the composer, in place of the status line (pi's footer is where statuses show),
// the header above the first message.

/** What a footer or header factory is called with here; a footer's gets `footerData` bound in. */
export type ExtensionFrameFactory = (tui: HeadlessCustomUiTui, theme: Theme) => unknown;

type FrameComponent = { render(width: number): unknown; dispose?: () => void };

/** The most columns the page may widen a frame to: more than any chat column holds. */
export const MAX_EXTENSION_FRAME_COLUMNS = 400;

export interface ExtensionFrameSlotOptions {
  /** The lines to show changed; `null` when there is no component any more. */
  onLines(lines: string[] | null): void;
  onError(error: unknown): void;
  /** The component asked to be drawn again (`tui.requestRender()`). */
  requestRender(): void;
}

function disposeFrameComponent(component: unknown): void {
  if (!component || (typeof component !== "object" && typeof component !== "function")) return;
  const dispose = (component as { dispose?: unknown }).dispose;
  if (typeof dispose !== "function") return;
  try {
    dispose.call(component);
  } catch {
    // A component that fails to clean up must not keep its replacement from showing.
  }
}

function sameLines(a: string[] | null, b: string[] | null): boolean {
  if (a === null || b === null) return a === b;
  return a.length === b.length && a.every((line, index) => line === b[index]);
}

/** One of the two components an extension can replace: it holds the component and its last lines. */
export class ExtensionFrameSlot {
  private component: FrameComponent | null = null;
  private lines: string[] | null = null;
  /** Bumped whenever the component changes, so a factory or render that re-enters is dropped. */
  private generation = 0;
  /**
   * The width the component renders to: pi's 92 until the page says how many columns it holds.
   * It belongs to the page, not the component, so a replaced component keeps it.
   */
  private columns = DEFAULT_CUSTOM_UI_COLUMNS;

  constructor(private readonly options: ExtensionFrameSlotOptions) {}

  get active(): boolean {
    return this.component !== null;
  }

  /** The lines the page shows, or `null` without a component. */
  getLines(): string[] | null {
    return this.lines;
  }

  /**
   * The page holds `columns` terminal cells here: the component renders again at that width, as
   * pi's TUI renders its footer again when the terminal is resized.
   */
  resize(columns: number): void {
    if (!Number.isFinite(columns)) return;
    const next = Math.max(MIN_CUSTOM_UI_COLUMNS, Math.min(MAX_EXTENSION_FRAME_COLUMNS, Math.floor(columns)));
    if (next === this.columns) return;
    this.columns = next;
    this.render();
  }

  /** Replaces the component; `undefined` removes it, as pi goes back to its own header or footer. */
  set(factory: ExtensionFrameFactory | undefined): void {
    const generation = ++this.generation;
    this.dropComponent();
    // The old component's dispose() set the frame again: that newer component stays.
    if (this.generation !== generation) return;
    if (!factory) {
      this.publish(null);
      return;
    }
    const tui = createHeadlessCustomUiTui(() => {
      if (this.generation === generation) this.options.requestRender();
    }, () => this.columns);
    let component: unknown;
    try {
      component = factory(tui, extensionUiTheme());
    } catch (error) {
      if (this.generation === generation) this.fail(error);
      return;
    }
    if (this.generation !== generation) {
      disposeFrameComponent(component);
      return;
    }
    if (
      !component
      || (typeof component !== "object" && typeof component !== "function")
      || typeof (component as { render?: unknown }).render !== "function"
    ) {
      disposeFrameComponent(component);
      this.fail(new Error("The factory must return a component with render(width)"));
      return;
    }
    this.component = component as FrameComponent;
    this.render();
  }

  /** Draws the component again and reports its lines if they changed. */
  render(): void {
    const component = this.component;
    if (!component) return;
    const generation = this.generation;
    let lines: unknown;
    try {
      lines = component.render(this.columns);
    } catch (error) {
      if (this.generation === generation) this.fail(error);
      return;
    }
    if (this.generation !== generation) return;
    if (!Array.isArray(lines) || !lines.every((line) => typeof line === "string")) {
      this.fail(new Error("render(width) must return string[]"));
      return;
    }
    this.publish(lines as string[]);
  }

  /** The session is closing: the component goes, and no page is told. */
  dispose(): void {
    this.generation++;
    this.dropComponent();
    this.lines = null;
  }

  private dropComponent(): void {
    const component = this.component;
    this.component = null;
    disposeFrameComponent(component);
  }

  private fail(error: unknown): void {
    const generation = ++this.generation;
    this.dropComponent();
    if (this.generation === generation) this.publish(null);
    this.options.onError(error);
  }

  private publish(lines: string[] | null): void {
    if (sameLines(this.lines, lines)) return;
    this.lines = lines;
    this.options.onLines(lines);
  }
}

export * from "@pi-web-desktop/pi-runtime/extensions/footer";
