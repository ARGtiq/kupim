import {
  VAULT_LIMIT, VAULT_RESPONSE_LIMIT, exact, record, sameEnvelope,
  type VaultRequest, type Mutation, type LogEntry,
} from "./ilcheck-vault-wire.ts";
import {
  encryptOperation, parseOperation, verifyHistory, shareLink,
  type Secret, type VaultOperation, type VaultState,
} from "./ilcheck-vault-crypto.ts";

type Transport = (request: VaultRequest) => Promise<unknown>;
const codes: Record<number, readonly string[]> = {
  400: ["BAD_REQUEST"], 404: ["NOT_FOUND"], 405: ["METHOD"], 409: ["CONFLICT", "LIMIT"],
  415: ["JSON_REQUIRED"], 503: ["UNAVAILABLE"],
};

async function readReply(response: Response): Promise<unknown> {
  const reader = response.body?.getReader();
  if (!reader) throw Error("UNAVAILABLE");
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0, text = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > VAULT_RESPONSE_LIMIT) {
        void reader.cancel().catch(() => undefined);
        throw Error();
      }
      text += decoder.decode(value, { stream: true });
    }
    return JSON.parse(text + decoder.decode());
  } catch { throw Error("INVALID_LOG"); }
  finally { reader.releaseLock(); }
}
export function vaultTransport(endpoint: string): Transport {
  return async (request) => {
    let response: Response;
    try {
      response = await fetch(endpoint, {
        method: "POST", cache: "no-store", credentials: "omit", redirect: "error", referrerPolicy: "no-referrer",
        headers: { "content-type": "application/json" }, body: JSON.stringify(request),
        signal: AbortSignal.timeout(20000),
      });
    } catch { throw Error("UNAVAILABLE"); }
    const body = await readReply(response);
    if (!record(body) || body.version !== 1) throw Error("UNAVAILABLE");
    if (!response.ok) {
      if (body.ok === false && typeof body.error === "string" &&
          codes[response.status]?.includes(body.error)) throw Error(body.error);
      throw Error("UNAVAILABLE");
    }
    if (body.ok !== true) throw Error("UNAVAILABLE");
    if (request.action === "get" && exact(body, ["ok", "version", "ops"])) return body.ops;
    if (request.action !== "get" && exact(body, ["ok", "version"])) return undefined;
    throw Error("INVALID_LOG");
  };
}

/** One in-memory session. The only queued data is the immutable opaque envelope
 * needed for retry. State reflects only verified server history; no optimistic
 * plaintext edits enter ordinary app state or browser persistence. */
export class VaultSession {
  private secret: Secret;
  private post: Transport;
  private known: LogEntry[] = [];
  private queue: Mutation[] = [];
  private stateValue: VaultState | null = null;
  private running = false;
  constructor(secret: Secret, post: Transport) { this.secret = secret; this.post = post; }
  get state() { return this.stateValue; }
  get count() { return this.known.length; }
  get pending() { return this.queue.length; }
  get creating() { return this.queue[0]?.action === "create"; }
  get link() { return shareLink(this.secret); }

  private async exclusive<T>(run: () => Promise<T>): Promise<T> {
    if (this.running) throw Error("BUSY");
    this.running = true;
    try { return await run(); } finally { this.running = false; }
  }

  private async pull(allowMissing: boolean): Promise<boolean> {
    let raw: unknown;
    try { raw = await this.post({ action: "get", key: this.secret.id }); }
    catch (e) {
      if (e instanceof Error && e.message === "NOT_FOUND") {
        if (allowMissing && this.known.length === 0) return false;
        if (this.known.length) throw Error("HISTORY_CHANGED");
      }
      throw e;
    }
    const { history, state } = await verifyHistory(this.secret, raw, this.known);
    // Compare every queued op found in the log *before* accepting anything.
    const byId = new Map(history.map((row) => [row.opId, row]));
    for (const pending of this.queue) {
      const found = byId.get(pending.opId);
      if (pending.action === "create" && !sameEnvelope(history[0], pending)) throw Error("CONFLICT");
      if (found && !sameEnvelope(found, pending)) throw Error("CONFLICT");
    }
    this.known = history;
    this.stateValue = state;
    this.queue = this.queue.filter((entry) => !byId.has(entry.opId));
    return true;
  }

  async stage(ops: VaultOperation[]): Promise<void> {
    return this.exclusive(async () => {
      if (this.queue.length) throw Error("PENDING");
      if (!ops.length) return;
      if (this.known.length + ops.length > VAULT_LIMIT) throw Error("LIMIT");
      const creating = !this.stateValue;
      if (creating && (ops.length !== 1 || ops[0].type !== "create")) throw Error("INVALID_OPERATION");
      if (!creating && ops.some((op) => op.type === "create")) throw Error("INVALID_OPERATION");
      const staged: Mutation[] = [];
      for (const raw of ops) {
        const op = parseOperation(raw, this.stateValue?.kind);
        staged.push({
          action: creating ? "create" : "append", key: this.secret.id,
          ...(await encryptOperation(this.secret, op)),
        });
      }
      this.queue = staged;
    });
  }

  /** Fetch before writing; on retry skip matching observed envelopes. Always
   * fetch and verify acknowledgement. Errors retain the unsent/uncertain queue. */
  async sync(): Promise<void> {
    return this.exclusive(async () => {
      const creating = this.queue[0]?.action === "create";
      await this.pull(creating);
      if (!this.queue.length) return;
      // Do not fill the last available slots with a partial clear if the entire
      // batch is already known not to fit (a race can still cause partial clears).
      if (this.known.length + this.queue.length > VAULT_LIMIT) throw Error("LIMIT");
      for (const op of this.queue) await this.post(op);
      await this.pull(false);
      if (this.queue.length) throw Error("ACK_MISSING");
    });
  }
}
