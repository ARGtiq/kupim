import { createServerFn } from "@tanstack/react-start";
import { AISLES, type AisleId, normalizeQuery, productByName } from "@/lib/catalog";
import { getSql, type Sql } from "@/lib/db";
import { recipeTemplate } from "@/lib/recipes";

const ID_RE = /^[A-Za-z0-9_-]{8,32}$/;
const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{1,30}[a-z0-9])?$/;
const SLUG_WRITE_RE = /^[a-z0-9][a-z0-9-]{1,30}[a-z0-9]$/;
const RESERVED = new Set(["tasks", "task", "api", "kupim", "lists"]);
const UNIT_SET = new Set(["шт", "кг", "г", "л", "мл", "уп"]);
const AISLE_SET = new Set<string>(AISLES.map((aisle) => aisle.id));

export const TASK_CATEGORIES = [
  { id: "home", label: "Дом" },
  { id: "family", label: "Семья" },
  { id: "work", label: "Работа" },
  { id: "health", label: "Здоровье" },
  { id: "errand", label: "Дела" },
  { id: "car", label: "Авто" },
  { id: "money", label: "Деньги" },
  { id: "other", label: "Другое" },
] as const;

export type TaskCategoryId = (typeof TASK_CATEGORIES)[number]["id"];

const CATEGORY_SET = new Set<string>(TASK_CATEGORIES.map((category) => category.id));

export type ListItem = {
  id: string;
  name: string;
  aisle: string;
  qty: string | null;
  unit: string | null;
  checked: boolean;
  atHome: boolean;
  position: number;
};

export type ListStep = {
  id: string;
  text: string;
  position: number;
};

export type ListKind = "shop" | "tasks" | "recipe";

export type ListView = {
  id: string;
  title: string;
  kind: ListKind;
  slug: string | null;
  groupByAisle: boolean;
  servings: number;
  items: ListItem[];
  steps: ListStep[];
};

export type ListSummary = {
  id: string;
  title: string;
  kind: ListKind;
  slug: string | null;
};

type ItemRow = {
  id: string;
  name: string;
  aisle: string;
  qty: string | null;
  unit: string | null;
  checked: boolean;
  at_home: boolean;
  position: number | string;
};

function makeId(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

function asRecord(input: unknown): Record<string, unknown> {
  if (typeof input === "object" && input !== null) return input as Record<string, unknown>;
  throw new Error("Некорректный запрос");
}

function readId(value: unknown): string {
  if (typeof value !== "string" || !ID_RE.test(value)) throw new Error("Некорректная ссылка");
  return value;
}

function readName(value: unknown): string {
  if (typeof value !== "string") throw new Error("Пустое название");
  const name = value.replace(/\s+/g, " ").trim();
  if (!name || name.length > 80) throw new Error("Название до 80 символов");
  return name;
}

function isKey(value: string): boolean {
  return ID_RE.test(value) || SLUG_RE.test(value);
}

function readSlug(value: unknown): string | null {
  if (value == null || value === "") return null;
  if (typeof value !== "string") return null;
  const slug = value.trim().toLowerCase().replace(/\s+/g, "-");
  if (!SLUG_WRITE_RE.test(slug) || RESERVED.has(slug)) return null;
  return slug;
}

function readServings(value: unknown): number {
  const number = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  if (!Number.isInteger(number) || number < 1 || number > 24) throw new Error("Порции от 1 до 24");
  return number;
}

function readStep(value: unknown): string {
  if (typeof value !== "string") throw new Error("Пустой шаг");
  const text = value.replace(/\s+/g, " ").trim();
  if (!text || text.length > 240) throw new Error("Шаг до 240 символов");
  return text;
}

function scaleQty(qty: string | null, from: number, to: number): string | null {
  if (qty == null || qty === "" || from <= 0) return null;
  const base = Number(qty);
  if (!Number.isFinite(base) || base <= 0) return null;
  const scaled = Math.round(((base * to) / from) * 10) / 10;
  if (scaled <= 0) return null;
  return String(Math.min(scaled, 9999));
}

function sumQty(left: string | null, right: string | null): string | null {
  if (left == null || left === "") return right;
  if (right == null || right === "") return left;
  const sum = Math.round((Number(left) + Number(right)) * 10) / 10;
  if (!Number.isFinite(sum) || sum <= 0) return left;
  return String(Math.min(sum, 9999));
}
function readTitle(value: unknown, fallback = "Покупки"): string {
  if (typeof value !== "string") return fallback;
  const title = value.replace(/\s+/g, " ").trim().slice(0, 80);
  return title || fallback;
}

function readQty(value: unknown): string | null {
  if (value == null || value === "") return null;
  if (typeof value !== "string" || !/^\d{1,4}(\.\d)?$/.test(value)) {
    throw new Error("Некорректное количество");
  }
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) return null;
  return String(number);
}

