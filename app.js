import { AISLES, PRODUCTS, QUICK_PICKS, UNITS, normalizeQuery, productByName, searchProducts } from "./catalog.js";

const RECENT = "kupim.pages.recent";
const app = document.getElementById("app");

let mode = "home";
let list = null;
let query = "";
let highlight = 0;
let catalogOpen = false;
let catalogQuery = "";
let shareOpen = false;
let copied = false;
let openBought = false;
let confirmDelete = false;
let installEvent = null;

window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  installEvent = event;
  const button = document.getElementById("install");
  if (button) button.hidden = false;
});

function esc(value) {
  return String(value).replace(/[&<>"']/g, (char) => {
    if (char === "&") return "&" + "amp;";
    if (char === "<") return "&" + "lt;";
    if (char === ">") return "&" + "gt;";
    if (char === '"') return "&" + "quot;";
    return "&" + "#39;";
  });
}

function uid() {
  const bytes = new Uint8Array(9);
  crypto.getRandomValues(bytes);
  const alphabet = "abcdefghijklmnopqrstuvwxyz0123456789";
  return [...bytes].map((byte) => alphabet[byte % alphabet.length]).join("");
}

function encode(data) {
  const bytes = new TextEncoder().encode(JSON.stringify(data));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

function decode(token) {
  const pad = token.length % 4 === 0 ? "" : "=".repeat(4 - (token.length % 4));
  const binary = atob(token.replaceAll("-", "+").replaceAll("_", "/") + pad);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(bytes));
}

function readRecent() {
  try {
    const raw = JSON.parse(localStorage.getItem(RECENT) || "[]");
    return Array.isArray(raw) ? raw.filter((row) => row && row.token && row.title) : [];
  } catch {
    return [];
  }
}

function remember(entry) {
  const rest = readRecent().filter((row) => row.id !== entry.id);
  localStorage.setItem(RECENT, JSON.stringify([entry, ...rest].slice(0, 8)));
}

function forget(id) {
  localStorage.setItem(RECENT, JSON.stringify(readRecent().filter((row) => row.id !== id)));
}

function shareUrl() {
  return `${location.origin}${location.pathname}#/l/${encode(list)}`;
}

function persist() {
  const token = encode(list);
  history.replaceState(null, "", `#/l/${token}`);
  remember({ id: list.id, title: list.title, token });
  mode = "list";
  draw();
}

function go(hash) {
  location.hash = hash;
}

function leftLabel(count) {
  if (count === 0) return "Всё куплено";
  const mod10 = count % 10;
  const mod100 = count % 100;
  let word = "пунктов";
  if (mod10 === 1 && mod100 !== 11) word = "пункт";
  else if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) word = "пункта";
  return `Осталось ${count} ${word}`;
}

function bumpQty(qty, dir, unit) {
  const step = unit === "кг" || unit === "л" ? 0.5 : 1;
  const base = qty == null || qty === "" ? 0 : Number(qty);
  const next = dir > 0 && !base ? 1 : Math.round((base + dir * step) * 10) / 10;
  if (next <= 0) return null;
  if (next > 999) return "999";
  return String(next);
}

function cycleUnit(unit) {
  const order = [null, ...UNITS];
  return order[(order.indexOf(unit) + 1) % order.length];
}

function qtyLabel(item) {
  if (item.qty && item.unit) return `${item.qty} ${item.unit}`;
  if (item.qty) return item.qty;
  if (item.unit) return item.unit;
  return "·";
}

function addProduct(product, name) {
  const needle = normalizeQuery(name);
  const same = list.items.find((item) => !item.checked && normalizeQuery(item.name) === needle);
  if (same) {
    const base = same.qty == null || same.qty === "" ? 1 : Number(same.qty);
    same.qty = String((Number.isFinite(base) ? base : 1) + 1);
  } else {
    const position = list.items.reduce((max, item) => Math.max(max, item.position), 0) + 1;
    list.items.push({
      id: uid(),
      name: product ? product.name : name.trim(),
      aisle: product ? product.aisle : "other",
      qty: null,
      unit: product ? product.unit : null,
      checked: false,
      position,
    });
  }
  query = "";
  persist();
}

function route() {
  const hash = location.hash || "#/";
  catalogOpen = false;
  shareOpen = false;
  confirmDelete = false;
  if (hash.startsWith("#/l/")) {
    try {
      list = decode(decodeURIComponent(hash.slice(4)));
      mode = "list";
      remember({ id: list.id, title: list.title, token: hash.slice(4) });
    } catch {
      mode = "missing";
      list = null;
    }
  } else {
    mode = "home";
    list = null;
  }
  draw();
}

