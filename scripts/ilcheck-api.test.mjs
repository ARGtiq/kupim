import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handleApi } from '../src/lib/ilcheck-api.ts';

const id = 'a'.repeat(32);
const item = 'b'.repeat(32);
const op = 'c'.repeat(32);
const calls = [];
const store = {
  async get(key) { calls.push(['get', key]); return key === id || key === 'legacy' ? {id,kind:'shop',title:'Тест',items:[],slug:null} : null; },
  async create(key, operationId, title, kind) { calls.push(['create',key,operationId,title,kind]); return true; },
  async apply(key, operationId, operation) { calls.push(['apply',key,operationId,operation]); return 'ok'; },
};
const req = (body, method='POST', headers={'content-type':'application/json'}) => new Request('https://kupim.grok.me/api/ilcheck/v1', {method,headers,...(method==='POST'?{body:JSON.stringify(body)}:{})});
test('version handshake, no-store', async () => {
  const r = await handleApi(req({action:'ping'}), store);
  assert.equal(r.status,200); assert.equal((await r.json()).version,1); assert.equal(r.headers.get('cache-control'),'no-store');
});
test('only POST JSON; reject enumeration and invalid key', async()=>{
  for (const [request,status] of [[req({},'GET'),405],[req({action:'list'}),400],[req({action:'get',key:'../secret'}),400],[req({action:'ping'},'POST',{'content-type':'text/plain'}),415]]) {
    assert.equal((await handleApi(request, store)).status,status);
  }
});
test('resolves canonical and legacy key, absent is 404',async()=>{
  for (const key of [id,'legacy']) assert.equal((await (await handleApi(req({action:'get',key}),store)).json()).list.id,id);
  assert.equal((await handleApi(req({action:'get',key:'missing'}),store)).status,404);
});
test('idempotent create contract requires strong client token and op id',async()=>{
  assert.equal((await handleApi(req({action:'create',key:'short',opId:op,title:'X',kind:'shop'}),store)).status,400);
  const r=await handleApi(req({action:'create',key:id,opId:op,title:'  Дом  ',kind:'shop'}),store);
  assert.equal(r.status,200);assert.deepEqual(calls.at(-1),['create',id,op,'Дом','shop']);
});
test('absolute check, scoped item and op id, qty normalization',async()=>{
  let r=await handleApi(req({action:'apply',key:id,opId:op,operation:{type:'check',itemId:item,checked:true}}),store);
  assert.equal(r.status,200);assert.deepEqual(calls.at(-1),['apply',id,op,{type:'check',itemId:item,checked:true}]);
  r=await handleApi(req({action:'apply',key:id,opId:op,operation:{type:'add',itemId:item,name:'Молоко',qty:'1.0',unit:'л',checked:false}}),store);
  assert.equal(r.status,200);assert.equal(calls.at(-1)[3].qty,'1');
});
test('reject malformed or destructive global operation',async()=>{
  for (const operation of [{type:'deleteList'},{type:'check',itemId:item,checked:'yes'},{type:'add',itemId:item,name:'X',qty:'0',unit:'шт',checked:false},{type:'remove',itemId:'/'},{type:'edit',itemId:item,name:'X',qty:'10',unit:'руб'}]) {
    assert.equal((await handleApi(req({action:'apply',key:id,opId:op,operation}),store)).status,400);
  }
});
test('conflicts not reported as success; server errors sanitized',async()=>{
 const base={action:'apply',key:id,opId:op,operation:{type:'remove',itemId:item}};
 assert.equal((await handleApi(req(base),{...store,apply:async()=> 'conflict'})).status,409);
 assert.equal((await handleApi(req(base),{...store,apply:async()=> 'missing'})).status,404);
 let r=await handleApi(req(base),{...store,apply:async()=>{throw new Error('DATABASE_URL=private')}});
 assert.equal(r.status,503); assert.ok(!(await r.text()).includes('private'));
});
