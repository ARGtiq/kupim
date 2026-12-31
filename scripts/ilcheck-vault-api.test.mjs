import test from "node:test";
import assert from "node:assert/strict";
import { handleVaultApi } from "../src/lib/ilcheck-vault-api.ts";
import { VAULT_LIMIT, VAULT_REQUEST_LIMIT } from "../src/lib/ilcheck-vault-wire.ts";

const id = (n) => n.toString(16).padStart(32, "0");
const opaque = (n) => ({ opId: id(n), nonce: "A".repeat(16), cipher: "A".repeat(22) });
const key = id(10000), endpoint = "https://kupim.grok.me/api/ilcheck/vault/v1";
const same = (a,b) => a.opId === b.opId && a.nonce === b.nonce && a.cipher === b.cipher;
function memoryStore() {
  const rows = new Map();
  return {
    rows,
    async get(key) { return rows.get(key) ?? null; },
    async create(key, op) {
      if (rows.has(key)) return same(rows.get(key)[0], op) ? "ok" : "conflict";
      rows.set(key, [{ seq: 1, ...op }]); return "ok";
    },
    async append(key, op) {
      const row = rows.get(key);
      if (!row) return "missing";
      const existing = row.find((e) => e.opId === op.opId);
      if (existing) return same(existing, op) ? "ok" : "conflict";
      if (row.length === VAULT_LIMIT) return "limit";
      row.push({ seq: row.length + 1, ...op }); return "ok";
    },
  };
}
async function call(store, body, status = 200, error) {
  const response = await handleVaultApi(new Request(endpoint,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)}),store);
  const out = await response.json();
  assert.equal(response.status,status,JSON.stringify(out));
  assert.equal(out.version,1); assert.equal(out.ok,status===200);
  assert.match(response.headers.get("cache-control"), /no-store/);
  assert.equal(response.headers.get("referrer-policy"),"no-referrer");
  assert.match(response.headers.get("x-robots-tag"),/noindex/);
  if (error) assert.equal(out.error,error);
  return out;
}

test("opaque API format, isolation, sequence, idempotency, exact conflicts", async () => {
  const store = memoryStore();
  assert.deepEqual(await call(store,{action:"ping"}),{version:1,ok:true});
  await call(store,{action:"get",key},404,"NOT_FOUND");
  await call(store,{action:"append",key,...opaque(1)},404,"NOT_FOUND");
  const create = {action:"create",key,...opaque(1)};
  await call(store,create);
  await call(store,create);
  await call(store,{...create,opId:id(2)},409,"CONFLICT");
  await call(store,{...create,cipher:"B"+"A".repeat(21)},409,"CONFLICT");
  const append = {action:"append",key,...opaque(2)};
  await call(store,append);
  await call(store,append);
  await call(store,{...append,nonce:"B"+"A".repeat(15)},409,"CONFLICT");
  await call(store,{action:"get",key:id(99999)},404,"NOT_FOUND");
  assert.deepEqual((await call(store,{action:"get",key})).ops,[{seq:1,...opaque(1)},{seq:2,...opaque(2)}]);
  assert.equal(store.rows.size,1);
});

test("strict request fields and canonical bounds; rejects plaintext, newline and pad bits", async () => {
  let calls = 0;
  const store = {get:()=>{calls++},create:()=>{calls++},append:()=>{calls++}};
  const create = {action:"create",key,...opaque(1)};
  for (const body of [
    null, [], "ping", {action:"ping",title:"secret"}, {action:"get",key:key+"\n"},
    {action:"get",key:key.toUpperCase()+"ABC"}, {action:"get",key:"x".repeat(32)}, {...create,title:"secret"},
    {...create,kind:"shop"}, {...create,rawKey:"secret"}, {...create,operation:{type:"create"}},
    {...create,opId:id(1)+"\n"}, {...create,opId:id(1).slice(1)}, {...create,nonce:"A".repeat(16)+"="},
    {...create,nonce:"A".repeat(15)+"\n"}, {...create,cipher:"A".repeat(21)},
    {...create,cipher:"A".repeat(23)+"\n"}, {...create,cipher:"A".repeat(21)+"B"},
    {...create,cipher:"A".repeat(2049)}, {...create,cipher:"A".repeat(25)}, {...create,cipher:"A".repeat(22)+"="},
    {...create,cipher:"A".repeat(23)+"!"}, {...create,cipher:42}, {action:"apply",key}
  ]) {
    await call(store,body,400,"BAD_REQUEST");
  }
  assert.equal(calls,0);
  const valid = memoryStore();
  await call(valid,{...create,cipher:"A".repeat(2048)});
});

test("METHOD, exact JSON MIME, no query, request stream cap, sanitized exceptions", async () => {
  const store = {get:async()=>{throw Error("DATABASE SECRET");}};
  const req = async (method, headers, body, url=endpoint) => handleVaultApi(new Request(url,{method,headers,...(body===undefined?{}:{body})}),store);
  const type = {"content-type":"application/json; charset=utf-8"};
  let response = await req("GET",{},undefined);
  assert.equal(response.status,405); assert.equal(response.headers.get("allow"),"POST");
  response = await req("POST",{"content-type":"application/jsonx"},"{}");
  assert.equal(response.status,415);
  response = await req("POST",type,'{"action":"ping"}',endpoint+"?id=x"); assert.equal(response.status,400);
  response = await req("POST",type,"".padEnd(VAULT_REQUEST_LIMIT+1,"x")); assert.equal(response.status,400);
  response = await req("POST",{...type,"content-length":String(VAULT_REQUEST_LIMIT+1)},'{"action":"ping"}');
  assert.equal(response.status,400);
  response = await req("POST",type,new Uint8Array([0xc3,0x28])); assert.equal(response.status,400);
  response = await req("POST",type,"{"); assert.equal(response.status,400);
  const streaming = new ReadableStream({start(c){c.enqueue(new Uint8Array(VAULT_REQUEST_LIMIT));c.enqueue(new Uint8Array(1));c.close();}});
  response = await handleVaultApi(new Request(endpoint,{method:"POST",headers:type,body:streaming,duplex:"half"}),store);
  assert.equal(response.status,400);
  await call(store,{action:"get",key},503,"UNAVAILABLE");
  response = await req("POST",type,JSON.stringify({action:"get",key}));
  assert.equal((await response.text()).includes("DATABASE SECRET"),false);
});

test("1500 cap, retries are checked before the limit, no oversize history", async () => {
  const store = memoryStore();
  await call(store,{action:"create",key,...opaque(1)});
  // Fill the mock storage directly, then exercise the HTTP cap behavior.
  for(let n=2;n<=VAULT_LIMIT;n++) await store.append(key,opaque(n));
  await call(store,{action:"append",key,...opaque(VAULT_LIMIT)},200);
  await call(store,{action:"append",key,...opaque(VAULT_LIMIT),nonce:"B"+"A".repeat(15)},409,"CONFLICT");
  await call(store,{action:"append",key,...opaque(VAULT_LIMIT+1)},409,"LIMIT");
  assert.equal((await call(store,{action:"get",key})).ops.length,VAULT_LIMIT);
  store.rows.get(key).push({seq:VAULT_LIMIT+1,...opaque(VAULT_LIMIT+1)});
  await call(store,{action:"get",key},503,"UNAVAILABLE");
});
