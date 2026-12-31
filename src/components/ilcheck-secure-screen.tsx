import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { LockKeyhole, Plus, RefreshCw, Share2, Pencil, Trash2, ArrowLeft } from "lucide-react";
import { previewPathPrefix } from "../lib/preview-path-prefix";
import { AISLES } from "../lib/catalog";
import { VAULT_LIMIT, VAULT_PATH, VAULT_SHARE_ORIGIN } from "../lib/ilcheck-vault-wire";
import {
  createSecret, openShareLink, normalizeName, normalizeQty, randomId, VAULT_UNITS,
  type Kind, type ItemFields, type VaultItem, type VaultOperation, type Unit,
} from "../lib/ilcheck-vault-crypto";
import { VaultSession, vaultTransport } from "../lib/ilcheck-vault-session";

const baseButton = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-45";
const secondary = baseButton + " border border-line bg-surface text-fg";
const primary = baseButton + " bg-accent text-ink";
const inputClass = "min-h-12 w-full min-w-0 rounded-xl border border-line bg-bg px-3 py-2 text-base text-fg placeholder:text-muted focus:border-accent focus:outline-none";
const blank: ItemFields = { name: "", qty: "", unit: "", aisle: "other" };
const errors: Record<string, string> = {
  INVALID_LINK: "Нужна полная ссылка защищённого списка, включая ключ после #.",
  INVALID_OPERATION: "Проверьте название, количество (0,1–999,9) и поля.",
  INVALID_ENCODING: "Некорректная ссылка или запись.",
  NOT_FOUND: "Список не найден. Проверьте ссылку и подключение.",
  AUTH_FAILED: "Не удалось расшифровать записи. Возможно, ключ неверен или данные были изменены.",
  INVALID_LOG: "Некорректный журнал. Новые данные не применены.",
  HISTORY_CHANGED: "История на сервере изменилась или исчезла. Прежнее подтверждённое состояние сохранено.",
  ACK_MISSING: "Сервер не подтвердил все записи. Повторите синхронизацию.",
  LIMIT: "Лимит 1500 записей достигнут или не хватает места для действия. Создайте новый список вручную.",
  CONFLICT: "Конфликт записей. Неподтверждённые операции сохранены в этой сессии.",
  BAD_REQUEST: "Сервер отклонил запрос.",
  UNAVAILABLE: "Нет связи с сервером. Повторите попытку.",
  PENDING: "Сначала повторите синхронизацию.",
  OFFLINE: "Для изменения списка в браузере нужно подключение к интернету.",
  BUSY: "Дождитесь окончания операции.",
  CRYPTO_UNAVAILABLE: "Шифрование требует защищённого HTTPS-соединения и Web Crypto.",
};
function message(e: unknown): string {
  return e instanceof Error ? errors[e.message] ?? "Операция не выполнена. Повторите попытку." : "Операция не выполнена.";
}
function connection() {
  if (!globalThis.crypto?.subtle) throw Error("CRYPTO_UNAVAILABLE");
  if (!navigator.onLine) throw Error("OFFLINE");
}
function api() {
  return vaultTransport((previewPathPrefix(location.hostname, location.pathname) ?? "") + VAULT_PATH);
}
function cleanedFields(raw: ItemFields, kind: Kind): ItemFields {
  return {
    name: normalizeName(raw.name),
    qty: kind === "shop" ? normalizeQty(raw.qty) : "",
    unit: kind === "shop" ? raw.unit : "",
    aisle: kind === "shop" ? raw.aisle : "other",
  };
}