function readUnit(value: unknown): string | null {
  if (value == null || value === "") return null;
  if (typeof value !== "string" || !UNIT_SET.has(value)) throw new Error("Некорректная единица");
  return value;
}

function readAisle(value: unknown): AisleId {
  if (typeof value === "string" && AISLE_SET.has(value)) return value as AisleId;
  return "other";
}

function readCategory(value: unknown): TaskCategoryId {
  if (typeof value === "string" && CATEGORY_SET.has(value)) return value as TaskCategoryId;
  return "errand";
}

async function loadList(sql: Sql, key: string): Promise<ListView | null> {
  const lists = await sql<{
    id: string;
    title: string;
    group_by_aisle: boolean;
    kind: string | null;
    slug: string | null;
    servings: number | string | null;
  }>`
    select id, title, group_by_aisle, kind, slug, servings
    from lists
    where id = ${key} or slug = ${key}
    order by (id = ${key}) desc
    limit 1
  `;
  const list = lists[0];
  if (!list) return null;
  const rows = await sql<ItemRow>`
    select id, name, aisle, qty, unit, checked, at_home, position
    from items
    where list_id = ${list.id}
    order by position asc, id asc
  `;
  const stepRows = await sql<{ id: string; body: string; position: number | string }>`
    select id, body, position
    from steps
    where list_id = ${list.id}
    order by position asc, id asc
  `;
  const kind: ListKind = list.kind === "tasks" ? "tasks" : list.kind === "recipe" ? "recipe" : "shop";
  const servings = Number(list.servings);
  return {
    id: list.id,
    title: list.title,
    kind,
    slug: list.slug,
    groupByAisle: list.group_by_aisle === true,
    servings: Number.isInteger(servings) && servings > 0 ? servings : 2,
    items: rows.map((row) => ({
      id: row.id,
      name: row.name,
      aisle:
        kind === "tasks"
          ? CATEGORY_SET.has(row.aisle)
            ? row.aisle
            : "other"
          : AISLE_SET.has(row.aisle)
            ? row.aisle
            : "other",
      qty: row.qty,
      unit: row.unit && UNIT_SET.has(row.unit) ? row.unit : null,
      checked: row.checked === true,
      atHome: row.at_home === true,
      position: Number(row.position),
    })),
    steps: stepRows.map((row) => ({
      id: row.id,
      text: row.body,
      position: Number(row.position),
    })),
  };
}

export const getList = createServerFn({ method: "GET" })
  .validator((input: unknown): { id: string } => {
    const record = typeof input === "object" && input !== null ? (input as Record<string, unknown>) : {};
    return { id: typeof record.id === "string" && isKey(record.id) ? record.id : "" };
  })
  .handler(async ({ data }): Promise<ListView | null> => {
    if (!isKey(data.id)) return null;
    const sql = await getSql();
    return loadList(sql, data.id);
  });

export const createList = createServerFn({ method: "POST" })
  .validator((input: unknown): { title: string; kind: ListKind } => {
    const record = typeof input === "object" && input !== null ? (input as Record<string, unknown>) : {};
    const kind: ListKind = record.kind === "tasks" ? "tasks" : record.kind === "recipe" ? "recipe" : "shop";
    const fallback = kind === "tasks" ? "Задачи" : kind === "recipe" ? "Рецепт" : "Покупки";
    return { title: readTitle(record.title, fallback), kind };
  })
  .handler(async ({ data }) => {
    const sql = await getSql();
    const id = makeId();
    await sql`insert into lists (id, title, kind) values (${id}, ${data.title}, ${data.kind})`;
    return { id, title: data.title, kind: data.kind };
  });

