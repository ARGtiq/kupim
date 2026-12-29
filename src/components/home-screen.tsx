import { useEffect, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Check, Plus } from "lucide-react";
import { createList } from "@/lib/lists.functions";
import { readRecent, rememberList, type RecentList } from "@/lib/recent";

export function HomeScreen() {
  const navigate = useNavigate();
  const [recent, setRecent] = useState<RecentList[]>([]);
  const [pending, setPending] = useState(false);
  const [note, setNote] = useState("");

  useEffect(() => {
    setRecent(readRecent());
  }, []);

  async function start() {
    if (pending) return;
    setPending(true);
    setNote("");
    try {
      const created = await createList({ data: { title: "Покупки" } });
      rememberList(created);
      await navigate({ to: "/l/$id", params: { id: created.id } });
    } catch {
      setNote("Не удалось создать список. Попробуйте ещё раз.");
      setPending(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-col px-4 py-8">
      <div className="flex size-12 items-center justify-center rounded-2xl bg-accent text-ink">
        <Check className="size-6" strokeWidth={2.5} aria-hidden="true" />
      </div>
      <h1 className="mt-6 font-display text-5xl leading-none text-fg">Купим</h1>
      <p className="mt-3 max-w-sm text-base text-muted">
        Один список на двоих. Ссылка открывает его с другого телефона — можно добавлять и отмечать.
      </p>
      <button
        type="button"
        onClick={() => void start()}
        disabled={pending}
        className="mt-8 flex h-14 items-center justify-center gap-2 rounded-2xl bg-accent px-5 text-base font-semibold text-ink disabled:opacity-60"
      >
        <Plus className="size-5" aria-hidden="true" />
        {pending ? "Создаём…" : "Новый список"}
      </button>
      {note ? <p className="mt-3 text-sm text-accent">{note}</p> : null}

      <section className="mt-10">
        <h2 className="text-sm font-semibold text-muted">Недавние</h2>
        {recent.length === 0 ? (
          <p className="mt-3 text-sm text-muted">Открытые списки запомнятся на этом телефоне.</p>
        ) : (
          <ul className="mt-3 flex flex-col gap-2">
            {recent.map((list) => (
              <li key={list.id}>
                <Link
                  to="/l/$id"
                  params={{ id: list.id }}
                  className="flex min-h-14 items-center rounded-2xl border border-line bg-surface px-4 text-base text-fg"
                >
                  <span className="truncate">{list.title}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
