/** Contract shared by all UI components. */
export interface Component<E extends HTMLElement = HTMLElement> {
  readonly element: E;
}

interface ElementOptions {
  className?: string;
  text?: string;
  attributes?: Record<string, string>;
}

/** Creates an element. Text is always set as text, never as markup: titles come from YouTube and from files. */
export function createElement<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  { className, text, attributes = {} }: ElementOptions = {},
  children: (Node | string)[] = [],
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  element.append(...children);
  return element;
}

export function createButton(
  text: string,
  variant: "primary" | "secondary" | "link",
  onClick: () => void,
): HTMLButtonElement {
  const button = createElement("button", {
    className: `pt-button pt-button-${variant}`,
    text,
    attributes: { type: "button" },
  });
  button.addEventListener("click", onClick);
  return button;
}

let lastId = 0;
/** An ID for ARIA references, unique in the document. */
export const uniqueId = (prefix: string): string => `pt-${prefix}-${++lastId}`;

const ICONS = {
  chevron: "M6 9l6 6 6-6",
  check: "M5 12.5l4.5 4.5L19 7",
  file: "M6 3h8l5 5v13H6zM14 3v5h5M12 18v-6M9 14.5l3-3 3 3",
  account: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 3.5-6 8-6s8 2 8 6",
  list: "M4 6h16M4 12h10M4 18h10M17 15h5M19.5 12.5v5",
  warning: "M12 4l9 16H3zM12 10v4M12 17v.01",
} as const;
export type IconName = keyof typeof ICONS;

const SVG_NS = "http://www.w3.org/2000/svg";

export function createIcon(name: IconName): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", "pt-icon");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(SVG_NS, "path");
  path.setAttribute("d", ICONS[name]);
  svg.append(path);
  return svg;
}

/** A centred message for a view with nothing else to show. */
export function createMessage(
  icon: IconName,
  title: string,
  body: string,
  actions: HTMLElement[] = [],
): HTMLElement {
  return createElement("div", { className: "pt-message" }, [
    createElement("span", { className: "pt-message-icon" }, [createIcon(icon)]),
    createElement("h2", { text: title }),
    createElement("p", { text: body }),
    ...actions,
  ]);
}

export const errorText = (error: unknown): string =>
  error instanceof Error ? error.message : "Something went wrong. Try again.";

/** "1 video", "2 videos" or, with a `kind`, "2 new videos". */
export const countVideos = (count: number, kind = ""): string =>
  `${count.toLocaleString("en")} ${kind}${count === 1 ? "video" : "videos"}`;

export function formatDuration(seconds: number | null): string {
  if (seconds === null) return "";
  const total = Math.round(seconds);
  const pad = (value: number) => String(value).padStart(2, "0");
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  return hours > 0
    ? `${hours}:${pad(minutes)}:${pad(total % 60)}`
    : `${minutes}:${pad(total % 60)}`;
}
