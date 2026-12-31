import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Check, ChevronDown, Plus, Share2, Trash2 } from "lucide-react";
import { AppMenu } from "@/components/app-menu";
import { ShareSheet, consumeShareReopen } from "@/components/share-sheet";
import {
  addTask,
  clearChecked,
  deleteList,
  getList,
  removeItem,
  renameList,
  setTaskCategory,
  TASK_CATEGORIES,
  toggleItem,
  type ListItem,
  type ListView,
  type TaskCategoryId,
} from "@/lib/lists.functions";
import { forgetList, rememberList } from "@/lib/recent";

export function TaskScreen({ id, initial }: { id: string; initial: ListView | null }) {
  const navigate = useNavigate();
  const [data, setData] = useState<ListView | null>(initial);
  const [missing, setMissing] = useState(initial == null);
  const [title, setTitle] = useState(initial?.title ?? "");
  const [draft, setDraft] = useState("");
  const [category, setCategory] = useState<TaskCategoryId>("errand");
  const [openDone, setOpenDone] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [note, setNote] = useState("");
  const titleFocus = useRef(false);
  const inflight = useRef(0);

  useEffect(() => {
    if (consumeShareReopen()) setShareOpen(true);
  }, []);

  useEffect(() => {
    if (initial?.kind === "shop") {
      void navigate({ to: "/l/$id", params: { id: initial.slug || initial.id }, replace: true });
    } else if (initial?.kind === "recipe") {
      void navigate({ to: "/r/$id", params: { id: initial.slug || initial.id }, replace: true });
    }
  }, [initial, navigate]);

  useEffect(() => {
    if (data) rememberList({ id: data.id, title: data.title, kind: data.kind });
  }, [data]);

  useEffect(() => {
    let cancel = false;
    const timer = window.setInterval(() => {
      if (inflight.current > 0 || document.hidden) return;
      void getList({ data: { id } }).then((next) => {
        if (cancel || inflight.current > 0 || !next || next.kind !== "tasks") return;
        setData((prev) => (titleFocus.current && prev ? { ...next, title: prev.title } : next));
        setMissing(false);
      }).catch(() => {});
    }, 2500);
    return () => {
      cancel = true;
      window.clearInterval(timer);
    };
  }, [id]);

  async function run(task: () => Promise<ListView | null>) {
    inflight.current += 1;
    setNote("");
    try {
      const next = await task();
      if (!next || next.kind !== "tasks") setMissing(true);
      else setData(next);
    } catch {
      setNote("Не сохранилось. Проверьте связь.");
    } finally {
      inflight.current -= 1;
    }
  }

  if (data && data.kind !== "tasks") return null;

  if (missing || !data || data.kind !== "tasks") {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-col justify-center px-4 pt-14">
        <h1 className="font-display text-4xl text-fg">Список не найден</h1>
        <Link to="/" className="mt-8 flex h-14 items-center justify-center rounded-2xl bg-accent font-semibold text-ink">
          На главную
        </Link>
      </main>
    );
  }

  const open = data.items.filter((item) => !item.checked);
  const done = data.items.filter((item) => item.checked);
  const groups = groupTasks(open);

  return (
    <main className="mx-auto min-h-dvh w-full max-w-lg pb-16">
      <header className="sticky top-0 z-20 border-b border-line bg-bg pt-14">
        <div className="flex items-center gap-2 px-4 py-3">
          <AppMenu />
          <Link to="/" className="font-display text-2xl leading-none text-fg">
            Купим
          </Link>
          <button
            type="button"
            aria-label="Поделиться"
            onClick={() => setShareOpen(true)}
            className="ml-auto flex size-10 items-center justify-center rounded-full bg-raised text-fg"
          >
            <Share2 className="size-4" aria-hidden="true" />
          </button>
        </div>
        <div className="px-4 pb-3">
          <input
            value={title}
            aria-label="Название списка задач"
            onFocus={() => {
              titleFocus.current = true;
            }}
            onChange={(event) => setTitle(event.target.value)}
            onBlur={() => {
              titleFocus.current = false;
              const next = title.trim().slice(0, 80) || "Задачи";
              setTitle(next);
              if (next !== data.title) void run(() => renameList({ data: { id: data.id, title: next } }));
            }}
            className="w-full bg-transparent font-display text-3xl leading-none text-fg outline-none"
          />
          <p className="mt-2 text-sm text-muted">{open.length === 0 ? "Всё сделано" : `Осталось ${open.length}`}</p>
          <form
            className="mt-3 flex gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              const name = draft.trim();
              if (!name) return;
              setDraft("");
              void run(() => addTask({ data: { listId: data.id, name, category } }));
            }}
          >
            <input
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="Новая задача"
              aria-label="Новая задача"
              className="h-12 min-w-0 flex-1 rounded-2xl border border-line bg-surface px-4 text-base text-fg outline-none placeholder:text-muted"
            />
            <button
              type="submit"
              aria-label="Добавить задачу"
              className="flex size-12 items-center justify-center rounded-2xl bg-accent text-ink"
            >
              <Plus className="size-5" aria-hidden="true" />
            </button>
          </form>
          <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
            {TASK_CATEGORIES.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={category === item.id}
                onClick={() => setCategory(item.id)}
                className={`h-9 shrink-0 rounded-full px-3 text-sm font-semibold ${
                  category === item.id ? "bg-accent text-ink" : "bg-raised text-muted"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      </header>

      <div className="flex flex-col gap-3 px-4 pt-4">
        {note ? <p className="text-sm text-accent">{note}</p> : null}
        {open.length === 0 ? (
          <p className="rounded-2xl border border-line bg-surface px-4 py-6 text-muted">Задач нет. Добавьте первую.</p>
        ) : (
          groups.map((group) => (
            <section key={group.id}>
              <h2 className="mb-2 px-1 text-xs font-semibold tracking-wide text-muted uppercase">{group.label}</h2>
              <ul className="overflow-hidden rounded-2xl border border-line bg-surface">
                {group.items.map((item) => (
                  <TaskRow
                    key={item.id}
                    item={item}
                    onToggle={() => void run(() => toggleItem({ data: { listId: data.id, itemId: item.id } }))}
                    onRemove={() => void run(() => removeItem({ data: { listId: data.id, itemId: item.id } }))}
                    onCategory={(next) =>
                      void run(() =>
                        setTaskCategory({ data: { listId: data.id, itemId: item.id, category: next } }),
                      )
                    }
                  />
                ))}
              </ul>
            </section>
          ))
        )}
        {done.length > 0 ? (
          <section className="overflow-hidden rounded-2xl border border-line bg-surface">
            <button type="button" onClick={() => setOpenDone((value) => !value)} className="flex min-h-14 w-full items-center px-4">
              <span className="flex-1 text-left">Сделано · {done.length}</span>
              <ChevronDown className={`size-4 text-muted ${openDone ? "rotate-180" : ""}`} aria-hidden="true" />
            </button>
            {openDone ? (
              <ul>
                {done.map((item) => (
                  <li key={item.id} className="flex min-h-14 items-center gap-2 border-t border-line px-2">
                    <button
                      type="button"
                      aria-label={`Вернуть ${item.name}`}
                      onClick={() => void run(() => toggleItem({ data: { listId: data.id, itemId: item.id } }))}
                      className="flex size-12 items-center justify-center"
                    >
                      <span className="flex size-6 items-center justify-center rounded-full bg-accent text-ink">
                        <Check className="size-3.5" strokeWidth={3} aria-hidden="true" />
                      </span>
                    </button>
                    <span className="min-w-0 flex-1 truncate text-muted line-through">
                      {item.name}
                      <span className="ml-2 text-xs no-underline">{categoryLabel(item.aisle)}</span>
                    </span>
                  </li>
                ))}
                <li className="px-4 pb-3">
                  <button
                    type="button"
                    onClick={() => void run(() => clearChecked({ data: { listId: data.id } }))}
                    className="text-sm text-muted"
                  >
                    Убрать сделанное
                  </button>
                </li>
              </ul>
            ) : null}
          </section>
        ) : null}
        <div className="px-1">
          {confirmDelete ? (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() =>
                  void (async () => {
                    await deleteList({ data: { id: data.id } });
                    forgetList(data.id);
                    await navigate({ to: "/" });
                  })()
                }
                className="h-12 flex-1 rounded-2xl bg-accent font-semibold text-ink"
              >
                Удалить
              </button>
              <button type="button" onClick={() => setConfirmDelete(false)} className="h-12 flex-1 rounded-2xl bg-raised text-fg">
                Отмена
              </button>
            </div>
          ) : (
            <button type="button" onClick={() => setConfirmDelete(true)} className="h-12 text-sm text-muted">
              Удалить список
            </button>
          )}
        </div>
      </div>
      {shareOpen ? (
        <ShareSheet list={data} path="t" onClose={() => setShareOpen(false)} onSaved={setData} />
      ) : null}
    </main>
  );
}

function categoryLabel(id: string): string {
  return TASK_CATEGORIES.find((item) => item.id === id)?.label ?? "Другое";
}

function groupTasks(items: ListItem[]) {
  const buckets = new Map<string, ListItem[]>();
  for (const item of items) {
    const key = TASK_CATEGORIES.some((itemCategory) => itemCategory.id === item.aisle) ? item.aisle : "other";
    const bucket = buckets.get(key) ?? [];
    bucket.push(item);
    buckets.set(key, bucket);
  }
  return TASK_CATEGORIES.filter((itemCategory) => buckets.has(itemCategory.id)).map((itemCategory) => ({
    id: itemCategory.id,
    label: itemCategory.label,
    items: buckets.get(itemCategory.id) ?? [],
  }));
}

function TaskRow({
  item,
  onToggle,
  onRemove,
  onCategory,
}: {
  item: ListItem;
  onToggle: () => void;
  onRemove: () => void;
  onCategory: (category: TaskCategoryId) => void;
}) {
  return (
    <li className="flex min-h-14 items-center gap-1 border-t border-line px-2 first:border-t-0">
      <button
        type="button"
        aria-label={`Готово ${item.name}`}
        onClick={onToggle}
        className="flex size-12 shrink-0 items-center justify-center"
      >
        <span className="size-6 rounded-full border border-line" />
      </button>
      <span className="min-w-0 flex-1 truncate">{item.name}</span>
      <select
        aria-label={`Категория ${item.name}`}
        value={TASK_CATEGORIES.some((itemCategory) => itemCategory.id === item.aisle) ? item.aisle : "other"}
        onChange={(event) => onCategory(event.target.value as TaskCategoryId)}
        className="h-9 max-w-28 rounded-full bg-raised px-2 text-xs text-fg"
      >
        {TASK_CATEGORIES.map((itemCategory) => (
          <option key={itemCategory.id} value={itemCategory.id}>
            {itemCategory.label}
          </option>
        ))}
      </select>
      <button
        type="button"
        aria-label="Удалить"
        onClick={onRemove}
        className="flex size-10 shrink-0 items-center justify-center text-muted"
      >
        <Trash2 className="size-4" aria-hidden="true" />
      </button>
    </li>
  );
}