export const listSummaries = createServerFn({ method: "GET" })
  .handler(async (): Promise<ListSummary[]> => []);

export const setSlug = createServerFn({ method: "POST" })
  .validator((input: unknown): { id: string; slug: string } => {
    const record = asRecord(input);
    return { id: readId(record.id), slug: typeof record.slug === "string" ? record.slug : "" };
  })
  .handler(async ({ data }): Promise<{ ok: true; list: ListView } | { ok: false; error: string }> => {
    const slug = readSlug(data.slug);
    if (data.slug.trim() && !slug) {
      return { ok: false, error: "Латиница, цифры и дефис, от 3 символов." };
    }
    const sql = await getSql();
    if (slug) {
      const taken = await sql<{ id: string }>`
        select id from lists where (slug = ${slug} or id = ${slug}) and id <> ${data.id} limit 1
      `;
      if (taken[0]) return { ok: false, error: "Такая ссылка уже занята." };
    }
    await sql`update lists set slug = ${slug}, updated_at = now() where id = ${data.id}`;
    const list = await loadList(sql, data.id);
    if (!list) return { ok: false, error: "Список не найден." };
    return { ok: true, list };
  });

export const addTask = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const record = asRecord(input);
    return { listId: readId(record.listId), name: readName(record.name), category: readCategory(record.category) };
  })
  .handler(async ({ data }): Promise<ListView | null> => {
    const sql = await getSql();
    const existing = await sql<{ id: string }>`
      select id from lists where id = ${data.listId} and kind = 'tasks'
    `;
    if (!existing[0]) return null;
    const positions = await sql<{ next: number | string }>`
      select coalesce(max(position), 0) + 1 as next from items where list_id = ${data.listId}
    `;
    const position = Number(positions[0]?.next ?? 1);
    await sql`
      insert into items (id, list_id, name, aisle, position)
      values (${makeId()}, ${data.listId}, ${data.name}, ${data.category}, ${position})
    `;
    await sql`update lists set updated_at = now() where id = ${data.listId}`;
    return loadList(sql, data.listId);
  });

export const setTaskCategory = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const record = asRecord(input);
    return {
      listId: readId(record.listId),
      itemId: readId(record.itemId),
      category: readCategory(record.category),
    };
  })
  .handler(async ({ data }): Promise<ListView | null> => {
    const sql = await getSql();
    const existing = await sql<{ id: string }>`
      select id from lists where id = ${data.listId} and kind = 'tasks'
    `;
    if (!existing[0]) return null;
    await sql`
      update items set aisle = ${data.category}
      where id = ${data.itemId} and list_id = ${data.listId}
    `;
    await sql`update lists set updated_at = now() where id = ${data.listId}`;
    return loadList(sql, data.listId);
  });

export const renameList = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const record = asRecord(input);
    return { id: readId(record.id), title: readTitle(record.title) };
  })
  .handler(async ({ data }): Promise<ListView | null> => {
    const sql = await getSql();
    await sql`update lists set title = ${data.title}, updated_at = now() where id = ${data.id}`;
    return loadList(sql, data.id);
  });

export const setGrouping = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const record = asRecord(input);
    return { id: readId(record.id), groupByAisle: record.groupByAisle === true };
  })
  .handler(async ({ data }): Promise<ListView | null> => {
    const sql = await getSql();
    await sql`
      update lists set group_by_aisle = ${data.groupByAisle}, updated_at = now() where id = ${data.id}
    `;
    return loadList(sql, data.id);
  });