function draw() {
  const focusId = document.activeElement?.id;
  const caret = document.activeElement?.selectionStart;
  app.innerHTML = mode === "list" && list ? listView() : mode === "missing" ? missingView() : homeView();
  bind();
  if (focusId) {
    const field = document.getElementById(focusId);
    if (field) {
      field.focus();
      if (typeof caret === "number" && field.setSelectionRange) field.setSelectionRange(caret, caret);
    }
  }
}

function homeView() {
  const recent = readRecent();
  return `<main class="wrap screen">
    <div class="mark" aria-hidden="true">✓</div>
    <h1>Купим</h1>
    <p class="lead">Список лежит в самой ссылке. Откройте её на другом телефоне и отметьте покупки. После изменений отправьте ссылку ещё раз.</p>
    <button class="btn" id="create" type="button">Новый список</button>
    <button class="btn ghost" id="install" type="button" hidden>На экран</button>
    <p class="hint">Если кнопки нет: меню браузера → «Добавить на главный экран» или «Установить приложение».</p>
    <h2 class="hint" style="margin-top:2rem">Недавние</h2>
    ${recent.length ? `<div class="stack">${recent.map((row) => `<a class="rowlink" href="#/l/${esc(row.token)}">${esc(row.title)}</a>`).join("")}</div>` : `<p class="hint">Здесь появятся списки, которые вы открывали на этом телефоне.</p>`}
  </main>`;
}

function missingView() {
  return `<main class="wrap screen"><h1>Ссылка битая</h1><p class="lead">Не получилось прочитать список.</p><a class="btn" href="#/">На главную</a></main>`;
}

function suggestions() {
  const trimmed = query.trim();
  if (!trimmed) return [];
  const exact = productByName(trimmed);
  const rows = searchProducts(trimmed).map((product) => ({ kind: "product", product }));
  if (!exact) rows.push({ kind: "custom", name: trimmed });
  return rows;
}

function groups() {
  const active = list.items.filter((item) => !item.checked).sort((a, b) => a.position - b.position);
  if (!list.groupByAisle) return [{ id: "all", label: "", items: active }];
  return AISLES.map((aisle) => ({
    id: aisle.id,
    label: aisle.label,
    items: active.filter((item) => item.aisle === aisle.id),
  })).filter((group) => group.items.length);
}

function itemRow(item, muted) {
  const controls = muted
    ? `<span class="hint">${item.qty ? esc(qtyLabel(item)) : ""}</span>`
    : `<button class="step" data-qty="-1" data-id="${item.id}" type="button" aria-label="Меньше">−</button>
       <button class="qty" data-unit="${item.id}" type="button">${esc(qtyLabel(item))}</button>
       <button class="step" data-qty="1" data-id="${item.id}" type="button" aria-label="Больше">+</button>`;
  return `<li><div class="item">
    <button class="check" data-check="${item.id}" type="button" aria-label="${muted ? "Вернуть" : "Куплено"} ${esc(item.name)}"><span class="box ${item.checked ? "on" : ""}">${item.checked ? "✓" : ""}</span></button>
    <span class="name ${muted ? "done" : ""}">${esc(item.name)}</span>
    ${controls}
    <button class="step" data-remove="${item.id}" type="button" aria-label="Удалить">✕</button>
  </div></li>`;
}

