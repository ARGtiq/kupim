import test from "node:test";
import assert from "node:assert/strict";
import {
  createSecret, openShareLink, shareLink, encryptOperation, decryptOperation, verifyHistory,
  replay, normalizeName, normalizeQty, parseOperation, toBase64, fromBase64,
} from "../src/lib/ilcheck-vault-crypto.ts";
import { VAULT_LIMIT, VAULT_PATH, parseHistory, sameEnvelope } from "../src/lib/ilcheck-vault-wire.ts";
import { VaultSession, vaultTransport } from "../src/lib/ilcheck-vault-session.ts";
import { handleVaultApi } from "../src/lib/ilcheck-vault-api.ts";
const create = {type:"create",title:"Покупки",kind:"shop"};
const itemId = "1".repeat(32);
const add = {type:"add",itemId,name:"Молоко",qty:"1.5",unit:"л",aisle:"dairy",checked:false};
const entry = (seq, op) => ({seq,...op});
const id = "a".repeat(32);
const encodedKey = toBase64(Uint8Array.from({length:32},(_,i)=>i));
const javaLink = "https://kupim.grok.me/secure#id="+id+"&k="+encodedKey;

test("Java/JCE AES-GCM vector decrypts, same key and AAD; Web Crypto roundtrip", async () => {
  const secret = await openShareLink(javaLink);
  const vector = {
    opId:"b".repeat(32),nonce:"Cn12CbwW9WAjcVKe",
    cipher:"lqwo1Lg3Km8LIDvT2SgZRvFsf29UQ0QGn_0nBo_gu8xpjq5LWa9dH52WHibc0FyOZcGszHauPbUcIyZ2-SmweEPRc8OM1oyu"
  };
  assert.deepEqual(await decryptOperation(secret,vector),create);
  // Reverse-direction fixed-nonce vector for interoperability only (normal
  // encryptOperation generates fresh random nonce per new operation).
  const ct=await crypto.subtle.encrypt({
    name:"AES-GCM",iv:fromBase64(vector.nonce),tagLength:128,
    additionalData:new TextEncoder().encode("ILcheck:vault:1:"+id+":"+vector.opId),
  },secret.cryptoKey,new TextEncoder().encode(JSON.stringify(create)));
  assert.equal(toBase64(new Uint8Array(ct)),vector.cipher);
  const one=await encryptOperation(secret,add), two=await encryptOperation(secret,add);
  assert.notEqual(one.nonce,two.nonce); assert.notEqual(one.opId,two.opId);
  assert.deepEqual(await decryptOperation(secret,one),add);
  const other=await createSecret(); await assert.rejects(decryptOperation(other,one),/AUTH_FAILED/);
  await assert.rejects(decryptOperation({...secret,id:"c".repeat(32)},one),/AUTH_FAILED/);
  await assert.rejects(decryptOperation(secret,{...one,opId:"d".repeat(32)}),/AUTH_FAILED/);
  await assert.rejects(decryptOperation(secret,{...one,cipher:(one.cipher[0]==="A"?"B":"A")+one.cipher.slice(1)}),/AUTH_FAILED/);
  assert.equal(shareLink(secret),javaLink);
});

