import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { build } from "vite-plus";
import { renderIcons } from "./icons.ts";
import type { Target } from "./targets.ts";
import { zip } from "./zip.ts";

export interface ExtensionBuilderOptions {
  root: string;
  outDir: string;
  targets: readonly Target[];
  manifest: (target: Target) => Record<string, unknown>;
  /** Bundled entry points, as `{ "popup.js": "src/popup/main.ts" }`. */
  scripts: Record<string, string>;
  /** Files copied as they are, as `{ "popup.html": "src/popup/popup.html" }`. */
  files: Record<string, string>;
  /** The SVG every icon size is rendered from. */
  icon: string;
}

/** Files of one package, keyed by their path in it. */
type PackageFiles = Map<string, string | Uint8Array>;

/**
 * Packs the source modules into the few files browsers load: one self-contained
 * script per entry point, plus static files, icons and a manifest per target.
 * Writes `<outDir>/<target>/` to load unpacked and `<outDir>/<target>.zip` for the stores.
 */
export class ExtensionBuilder {
  readonly #options: ExtensionBuilderOptions;

  constructor(options: ExtensionBuilderOptions) {
    this.#options = options;
  }

  async build(): Promise<void> {
    const { root, targets, manifest } = this.#options;
    // Everything is built before the old output is removed, so a failed build leaves it alone.
    const shared = await this.#sharedFiles();
    const outDir = resolve(root, this.#options.outDir);
    await rm(outDir, { recursive: true, force: true });

    for (const target of targets) {
      const files: PackageFiles = new Map([
        ["manifest.json", `${JSON.stringify(manifest(target), null, 2)}\n`],
        ...shared,
      ]);
      for (const [path, contents] of files) {
        const destination = join(outDir, target, path);
        await mkdir(dirname(destination), { recursive: true });
        await writeFile(destination, contents);
      }
      await writeFile(join(outDir, `${target}.zip`), zip(files));
    }
  }

  async #sharedFiles(): Promise<PackageFiles> {
    const { root, scripts, files, icon } = this.#options;
    const shared: PackageFiles = new Map();

    for (const [path, entry] of Object.entries(scripts))
      shared.set(path, await this.#bundle(entry));
    for (const [path, source] of Object.entries(files)) {
      shared.set(path, new Uint8Array(await readFile(resolve(root, source))));
    }
    for (const [path, png] of await renderIcons(resolve(root, icon))) shared.set(path, png);

    return shared;
  }

  /** Bundles an entry and all its imports into one classic script, which every extension context accepts. */
  async #bundle(entry: string): Promise<string> {
    const { root } = this.#options;
    const result = await build({
      configFile: false,
      root,
      logLevel: "warn",
      publicDir: false,
      build: {
        write: false,
        // Readable output: extension stores review the shipped source.
        minify: false,
        target: "es2022",
        lib: { entry: resolve(root, entry), formats: ["iife"], name: "PlaylistTransfer" },
      },
    });

    const outputs = (Array.isArray(result) ? result : [result]).flatMap((r) =>
      "output" in r ? r.output : [],
    );
    const chunk = outputs.find((output) => output.type === "chunk" && output.isEntry);
    if (chunk?.type !== "chunk") throw new Error(`No script was built from ${entry}.`);
    return chunk.code;
  }
}
