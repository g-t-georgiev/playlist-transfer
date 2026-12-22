import { createElement, type Component } from "./dom.ts";

/** A one-line outcome above the footer button, announced to screen readers. */
export class Notice implements Component {
  readonly element = createElement("p", {
    className: "pt-notice",
    attributes: { role: "status" },
  });

  constructor() {
    this.clear();
  }

  show(text: string, tone: "good" | "bad" | "busy"): void {
    this.element.textContent = text;
    this.element.dataset.tone = tone;
    this.element.classList.remove("is-empty");
  }

  clear(): void {
    this.element.textContent = "";
    this.element.classList.add("is-empty");
  }
}