export function SecureScreen() {
  const [session, setSession] = useState<VaultSession | null>(null);
  const [, render] = useState(0);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const mounted = useRef(false);
  const initialized = useRef(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [integrityBlocked, setIntegrityBlocked] = useState(false);
  const [online, setOnline] = useState(true);
  const [isPreview, setIsPreview] = useState(false);
  const [kind, setKind] = useState<Kind>("shop");
  const [title, setTitle] = useState("Покупки");
  const [linkInput, setLinkInput] = useState("");
  const [incomingLink, setIncomingLink] = useState("");
  const [showLink, setShowLink] = useState(false);
  const [add, setAdd] = useState<ItemFields>(blank);
  const [editing, setEditing] = useState<{ id: string; fields: ItemFields } | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);

  async function run(work: () => Promise<void>, success: string, needConnection = true) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true); setError(""); setStatus("");
    try {
      if (needConnection) connection();
      await work();
      if (mounted.current) { setStatus(success); setIntegrityBlocked(false); }
    } catch (e) {
      if (mounted.current) {
        setError(message(e));
        if (e instanceof Error && ["AUTH_FAILED","INVALID_LOG","HISTORY_CHANGED","CONFLICT"].includes(e.message)) setIntegrityBlocked(true);
      }
    } finally {
      busyRef.current = false;
      if (mounted.current) { setBusy(false); render((x) => x + 1); }
    }
  }

  async function open(link: string) {
    await run(async () => {
      if (!globalThis.crypto?.subtle) throw Error("CRYPTO_UNAVAILABLE");
      const secret = await openShareLink(link.trim());
      const next = new VaultSession(secret, api());
      setSession(next);
      setLinkInput(""); setIncomingLink(""); setShowLink(false); setAdd(blank); setEditing(null); setRenaming(null);
      connection();
      await next.sync();
    }, "Список открыт.", false);
  }

  useEffect(() => {
    mounted.current = true;
    const connectivity = () => setOnline(navigator.onLine);
    connectivity();
    window.addEventListener("online", connectivity);
    window.addEventListener("offline", connectivity);
    // Initial URL secret is never routed into a form, storage or an API request.
    // Strip on mount even if the fragment is malformed. The host/browser may
    // have had access before mount — this is not protection from host scripts.
    function consumeHash() {
      const hash = window.location.hash;
      if (!hash) return "";
      const original = window.location.href;
      window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
      // The preview uses its separate DB; only the canonical share fragment is
      // accepted there for test purposes.
      return window.location.origin === VAULT_SHARE_ORIGIN ? original : VAULT_SHARE_ORIGIN + "/secure" + hash;
    }
    const hashChanged = () => {
      const link = consumeHash();
      if (link) setIncomingLink(link);
    };
    window.addEventListener("hashchange", hashChanged);
    const restored = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      setSession(null); setShowLink(false); setLinkInput(""); setIncomingLink("");
      setAdd(blank); setEditing(null); setRenaming(null);
      setError(""); setIntegrityBlocked(false); setStatus("Откройте список заново по полной ссылке.");
    };
    window.addEventListener("pageshow", restored);
    if (!initialized.current) {
      initialized.current = true;
      setIsPreview(window.location.origin !== VAULT_SHARE_ORIGIN);
      const initial = consumeHash();
      if (initial) void open(initial);
    }
    return () => {
      mounted.current = false;
      window.removeEventListener("online", connectivity);
      window.removeEventListener("offline", connectivity);
      window.removeEventListener("hashchange", hashChanged);
      window.removeEventListener("pageshow", restored);
    };
  // Only process the initial fragment, not subsequent state changes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pending = session?.pending ?? 0;
  const hasState = !!session?.state;
  const longHistory = (session?.count ?? 0) > 500;
  useEffect(() => {
    if (!pending) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [pending]);

  // While visible, keep confirmed history current. No automatic resend of a
  // pending operation; the user controls retries. Do not mask an existing error.
  useEffect(() => {
    if (!session || !hasState || pending || !online || integrityBlocked) return;
    const timer = window.setInterval(async () => {
      if (document.visibilityState !== "visible" || busyRef.current || session.pending || !navigator.onLine) return;
      busyRef.current = true;
      setBusy(true);
      try {
        await session.sync();
      } catch (e) {
        if (mounted.current) {
          setError((old) => old || message(e));
          if (e instanceof Error && ["AUTH_FAILED","INVALID_LOG","HISTORY_CHANGED","CONFLICT"].includes(e.message)) setIntegrityBlocked(true);
        }
      } finally {
        busyRef.current = false;
        if (mounted.current) { setBusy(false); render((x) => x + 1); }
      }
    }, longHistory ? 15000 : 5000);
    return () => window.clearInterval(timer);
  }, [session, hasState, pending, online, integrityBlocked, longHistory]);

  function close() {
    if (busyRef.current) return;
    if (session && !window.confirm(session.pending
      ? "Есть неподтверждённые записи. Закрыть список и потерять очередь повторов?"
      : "Закрыть список? Для повторного открытия понадобится полная ссылка с ключом.")) return;
    setSession(null); setShowLink(false); setLinkInput(""); setIncomingLink(""); setStatus(""); setError(""); setIntegrityBlocked(false);
    setAdd(blank); setEditing(null); setRenaming(null);
  }

  function create(event: FormEvent) {
    event.preventDefault();
    void run(async () => {
      const next = new VaultSession(await createSecret(), api());
      await next.stage([{ type: "create", title: normalizeName(title), kind }]);
      setSession(next);
      await next.sync();
    }, "Список создан. Сохраните полную ссылку с ключом.");
  }
  function change(ops: () => VaultOperation[], staged?: () => void) {
    if (!session) return;
    void run(async () => {
      await session.stage(ops());
      staged?.();
      await session.sync();
    }, "Изменения подтверждены.");
  }
  function refresh() {
    if (session) void run(() => session.sync(), "Список синхронизирован.");
  }
  async function copyLink() {
    if (!session || (!session.state && !session.creating)) return;
    try {
      await navigator.clipboard.writeText(session.link);
      setStatus("Ссылка с ключом скопирована.");
    } catch {
      setShowLink(true);
      setStatus("Скопируйте полную ссылку вручную.");
    }
  }
  async function nativeShare() {
    if (!session || (!session.state && !session.creating)) return;
    try {
      await navigator.share({ title: "Защищённый список", text: session.link });
    } catch {
      // Cancel has no impact. A manual copy remains available.
    }
  }

  const state = session?.state ?? null;
  const count = session?.count ?? 0;
  const blocked = busy || !online || pending > 0 || integrityBlocked || count >= VAULT_LIMIT;
  const completed = state?.items.filter((item) => item.checked) ?? [];
  const remaining = VAULT_LIMIT - count;
  const sharePanel = session && showLink && (state || session.creating) && <div className="space-y-2 rounded-xl border border-line bg-surface p-3">
            {!state && <p className="text-sm text-muted">Создание ещё не подтверждено. По этой ссылке список может быть пока недоступен. Сохраните её, чтобы не потерять ключ.</p>}
            <p className="text-sm text-muted">Сохраните всю ссылку в надёжном месте. Доступ получит каждый, кому вы её передадите. Буфер обмена, мессенджеры и история устройства могут сохранить копию.</p>
            <input className={inputClass} aria-label="Ссылка с ключом" value={session.link} readOnly
              onFocus={(e) => e.currentTarget.select()} autoComplete="off" autoCorrect="off" spellCheck={false}/>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={primary} onClick={() => void copyLink()}>Копировать</button>
              {typeof navigator !== "undefined" && typeof navigator.share === "function" &&
                <button type="button" className={secondary} onClick={() => void nativeShare()}>Поделиться</button>}
            </div>
          </div>;
  return (
    <main className="mx-auto min-h-dvh max-w-xl px-4 pb-20 pt-[max(1.25rem,env(safe-area-inset-top))] text-fg">
      <header className="mb-6 flex items-center justify-between gap-3">
        {!session ? <Link to="/" className={secondary}><ArrowLeft size={17} /> Купим</Link>
          : <button type="button" className={secondary} disabled={busy} onClick={close}><ArrowLeft size={17} /> Закрыть</button>}
        <span className="flex items-center gap-1.5 text-sm font-semibold text-muted"><LockKeyhole size={16}/> Защищённый режим</span>
      </header>
      <div className="mb-4 space-y-2" aria-live="polite">
        {!online && <p className="text-sm text-muted">Нет подключения. В браузере изменения доступны только онлайн.</p>}
        {busy && <p className="text-sm text-muted">Проверяем зашифрованные записи…</p>}
        {!!error && <p role="alert" className="rounded-xl border border-accent bg-surface p-3 text-sm">{error}</p>}
        {!!status && <p className="text-sm text-muted">{status}</p>}
      </div>
      {!!incomingLink && <section className="mb-4 space-y-2 rounded-xl border border-line bg-surface p-3">
        <p className="text-sm">Получена новая ссылка защищённого списка.</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={primary} disabled={busy} onClick={() => {
            if (session?.pending && !window.confirm("Потерять неподтверждённую очередь текущего списка?")) return;
            void open(incomingLink);
          }}>Открыть новый список</button>
          <button type="button" className={secondary} disabled={busy} onClick={() => setIncomingLink("")}>Отмена</button>
        </div>
      </section>}
      {!session && <section className="space-y-5">
        <h1 className="font-display text-3xl leading-tight">Защищённый список</h1>
        <p className="text-sm text-muted">Названия и пункты шифруются до отправки. Любой, у кого есть полная ссылка с ключом, может читать и менять список. Сервис не восстанавливает ключ.</p>
        <form className="space-y-3 rounded-2xl border border-line bg-surface p-4" onSubmit={create} autoComplete="off">
          <h2 className="font-semibold">Создать новый</h2>
          <div className="grid grid-cols-2 gap-2" role="group" aria-label="Вид списка">
            {(["shop","tasks"] as const).map((value) => <button key={value} type="button" disabled={busy}
              aria-pressed={kind === value}
              className={kind === value ? primary : secondary}
              onClick={() => { setKind(value); setTitle(value === "shop" ? "Покупки" : "Задачи"); }}>
              {value === "shop" ? "Покупки" : "Задачи"}
            </button>)}
          </div>
          <label className="block text-sm">Название
            <input className={inputClass + " mt-1"} value={title} onChange={(e) => setTitle(e.target.value)}
              maxLength={80} required autoComplete="off" disabled={busy}/>
          </label>
          <button type="submit" className={primary + " w-full"} disabled={busy || !online}><LockKeyhole size={17}/> Создать</button>
        </form>
        <form className="space-y-3 rounded-2xl border border-line bg-surface p-4" autoComplete="off"
          onSubmit={(event) => { event.preventDefault(); void open(linkInput); }}>
          <h2 className="font-semibold">Открыть по ссылке</h2>
          <label className="block text-sm">Полная ссылка с ключом
            <input className={inputClass + " mt-1"} value={linkInput} onChange={(e) => setLinkInput(e.target.value)}
              autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false} inputMode="url"
              placeholder="https://kupim.grok.me/secure#…" required disabled={busy}/>
          </label>
          <button type="submit" className={secondary + " w-full"} disabled={busy || !online || !linkInput.trim()}>Открыть</button>
        </form>
      </section>}
      {session && <section className="space-y-4">
        {count >= VAULT_LIMIT && <p role="status" className="rounded-xl border border-line bg-surface p-3 text-sm">Журнал заполнен (1500 записей). Список доступен для чтения; автоматического удаления или уплотнения нет.</p>}
        {pending > 0 && <p role="status" className="rounded-xl border border-line bg-surface p-3 text-sm">
          Неподтверждённых записей: {pending}. Нажмите «Повторить». Очередь хранится только до закрытия страницы.
        </p>}

        {state ? <>
          {renaming !== null ? <form className="flex flex-wrap gap-2" autoComplete="off" onSubmit={(event) => {
            event.preventDefault();
            change(() => [{type:"rename",title:normalizeName(renaming)}], () => setRenaming(null));
          }}>
            <input className={inputClass} aria-label="Новое название" required maxLength={80}
              value={renaming} onChange={(e) => setRenaming(e.target.value)} disabled={busy}/>
            <button type="submit" className={primary} disabled={blocked}>Сохранить</button>
            <button type="button" className={secondary} disabled={busy} onClick={() => setRenaming(null)}>Отмена</button>
          </form> : <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <p className="text-sm text-muted">{state.kind === "shop" ? "Покупки" : "Задачи"}</p>
              <h1 className="break-words font-display text-3xl leading-tight">{state.title}</h1>
            </div>
            <button className={secondary} type="button" aria-label="Переименовать" disabled={blocked} onClick={() => setRenaming(state.title)}><Pencil size={17}/></button>
          </div>}
          <div className="flex flex-wrap gap-2">
            <button type="button" className={secondary} onClick={() => setShowLink((v) => !v)} disabled={busy}>
              <Share2 size={17}/> Ссылка с ключом
            </button>
            <button type="button" className={secondary} onClick={refresh} disabled={busy || !online}>
              <RefreshCw size={17}/> {pending ? "Повторить" : "Обновить"}
            </button>
          </div>
          {sharePanel}
          <p className="text-sm text-muted">{count} / {VAULT_LIMIT} записей журнала · {completed.length} из {state.items.length} отмечено</p>
          <form autoComplete="off" className="space-y-2 rounded-2xl border border-line bg-surface p-3" onSubmit={(event) => {
            event.preventDefault();
            change(() => [{ type: "add", itemId: randomId(), ...cleanedFields(add, state.kind), checked: false }], () => setAdd(blank));
          }}>
            <ItemEditor fields={add} kind={state.kind} setFields={setAdd} disabled={blocked}/>
            <button type="submit" className={primary + " w-full"} disabled={blocked}><Plus size={18}/> Добавить {state.kind === "shop" ? "покупку" : "задачу"}</button>
          </form>
          <ul className="space-y-2">
            {state.items.map((item) => <li key={item.itemId} className="rounded-2xl border border-line bg-surface p-3">
              {editing?.id === item.itemId ? <form autoComplete="off" className="space-y-2" onSubmit={(event) => {
                event.preventDefault();
                change(() => [{ type: "edit", itemId: item.itemId, ...cleanedFields(editing.fields, state.kind) }], () => setEditing(null));
              }}>
                <ItemEditor fields={editing.fields} kind={state.kind} setFields={(fields) => setEditing({ id: item.itemId, fields })} disabled={blocked}/>
                <div className="flex gap-2">
                  <button type="submit" className={primary} disabled={blocked}>Сохранить</button>
                  <button type="button" className={secondary} disabled={busy} onClick={() => setEditing(null)}>Отмена</button>
                </div>
              </form> : <ItemRow item={item} disabled={blocked} onCheck={() => change(() => [{ type:"check",itemId:item.itemId,checked:!item.checked }])}
                onEdit={() => setEditing({ id:item.itemId, fields:{name:item.name,qty:item.qty,unit:item.unit,aisle:item.aisle} })}
                onRemove={() => change(() => [{ type:"remove",itemId:item.itemId }])}/>}
            </li>)}
          </ul>
          {!state.items.length && <p className="text-center text-sm text-muted">Добавьте первый пункт.</p>}
          {completed.length > 0 && <button className={secondary + " w-full"} type="button"
            disabled={blocked || completed.length > remaining}
            onClick={() => change(() => completed.map((item) => ({ type:"remove",itemId:item.itemId })))}>
              Удалить отмеченные ({completed.length})
            </button>}
          {completed.length > remaining && <p className="text-sm text-muted">Недостаточно места в журнале для удаления всех отмеченных.</p>}
        </> : <>
          <h1 className="font-display text-2xl">Открытие защищённого списка</h1>
          <p className="text-sm text-muted">Список появится после проверки зашифрованного журнала.</p>
          <button type="button" className={primary} disabled={busy || !online} onClick={refresh}>Повторить</button>
          {session.creating && <button type="button" className={secondary + " ml-2"} disabled={busy} onClick={() => setShowLink((v) => !v)}><Share2 size={17}/> Ссылка с ключом</button>}
          {sharePanel}
        </>}
      </section>}
      <footer className="mt-6 border-t border-line pt-4 text-xs leading-relaxed text-muted">
        {isPreview && <p className="mb-2">Предпросмотр использует свою базу данных. Ссылка всегда относится к опубликованному адресу; созданные здесь тестовые списки не переносятся туда автоматически.</p>}
        <p>Ключ не хранится приложением браузера после закрытия или обновления страницы. Удалённые пункты остаются в зашифрованном журнале; обладатель полной ссылки может читать старые записи. Содержимое списка не отправляется в обычный каталог. Защита зависит от доверия к браузеру, коду сайта и подключённым скриптам; данные на устройстве могут быть видны стороннему ПО. Сервер видит идентификатор, число, порядок и размер записей, а также сетевые метаданные.</p>
      </footer>
    </main>
  );
}