export const addItem = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const record = asRecord(input);
    return {
      listId: readId(record.listId),
      name: readName(record.name),
      aisle: readAisle(record.aisle),
      unit: readUnit(record.unit),
    };
  })
  .handler(async ({ data }): Promise<ListView | null> => {
    const sql = await getSql();
    const existing = await sql<{ id: string }>`select id from lists where id = ${data.listId}`;
    if (!existing[0]) return null;
    const open = await sql<{ id: string; qty: string | null }>`
      select id, qty from items
      where list_id = ${data.listId}
        and checked = false
        and replace(lower(name), 'ё', 'е') = ${normalizeQuery(data.name)}
      limit 1
    `;
    const same = open[0];
    if (same) {
      const base = same.qty == null || same.qty === "" ? 1 : Number(same.qty);
      const next = (Number.isFinite(base) ? base : 1) + 1;
      await sql`update items set qty = ${String(next)} where id = ${same.id}`;
    } else {
      const positions = await sql<{ next: number | string }>`
        select coalesce(max(position), 0) + 1 as next from items where list_id = ${data.listId}
      `;
      const position = Number(positions[0]?.next ?? 1);
      await sql`
        insert into items (id, list_id, name, aisle, qty, unit, position)
        values (${makeId()}, ${data.listId}, ${data.name}, ${data.aisle}, ${null}, ${data.unit}, ${position})
      `;
    }
    await sql`update lists set updated_at = now() where id = ${data.listId}`;
    return loadList(sql, data.listId);
  });

export const updateItem = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const record = asRecord(input);
    return {
      listId: readId(record.listId),
      itemId: readId(record.itemId),
      qty: readQty(record.qty),
      unit: readUnit(record.unit),
    };
  })
  .handler(async ({ data }): Promise<ListView | null> => {
    const sql = await getSql();
    await sql`
      update items set qty = ${data.qty}, unit = ${data.unit}
      where id = ${data.itemId} and list_id = ${data.listId}
    `;
    await sql`update lists set updated_at = now() where id = ${data.listId}`;
    return loadList(sql, data.listId);
  });

export const toggleItem = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const record = asRecord(input);
    return { listId: readId(record.listId), itemId: readId(record.itemId) };
  })
  .handler(async ({ data }): Promise<ListView | null> => {
    const sql = await getSql();
    await sql`
      update items set checked = not checked
      where id = ${data.itemId} and list_id = ${data.listId}
    `;
    await sql`update lists set updated_at = now() where id = ${data.listId}`;
    return loadList(sql, data.listId);
  });

export const removeItem = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const record = asRecord(input);
    return { listId: readId(record.listId), itemId: readId(record.itemId) };
  })
  .handler(async ({ data }): Promise<ListView | null> => {
    const sql = await getSql();
    await sql`delete from items where id = ${data.itemId} and list_id = ${data.listId}`;
    await sql`update lists set updated_at = now() where id = ${data.listId}`;
    return loadList(sql, data.listId);
  });

export const clearChecked = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const record = asRecord(input);
    return { listId: readId(record.listId) };
  })
  .handler(async ({ data }): Promise<ListView | null> => {
    const sql = await getSql();
    await sql`delete from items where list_id = ${data.listId} and checked = true`;
    await sql`update lists set updated_at = now() where id = ${data.listId}`;
    return loadList(sql, data.listId);
  });

export const deleteList = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const record = asRecord(input);
    return { id: readId(record.id) };
  })
  .handler(async ({ data }) => {
    const sql = await getSql();
    await sql`delete from lists where id = ${data.id}`;
    return { ok: true as const };
  });

async function requireRecipe(sql: Sql, id: string): Promise<boolean> {
  const rows = await sql<{ id: string }>`select id from lists where id = ${id} and kind = 'recipe'`;
  return Boolean(rows[0]);
}

export const setServings = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const record = asRecord(input);
    return { id: readId(record.id), servings: readServings(record.servings) };
  })
  .handler(async ({ data }): Promise<ListView | null> => {
    const sql = await getSql();
    const current = await loadList(sql, data.id);
    if (!current || current.kind !== "recipe") return null;
    if (current.servings !== data.servings) {
      for (const item of current.items) {
        const qty = scaleQty(item.qty, current.servings, data.servings);
        await sql`update items set qty = ${qty} where id = ${item.id} and list_id = ${data.id}`;
      }
      await sql`update lists set servings = ${data.servings}, updated_at = now() where id = ${data.id}`;
    }
    return loadList(sql, data.id);
  });

