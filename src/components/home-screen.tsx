import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Check, ChefHat, Link2, ListTodo, Plus } from "lucide-react";
import { AppMenu } from "@/components/app-menu";
import { createFromTemplate, createList, getList } from "@/lib/lists.functions";
import { RECIPE_TEMPLATES } from "@/lib/recipes";
import { rememberList } from "@/lib/recent";

function linkKey(raw: string): string {
  const text = raw.trim();
  if (!text) return "";
  let path = text;
  try {
    path = new URL(text).pathname;
  } catch {
    path = text.split(/[?#]/)[0] ?? text;
  }
  const match = path.match(/\/[ltr]\/([^/]+)/);
  const key = match?.[1] ?? path.replace(/^\/+/, "").split("/")[0] ?? "";
  try {
    return decodeURIComponent(key);
  } catch {
    return key;
  }
}

export function HomeScreen() {
  const navigate = useNavigate();
  const [pending, setPending] = useState<"shop" | "tasks" | "recipe" | "link" | null>(null);
  const [note, setNote] = useState("");
  const [link, setLink] = useState("");

  async function start(kind: "shop" | "tasks" | "recipe") {
    if (pending) return;
    setPending(kind);
    setNote("");
    try {
      const created = await createList({
        data: {
          title: kind === "tasks" ? "Задачи" : kind === "recipe" ? "Рецепт" : "Покупки",
          kind,
        },
      });
      rememberList(created);
      await navigate({
        to: kind === "tasks" ? "/t/$id" : kind === "recipe" ? "/r/$id" : "/l/$id",
        params: { id: created.id },
      });
    } catch {
      setNote("Не удалось создать. Попробуйте ещё раз.");
      setPending(null);
    }
  }

  async function fromTemplate(templateId: string) {
    if (pending) return;
    setPending("recipe");
    setNote("");
    try {
      const created = await createFromTemplate({ data: { templateId } });
      if (!created) throw new Error("empty");
      rememberList({ id: created.id, title: created.title, kind: created.kind });
      await navigate({ to: "/r/$id", params: { id: created.id } });
    } catch {
      setNote("Не удалось создать. Попробуйте ещё раз.");
      setPending(null);
    }
  }

  async function openLink() {
    if (pending) return;
    const key = linkKey(link);
    if (!key) {
      setNote("Вставьте ссылку на список.");
      return;
    }
    setPending("link");
    setNote("");
    try {
      const list = await getList({ data: { id: key } });
      if (!list) {
        setNote("Список по этой ссылке не найден.");
        setPending(null);
        return;
      }
      rememberList({ id: list.id, title: list.title, kind: list.kind });
      await navigate({
        to: list.kind === "tasks" ? "/t/$id" : list.kind === "recipe" ? "/r/$id" : "/l/$id",
        params: { id: list.slug || list.id },
      });
    } catch {
      setNote("Не удалось открыть. Проверьте связь.");
      setPending(null);
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-col px-4 pt-16 pb-8">
      <div className="flex items-center gap-2">
        <AppMenu />
        <p className="font-display text-2xl text-fg">Купим</p>
      </div>
      <div className="mt-8 flex size-12 items-center justify-center rounded-2xl bg-accent text-ink">
        <Check className="size-6" strokeWidth={2.5} aria-hidden="true" />
      </div>
      <h1 className="mt-6 font-display text-5xl leading-none text-fg">Что берём</h1>
      <p className="mt-3 max-w-sm text-base text-muted">
        Покупки, задачи и рецепты по одной ссылке. Все списки — в меню слева.
      </p>
      <button
        type="button"
        onClick={() => void start("shop")}
        disabled={pending !== null}
        className="mt-8 flex h-14 items-center justify-center gap-2 rounded-2xl bg-accent px-5 text-base font-semibold text-ink disabled:opacity-60"
      >
        <Plus className="size-5" aria-hidden="true" />
        {pending === "shop" ? "Создаём…" : "Новый список покупок"}
      </button>
      <button
        type="button"
        onClick={() => void start("tasks")}
        disabled={pending !== null}
        className="mt-3 flex h-14 items-center justify-center gap-2 rounded-2xl bg-raised px-5 text-base font-semibold text-fg disabled:opacity-60"
      >
        <ListTodo className="size-5" aria-hidden="true" />
        {pending === "tasks" ? "Создаём…" : "Новый список задач"}
      </button>
      <button
        type="button"
        onClick={() => void start("recipe")}
        disabled={pending !== null}
        className="mt-3 flex h-14 items-center justify-center gap-2 rounded-2xl bg-raised px-5 text-base font-semibold text-fg disabled:opacity-60"
      >
        <ChefHat className="size-5" aria-hidden="true" />
        {pending === "recipe" ? "Создаём…" : "Новый рецепт"}
      </button>
      <div className="mt-3 flex gap-2 overflow-x-auto">
        {RECIPE_TEMPLATES.map((template) => (
          <button
            key={template.id}
            type="button"
            disabled={pending !== null}
            onClick={() => void fromTemplate(template.id)}
            className="h-10 shrink-0 rounded-full bg-surface px-3 text-sm text-fg disabled:opacity-60"
          >
            {template.title}
          </button>
        ))}
      </div>
      <form
        className="mt-6"
        onSubmit={(event) => {
          event.preventDefault();
          void openLink();
        }}
      >
        <label htmlFor="join-link" className="text-sm text-muted">
          Добавить по ссылке
        </label>
        <div className="mt-2 flex gap-2">
          <input
            id="join-link"
            value={link}
            onChange={(event) => setLink(event.target.value)}
            placeholder="https://…/l/…"
            autoCapitalize="none"
            autoCorrect="off"
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                void openLink();
              }
            }}
            className="h-14 min-w-0 flex-1 rounded-2xl border border-line bg-surface px-4 text-base text-fg outline-none"
          />
          <button
            type="button"
            onClick={() => void openLink()}
            disabled={pending !== null}
            aria-label="Открыть список по ссылке"
            className="flex h-14 w-14 items-center justify-center rounded-2xl bg-raised text-fg disabled:opacity-60"
          >
            <Link2 className="size-5" aria-hidden="true" />
          </button>
        </div>
      </form>
      {note ? <p className="mt-3 text-sm text-accent">{note}</p> : null}
    </main>
  );
}
