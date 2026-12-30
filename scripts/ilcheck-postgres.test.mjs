// Run in the original Grok workspace after applying this overlay and npm ci.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { handleApi } from '../src/lib/ilcheck-api.ts';
import { makeStore } from '../src/lib/ilcheck-store.ts';
test('PGlite: real migration, legacy access, idempotency, scoped mutations and delete wins',async()=>{
 const db=new PGlite();
 await db.waitReady;
 try {
  for(const name of ['0002_lists.sql','0003_link_and_tasks.sql']) await db.exec(await readFile(new URL('../migrations/'+name,import.meta.url),'utf8'));
  await db.query("insert into lists(id,title,kind,slug) values('legacyId123','Старый','tasks','old-link')");
  await db.query("insert into items(id,list_id,name,position) values('legacyItem123','legacyId123','Старый пункт',1)");
  await db.exec(await readFile(new URL('../migrations/0004_ilcheck_sync.sql',import.meta.url),'utf8'));
  const sql={query:async(...args)=>(await db.query(...args)).rows};
  const store=makeStore(sql);
  const post=async(body)=>handleApi(new Request('https://kupim.grok.me/api/ilcheck/v1',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}),store);
  const call=async(body,status=200)=>{const r=await post(body);const out=await r.json();assert.equal(r.status,status,JSON.stringify(out));return out;};
  let list=(await call({action:'get',key:'old-link'})).list;
  assert.equal(list.items[0].name,'Старый пункт');
  const id='a'.repeat(32), id2='b'.repeat(32), item='c'.repeat(32);
  const op=(n)=>n.toString(16).padStart(32,'0');
  const create={action:'create',key:id,opId:op(1),kind:'shop',title:'Новый'};
  await call(create);await call(create);
  await call({...create,opId:op(2)},409);
  await call({...create,title:"Другой"},409);
  await call({...create,key:id2,opId:op(3)});
  const mutation=(key,opId,operation)=>({action:'apply',key,opId:op(opId),operation});
  const add=mutation(id,4,{type:'add',itemId:item,name:'Молоко',qty:'1.5',unit:'л',checked:false});
  await call(add);await call(add);
  await call({...add,operation:{...add.operation,name:'Подмена'}},409);
  await call(mutation(id2,5,{type:'check',itemId:item,checked:true}));
  list=(await call({action:'get',key:id})).list;
  assert.equal(list.items.length,1);assert.equal(list.items[0].checked,false);
  await call(mutation(id,6,{type:'check',itemId:item,checked:true}));
  await call(mutation(id,6,{type:'check',itemId:item,checked:true}));
  assert.equal((await call({action:'get',key:id})).list.items[0].checked,true);
  // Simulate PWA edit on the same legacy tables.
  await db.query("update items set qty='3' where id=$1",[item]);
  assert.equal((await call({action:'get',key:id})).list.items[0].qty,'3');
  await call(mutation(id,7,{type:'remove',itemId:item}));
  await call(mutation(id,8,{type:'edit',itemId:item,name:'Нельзя воскресить',qty:'1',unit:'шт'}));
  assert.equal((await call({action:'get',key:id})).list.items.length,0);
  assert.equal((await db.query("select count(*)::int as n from ilcheck_ops where list_id=$1",[id])).rows[0].n,4);
  await db.query("delete from lists where id=$1",[id]);
  await call(create,409);
  await call({action:'get',key:id},404);
 }finally{await db.close();}
});
