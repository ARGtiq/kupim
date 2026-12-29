import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Check, ChevronDown, Copy, Minus, Plus, Search, Share2, Trash2, X } from "lucide-react";
import {
  AISLES,
  PRODUCTS,
  QUICK_PICKS,
  UNITS,
  aisleLabel,
  normalizeQuery,
  productByName,
  searchProducts,
  type Product,
  type Unit,
} from "@/lib/catalog";
import {
  addItem,
  clearChecked,
  deleteList,
  getList,
  removeItem,
  renameList,
  setGrouping,
  toggleItem,
  updateItem,
  type ListItem,
  type ListView,
} from "@/lib/lists.functions";
import { forgetList, rememberList } from "@/lib/recent";

const UNIT_CYCLE: (Unit | null)[] = [null, ...UNITS];

function stepOf(unit: string | null): number {
  return unit === "кг" || unit === "л" ? 0.5 : 1;
}

function bumpQty(qty: string | null, dir: 1 | -1, unit: string | null): string | null {
  const step = stepOf(unit);
  const current = qty == null || qty === "" ? 0 : Number(qty);
  const base = Number.isFinite(current) ? current : 0;
  const next = dir > 0 && base === 0 ? 1 : Math.round((base + dir * step) * 10) / 10;
  if (next <= 0) return null;
  if (next > 999) return "999";
  return String(next);
}

function cycleUnit(unit: string | null): Unit | null {
  const index = UNIT_CYCLE.findIndex((value) => value === unit);
  const next = UNIT_CYCLE[(index + 1) % UNIT_CYCLE.length];
  return next ?? null;
}

function leftLabel(count: number): string {
  if (count === 0) return "Всё куплено";
  const mod10 = count % 10;
  const mod100 = count % 100;
  let word = "пунктов";
  if (mod10 === 1 && mod100 !== 11) word = "пункт";
  else if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) word = "пункта";
  return `Осталось ${count} ${word}`;
}

function qtyLabel(item: ListItem): string {
  if (item.qty && item.unit) return `${item.qty} ${item.unit}`;
  if (item.qty) return item.qty;
  if (item.unit) return item.unit;
  return "·";
}

type Group = { id: string; label: string; items: ListItem[] };

function groupActive(items: ListItem[], grouped: boolean): Group[] {
  const active = items.filter((item) => !item.checked).sort((a, b) => a.position - b.position);
  if (!grouped) return [{ id: "all", label: "", items: active }];
  const buckets = new Map<string, ListItem[]>();
  for (const item of active) {
    const key = AISLES.some((aisle) => aisle.id === item.aisle) ? item.aisle : "other";
    const bucket = buckets.get(key) ?? [];
    bucket.push(item);
    buckets.set(key, bucket);
  }
  return AISLES.filter((aisle) => buckets.has(aisle.id)).map((aisle) => ({
    id: aisle.id,
    label: aisle.label,
    items: buckets.get(aisle.id) ?? [],
  }));
}

