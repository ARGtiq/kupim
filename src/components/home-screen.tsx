import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Check, ListTodo, Plus } from "lucide-react";
import { AppMenu } from "@/components/app-menu";
import { createList } from "@/lib/lists.functions";
import { rememberList } from "@/lib/recent";

export function HomeScreen() {
  const navigate = useNavigate();
  const [pending, setPending] = useState<"shop" | "tasks" | null>(null);
  const [note, setNote] = useState("");

  async function start(kind: "shop" | "tasks") {
    if (pending) return;
    setPending(kind);
    setNote("");
    try {
      const created = await createList({
        data: { title: kind === "tasks" ? "Задачи" : "Покупки", kind },
      });
      rememberList(created);
      await navigate({
        to: kind === "tasks" ? "/t/$id" : "/l/$id",
        params: { id: created.id },
      });
    } catch {
      setNote("Не удалось создать. Попробуйте ещё раз.");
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
        Покупки и задачи по одной ссылке. Все списки — в меню слева.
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
      {note ? <p className="mt-3 text-sm text-accent">{note}</p> : null}
    </main>
  );
}
