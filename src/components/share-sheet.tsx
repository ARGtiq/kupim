import { useEffect, useState } from "react";
import { Copy } from "lucide-react";
import type { ListView } from "@/lib/lists.functions";

export function ShareSheet({
  list,
  path,
  onClose,
}: {
  list: ListView;
  path: "l" | "t";
  onClose: () => void;
  onSaved: (list: ListView) => void;
}) {
  const [origin, setOrigin] = useState("");
  const [note, setNote] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  const href = origin ? `${origin}/${path}/${list.id}` : `/${path}/${list.id}`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(href);
      setCopied(true);
      setNote("");
    } catch {
      setNote("Не удалось скопировать.");
    }
  }

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-bg/80 px-4 pb-6" onClick={onClose}>
      <div
        className="w-full max-w-lg rounded-2xl border border-line bg-surface p-4"
        onClick={(event) => event.stopPropagation()}
      >
        <p className="text-sm text-muted">Приватная ссылка</p>
        <p className="mt-2 text-sm break-all text-fg">{href}</p>
        <p className="mt-2 text-sm text-muted">
          Любой, у кого есть ссылка, может редактировать список. Передавайте только доверенным людям.
        </p>
        {list.slug ? (
          <p className="mt-2 text-sm text-accent">
            Старая короткая ссылка всё ещё работает и может быть угадана. Для конфиденциальных данных создайте новый
            список.
          </p>
        ) : null}
        {note ? <p className="mt-2 text-sm text-accent">{note}</p> : null}
        <div className="mt-4 flex gap-2">
          <button type="button" onClick={onClose} className="h-12 flex-1 rounded-2xl bg-raised font-semibold text-fg">
            Закрыть
          </button>
          <button
            type="button"
            onClick={() => void copy()}
            disabled={!origin}
            className="flex h-12 flex-1 items-center justify-center gap-2 rounded-2xl bg-accent font-semibold text-ink"
          >
            <Copy className="size-4" aria-hidden="true" />
            {copied ? "Скопировано" : "Копировать"}
          </button>
        </div>
      </div>
    </div>
  );
}
