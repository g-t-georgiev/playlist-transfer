export const YOUTUBE_ORIGIN = "https://www.youtube.com";

export const isYouTubeUrl = (url: string | undefined): boolean =>
  url !== undefined && URL.canParse(url) && new URL(url).origin === YOUTUBE_ORIGIN;

/** Google's own sign-in page, set to return to `returnTo` afterwards. The same link as YouTube's Sign in button. */
export function signInUrl(returnTo: string): string {
  const back = new URL("/signin", YOUTUBE_ORIGIN);
  back.searchParams.set("action_handle_signin", "true");
  back.searchParams.set("app", "desktop");
  back.searchParams.set("next", returnTo);

  const signIn = new URL("https://accounts.google.com/ServiceLogin");
  signIn.searchParams.set("service", "youtube");
  signIn.searchParams.set("continue", back.href);
  return signIn.href;
}