export const addIngredient = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const record = asRecord(input);
    return {
      listId: readId(record.listId),
      name: readName(record.name),
      aisle: readAisle(record.aisle),
      qty: readQty(record.qty),
      unit: readUnit(record.unit),
    };
  })
  .handler(async ({ data }): Promise<ListView | null> => {
    const sql = await getSql();
    if (!(await requireRecipe(sql, data.listId))) return null;
    const count = await sql<{ n: number | string }>`select count(*) as n from items where list_id = ${data.listId}`;
    if (Number(count[0]?.n ?? 0) >= 40) return loadList(sql, data.listId);
    const positions = await sql<{ next: number | string }>`
      select coalesce(max(position), 0) + 1 as next from items where list_id = ${data.listId}
    `;
    await sql`
      insert into items (id, list_id, name, aisle, qty, unit, at_home, position)
      values (${makeId()}, ${data.listId}, ${data.name}, ${data.aisle}, ${data.qty}, ${data.unit}, ${false}, ${Number(positions[0]?.next ?? 1)})
    `;
    await sql`update lists set updated_at = now() where id = ${data.listId}`;
    return loadList(sql, data.listId);
  });

export const setIngredient = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const record = asRecord(input);
    return {
      listId: readId(record.listId),
      itemId: readId(record.itemId),
      qty: readQty(record.qty),
      unit: readUnit(record.unit),
      atHome: record.atHome === true,
    };
  })
  .handler(async ({ data }): Promise<ListView | null> => {
    const sql = await getSql();
    if (!(await requireRecipe(sql, data.listId))) return null;
    await sql`
      update items set qty = ${data.qty}, unit = ${data.unit}, at_home = ${data.atHome}
      where id = ${data.itemId} and list_id = ${data.listId}
    `;
    await sql`update lists set updated_at = now() where id = ${data.listId}`;
    return loadList(sql, data.listId);
  });

export const addStep = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const record = asRecord(input);
    return { listId: readId(record.listId), text: readStep(record.text) };
  })
  .handler(async ({ data }): Promise<ListView | null> => {
    const sql = await getSql();
    if (!(await requireRecipe(sql, data.listId))) return null;
    const count = await sql<{ n: number | string }>`select count(*) as n from steps where list_id = ${data.listId}`;
    if (Number(count[0]?.n ?? 0) >= 20) return loadList(sql, data.listId);
    const positions = await sql<{ next: number | string }>`
      select coalesce(max(position), 0) + 1 as next from steps where list_id = ${data.listId}
    `;
    await sql`
      insert into steps (id, list_id, body, position)
      values (${makeId()}, ${data.listId}, ${data.text}, ${Number(positions[0]?.next ?? 1)})
    `;
    await sql`update lists set updated_at = now() where id = ${data.listId}`;
    return loadList(sql, data.listId);
  });

export const setStep = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const record = asRecord(input);
    return { listId: readId(record.listId), stepId: readId(record.stepId), text: readStep(record.text) };
  })
  .handler(async ({ data }): Promise<ListView | null> => {
    const sql = await getSql();
    if (!(await requireRecipe(sql, data.listId))) return null;
    await sql`update steps set body = ${data.text} where id = ${data.stepId} and list_id = ${data.listId}`;
    await sql`update lists set updated_at = now() where id = ${data.listId}`;
    return loadList(sql, data.listId);
  });

export const removeStep = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const record = asRecord(input);
    return { listId: readId(record.listId), stepId: readId(record.stepId) };
  })
  .handler(async ({ data }): Promise<ListView | null> => {
    const sql = await getSql();
    await sql`delete from steps where id = ${data.stepId} and list_id = ${data.listId}`;
    await sql`update lists set updated_at = now() where id = ${data.listId}`;
    return loadList(sql, data.listId);
  });

