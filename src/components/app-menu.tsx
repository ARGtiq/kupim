import { useEffect, useState } from "react";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { Menu, Moon, Plus, Sun, X } from "lucide-react";
import { createFromTemplate, createList, getList, type ListSummary } from "@/lib/lists.functions";
import { RECIPE_TEMPLATES } from "@/lib/recipes";
import { readRecent, rememberList } from "@/lib/recent";

export function AppMenu() {
  const navigate = useNavigate();
  const path = useRouterState({ select: (state) => state.location.pathname });
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<ListSummary[]>([]);
  const [pending, setPending] = useState<"shop" | "tasks" | "recipe" | null>(null);
  const [note, setNote] = useState("");

  useEffect(() => {
    if (!open) return;
    let cancel = false;
    void Promise.all(
      readRecent().map(async (entry) => {
        try {
          return await getList({ data: { id: entry.id } });
        } catch {
          return entry.kind ? { id: entry.id, title: entry.title, kind: entry.kind, slug: null } : null;
        }
      }),
    )
      .then((loaded) => loaded.filter((row): row is NonNullable<typeof row> => row !== null))
      .then((next) => {
        if (!cancel) setRows(next);
      })
      .catch(() => {
        if (!cancel) setNote("Не удалось загрузить списки.");
      });
    return () => {
      cancel = true;
    };
  }, [open]);

  async function make(kind: "shop" | "tasks" | "recipe") {
    if (pending) return;
    setPending(kind);
    setNote("");
    try {
      const created = await createList({
        data: { title: kind === "tasks" ? "Задачи" : kind === "recipe" ? "Рецепт" : "Покупки", kind },
      });
      rememberList(created);
      setOpen(false);
      await navigate({
        to: kind === "tasks" ? "/t/$id" : kind === "recipe" ? "/r/$id" : "/l/$id",
        params: { id: created.id },
      });
    } catch {
      setNote("Не удалось создать.");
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
      setOpen(false);
      await navigate({ to: "/r/$id", params: { id: created.id } });
    } catch {
      setNote("Не удалось создать.");
      setPending(null);
    }
  }

  const shops = rows.filter((row) => row.kind === "shop");
  const tasks = rows.filter((row) => row.kind === "tasks");
  const recipes = rows.filter((row) => row.kind === "recipe");
  const { light, toggleTheme } = useTheme(open);

  return (
    <>
      <button
        type="button"
        aria-label="Меню"
        onClick={() => setOpen(true)}
        className="flex size-10 shrink-0 items-center justify-center rounded-full bg-raised text-fg"
      >
        <Menu className="size-4" aria-hidden="true" />
      </button>
      {open ? (
        <div className="fixed inset-0 z-40 flex bg-bg/80" onClick={() => setOpen(false)}>
          <aside
            className="flex h-dvh w-[min(20rem,88vw)] flex-col bg-bg pt-14 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center gap-2 border-b border-line px-4 py-3">
              <p className="font-display text-2xl text-fg">Купим</p>
              <button
                type="button"
                aria-label="Закрыть меню"
                onClick={() => setOpen(false)}
                className="ml-auto flex size-10 items-center justify-center rounded-full bg-raised text-fg"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-auto px-4 py-4">
              <button
                type="button"
                onClick={toggleTheme}
                className="mb-2 flex h-12 w-full items-center justify-between rounded-2xl border border-line bg-surface px-3 text-base text-fg"
              >
                <span>{light ? "Тёмная тема" : "Светлая тема"}</span>
                {light ? <Moon className="size-4" aria-hidden="true" /> : <Sun className="size-4" aria-hidden="true" />}
              </button>
              <Link
                to="/secure"
                onClick={() => setOpen(false)}
                className="mb-6 flex min-h-12 items-center rounded-2xl border border-line bg-surface px-3 text-fg"
              >
                Защищённые списки
              </Link>
              <Section
                title="Покупки"
                empty="Списков пока нет."
                rows={shops}
                path={path}
                onPick={() => setOpen(false)}
                onCreate={() => void make("shop")}
                pending={pending === "shop"}
                createLabel="Новый список"
              />
              <Section
                title="Задачи"
                empty="Списков задач пока нет."
                rows={tasks}
                path={path}
                onPick={() => setOpen(false)}
                onCreate={() => void make("tasks")}
                pending={pending === "tasks"}
                createLabel="Новый список задач"
              />
              <Section
                title="Рецепты"
                empty="Рецептов пока нет."
                rows={recipes}
                path={path}
                onPick={() => setOpen(false)}
                onCreate={() => void make("recipe")}
                pending={pending === "recipe"}
                createLabel="Новый рецепт"
              />
              <div className="mb-6 flex flex-wrap gap-2">
                {RECIPE_TEMPLATES.map((template) => (
                  <button
                    key={template.id}
                    type="button"
                    disabled={pending !== null}
                    onClick={() => void fromTemplate(template.id)}
                    className="h-10 rounded-full bg-surface px-3 text-sm text-fg disabled:opacity-60"
                  >
                    {template.title}
                  </button>
                ))}
              </div>
              {note ? <p className="mt-3 text-sm text-accent">{note}</p> : null}
            </div>
          </aside>
        </div>
      ) : null}
    </>
  );
}

function useTheme(open: boolean) {
  const [light, setLight] = useState(false);
  useEffect(() => {
    if (!open) return;
    setLight(document.documentElement.classList.contains("light"));
  }, [open]);
  function toggleTheme() {
    const next = !document.documentElement.classList.contains("light");
    document.documentElement.classList.toggle("light", next);
    localStorage.setItem("kupim.theme", next ? "light" : "dark");
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute("content", next ? "#f6f1e6" : "#12140f");
    setLight(next);
  }
  return { light, toggleTheme };
}

function Section({
  title,
  empty,
  rows,
  path,
  onPick,
  onCreate,
  pending,
  createLabel,
}: {
  title: string;
  empty: string;
  rows: ListSummary[];
  path: string;
  onPick: () => void;
  onCreate: () => void;
  pending: boolean;
  createLabel: string;
}) {
  return (
    <section className="mb-6">
      <h2 className="text-xs font-semibold tracking-wide text-muted uppercase">{title}</h2>
      {rows.length === 0 ? <p className="mt-2 text-sm text-muted">{empty}</p> : null}
      <ul className="mt-2 flex flex-col gap-2">
        {rows.map((row) => {
          const to = row.kind === "tasks" ? "/t/$id" : row.kind === "recipe" ? "/r/$id" : "/l/$id";
          const id = row.id;
          const href = row.kind === "tasks" ? `/t/${id}` : row.kind === "recipe" ? `/r/${id}` : `/l/${id}`;
          const current = path === href;
          return (
            <li key={row.id}>
              <Link
                to={to}
                params={{ id }}
                onClick={onPick}
                className={`flex min-h-12 items-center rounded-2xl border px-3 text-base ${
                  current ? "border-accent bg-raised text-fg" : "border-line bg-surface text-fg"
                }`}
              >
                <span className="truncate">{row.title}</span>
              </Link>
            </li>
          );
        })}
      </ul>
      <button
        type="button"
        onClick={onCreate}
        disabled={pending}
        className="mt-2 flex h-11 w-full items-center justify-center gap-2 rounded-2xl bg-accent text-sm font-semibold text-ink disabled:opacity-60"
      >
        <Plus className="size-4" aria-hidden="true" />
        {pending ? "Создаём…" : createLabel}
      </button>
    </section>
  );
}
