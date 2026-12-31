import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { ChefHat, Minus, Plus, Share2, Trash2 } from "lucide-react";
import { AppMenu } from "@/components/app-menu";
import { ShareSheet, consumeShareReopen } from "@/components/share-sheet";
import { searchProducts, UNITS, type Unit } from "@/lib/catalog";
import {
  addIngredient,
  addStep,
  cookRecipe,
  deleteList,
  getList,
  removeItem,
  removeStep,
  renameList,
  setIngredient,
  setServings,
  setStep,
  type ListItem,
  type ListStep,
  type ListView,
} from "@/lib/lists.functions";
import { forgetList, readRecent, rememberList } from "@/lib/recent";

const UNIT_CYCLE: (Unit | null)[] = [null, ...UNITS];

function stepOf(unit: string | null): number {
  if (unit === "г" || unit === "мл") return 50;
  if (unit === "кг" || unit === "л") return 0.1;
  return 1;
}

function bumpQty(qty: string | null, dir: 1 | -1, unit: string | null): string | null {
  const current = qty == null || qty === "" ? 0 : Number(qty);
  const base = Number.isFinite(current) ? current : 0;
  const next = dir > 0 && base === 0 ? (unit === "г" || unit === "мл" ? 50 : 1) : Math.round((base + dir * stepOf(unit)) * 10) / 10;
  if (next <= 0) return null;
  if (next > 9999) return "9999";
  return String(next);
}

function cycleUnit(unit: string | null): Unit | null {
  const index = UNIT_CYCLE.findIndex((value) => value === unit);
  return UNIT_CYCLE[(index + 1) % UNIT_CYCLE.length] ?? null;
}