function listView() {
  const rows = suggestions();
  const active = list.items.filter((item) => !item.checked);
  const bought = list.items.filter((item) => item.checked).sort((a, b) => b.position - a.position);
  const blocks = groups();
  const menu = rows.map((row, index) => {
    const label = row.kind === "product" ? row.product.name : `Добавить «${row.name}»`;
    const hint = row.kind === "product" ? AISLES.find((aisle) => aisle.id === row.product.aisle)?.label : "своё";
    return `<button class="${index === highlight ? "on" : ""}" data-add="${index}" type="button"><span class="name">${esc(label)}</span><span class="hint">${esc(hint || "")}</span></button>`;
  }).join("");
  return `<main>
    <header class="top"><div class="wrap">
      <div class="bar">
        <a class="logo" href="#/">Купим</a>
        <div class="grow">
          <button class="pill ${list.groupByAisle ? "on" : ""}" id="aisles" type="button">Отделы</button>
          <button class="pill" id="catalog" type="button">Каталог</button>
          <button class="iconbtn" id="share" type="button" aria-label="Поделиться">↗</button>
        </div>
      </div>
      <div class="pad">
        <input class="title" id="list-title" value="${esc(list.title)}" aria-label="Название списка" />
        <p class="hint">${esc(leftLabel(active.length))}</p>
        <div class="search">
          <input id="search" placeholder="Продукт или своё название" aria-label="Добавить продукт" autocomplete="off" value="${esc(query)}" />
          ${query.trim() ? `<button class="plus" id="add-current" type="button" aria-label="Добавить">+</button>` : ""}
          ${menu ? `<div class="menu">${menu}</div>` : ""}
        </div>
        ${!query.trim() && active.length === 0 ? `<div class="chips">${QUICK_PICKS.map((name) => `<button data-quick="${esc(name)}" type="button">${esc(name)}</button>`).join("")}</div>` : ""}
      </div>
    </div></header>
    <div class="wrap list">
      ${active.length === 0 ? `<p class="card empty">Список пуст. Найдите продукт или откройте каталог.</p>` : blocks.map((group) => `<section class="card section">${group.label ? `<h2>${esc(group.label)}</h2>` : ""}<ul>${group.items.map((item) => itemRow(item, false)).join("")}</ul></section>`).join("")}
      ${bought.length ? `<section class="card"><button class="item" id="bought" type="button"><span class="name">Куплено · ${bought.length}</span><span class="hint">${openBought ? "▴" : "▾"}</span></button>${openBought ? `<ul>${bought.map((item) => itemRow(item, true)).join("")}</ul><div class="pad"><button class="hint" id="clear" type="button" style="background:none;border:0">Убрать купленное</button></div>` : ""}</section>` : ""}
      <div class="pad">${confirmDelete ? `<div class="row"><button class="btn" id="delete-yes" type="button">Удалить</button><button class="btn ghost" id="delete-no" type="button">Отмена</button></div>` : `<button class="hint" id="delete" type="button" style="background:none;border:0;height:3rem">Удалить список</button>`}</div>
    </div>
    ${catalogOpen ? catalogView() : ""}
    ${shareOpen ? shareView() : ""}
  </main>`;
}

function catalogView() {
  const needle = normalizeQuery(catalogQuery);
  const products = PRODUCTS.filter((product) => {
    if (!needle) return true;
    return normalizeQuery(product.name).includes(needle) || product.aliases.some((alias) => normalizeQuery(alias).includes(needle));
  });
  const present = new Set(list.items.filter((item) => !item.checked).map((item) => normalizeQuery(item.name)));
  const sections = AISLES.map((aisle) => ({ ...aisle, products: products.filter((product) => product.aisle === aisle.id) })).filter((aisle) => aisle.products.length);
  return `<div class="sheet"><div class="panel">
    <div class="bar"><h2 class="logo">Каталог</h2><button class="iconbtn" id="catalog-close" type="button" aria-label="Закрыть" style="margin-left:auto">✕</button></div>
    <div class="pad"><input class="field" id="catalog-search" placeholder="Найти в каталоге" aria-label="Найти в каталоге" value="${esc(catalogQuery)}" style="padding-left:1rem" /></div>
    <div class="scroll">
      ${sections.length ? sections.map((aisle) => `<section class="card sheet" style="margin-bottom:0.75rem"><h3>${esc(aisle.label)}</h3><ul>${aisle.products.map((product) => `<li><button class="product" data-product="${esc(product.name)}" type="button"><span class="name">${esc(product.name)}</span><span class="hint">${esc(product.unit)}</span>${present.has(normalizeQuery(product.name)) ? `<span style="color:var(--accent)">✓</span>` : `<span class="hint">+</span>`}</button></li>`).join("")}</ul></section>`).join("") : `<p class="hint">В каталоге такого нет.</p>`}
    </div>
  </div></div>`;
}

function shareView() {
  const url = shareUrl();
  return `<div class="overlay" id="share-backdrop"><div class="dialog">
    <p class="hint">Ссылка уже содержит список. После новых правок отправьте её снова.</p>
    <p class="link">${esc(url)}</p>
    <div class="row">
      <button class="btn" id="copy" type="button">${copied ? "Скопировано" : "Копировать"}</button>
      <button class="btn ghost" id="share-close" type="button">Закрыть</button>
    </div>
  </div></div>`;
}

