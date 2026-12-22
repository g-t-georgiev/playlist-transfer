import { readFile } from "node:fs/promises";
import { Resvg } from "@resvg/resvg-js";

export const ICON_SIZES = [16, 32, 48, 128] as const;

export const iconPath = (size: number): string => `icons/icon-${size}.png`;

/** The manifest's `icons` map, e.g. `{ "16": "icons/icon-16.png", … }`. */
export const manifestIcons = (): Record<string, string> =>
  Object.fromEntries(ICON_SIZES.map((size) => [String(size), iconPath(size)]));

/** Renders the SVG to a PNG per size, keyed by its path in the package. */
export async function renderIcons(svgPath: string): Promise<Map<string, Uint8Array>> {
  const svg = await readFile(svgPath);
  return new Map(
    ICON_SIZES.map((size) => {
      const image = new Resvg(svg, {
        font: { loadSystemFonts: false },
        fitTo: { mode: "width", value: size },
      });
      return [iconPath(size), new Uint8Array(image.render().asPng())];
    }),
  );
}
