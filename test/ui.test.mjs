import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {normalize} from '../lib/model.mjs';
test('render both slot checker views and verify teacher selection does not change availability markup',async()=>{
 const nodes=new Map(),listeners={};
 const el=s=>{if(!nodes.has(s))nodes.set(s,{innerHTML:'',textContent:'',hidden:false,style:{},classList:{remove(){},toggle(){}}});return nodes.get(s)};
 const prev={document:globalThis.document,window:globalThis.window,fetch:globalThis.fetch,setInterval:globalThis.setInterval};
 globalThis.document={querySelector:el,addEventListener:(name,fn)=>{listeners[name]=fn},activeElement:null};
 globalThis.window={scrollTo(){}};
 const data=normalize(JSON.parse(readFileSync(new URL('../lib/snapshot.json',import.meta.url))));
 globalThis.fetch=async()=>({ok:true,json:async()=>({...data,mode:'snapshot',demoCapacity:1,admin:false})});
 globalThis.setInterval=()=>0;
 try{
  await import('../public/app.js');
  await new Promise(r=>setImmediate(r));
  const click=async dataset=>listeners.click({target:{closest:()=>({dataset,id:''})}});
  await click({page:'slots'});let html=el('#app').innerHTML;
  assert.match(html,/Date-wise availability/);assert.match(html,/Teacher-wise routine/);assert.doesNotMatch(html,/id="slotTeacher"/);
  listeners.change({target:{id:'day',value:'2026-12-30'}});html=el('#app').innerHTML;
  assert.match(html,/30 Dec 2026 · Slot breakdown/);
  assert.match(html,/8:30 PM<\/strong><span class="tag green">1 free<\/span>/);
  assert.match(html,/4 \/ 5<\/strong> booked/);
  assert.equal((html.match(/CHSC27SMPEco004/g)||[]).length,1);
  assert.match(html,/মানবিক বিভাগ/);assert.match(html,/ব্যবসায় শিক্ষা বিভাগ/);assert.doesNotMatch(html,/undefined \/ /);
  await click({slotView:'teacher'});listeners.change({target:{id:'month',value:'2027-01'}});html=el('#app').innerHTML;
  assert.match(html,/id="slotTeacher"/);assert.doesNotMatch(html,/id="day"/);
  const availBefore=html.slice(html.indexOf('January 2027 · Overall availability'));
  listeners.change({target:{id:'slotTeacher',value:'Abdullah Al Mahin'}});html=el('#app').innerHTML;
  assert.match(html,/Abdullah Al Mahin · January 2027/);assert.match(html,/5 unique classes across the three programs/);
  assert.equal((html.match(/data-slot-change=/g)||[]).length,5);
  assert.equal(html.slice(html.indexOf('January 2027 · Overall availability')),availBefore);
  assert.doesNotMatch(html,/Teacher busy|undefined \/ /);
 }finally{for(const [k,v] of Object.entries(prev))globalThis[k]=v}
});