export function ListScreen({ id, initial }: { id: string; initial: ListView | null }) {
  const navigate = useNavigate();
  const [data, setData] = useState<ListView | null>(initial);
  const [missing, setMissing] = useState(initial == null);
  const [title, setTitle] = useState(initial?.title ?? "");
  const [query, setQuery] = useState("");
  const [highlight, setHighlight] = useState(0);
  const [openBought, setOpenBought] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [catalogQuery, setCatalogQuery] = useState("");
  const [href, setHref] = useState("");
  const [copied, setCopied] = useState(false);
  const [note, setNote] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const titleFocus = useRef(false);
  const inflight = useRef(0);
  const writeSeq = useRef(0);

  useEffect(() => {
    setHref(window.location.href);
  }, [id]);

  useEffect(() => {
    if (!titleFocus.current && data) setTitle(data.title);
  }, [data]);

  useEffect(() => {
    if (!data) return;
    rememberList({ id: data.id, title: data.title });
  }, [data]);

  useEffect(() => {
    let cancel = false;
    const tick = async () => {
      if (inflight.current > 0 || document.hidden) return;
      try {
        const next = await getList({ data: { id } });
        if (cancel || inflight.current > 0) return;
        if (!next) {
          setMissing(true);
          return;
        }
        setData((prev) => {
          if (titleFocus.current && prev) return { ...next, title: prev.title };
          return next;
        });
      } catch {
        /* keep the last good copy */
      }
    };
    const timer = window.setInterval(() => void tick(), 2500);
    return () => {
      cancel = true;
      window.clearInterval(timer);
    };
  }, [id]);

  async function run(task: () => Promise<ListView | null>) {
    const seq = ++writeSeq.current;
    inflight.current += 1;
    setNote("");
    try {
      const next = await task();
      if (seq !== writeSeq.current) return;
      if (!next) setMissing(true);
      else setData(next);
    } catch {
      if (seq === writeSeq.current) setNote("Не сохранилось. Проверьте связь.");
      try {
        const fresh = await getList({ data: { id } });
        if (seq === writeSeq.current && fresh) setData(fresh);
      } catch {
        /* still offline */
      }
    } finally {
      inflight.current -= 1;
    }
  }

  const suggestions = useMemo(() => searchProducts(query), [query]);
  const trimmed = query.trim();
  const exact = trimmed ? productByName(trimmed) : undefined;
  const rows = useMemo(() => {
    if (!trimmed) return [] as Array<{ kind: "product"; product: Product } | { kind: "custom"; name: string }>;
    const productRows = suggestions.map((product) => ({ kind: "product" as const, product }));
    if (exact) return productRows;
    return [...productRows, { kind: "custom" as const, name: trimmed }];
  }, [trimmed, suggestions, exact]);

  const catalogNeedle = normalizeQuery(catalogQuery);
  const catalogGroups = useMemo(() => {
    const products = PRODUCTS.filter((product) => {
      if (!catalogNeedle) return true;
      const name = normalizeQuery(product.name);
      return name.includes(catalogNeedle) || product.aliases.some((alias) => normalizeQuery(alias).includes(catalogNeedle));
    });
    return AISLES.map((aisle) => ({
      id: aisle.id,
      label: aisle.label,
      products: products.filter((product) => product.aisle === aisle.id),
    })).filter((aisle) => aisle.products.length > 0);
  }, [catalogNeedle]);
  const inList = useMemo(() => {
    const names = data?.items.filter((item) => !item.checked).map((item) => normalizeQuery(item.name)) ?? [];
    return new Set(names);
  }, [data]);

  useEffect(() => {
    setHighlight(0);
  }, [query]);

  async function commitAdd(product: Product | null, name: string) {
    if (!data) return;
    const payload = product
      ? { listId: data.id, name: product.name, aisle: product.aisle, unit: product.unit }
      : { listId: data.id, name, aisle: "other" as const, unit: null };
    setQuery("");
    await run(() => addItem({ data: payload }));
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
      if (!row) return;
      if (row.kind === "product") void commitAdd(row.product, row.product.name);
      else void commitAdd(null, row.name);
    } else if (event.key === "Escape") {
      setQuery("");
    }
  }

  async function commitTitle() {
    titleFocus.current = false;
    if (!data) return;
    const next = title.trim().slice(0, 80) || "Покупки";
    setTitle(next);
    if (next === data.title) return;
    await run(() => renameList({ data: { id: data.id, title: next } }));
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(href);
      setCopied(true);
    } catch {
      setCopied(false);
      setNote("Скопируйте ссылку вручную.");
    }
  }

  async function nativeShare() {
    if (!navigator.share) {
      await copyLink();
      return;
    }
    try {
      await navigator.share({ title: title || "Купим", url: href });
    } catch {
      /* dismissed */
    }
  }

  if (missing || !data) {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-col justify-center px-4">
        <h1 className="font-display text-4xl text-fg">Список не найден</h1>
        <p className="mt-3 text-muted">Ссылка битая или список удалили.</p>
        <Link
          to="/"
          className="mt-8 flex h-14 items-center justify-center rounded-2xl bg-accent text-base font-semibold text-ink"
        >
          На главную
        </Link>
      </main>
    );
  }

  const active = data.items.filter((item) => !item.checked);
  const bought = data.items.filter((item) => item.checked).sort((a, b) => b.position - a.position);
  const groups = groupActive(data.items, data.groupByAisle);

  return (
    <main className="mx-auto min-h-dvh w-full max-w-lg pb-16">
      <header className="sticky top-0 z-20 border-b border-line bg-bg">
        <div className="flex items-center gap-2 px-4 py-3">
          <Link to="/" className="font-display text-2xl leading-none text-fg">
            Купим
          </Link>
          <div className="ml-auto flex items-center gap-2">
            <button
              type="button"
              aria-pressed={data.groupByAisle}
              onClick={() =>
                void run(() => setGrouping({ data: { id: data.id, groupByAisle: !data.groupByAisle } }))
              }
              className={`h-10 rounded-full px-3 text-sm font-semibold ${
                data.groupByAisle ? "bg-accent text-ink" : "bg-raised text-muted"
              }`}
            >
              Отделы
            </button>
            <button
              type="button"
              onClick={() => setCatalogOpen(true)}
              className="h-10 rounded-full bg-raised px-3 text-sm font-semibold text-fg"
            >
              Каталог
            </button>
            <button
              type="button"
              aria-label="Поделиться"
              onClick={() => {
                setCopied(false);
                setShareOpen(true);
              }}
              className="flex size-10 items-center justify-center rounded-full bg-raised text-fg"
            >
              <Share2 className="size-4" aria-hidden="true" />
            </button>
          </div>
        </div>
        <div className="px-4 pb-3">
          <input
            id="list-title"
            value={title}
            aria-label="Название списка"
            onFocus={() => {
              titleFocus.current = true;
            }}
            onChange={(event) => setTitle(event.target.value)}
            onBlur={() => void commitTitle()}
            onKeyDown={(event) => {
              if (event.key === "Enter") event.currentTarget.blur();
            }}
            className="w-full bg-transparent font-display text-3xl leading-none text-fg outline-none"
          />
          <p className="mt-2 text-sm text-muted" aria-live="polite">
            {leftLabel(active.length)}
          </p>
          <div className="relative mt-3">
            <Search className="pointer-events-none absolute top-3.5 left-3 size-5 text-muted" aria-hidden="true" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={onSearchKey}
              placeholder="Продукт или своё название"
              aria-label="Добавить продукт"
              autoComplete="off"
              className="h-12 w-full rounded-2xl border border-line bg-surface pr-12 pl-11 text-base text-fg outline-none placeholder:text-muted"
            />
            {trimmed ? (
              <button
                type="button"
                aria-label="Добавить"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  const row = rows[highlight] ?? rows[0];
                  if (!row) return;
                  if (row.kind === "product") void commitAdd(row.product, row.product.name);
                  else void commitAdd(null, row.name);
                }}
                className="absolute top-1 right-1 flex size-10 items-center justify-center rounded-xl bg-accent text-ink"
              >
                <Plus className="size-5" aria-hidden="true" />
              </button>
            ) : null}
            {rows.length > 0 ? (
              <ul className="absolute right-0 left-0 z-30 mt-2 max-h-72 overflow-auto rounded-2xl border border-line bg-surface py-1">
                {rows.map((row, index) => {
                  const label = row.kind === "product" ? row.product.name : `Добавить «${row.name}»`;
                  const hint = row.kind === "product" ? aisleLabel(row.product.aisle) : "своё";
                  return (
                    <li key={row.kind === "product" ? row.product.name : `custom-${row.name}`}>
                      <button
                        type="button"
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() =>
                          row.kind === "product"
                            ? void commitAdd(row.product, row.product.name)
                            : void commitAdd(null, row.name)
                        }
                        className={`flex min-h-12 w-full items-center gap-3 px-3 text-left ${
                          index === highlight ? "bg-raised" : ""
                        }`}
                      >
                        <span className="min-w-0 flex-1 truncate text-fg">{label}</span>
                        <span className="shrink-0 text-sm text-muted">{hint}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </div>
          {!trimmed && active.length === 0 ? (
            <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
              {QUICK_PICKS.map((name) => (
                <button
                  key={name}
                  type="button"
                  onClick={() => {
                    const product = productByName(name);
                    if (product) void commitAdd(product, product.name);
                  }}
                  className="h-10 shrink-0 rounded-full bg-raised px-3 text-sm text-fg"
                >
                  {name}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      </header>

      <div className="flex flex-col gap-3 px-4 pt-4">
        {active.length === 0 ? (
          <p className="rounded-2xl border border-line bg-surface px-4 py-6 text-muted">
            Список пуст. Найдите продукт или впишите свой.
          </p>
        ) : (
          groups.map((group) => (
            <section key={group.id} className="overflow-hidden rounded-2xl border border-line bg-surface">
              {group.label ? (
                <h2 className="px-4 pt-3 text-xs font-semibold tracking-wide text-muted uppercase">
                  {group.label}
                </h2>
              ) : null}
              <ul>
                {group.items.map((item) => (
                  <ItemRow
                    key={item.id}
                    item={item}
                    onToggle={() => {
                      setData((prev) =>
                        prev
                          ? {
                              ...prev,
                              items: prev.items.map((row) =>
                                row.id === item.id ? { ...row, checked: !row.checked } : row,
                              ),
                            }
                          : prev,
                      );
                      void run(() => toggleItem({ data: { listId: data.id, itemId: item.id } }));
                    }}
                    onQty={(qty) => {
                      setData((prev) =>
                        prev
                          ? {
                              ...prev,
                              items: prev.items.map((row) => (row.id === item.id ? { ...row, qty } : row)),
                            }
                          : prev,
                      );
                      void run(() =>
                        updateItem({ data: { listId: data.id, itemId: item.id, qty, unit: item.unit } }),
                      );
                    }}
                    onUnit={() => {
                      const unit = cycleUnit(item.unit);
                      setData((prev) =>
                        prev
                          ? {
                              ...prev,
                              items: prev.items.map((row) => (row.id === item.id ? { ...row, unit } : row)),
                            }
                          : prev,
                      );
                      void run(() =>
                        updateItem({ data: { listId: data.id, itemId: item.id, qty: item.qty, unit } }),
                      );
                    }}
                    onRemove={() => void run(() => removeItem({ data: { listId: data.id, itemId: item.id } }))}
                  />
                ))}
              </ul>
            </section>
          ))
        )}

        {bought.length > 0 ? (
          <section className="overflow-hidden rounded-2xl border border-line bg-surface">
            <button
              type="button"
              aria-expanded={openBought}
              onClick={() => setOpenBought((open) => !open)}
              className="flex min-h-14 w-full items-center gap-2 px-4 text-left"
            >
              <span className="text-base font-medium text-fg">Куплено · {bought.length}</span>
              <ChevronDown
                className={`ml-auto size-5 text-muted transition-transform ${openBought ? "rotate-180" : ""}`}
                aria-hidden="true"
              />
            </button>
            {openBought ? (
              <>
                <ul className="border-t border-line">
                  {bought.map((item) => (
                    <ItemRow
                      key={item.id}
                      item={item}
                      muted
                      onToggle={() => {
                        setData((prev) =>
                          prev
                            ? {
                                ...prev,
                                items: prev.items.map((row) =>
                                  row.id === item.id ? { ...row, checked: false } : row,
                                ),
                              }
                            : prev,
                        );
                        void run(() => toggleItem({ data: { listId: data.id, itemId: item.id } }));
                      }}
                      onQty={() => undefined}
                      onUnit={() => undefined}
                      onRemove={() => void run(() => removeItem({ data: { listId: data.id, itemId: item.id } }))}
                    />
                  ))}
                </ul>
                <div className="border-t border-line px-4 py-3">
                  <button
                    type="button"
                    onClick={() => void run(() => clearChecked({ data: { listId: data.id } }))}
                    className="text-sm text-muted"
                  >
                    Убрать купленное
                  </button>
                </div>
              </>
            ) : null}
          </section>
        ) : null}

        {note ? <p className="text-sm text-accent">{note}</p> : null}

        <div className="pt-4">
          {confirmDelete ? (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  void (async () => {
                    await deleteList({ data: { id: data.id } });
                    forgetList(data.id);
                    await navigate({ to: "/" });
                  })();
                }}
                className="h-12 flex-1 rounded-2xl bg-accent font-semibold text-ink"
              >
                Удалить
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="h-12 flex-1 rounded-2xl bg-raised text-fg"
              >
                Отмена
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="h-12 text-sm text-muted"
            >
              Удалить список
            </button>
          )}
        </div>
      </div>

      {shareOpen ? (
        <div
          className="fixed inset-0 z-40 flex items-end justify-center bg-bg/80 px-4 pb-6"
          onClick={() => setShareOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-line bg-surface p-4"
            onClick={(event) => event.stopPropagation()}
          >
            <p className="text-sm text-muted">Ссылка на список</p>
            <p className="mt-2 break-all text-sm text-fg">{href}</p>
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => void copyLink()}
                className="flex h-12 flex-1 items-center justify-center gap-2 rounded-2xl bg-accent font-semibold text-ink"
              >
                <Copy className="size-4" aria-hidden="true" />
                {copied ? "Скопировано" : "Копировать"}
              </button>
              <button
                type="button"
                onClick={() => void nativeShare()}
                className="h-12 rounded-2xl bg-raised px-4 text-fg"
              >
                Отправить
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {catalogOpen ? (
        <div className="fixed inset-0 z-40 flex justify-center bg-bg">
          <div className="flex h-dvh w-full max-w-lg flex-col">
            <div className="flex items-center gap-2 border-b border-line px-4 py-3">
              <h2 className="font-display text-2xl text-fg">Каталог</h2>
              <button
                type="button"
                aria-label="Закрыть каталог"
                onClick={() => setCatalogOpen(false)}
                className="ml-auto flex size-10 items-center justify-center rounded-full bg-raised text-fg"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>
            <div className="relative px-4 py-3">
              <Search className="pointer-events-none absolute top-6 left-7 size-5 text-muted" aria-hidden="true" />
              <input
                value={catalogQuery}
                onChange={(event) => setCatalogQuery(event.target.value)}
                placeholder="Найти в каталоге"
                aria-label="Найти в каталоге"
                autoComplete="off"
                className="h-12 w-full rounded-2xl border border-line bg-surface pr-4 pl-11 text-base text-fg outline-none placeholder:text-muted"
              />
            </div>
            <div className="min-h-0 flex-1 overflow-auto px-4 pb-8">
              {catalogGroups.length === 0 ? (
                <p className="px-1 py-6 text-muted">В каталоге такого нет. Добавьте своим названием в списке.</p>
              ) : (
                catalogGroups.map((aisle) => (
                  <section key={aisle.id} className="mb-3 overflow-hidden rounded-2xl border border-line bg-surface">
                    <h3 className="px-4 pt-3 text-xs font-semibold tracking-wide text-muted uppercase">{aisle.label}</h3>
                    <ul>
                      {aisle.products.map((product) => {
                        const added = inList.has(normalizeQuery(product.name));
                        return (
                          <li key={product.name} className="border-t border-line first:border-t-0">
                            <button
                              type="button"
                              onClick={() => void commitAdd(product, product.name)}
                              className="flex min-h-12 w-full items-center gap-3 px-4 text-left"
                            >
                              <span className="min-w-0 flex-1 truncate text-fg">{product.name}</span>
                              <span className="shrink-0 text-sm text-muted">{product.unit}</span>
                              {added ? <Check className="size-4 shrink-0 text-accent" aria-label="Уже в списке" /> : <Plus className="size-4 shrink-0 text-muted" aria-hidden="true" />}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                ))
              )}
            </div>
          </div>
        </div>
      ) : null}
    </main>
  );
}

function ItemRow({
  item,
  muted = false,
  onToggle,
  onQty,
  onUnit,
  onRemove,
}: {
  item: ListItem;
  muted?: boolean;
  onToggle: () => void;
  onQty: (qty: string | null) => void;
  onUnit: () => void;
  onRemove: () => void;
}) {
  return (
    <li className="border-t border-line first:border-t-0">
      <div className="flex items-center pr-1">
        <button
          type="button"
          aria-pressed={item.checked}
          aria-label={item.checked ? `Вернуть ${item.name}` : `Куплено: ${item.name}`}
          onClick={onToggle}
          className="flex size-12 shrink-0 items-center justify-center"
        >
          <span
            className={`flex size-6 items-center justify-center rounded-full border ${
              item.checked ? "border-accent bg-accent text-ink" : "border-line bg-transparent"
            }`}
          >
            {item.checked ? <Check className="size-3.5" strokeWidth={3} aria-hidden="true" /> : null}
          </span>
        </button>
        <p className={`min-w-0 flex-1 truncate text-base ${muted ? "text-muted line-through" : "text-fg"}`}>
          {item.name}
        </p>
        {muted ? (
          <span className="px-2 text-sm text-muted tabular-nums">{item.qty ? qtyLabel(item) : ""}</span>
        ) : (
          <div className="flex shrink-0 items-center">
            <button
              type="button"
              aria-label="Меньше"
              onClick={() => onQty(bumpQty(item.qty, -1, item.unit))}
              className="flex size-10 items-center justify-center text-muted"
            >
              <Minus className="size-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label="Единица измерения"
              onClick={onUnit}
              className="flex h-10 min-w-12 items-center justify-center px-1 text-sm text-fg tabular-nums"
            >
              {qtyLabel(item)}
            </button>
            <button
              type="button"
              aria-label="Больше"
              onClick={() => onQty(bumpQty(item.qty, 1, item.unit))}
              className="flex size-10 items-center justify-center text-fg"
            >
              <Plus className="size-4" aria-hidden="true" />
            </button>
          </div>
        )}
        <button
          type="button"
          aria-label={`Удалить ${item.name}`}
          onClick={onRemove}
          className="flex size-10 items-center justify-center text-muted"
        >
          <Trash2 className="size-4" aria-hidden="true" />
        </button>
      </div>
    </li>
  );
}
