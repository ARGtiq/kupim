import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Copy, QrCode } from "lucide-react";
import QRCode from "qrcode";
import { setSlug, type ListView } from "@/lib/lists.functions";

const SHARE_REOPEN = "kupim.share";

export function consumeShareReopen(): boolean {
  if (typeof window === "undefined") return false;
  if (sessionStorage.getItem(SHARE_REOPEN) !== "1") return false;
  sessionStorage.removeItem(SHARE_REOPEN);
  return true;
}

export function ShareSheet({
  list,
  path,
  onClose,
  onSaved,
}: {
  list: ListView;
  path: "l" | "t" | "r";
  onClose: () => void;
  onSaved: (list: ListView) => void;
}) {
  const navigate = useNavigate();
  const [draft, setDraft] = useState(list.slug ?? "");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [origin, setOrigin] = useState("");
  const [qr, setQr] = useState("");
  const [showQr, setShowQr] = useState(false);

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  const key = list.slug || list.id;
  const href = origin ? `${origin}/${path}/${key}` : "";

  useEffect(() => {
    if (!showQr || !href) return;
    let cancel = false;
    void QRCode.toDataURL(href, {
      margin: 1,
      width: 280,
      errorCorrectionLevel: "M",
      color: { dark: "#12140f", light: "#ffffff" },
    }).then((url) => {
      if (!cancel) setQr(url);
    });
    return () => {
      cancel = true;
    };
  }, [showQr, href]);

  async function save() {
    setBusy(true);
    setNote("");
    try {
      const result = await setSlug({ data: { id: list.id, slug: draft } });
      if (!result.ok) {
        setNote(result.error);
        return;
      }
      onSaved(result.list);
      const next = result.list.slug || result.list.id;
      if (next !== key) {
        sessionStorage.setItem(SHARE_REOPEN, "1");
        await navigate({
          to: path === "t" ? "/t/$id" : path === "r" ? "/r/$id" : "/l/$id",
          params: { id: next },
          replace: true,
        });
      }
      setNote("Ссылка сохранена.");
    } catch {
      setNote("Не сохранилось. Проверьте связь.");
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    if (!href) return;
    try {
      await navigator.clipboard.writeText(href);
      setCopied(true);
      setNote("");
    } catch {
      setCopied(false);
      setNote("Не удалось скопировать.");
    }
  }

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-bg/80 px-4 pb-6" onClick={onClose}>
      <div
        className="max-h-[85dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-line bg-surface p-4"
        onClick={(event) => event.stopPropagation()}
      >
        <p className="text-sm text-muted">Ссылка</p>
        <p className="mt-2 text-sm break-all text-fg">{href || `/${path}/${key}`}</p>
        <label className="mt-4 block text-sm text-muted" htmlFor="list-slug">
          Конец ссылки
        </label>
        <div className="mt-2 flex h-12 items-center rounded-2xl border border-line bg-bg px-3">
          <span className="shrink-0 text-sm text-muted">/{path}/</span>
          <input
            id="list-slug"
            value={draft}
            onChange={(event) => {
              setCopied(false);
              setDraft(event.target.value);
            }}
            placeholder={list.id}
            aria-label="Конец ссылки"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            className="min-w-0 flex-1 bg-transparent text-base text-fg outline-none"
          />
        </div>
        <p className="mt-2 text-sm text-muted">
          Латиница, цифры и дефис. Пустое поле вернёт длинный код. Короткая ссылка проще для чужих глаз.
        </p>
        {showQr && qr ? (
          <img src={qr} alt="QR-код ссылки" className="mx-auto mt-4 size-52 rounded-2xl bg-white p-2" />
        ) : null}
        {note ? <p className="mt-2 text-sm text-accent">{note}</p> : null}
        <div className="mt-4 flex gap-2">
          <button
            type="button"
            onClick={() => void save()}
            disabled={busy}
            className="h-12 flex-1 rounded-2xl bg-raised font-semibold text-fg disabled:opacity-60"
          >
            {busy ? "…" : "Сохранить"}
          </button>
          <button
            type="button"
            onClick={() => void copy()}
            disabled={!href}
            className="flex h-12 flex-1 items-center justify-center gap-2 rounded-2xl bg-accent font-semibold text-ink disabled:opacity-60"
          >
            <Copy className="size-4" aria-hidden="true" />
            {copied ? "Ок" : "Копировать"}
          </button>
          <button
            type="button"
            aria-pressed={showQr}
            onClick={() => setShowQr((value) => !value)}
            disabled={!href}
            className="flex h-12 w-14 items-center justify-center rounded-2xl bg-raised text-fg disabled:opacity-60"
          >
            <QrCode className="size-5" aria-hidden="true" />
            <span className="sr-only">QR-код</span>
          </button>
        </div>
      </div>
    </div>
  );
}
