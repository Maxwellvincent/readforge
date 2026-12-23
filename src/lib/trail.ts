// The pages you've come through in this tab, so Back can return to the one you were actually on.
// Kept per tab in sessionStorage: a page opened directly has no trail, and Back uses its fallback.
const KEY = "readforge:trail";
const MAX = 30;

const listeners = new Set<() => void>();
const pathOf = (href: string) => href.split("?")[0];

function read(): string[] {
  try {
    const xs: unknown = JSON.parse(sessionStorage.getItem(KEY) ?? "[]");
    return Array.isArray(xs) ? xs.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/** Call on every page change. Going to the page before this one counts as going back, so Back never ping-pongs between two pages. */
export function visit(href: string) {
  const trail = read();
  const path = pathOf(href);
  if (trail.length > 1 && pathOf(trail[trail.length - 2]) === path) trail.pop();
  if (trail.length && pathOf(trail[trail.length - 1]) === path) trail[trail.length - 1] = href;
  else trail.push(href);
  try {
    sessionStorage.setItem(KEY, JSON.stringify(trail.slice(-MAX)));
  } catch {
    // Storage is off: Back uses its fallback.
  }
  listeners.forEach((l) => l());
}

/** Where you were before `pathname`, or null if you opened it directly. */
export function cameFrom(pathname: string): string | null {
  const trail = read();
  const top = trail[trail.length - 1];
  if (!top) return null;
  return pathOf(top) === pathname ? trail[trail.length - 2] ?? null : top;
}

export function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}
