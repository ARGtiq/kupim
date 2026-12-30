/** Same host gate as og:image. Vercel system hosts must not become the card origin. */
function isVercelSystemHost(host: string): boolean {
  return (
    host === "vercel.app" ||
    host.endsWith(".vercel.app") ||
    host === "vercel.com" ||
    host.endsWith(".vercel.com")
  );
}

export function publicAppHost(hostHeader: string | undefined | null): string {
  const host = String(hostHeader ?? "")
    .split(",")[0]
    ?.trim()
    .split(":")[0]
    ?.toLowerCase();
  if (!host || !/^[a-z0-9.-]+$/.test(host) || !host.includes(".")) return "";
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)) return "";
  if (isVercelSystemHost(host)) return "";
  return host;
}

export function resolvePublicHost(hostHeader?: string | null): string {
  const fromEnv =
    (typeof process !== "undefined" ? process.env.VITE_PUBLIC_HOSTNAME : undefined) ||
    (import.meta.env.VITE_PUBLIC_HOSTNAME as string | undefined);
  return publicAppHost(fromEnv) || publicAppHost(hostHeader);
}