function ItemEditor({ fields, kind, setFields, disabled }: { fields: ItemFields; kind: Kind; setFields: (p: ItemFields) => void; disabled: boolean }) {
  const update = (patch: Partial<ItemFields>) => setFields({ ...fields, ...patch });
  return <>
    <input className={inputClass} value={fields.name} onChange={(e) => update({ name: e.target.value })}
      aria-label="Название пункта" placeholder={kind === "shop" ? "Что купить?" : "Что сделать?"}
      maxLength={80} required autoComplete="off" disabled={disabled}/>
    {kind === "shop" && <div className="grid grid-cols-2 gap-2">
      <input className={inputClass} aria-label="Количество" placeholder="Кол-во" inputMode="decimal" maxLength={5}
        value={fields.qty} onChange={(e) => update({ qty:e.target.value })} autoComplete="off" disabled={disabled}/>
      <select className={inputClass} aria-label="Единица измерения" value={fields.unit} onChange={(e) => update({ unit:e.target.value as Unit })} disabled={disabled}>
        {VAULT_UNITS.map((unit) => <option value={unit} key={unit}>{unit || "Единица"}</option>)}
      </select>
      <select className={inputClass + " col-span-2"} aria-label="Категория" value={fields.aisle}
        onChange={(e) => update({ aisle:e.target.value })} disabled={disabled}>
        {!AISLES.some((aisle) => aisle.id === fields.aisle) && <option value={fields.aisle}>{fields.aisle}</option>}
        {AISLES.map((aisle) => <option key={aisle.id} value={aisle.id}>{aisle.label}</option>)}
      </select>
    </div>}
  </>;
}

function ItemRow({ item, disabled, onCheck, onEdit, onRemove }: {
  item: VaultItem; disabled: boolean; onCheck: () => void; onEdit: () => void; onRemove: () => void;
}) {
  const category = AISLES.find((aisle) => aisle.id === item.aisle)?.label ?? item.aisle;
  const details = [item.qty, item.unit, item.aisle === "other" ? "" : category].filter(Boolean).join(" ");
  return <div className="flex items-center gap-2">
    <input type="checkbox" className="size-6 shrink-0 accent-[var(--color-accent)]" aria-label={item.name}
      checked={item.checked} disabled={disabled} onChange={onCheck}/>
    <div className="min-w-0 flex-1">
      <p className={"break-words " + (item.checked ? "line-through text-muted" : "")}>{item.name}</p>
      {!!details && <p className="break-words text-xs text-muted">{details}</p>}
    </div>
    <button className={secondary} type="button" aria-label="Изменить пункт" disabled={disabled} onClick={onEdit}><Pencil size={16}/></button>
    <button className={secondary} type="button" aria-label="Удалить пункт" disabled={disabled} onClick={onRemove}><Trash2 size={16}/></button>
  </div>;
}