function bind() {
  document.getElementById("create")?.addEventListener("click", () => {
    list = { id: uid(), title: "Покупки", groupByAisle: true, items: [] };
    query = "";
    persist();
  });
  document.getElementById("install")?.addEventListener("click", async () => {
    if (!installEvent) return;
    installEvent.prompt();
    await installEvent.userChoice;
    installEvent = null;
    draw();
  });
  if (installEvent) {
    const button = document.getElementById("install");
    if (button) button.hidden = false;
  }
  document.getElementById("aisles")?.addEventListener("click", () => {
    list.groupByAisle = !list.groupByAisle;
    persist();
  });
  document.getElementById("catalog")?.addEventListener("click", () => {
    catalogOpen = true;
    draw();
  });
  document.getElementById("catalog-close")?.addEventListener("click", () => {
    catalogOpen = false;
    draw();
  });
  document.getElementById("share")?.addEventListener("click", () => {
    shareOpen = true;
    copied = false;
    draw();
  });
  document.getElementById("share-close")?.addEventListener("click", () => {
    shareOpen = false;
    draw();
  });
  document.getElementById("share-backdrop")?.addEventListener("click", (event) => {
    if (event.target.id === "share-backdrop") {
      shareOpen = false;
      draw();
    }
  });
  document.getElementById("copy")?.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(shareUrl());
      copied = true;
      draw();
    } catch {
      copied = false;
    }
  });
  const title = document.getElementById("list-title");
  title?.addEventListener("change", () => {
    list.title = title.value.trim().slice(0, 80) || "Покупки";
    persist();
  });
  const search = document.getElementById("search");
  search?.addEventListener("input", () => {
    query = search.value;
    highlight = 0;
    draw();
  });
  search?.addEventListener("keydown", (event) => {
    const rows = suggestions();
    if (event.key === "ArrowDown") {
      highlight = (highlight + 1) % Math.max(rows.length, 1);
      draw();
    } else if (event.key === "ArrowUp") {
      highlight = (highlight - 1 + rows.length) % Math.max(rows.length, 1);
      draw();
    } else if (event.key === "Enter") {
      event.preventDefault();
      const row = rows[highlight] || rows[0];
      if (!row) return;
      addProduct(row.kind === "product" ? row.product : null, row.kind === "product" ? row.product.name : row.name);
    }
  });
  document.getElementById("add-current")?.addEventListener("click", () => {
    const rows = suggestions();
    const row = rows[highlight] || rows[0];
    if (!row) return;
    addProduct(row.kind === "product" ? row.product : null, row.kind === "product" ? row.product.name : row.name);
  });
  document.querySelectorAll("[data-add]").forEach((button) => {
    button.addEventListener("click", () => {
      const row = suggestions()[Number(button.dataset.add)];
      if (!row) return;
      addProduct(row.kind === "product" ? row.product : null, row.kind === "product" ? row.product.name : row.name);
    });
  });
  document.querySelectorAll("[data-quick]").forEach((button) => {
    button.addEventListener("click", () => {
      const product = productByName(button.dataset.quick);
      if (product) addProduct(product, product.name);
    });
  });
  document.querySelectorAll("[data-product]").forEach((button) => {
    button.addEventListener("click", () => {
      const product = productByName(button.dataset.product);
      if (product) addProduct(product, product.name);
    });
  });
  document.querySelectorAll("[data-check]").forEach((button) => {
    button.addEventListener("click", () => {
      const item = list.items.find((row) => row.id === button.dataset.check);
      if (!item) return;
      item.checked = !item.checked;
      persist();
    });
  });
  document.querySelectorAll("[data-qty]").forEach((button) => {
    button.addEventListener("click", () => {
      const item = list.items.find((row) => row.id === button.dataset.id);
      if (!item) return;
      item.qty = bumpQty(item.qty, Number(button.dataset.qty), item.unit);
      persist();
    });
  });
  document.querySelectorAll("[data-unit]").forEach((button) => {
    button.addEventListener("click", () => {
      const item = list.items.find((row) => row.id === button.dataset.unit);
      if (!item) return;
      item.unit = cycleUnit(item.unit);
      persist();
    });
  });
  document.querySelectorAll("[data-remove]").forEach((button) => {
    button.addEventListener("click", () => {
      list.items = list.items.filter((row) => row.id !== button.dataset.remove);
      persist();
    });
  });
  document.getElementById("bought")?.addEventListener("click", () => {
    openBought = !openBought;
    draw();
  });
  document.getElementById("clear")?.addEventListener("click", () => {
    list.items = list.items.filter((item) => !item.checked);
    openBought = false;
    persist();
  });
  document.getElementById("delete")?.addEventListener("click", () => {
    confirmDelete = true;
    draw();
  });
  document.getElementById("delete-no")?.addEventListener("click", () => {
    confirmDelete = false;
    draw();
  });
  document.getElementById("delete-yes")?.addEventListener("click", () => {
    forget(list.id);
    list = null;
    go("#/");
  });
  const catalogSearch = document.getElementById("catalog-search");
  catalogSearch?.addEventListener("input", () => {
    catalogQuery = catalogSearch.value;
    draw();
  });
}

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}

window.addEventListener("hashchange", route);
route();