export const createFromTemplate = createServerFn({ method: "POST" })
  .validator((input: unknown): { templateId: string } => {
    const record = asRecord(input);
    return { templateId: typeof record.templateId === "string" ? record.templateId : "" };
  })
  .handler(async ({ data }): Promise<ListView | null> => {
    const template = recipeTemplate(data.templateId);
    if (!template) return null;
    const sql = await getSql();
    const id = makeId();
    await sql`
      insert into lists (id, title, kind, servings)
      values (${id}, ${template.title}, ${"recipe"}, ${template.servings})
    `;
    let position = 1;
    for (const item of template.ingredients) {
      const product = productByName(item.name);
      const unit = item.unit && UNIT_SET.has(item.unit) ? item.unit : null;
      await sql`
        insert into items (id, list_id, name, aisle, qty, unit, at_home, position)
        values (
          ${makeId()},
          ${id},
          ${item.name},
          ${product?.aisle ?? "other"},
          ${item.qty},
          ${unit},
          ${item.atHome},
          ${position}
        )
      `;
      position += 1;
    }
    let step = 1;
    for (const text of template.steps) {
      await sql`
        insert into steps (id, list_id, body, position)
        values (${makeId()}, ${id}, ${text}, ${step})
      `;
      step += 1;
    }
    return loadList(sql, id);
  });

export const cookRecipe = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const record = asRecord(input);
    const listId = typeof record.listId === "string" && record.listId ? readId(record.listId) : "";
    return { recipeId: readId(record.recipeId), listId, servings: readServings(record.servings) };
  })
  .handler(
    async ({
      data,
    }): Promise<
      | { ok: true; listId: string; title: string; added: number; merged: number; skipped: number }
      | { ok: false; error: string }
    > => {
      const sql = await getSql();
      const recipe = await loadList(sql, data.recipeId);
      if (!recipe || recipe.kind !== "recipe") return { ok: false, error: "Рецепт не найден." };
      const buying = recipe.items.filter((item) => !item.atHome);
      if (buying.length === 0) return { ok: false, error: "Нечего добавить — всё уже дома." };
      let listId = data.listId;
      let title = recipe.title;
      if (!listId) {
        listId = makeId();
        title = recipe.title;
        await sql`insert into lists (id, title, kind) values (${listId}, ${title}, ${"shop"})`;
      } else {
        const target = await sql<{ id: string; title: string; kind: string | null }>`
          select id, title, kind from lists where id = ${listId}
        `;
        if (!target[0] || target[0].kind === "tasks" || target[0].kind === "recipe") {
          return { ok: false, error: "Нужен список покупок." };
        }
        title = target[0].title;
      }
      const open = await sql<{ id: string; name: string; qty: string | null; unit: string | null }>`
        select id, name, qty, unit from items where list_id = ${listId} and checked = false
      `;
      const positions = await sql<{ next: number | string }>`
        select coalesce(max(position), 0) + 1 as next from items where list_id = ${listId}
      `;
      let position = Number(positions[0]?.next ?? 1);
      let added = 0;
      let merged = 0;
      for (const item of buying) {
        const qty = scaleQty(item.qty, recipe.servings, data.servings);
        const unit = item.unit;
        const key = normalizeQuery(item.name);
        const match = open.find(
          (row) => normalizeQuery(row.name) === key && (row.unit ?? null) === (unit ?? null),
        );
        if (match) {
          const nextQty = sumQty(match.qty, qty);
          await sql`update items set qty = ${nextQty} where id = ${match.id}`;
          match.qty = nextQty;
          merged += 1;
        } else {
          const id = makeId();
          await sql`
            insert into items (id, list_id, name, aisle, qty, unit, position)
            values (${id}, ${listId}, ${item.name}, ${item.aisle}, ${qty}, ${unit}, ${position})
          `;
          open.push({ id, name: item.name, qty, unit });
          position += 1;
          added += 1;
        }
      }
      await sql`update lists set updated_at = now() where id = ${listId}`;
      return { ok: true, listId, title, added, merged, skipped: recipe.items.length - buying.length };
    },
  );

