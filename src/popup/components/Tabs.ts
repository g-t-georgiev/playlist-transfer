import { createElement, uniqueId, type Component } from "./dom.ts";

export type TabName = "export" | "import";

const LABELS: Record<TabName, string> = { export: "Export", import: "Import" };
const NAMES = Object.keys(LABELS) as TabName[];

/**
 * The Export and Import tabs with their panels. A click only reports the request:
 * the owner decides whether, and when, to call `select`.
 */
export class Tabs implements Component {
  readonly element = createElement("div", { className: "pt-tabs" });
  readonly #tabs = new Map<TabName, HTMLButtonElement>();
  readonly #panels: Record<TabName, HTMLElement>;

  constructor(panels: Record<TabName, HTMLElement>, onRequest: (name: TabName) => void) {
    this.#panels = panels;
    const tabList = createElement("div", {
      className: "pt-tablist",
      attributes: { role: "tablist", "aria-label": "Export or import" },
    });

    for (const name of NAMES) {
      const panel = panels[name];
      panel.id ||= uniqueId("panel");
      panel.setAttribute("role", "tabpanel");
      const tab = createElement("button", {
        className: "pt-tab",
        text: LABELS[name],
        attributes: {
          type: "button",
          role: "tab",
          id: uniqueId("tab"),
          "aria-controls": panel.id,
        },
      });
      panel.setAttribute("aria-labelledby", tab.id);
      tab.addEventListener("click", () => onRequest(name));
      this.#tabs.set(name, tab);
      tabList.append(tab);
    }

    // Arrow keys only move focus: opening the Import tab can open a file picker.
    tabList.addEventListener("keydown", (event) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      const other = [...this.#tabs.values()].find((tab) => tab !== document.activeElement);
      other?.focus();
    });

    this.element.append(tabList, ...NAMES.map((name) => panels[name]));
  }

  select(selected: TabName): void {
    for (const [name, tab] of this.#tabs) {
      tab.setAttribute("aria-selected", String(name === selected));
      tab.tabIndex = name === selected ? 0 : -1;
      this.#panels[name].hidden = name !== selected;
    }
  }
}
