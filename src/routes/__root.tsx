import { createRootRoute, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import { AuthProvider } from "@/lib/auth/provider";
import { PreviewHostBridge } from "@/components/preview-host-bridge";
import { TelegramBridge } from "@/components/telegram-bridge";
import { resolvePublicHost } from "@/lib/og/public-host";
import appCss from "../styles.css?url";

const APP_NAME = "Купим";

export const Route = createRootRoute({
  head: () => {
    const host = resolvePublicHost(typeof window !== "undefined" ? window.location.host : undefined);
    const xBanner = host ? `https://${host}/x-banner.jpg` : "";
    return {
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { name: "referrer", content: "no-referrer" },
      { name: "robots", content: "noindex,nofollow" },
      { title: APP_NAME },
      {
        name: "description",
        content: "Общий список покупок по ссылке: каталог, галочки, купленное внизу.",
      },
      { name: "application-name", content: APP_NAME },
      { name: "theme-color", content: "#12140f" },
      ...(xBanner ? [{ property: "x:game:image", content: xBanner }] : []),
    ],
    links: [
      { rel: "icon", type: "image/svg+xml", href: "/favicon.svg" },
      { rel: "stylesheet", href: appCss },
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "apple-touch-icon", href: "/icon-180.png" },
      { rel: "apple-touch-icon", sizes: "192x192", href: "/icon-192.png" },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,560;9..144,640&family=Manrope:wght@400;500;600;700&display=swap",
      },
    ],
    };
  },
  component: () => (
    <html lang="ru" suppressHydrationWarning>
      <head>
        <meta name="apple-mobile-web-app-title" content="Купим" />
      <HeadContent />
      <script
        dangerouslySetInnerHTML={{
          __html:
            '(function(){try{var light=localStorage.getItem("kupim.theme")==="light";document.documentElement.classList.toggle("light",light);var meta=document.querySelector(\'meta[name="theme-color"]\');if(meta)meta.setAttribute("content",light?"#f6f1e6":"#12140f");}catch(e){}})();/* href="/__grok/manifest.webmanifest" */',
        }}
      />
      </head>
      <body>
        <PreviewHostBridge />
        <TelegramBridge />
        <AuthProvider>
          <Outlet />
        </AuthProvider>
        <Scripts />
      </body>
    </html>
  ),
});
