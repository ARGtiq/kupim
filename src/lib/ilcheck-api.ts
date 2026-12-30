// Shared transport logic (Vite preview + deployed Nitro), no framework dependency.
type Obj = Record<string, unknown>;
export type ApplyResult = "ok" | "conflict" | "missing";
export type Store = {
  get(key: string): Promise<unknown | null>;
  create(key: string, opId: string, title: string, kind: "shop" | "tasks"): Promise<boolean>;
  apply(key: string, opId: string, operation: Obj): Promise<ApplyResult>;
};
const keyRE = /^(?:[A-Za-z0-9_-]{8,32}|[a-z0-9](?:[a-z0-9-]{1,30}[a-z0-9])?)$/;
const canonicalRE = /^[A-Za-z0-9_-]{8,32}$/;
const uuidRE = /^[0-9a-f]{32}$/;
const units = new Set(["", "шт", "кг", "г", "л", "мл", "уп"]);
const fail = (): never => { throw new RangeError("Invalid request"); };
function record(value: unknown): Obj {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? value as Obj : fail();
}
function token(value: unknown, pattern: RegExp): string {
  return typeof value === "string" && pattern.test(value) ? value : fail();
}
function name(value: unknown): string {
  if (typeof value !== "string") return fail();
  const normalized = value.replace(/\s+/gu," ").trim();
  return normalized.length >= 1 && normalized.length <= 80 ? normalized : fail();
}
function qty(value: unknown): string {
  if (value === "") return "";
  if (typeof value !== "string" || !/^\d{1,3}(\.\d)?$/.test(value) || Number(value) <= 0) return fail();
  return String(Number(value));
}
function unit(value: unknown): string {
  return typeof value === "string" && units.has(value) ? value : fail();
}
function checked(value: unknown): boolean {
  return typeof value === "boolean" ? value : fail();
}
function operation(raw: unknown): Obj {
  const o = record(raw);
  if (o.type === "rename") return {type:o.type,title:name(o.title)};
  const itemId = token(o.itemId, canonicalRE);
  switch(o.type) {
    case "add": return {type:o.type,itemId,name:name(o.name),qty:qty(o.qty),unit:unit(o.unit),checked:checked(o.checked)};
    case "edit": return {type:o.type,itemId,name:name(o.name),qty:qty(o.qty),unit:unit(o.unit)};
    case "check": return {type:o.type,itemId,checked:checked(o.checked)};
    case "remove": return {type:o.type,itemId};
    default: return fail();
  }
}
function response(status: number, body: unknown): Response {
  return Response.json(body,{status,headers:{
    "cache-control":"no-store", "referrer-policy":"no-referrer", "x-content-type-options":"nosniff"
  }});
}
const bad = (status: number, error: string) => response(status,{ok:false,error,version:1});
async function limitedJson(req: Request): Promise<unknown> {
  const declared = req.headers.get("content-length");
  if (declared !== null && Number(declared)>16384) throw new RangeError("too large");
  const reader = req.body?.getReader();
  if (!reader) return fail();
  const decoder = new TextDecoder("utf-8",{fatal:true});
  let bytes=0, text="";
  try {
    for (;;) {
      const {done,value}=await reader.read();
      if(done) break;
      bytes+=value.byteLength;
      if(bytes>16384) { await reader.cancel(); return fail(); }
      text+=decoder.decode(value,{stream:true});
    }
    text+=decoder.decode();
    return JSON.parse(text);
  } finally { reader.releaseLock(); }
}
export async function handleApi(req: Request, store: Store): Promise<Response> {
  if(req.method!=="POST") return bad(405,"METHOD");
  if(req.headers.get("content-type")?.split(";",1)[0]?.trim().toLowerCase()!=="application/json") return bad(415,"JSON_REQUIRED");
  let o: Obj;
  try { o=record(await limitedJson(req)); } catch { return bad(400,"BAD_REQUEST"); }
  try {
    if(o.action==="ping") return response(200,{ok:true,version:1});
    if(o.action==="get") {
      const list=await store.get(token(o.key,keyRE));
      return list ? response(200,{ok:true,version:1,list}) : bad(404,"NOT_FOUND");
    }
    if(o.action==="create") {
      const key=token(o.key,uuidRE), opId=token(o.opId,uuidRE);
      const kind=o.kind==="shop"||o.kind==="tasks"?o.kind:fail();
      const ok=await store.create(key,opId,name(o.title),kind);
      return ok ? response(200,{ok:true,version:1}) : bad(409,"CONFLICT");
    }
    if(o.action==="apply") {
      const result=await store.apply(token(o.key,canonicalRE),token(o.opId,uuidRE),operation(o.operation));
      return result==="ok"?response(200,{ok:true,version:1}):bad(result==="missing"?404:409,result==="missing"?"NOT_FOUND":"CONFLICT");
    }
    return bad(400,"BAD_REQUEST");
  } catch(e) {
    return e instanceof RangeError ? bad(400,"BAD_REQUEST") : bad(503,"UNAVAILABLE");
  }
}
