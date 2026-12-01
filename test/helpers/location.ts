/** The page's path and query, as the router sees them: what a test checks after a navigation. */
export function currentUrl(): string {
  return window.location.pathname + window.location.search;
}
