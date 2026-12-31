const KEY = "kupim.recent";

export type RecentList = { id: string; title: string; kind?: "shop" | "tasks" | "recipe" };

export function readRecent(): RecentList[] {
  if (typeof window === "undefined") return [];
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) || "[]");
    if (!Array.isArray(raw)) return [];
    return raw
      .filter(
        (row): row is RecentList =>
          typeof row === "object" &&
          row !== null &&
          typeof (row as RecentList).id === "string" &&
          typeof (row as RecentList).title === "string",
      )
      .slice(0, 80);
  } catch {
    return [];
  }
}

export function rememberList(entry: RecentList) {
  if (typeof window === "undefined") return;
  try {
    const rest = readRecent().filter((row) => row.id !== entry.id);
    localStorage.setItem(KEY, JSON.stringify([entry, ...rest].slice(0, 80)));
  } catch {
    /* storage disabled */
  }
}

export function forgetList(id: string) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(KEY, JSON.stringify(readRecent().filter((row) => row.id !== id)));
  } catch {
    /* storage disabled */
  }
}
