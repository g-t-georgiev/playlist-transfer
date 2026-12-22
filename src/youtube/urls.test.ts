import { expect, test } from "vite-plus/test";
import { isYouTubeUrl, signInUrl } from "./urls.ts";

test("only www.youtube.com counts as YouTube", () => {
  expect(isYouTubeUrl("https://www.youtube.com/playlist?list=PL1")).toBe(true);
  expect(isYouTubeUrl("https://www.youtube.com.evil.example/")).toBe(false);
  expect(isYouTubeUrl("https://example.com/?u=https://www.youtube.com")).toBe(false);
  expect(isYouTubeUrl(undefined)).toBe(false);
});

test("signing in returns to the page it started from", () => {
  const page = "https://www.youtube.com/watch?v=abc&list=PL1&t=5";
  const url = new URL(signInUrl(page));
  expect(url.origin).toBe("https://accounts.google.com");
  const back = new URL(url.searchParams.get("continue")!);
  expect(back.origin).toBe("https://www.youtube.com");
  expect(back.searchParams.get("next")).toBe(page);
});
