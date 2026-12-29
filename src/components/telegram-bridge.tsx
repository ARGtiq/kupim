import { useRouter } from "@tanstack/react-router";
import { useEffect } from "react";

const ID_RE = /^[A-Za-z0-9_-]{8,32}$/;

type TelegramWebApp = {
  ready: () => void;
  expand: () => void;
  setHeaderColor?: (color: string) => void;
  setBackgroundColor?: (color: string) => void;
  disableVerticalSwipes?: () => void;
  initDataUnsafe?: { start_param?: string };
};

declare global {
  interface Window {
    Telegram?: { WebApp?: TelegramWebApp };
  }
}

function inTelegram() {
  return (
    /Telegram/i.test(navigator.userAgent) ||
    window.location.hash.includes("tgWebApp") ||
    window.location.search.includes("tgWebApp")
  );
}

function openFromTelegram(webApp: TelegramWebApp, navigate: (id: string) => void) {
  webApp.ready();
  webApp.expand();
  webApp.disableVerticalSwipes?.();
  webApp.setHeaderColor?.("#12140f");
  webApp.setBackgroundColor?.("#12140f");
  const start = webApp.initDataUnsafe?.start_param ?? "";
  const path = window.location.pathname;
  if (ID_RE.test(start) && (path === "/" || path === "")) navigate(start);
}

export function TelegramBridge() {
  const router = useRouter();

  useEffect(() => {
    if (!inTelegram() && !window.Telegram?.WebApp) return;
    const navigate = (id: string) => {
      void router.navigate({ to: "/l/$id", params: { id } });
    };
    const current = window.Telegram?.WebApp;
    if (current) {
      openFromTelegram(current, navigate);
      return;
    }
    const script = document.createElement("script");
    script.src = "https://telegram.org/js/telegram-web-app.js";
    script.async = true;
    script.onload = () => {
      const webApp = window.Telegram?.WebApp;
      if (webApp) openFromTelegram(webApp, navigate);
    };
    document.head.appendChild(script);
  }, [router]);

  return null;
}