test("only canonical full share links, including canonical 32-byte key", async () => {
  const random = await createSecret();
  assert.match(shareLink(random),/^https:\/\/kupim\.grok\.me\/secure#id=[0-9a-f]{32}&k=[A-Za-z0-9_-]{43}$/);
  for (const invalid of [
    javaLink.replace("https:","http:"), javaLink.replace("/secure#","/secure?#"), javaLink.replace("kupim.grok.me","evil.test"),
    javaLink.replace("kupim.grok.me","kupim.grok.me:443"),javaLink.replace("kupim.grok.me","x@kupim.grok.me"),
    javaLink.replace("#id=","?id="),javaLink+"=",javaLink+"\n",javaLink.slice(0,-1)+"B",
    javaLink.replace("/secure#","/secure/#"),javaLink.replace("&k=","&extra=1&k="),
  ]) await assert.rejects(openShareLink(invalid),/INVALID_LINK/);
});

test("ordered replay, field edits, duplicate adds and tombstones; missing items ignored", () => {
  const second = {...add,itemId:"2".repeat(32),name:"Яйца"};
  const result = replay([create,add,second,{...add,name:"Дубликат"},
    {type:"edit",itemId,name:"Молоко 2",qty:"2",unit:"л",aisle:"dairy"},
    {type:"check",itemId,checked:true}, {type:"remove",itemId},
    {...add,name:"Не воскресает"}, {type:"check",itemId,checked:false},
    {type:"rename",title:"Первое имя"}, {type:"rename",title:"Итог"},
  ]);
  assert.equal(result.title,"Итог");
  const {type,...item}=second; assert.deepEqual(result.items,[item]);
  assert.equal(replay([create,{type:"remove",itemId},add]).items.length,1);
  assert.equal(replay([create,add,{type:"check",itemId,checked:true},{type:"edit",itemId,name:"Новое",qty:"2",unit:"л",aisle:"other"}]).items[0].checked,true);
  assert.throws(()=>replay([add]),/INVALID_LOG/);
  assert.throws(()=>replay([create,create]),/INVALID_LOG/);
  assert.throws(()=>replay([{...create,kind:"tasks"},add]),/INVALID_OPERATION/);
  assert.throws(()=>parseOperation({...add,extra:"x"}),/INVALID_OPERATION/);
  assert.throws(()=>parseOperation({...add,qty:"1.0"}),/INVALID_OPERATION/);
  assert.throws(()=>parseOperation({...add,name:" x "}),/INVALID_OPERATION/);
  assert.equal(normalizeName("  Новое\u0085имя  "),"Новое имя");
  assert.equal(normalizeName("\ufeff  Новое\u200aимя  "),"Новое имя");
  assert.equal(normalizeName("✨"),"✨");
  assert.equal(normalizeName("😀"),"😀");
  assert.throws(()=>normalizeName("a\u0000b"),/INVALID_OPERATION/);
  assert.throws(()=>normalizeName("a\u007fb"),/INVALID_OPERATION/);
  assert.throws(()=>normalizeName("a\ud800b"),/INVALID_OPERATION/);
  assert.throws(()=>parseOperation({...add,aisle:"Новая категория"}),/INVALID_OPERATION/);
  assert.equal(normalizeQty("01,5"),"1.5");
  assert.equal(normalizeQty("1.0"),"1");
  assert.throws(()=>normalizeQty("1000"));
  assert.throws(()=>normalizeQty("0"));
});

test("validate contiguous log, unique op ids, authenticated prefix and preserve earlier history", async () => {
  const s=await createSecret(), a=entry(1,await encryptOperation(s,create)), b=entry(2,await encryptOperation(s,add));
  const first=await verifyHistory(s,[a],[]);
  const next=await verifyHistory(s,[a,b],first.history);
  assert.equal(next.state.items.length,1);
  await assert.rejects(verifyHistory(s,[a],next.history),/HISTORY_CHANGED/);
  await assert.rejects(verifyHistory(s,[entry(1,await encryptOperation(s,create)),b],next.history),/HISTORY_CHANGED/);
  assert.throws(()=>parseHistory([b]),/INVALID_LOG/);
  assert.throws(()=>parseHistory([a,{...a,seq:2}]),/INVALID_LOG/);
  assert.throws(()=>parseHistory([a,{...b,seq:3}]),/INVALID_LOG/);
  assert.equal(next.state.items[0].name,"Молоко");
});

function fakeServer() {
  let log = [], failAfter = false, hideAck = false, writes = [];
  return {
    async post(request) {
      if(request.action==="get") {
        if(!log.length) throw Error("NOT_FOUND");
        return log.map((row) => ({...row}));
      }
      const { action,key,...op }=request;
      writes.push({...request});
      assert.deepEqual(Object.keys(request).sort(),["action","cipher","key","nonce","opId"]);
      if(action==="create" && log.length && !sameEnvelope(log[0],op)) throw Error("CONFLICT");
      if(action==="append" && !log.length) throw Error("NOT_FOUND");
      const existing=log.find((row)=>row.opId===op.opId);
      if(existing && !sameEnvelope(existing,op)) throw Error("CONFLICT");
      if(!existing && log.length===VAULT_LIMIT) throw Error("LIMIT");
      if(!existing && !hideAck) log.push({seq:log.length+1,...op});
      if(failAfter) {failAfter=false;throw Error("UNAVAILABLE");}
    },
    failNext(){failAfter=true;},
    hideAck(){hideAck=true;},
    showAck(){hideAck=false;},
    rollback(){log=log.slice(0,-1);},
    writes,
  };
}

test("session keeps uncertain encrypted envelope, fetches before retry and never duplicates", async () => {
  const server=fakeServer(), s=await createSecret();
  const client=new VaultSession(s,server.post);
  await client.stage([create]); server.failNext();
  await assert.rejects(client.sync(),/UNAVAILABLE/);
  assert.equal(client.pending,1); assert.equal(client.state,null); assert.equal(client.creating,true);
  assert.equal(client.link,shareLink(s));
  await client.sync();
  assert.equal(server.writes.length,1); assert.equal(client.pending,0); assert.equal(client.creating,false); assert.equal(client.state.title,create.title);
  await client.stage([add]); server.hideAck();
  await assert.rejects(client.sync(),/ACK_MISSING/);
  assert.equal(client.pending,1); assert.equal(client.state.items.length,0);
  const attempted=server.writes.at(-1);
  server.showAck();
  await client.sync();
  assert.deepEqual(server.writes.at(-1),attempted);
  assert.equal(client.pending,0); assert.equal(client.state.items.length,1);
  server.rollback();
  await assert.rejects(client.sync(),/HISTORY_CHANGED/);
  assert.equal(client.count,2); assert.equal(client.state.items.length,1);
});

test("two clients, last server order wins, clear pending after acknowledgement", async () => {
  const server=fakeServer(), s=await createSecret();
  const a=new VaultSession(s,server.post), b=new VaultSession(await openShareLink(a.link),server.post);
  await a.stage([create]); await a.sync(); await b.sync();
  await a.stage([add]); await a.sync(); await b.sync();
  await b.stage([{type:"check",itemId,checked:true}]); await a.stage([{type:"rename",title:"Другой"}]);
  await a.sync(); await b.sync(); await a.sync();
  assert.deepEqual(a.state,b.state); assert.equal(a.state.title,"Другой"); assert.equal(a.state.items[0].checked,true);
  await a.stage([{type:"remove",itemId}]); await a.sync(); await b.sync();
  assert.equal(b.state.items.length,0); assert.equal(a.pending,0);
});

test("transport sends only opaque JSON with no-store, no referrer and no redirects",async()=>{
  const old=globalThis.fetch;
  try {
    const s=await createSecret(), op=await encryptOperation(s,create);
    globalThis.fetch=async (url,options)=>{
      assert.equal(url,VAULT_PATH);
      assert.equal(options.cache,"no-store"); assert.equal(options.redirect,"error");
      assert.equal(options.credentials,"omit"); assert.equal(options.referrerPolicy,"no-referrer");
      assert.equal(options.body.includes(s.encodedKey),false);
      assert.equal(options.body.includes(create.title),false);
      return handleVaultApi(new Request("https://kupim.grok.me"+url,options),{
        create:async(key,received)=>{
          assert.equal(key,s.id); assert.deepEqual(received,op); return "ok";
        }
      });
    };
    await vaultTransport(VAULT_PATH)({action:"create",key:s.id,...op});
  }finally{globalThis.fetch=old;}
});
