/** Chrome, Edge and Brave share the Chromium package. Firefox needs its own manifest keys. */
export const targets = ["chromium", "firefox"] as const;
export type Target = (typeof targets)[number];