export function RecipeScreen({ id, initial }: { id: string; initial: ListView | null }) {
  const navigate = useNavigate();
  const [data, setData] = useState<ListView | null>(initial);
  const [missing, setMissing] = useState(initial == null);
  const [title, setTitle] = useState(initial?.title ?? "");
  const [query, setQuery] = useState("");
  const [highlight, setHighlight] = useState(0);
  const [stepDraft, setStepDraft] = useState("");
  const [shareOpen, setShareOpen] = useState(false);
  const [cookOpen, setCookOpen] = useState(false);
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
    } else if (initial?.kind === "tasks") {
      void navigate({ to: "/t/$id", params: { id: initial.slug || initial.id }, replace: true });
    }
  }, [initial, navigate]);

  useEffect(() => {
    if (data) rememberList({ id: data.id, title: data.title, kind: data.kind });
  }, [data]);

  useEffect(() => {
    let cancel = false;
    const timer = window.setInterval(() => {
      if (inflight.current > 0 || document.hidden) return;
      void getList({ data: { id } })
        .then((next) => {
          if (cancel || inflight.current > 0 || !next || next.kind !== "recipe") return;
          setData((prev) => (titleFocus.current && prev ? { ...next, title: prev.title } : next));
          setMissing(false);
        })
        .catch(() => {});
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
      if (!next || next.kind !== "recipe") setMissing(true);
      else setData(next);
    } catch {
      setNote("Не сохранилось. Проверьте связь.");
    } finally {
      inflight.current -= 1;
    }
  }

  const trimmed = query.trim();
  const found = searchProducts(trimmed, 6);
  const rows: { name: string; aisle: string; unit: string | null }[] = trimmed
    ? [
        ...found.map((product) => ({ name: product.name, aisle: product.aisle, unit: product.unit })),
        ...(found.some((product) => product.name.toLowerCase() === trimmed.toLowerCase())
          ? []
          : [{ name: trimmed, aisle: "other", unit: null }]),
      ]
    : [];

  async function commitAdd(row: { name: string; aisle: string; unit: string | null }) {
    if (!data) return;
    setQuery("");
    await run(() =>
      addIngredient({
        data: { listId: data.id, name: row.name, aisle: row.aisle, qty: null, unit: row.unit },
      }),
    );
  }

  function onSearchKey(event: KeyboardEvent<HTMLInputElement>) {
    if (!rows.length) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setHighlight((value) => (value + 1) % rows.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setHighlight((value) => (value - 1 + rows.length) % rows.length);
    } else if (event.key === "Enter") {
      event.preventDefault();
      const row = rows[highlight] ?? rows[0];
      if (row) void commitAdd(row);
    }
  }

  async function commitTitle() {
    titleFocus.current = false;
    if (!data) return;
    const next = title.trim().slice(0, 80) || "Рецепт";
    setTitle(next);
    if (next === data.title) return;
    await run(() => renameList({ data: { id: data.id, title: next } }));
  }

  if (data && data.kind !== "recipe") return null;

  if (missing || !data) {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-col justify-center px-4">
        <h1 className="font-display text-4xl text-fg">Рецепт не найден</h1>
        <Link to="/" className="mt-8 flex h-14 items-center justify-center rounded-2xl bg-accent font-semibold text-ink">
          На главную
        </Link>
      </main>
    );
  }

  const buying = data.items.filter((item) => !item.atHome).length;

  return (
    <main className="mx-auto min-h-dvh w-full max-w-lg pb-28">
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
            aria-label="Название рецепта"
            onFocus={() => {
              titleFocus.current = true;
            }}
            onChange={(event) => setTitle(event.target.value)}
            onBlur={() => void commitTitle()}
            className="w-full bg-transparent font-display text-3xl text-fg outline-none"
          />
          <div className="mt-3 flex items-center gap-2">
            <span className="text-sm text-muted">Порции</span>
            <button
              type="button"
              aria-label="Меньше порций"
              onClick={() => void run(() => setServings({ data: { id: data.id, servings: Math.max(1, data.servings - 1) } }))}
              className="flex size-10 items-center justify-center rounded-full bg-raised text-fg"
            >
              <Minus className="size-4" aria-hidden="true" />
            </button>
            <span className="w-8 text-center text-base font-semibold text-fg">{data.servings}</span>
            <button
              type="button"
              aria-label="Больше порций"
              onClick={() => void run(() => setServings({ data: { id: data.id, servings: Math.min(24, data.servings + 1) } }))}
              className="flex size-10 items-center justify-center rounded-full bg-raised text-fg"
            >
              <Plus className="size-4" aria-hidden="true" />
            </button>
            <span className="text-sm text-muted">количество ниже — на это число</span>
          </div>
        </div>
      </header>

      <div className="px-4 pt-4">
        <h2 className="text-xs font-semibold tracking-wide text-muted uppercase">Продукты</h2>
        <div className="relative mt-2">
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={onSearchKey}
            placeholder="Добавить продукт"
            aria-label="Добавить продукт"
            className="h-12 w-full rounded-2xl border border-line bg-surface px-4 text-base text-fg outline-none"
          />
          {rows.length > 0 ? (
            <ul className="absolute right-0 left-0 z-30 mt-2 max-h-64 overflow-auto rounded-2xl border border-line bg-surface py-1">
              {rows.map((row, index) => (
                <li key={row.name}>
                  <button
                    type="button"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => void commitAdd(row)}
                    className={`flex min-h-12 w-full items-center px-3 text-left ${index === highlight ? "bg-raised" : ""}`}
                  >
                    <span className="truncate text-fg">{row.aisle === "other" && !found.some((p) => p.name === row.name) ? `Добавить «${row.name}»` : row.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
        {data.items.length === 0 ? (
          <p className="mt-3 rounded-2xl border border-line bg-surface px-4 py-6 text-muted">Пока нет продуктов.</p>
        ) : (
          <ul className="mt-3 overflow-hidden rounded-2xl border border-line bg-surface">
            {data.items.map((item) => (
              <IngredientRow
                key={item.id}
                item={item}
                onChange={(next) =>
                  void run(() =>
                    setIngredient({
                      data: { listId: data.id, itemId: item.id, qty: next.qty, unit: next.unit, atHome: next.atHome },
                    }),
                  )
                }
                onRemove={() => void run(() => removeItem({ data: { listId: data.id, itemId: item.id } }))}
              />
            ))}
          </ul>
        )}

        <h2 className="mt-6 text-xs font-semibold tracking-wide text-muted uppercase">Шаги</h2>
        <ol className="mt-2 flex flex-col gap-2">
          {data.steps.map((step, index) => (
            <StepRow
              key={step.id}
              index={index}
              step={step}
              onSave={(text) => void run(() => setStep({ data: { listId: data.id, stepId: step.id, text } }))}
              onRemove={() => void run(() => removeStep({ data: { listId: data.id, stepId: step.id } }))}
            />
          ))}
        </ol>
        <form
          className="mt-2 flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const text = stepDraft.trim();
            if (!text) return;
            setStepDraft("");
            void run(() => addStep({ data: { listId: data.id, text } }));
          }}
        >
          <input
            value={stepDraft}
            onChange={(event) => setStepDraft(event.target.value)}
            placeholder="Следующий шаг"
            aria-label="Новый шаг"
            className="h-12 min-w-0 flex-1 rounded-2xl border border-line bg-surface px-4 text-base text-fg outline-none"
          />
          <button type="submit" aria-label="Добавить шаг" className="flex size-12 items-center justify-center rounded-2xl bg-raised text-fg">
            <Plus className="size-5" aria-hidden="true" />
          </button>
        </form>

        {note ? <p className="mt-3 text-sm text-accent">{note}</p> : null}
        {confirmDelete ? (
          <div className="mt-4 flex gap-2">
            <button type="button" onClick={() => setConfirmDelete(false)} className="h-12 flex-1 rounded-2xl bg-raised text-fg">
              Отмена
            </button>
            <button
              type="button"
              onClick={() => {
                forgetList(data.id);
                void deleteList({ data: { id: data.id } }).then(() => navigate({ to: "/" }));
              }}
              className="h-12 flex-1 rounded-2xl bg-accent font-semibold text-ink"
            >
              Удалить
            </button>
          </div>
        ) : (
          <button type="button" onClick={() => setConfirmDelete(true)} className="mt-4 flex items-center gap-2 text-sm text-muted">
            <Trash2 className="size-4" aria-hidden="true" />
            Удалить рецепт
          </button>
        )}
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 mx-auto w-full max-w-lg border-t border-line bg-bg px-4 py-3">
        <button
          type="button"
          onClick={() => setCookOpen(true)}
          disabled={buying === 0}
          className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-accent font-semibold text-ink disabled:opacity-60"
        >
          <ChefHat className="size-5" aria-hidden="true" />
          {buying === 0 ? "Всё уже дома" : `В список · ${buying}`}
        </button>
      </div>

      {shareOpen ? (
        <ShareSheet list={data} path="r" onClose={() => setShareOpen(false)} onSaved={setData} />
      ) : null}
      {cookOpen ? (
        <CookSheet
          recipe={data}
          onClose={() => setCookOpen(false)}
          onDone={(listId, listTitle) => {
            rememberList({ id: listId, title: listTitle, kind: "shop" });
            void navigate({ to: "/l/$id", params: { id: listId } });
          }}
        />
      ) : null}
    </main>
  );
}

function IngredientRow({
  item,
  onChange,
  onRemove,
}: {
  item: ListItem;
  onChange: (next: { qty: string | null; unit: string | null; atHome: boolean }) => void;
  onRemove: () => void;
}) {
  return (
    <li className={`flex items-center gap-2 border-t border-line px-3 py-2 first:border-t-0 ${item.atHome ? "opacity-60" : ""}`}>
      <div className="min-w-0 flex-1">
        <p className="truncate text-base text-fg">{item.name}</p>
        <button
          type="button"
          aria-pressed={item.atHome}
          onClick={() => onChange({ qty: item.qty, unit: item.unit, atHome: !item.atHome })}
          className={`mt-1 h-7 rounded-full px-2 text-xs font-semibold ${item.atHome ? "bg-accent text-ink" : "bg-raised text-muted"}`}
        >
          {item.atHome ? "Дома" : "Надо купить"}
        </button>
      </div>
      <button
        type="button"
        aria-label="Меньше"
        onClick={() => onChange({ qty: bumpQty(item.qty, -1, item.unit), unit: item.unit, atHome: item.atHome })}
        className="flex size-9 items-center justify-center rounded-full bg-raised text-fg"
      >
        <Minus className="size-4" aria-hidden="true" />
      </button>
      <span className="w-12 text-center text-sm text-fg">{item.qty ?? "—"}</span>
      <button
        type="button"
        aria-label="Больше"
        onClick={() => onChange({ qty: bumpQty(item.qty, 1, item.unit), unit: item.unit, atHome: item.atHome })}
        className="flex size-9 items-center justify-center rounded-full bg-raised text-fg"
      >
        <Plus className="size-4" aria-hidden="true" />
      </button>
      <button
        type="button"
        onClick={() => onChange({ qty: item.qty, unit: cycleUnit(item.unit), atHome: item.atHome })}
        className="h-9 min-w-10 rounded-full bg-raised px-2 text-sm text-fg"
      >
        {item.unit ?? "ед."}
      </button>
      <button type="button" aria-label="Убрать" onClick={onRemove} className="flex size-9 items-center justify-center text-muted">
        <Trash2 className="size-4" aria-hidden="true" />
      </button>
    </li>
  );
}

function StepRow({
  index,
  step,
  onSave,
  onRemove,
}: {
  index: number;
  step: ListStep;
  onSave: (text: string) => void;
  onRemove: () => void;
}) {
  const [text, setText] = useState(step.text);
  useEffect(() => setText(step.text), [step.text]);
  return (
    <li className="flex items-start gap-2">
      <span className="mt-3 w-6 text-sm text-muted">{index + 1}</span>
      <input
        value={text}
        aria-label={`Шаг ${index + 1}`}
        onChange={(event) => setText(event.target.value)}
        onBlur={() => {
          const next = text.trim();
          if (next && next !== step.text) onSave(next);
          else setText(step.text);
        }}
        className="h-12 min-w-0 flex-1 rounded-2xl border border-line bg-surface px-3 text-base text-fg outline-none"
      />
      <button type="button" aria-label="Удалить шаг" onClick={onRemove} className="mt-1 flex size-10 items-center justify-center text-muted">
        <Trash2 className="size-4" aria-hidden="true" />
      </button>
    </li>
  );
}

function CookSheet({
  recipe,
  onClose,
  onDone,
}: {
  recipe: ListView;
  onClose: () => void;
  onDone: (listId: string, title: string) => void;
}) {
  const [servings, setServings] = useState(recipe.servings);
  const [lists, setLists] = useState<{ id: string; title: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const buying = recipe.items.filter((item) => !item.atHome).length;
  const home = recipe.items.length - buying;

  useEffect(() => {
    setLists(
      readRecent()
        .filter((entry) => entry.kind === "shop")
        .map((entry) => ({ id: entry.id, title: entry.title })),
    );
  }, []);

  async function go(listId: string) {
    if (busy || buying === 0) return;
    setBusy(true);
    setNote("");
    try {
      const result = await cookRecipe({ data: { recipeId: recipe.id, listId, servings } });
      if (!result.ok) {
        setNote(result.error);
        setBusy(false);
        return;
      }
      onDone(result.listId, result.title);
    } catch {
      setNote("Не удалось добавить. Проверьте связь.");
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-bg/80 px-4 pb-6" onClick={onClose}>
      <div
        className="max-h-[85dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-line bg-surface p-4"
        onClick={(event) => event.stopPropagation()}
      >
        <p className="text-sm text-muted">В список покупок</p>
        <div className="mt-3 flex items-center gap-2">
          <span className="text-sm text-muted">Готовим на</span>
          <button type="button" aria-label="Меньше" onClick={() => setServings((value) => Math.max(1, value - 1))} className="flex size-10 items-center justify-center rounded-full bg-raised">
            <Minus className="size-4" aria-hidden="true" />
          </button>
          <span className="w-8 text-center font-semibold text-fg">{servings}</span>
          <button type="button" aria-label="Больше" onClick={() => setServings((value) => Math.min(24, value + 1))} className="flex size-10 items-center justify-center rounded-full bg-raised">
            <Plus className="size-4" aria-hidden="true" />
          </button>
        </div>
        <p className="mt-2 text-sm text-muted">
          Возьмём {buying}
          {home ? `, дома уже ${home}` : ""}. Одинаковое в списке сложится, купленное не трогаем.
        </p>
        <div className="mt-4 flex flex-col gap-2">
          <button
            type="button"
            disabled={busy || buying === 0}
            onClick={() => void go("")}
            className="flex h-12 items-center justify-center rounded-2xl bg-accent font-semibold text-ink disabled:opacity-60"
          >
            Новый список
          </button>
          {lists.map((list) => (
            <button
              key={list.id}
              type="button"
              disabled={busy}
              onClick={() => void go(list.id)}
              className="flex h-12 items-center rounded-2xl bg-raised px-3 text-left text-fg disabled:opacity-60"
            >
              <span className="truncate">{list.title}</span>
            </button>
          ))}
        </div>
        {note ? <p className="mt-3 text-sm text-accent">{note}</p> : null}
      </div>
    </div>
  );
}
