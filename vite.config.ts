import { defineConfig } from "vite-plus";

/** Dev server (the demo page), code style, Git hooks and tests. The extension itself is built by build/build.ts. */
export default defineConfig({
  publicDir: false,
  fmt: {
    // The skills are kept identical to their source.
    ignorePatterns: ["dist/**", ".agents/**", ".claude/**"],
    endOfLine: "lf",
    printWidth: 100,
  },
  lint: {
    ignorePatterns: ["dist/**"],
    options: {
      typeAware: true,
      typeCheck: true,
    },
  },
  staged: {
    "*": "vp check --fix",
  },
  test: {
    environment: "happy-dom",
    include: ["src/**/*.test.ts", "build/**/*.test.ts"],
    restoreMocks: true,
  },
});
