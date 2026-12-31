// Optional real SQL gate. Run from the merged Grok workspace after npm ci.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { makeVaultStore } from "../src/lib/ilcheck-vault-store.ts";
import { handleVaultApi } from "../src/lib/ilcheck-vault-api.ts";

test("PGlite migration: atomic create, idempotency, append cap and legacy separation", async (t) => {
  let PGlite;
  try { ({ PGlite } = await import("@electric-sql/pglite")); }
  catch (e) {
    if (e?.code === "ERR_MODULE_NOT_FOUND" && String(e.message).includes("@electric-sql/pglite")) {
      t.skip("@electric-sql/pglite not installed in this standalone overlay"); return;
    }
    throw e;
  }
  const db = new PGlite();
  await db.waitReady;
  try {
    let legacy = true;
    for (const migration of ["0002_lists.sql","0003_link_and_tasks.sql","0004_ilcheck_sync.sql"]) {
      let sql;
      try { sql=await readFile(new URL("../migrations/"+migration,import.meta.url),"utf8"); }
      catch (e) { if(e?.code==="ENOENT"){legacy=false;break;} throw e; }
      await db.exec(sql);
    }
    if (legacy) {
      await db.query("insert into lists(id,title,kind,slug) values('legacy-1','Старый список','tasks','legacy-link')");
      await db.query("insert into items(id,list_id,name,position) values('old-item','legacy-1','Старый пункт',1)");
    }
    await db.exec(await readFile(new URL("../migrations/0006_ilcheck_vault.sql",import.meta.url),"utf8"));
    const sql = { query: async (...args) => (await db.query(...args)).rows };
    const store = makeVaultStore(sql);
    const id = (n) => n.toString(16).padStart(32,"0");
    const key = id(9999);
    const op = (n) => ({opId:id(n),nonce:"A".repeat(16),cipher:"A".repeat(22)});
    const request = async (action, fields, status=200, error) => {
      const r=await handleVaultApi(new Request("https://kupim.grok.me/api/ilcheck/vault/v1",{
        method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({action,...fields})
      }),store);
      const body=await r.json(); assert.equal(r.status,status,JSON.stringify(body));
      if(error) assert.equal(body.error,error);
      return body;
    };
    await request("append",{key,...op(1)},404,"NOT_FOUND");
    await Promise.all([request("create",{key,...op(1)}),request("create",{key,...op(1)})]);
    await request("create",{key,...op(2)},409,"CONFLICT");
    await request("create",{key,...op(1),cipher:"B"+"A".repeat(21)},409,"CONFLICT");
    const batch = [2,3,4,5];
    await Promise.all(batch.map((n)=>request("append",{key,...op(n)})));
    await request("append",{key,...op(2)});
    let rows = (await request("get",{key})).ops;
    assert.deepEqual(rows.map((r)=>r.seq),[1,2,3,4,5]);
    assert.deepEqual(new Set(rows.map((r)=>r.opId)),new Set([1,2,3,4,5].map(id)));
    await request("get",{key:id(9998)},404,"NOT_FOUND");
    // Fill test-only rows at the DB layer; execute the actual append function
    // for the last slot, then test exact retry before LIMIT.
    await db.query(`insert into ilcheck_vault_ops(list_id,seq,op_id,nonce,cipher)
      select $1,n,lpad(to_hex(n),32,'0'),$2,$3 from generate_series(6,1499) n`,[key,op(1).nonce,op(1).cipher]);
    await request("append",{key,...op(1500)});
    await request("append",{key,...op(1500)});
    await request("append",{key,...op(1500),nonce:"B"+"A".repeat(15)},409,"CONFLICT");
    await request("append",{key,...op(1501)},409,"LIMIT");
    rows=(await request("get",{key})).ops;
    assert.equal(rows.length,1500);
    assert.deepEqual(rows.map((r)=>r.seq),Array.from({length:1500},(_,i)=>i+1));
    if (legacy) {
      assert.equal((await db.query("select title from lists where id='legacy-1'")).rows[0].title,"Старый список");
      assert.equal((await db.query("select name from items where id='old-item'")).rows[0].name,"Старый пункт");
      assert.equal((await db.query("select count(*)::int as n from lists")).rows[0].n,1);
    }
  } finally { await db.close(); }
});
