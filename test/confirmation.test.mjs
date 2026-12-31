import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,cp,mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {normalize} from '../lib/model.mjs';
import {confirmationRoutine,routineKey,teacherKey} from '../public/schedule.js';

const smp=(code,course,subject,teacher,date='2027-01-03')=>[code,'January',date,'6:30 PM','',course,subject,'Chapter 2','Class title','Mapping',teacher];
const qa=(teacher,link='https://example.com/lesson')=>['HSC 28','Biology',teacher,'','2027-01-05','10:30 PM','Chapter 2',link];
const fixture={
 'HSC 27 SMP':[['header'],smp('E1','Humanities','Economics','Teacher A'),smp('E1','Business','Economics','Teacher A')],
 'HSC 28':[['header'],smp('B1','HSC 28','Biology','Teacher A'),smp('B2','HSC 28','Biology','Teacher B')],
 'Q&A':[['header'],qa('Teacher A'),qa('Teacher B','')],
};
test('confirmation monthly view defaults to all teachers, deduplicates classes and maps H-column links',()=>{
 const d=normalize(fixture);
 const all=confirmationRoutine(d.classes,'2027-01');
 assert.equal(all.length,3);
 assert.equal(confirmationRoutine(d.classes,'2027-01',false,'Teacher A').length,2);
 assert.equal(confirmationRoutine(d.classes,'2027-01',false,'Teacher A','HSC 27 SMP').length,1);
 assert.equal(all.find(c=>c.track==='HSC 27 SMP').course,'Humanities | Business');
 const q=confirmationRoutine(d.classes,'2027-01',true);
 assert.equal(q.length,2);assert.equal(q[0].classLink,'https://example.com/lesson');
 assert.equal(q[1].classLink,'');
 assert.equal(q[0].time,'22:30');
});
test('bulk confirmation persists once, isolates programs and teachers, rejects stale versions and stores detailed requests',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'ats-confirm-'));
 const names=['GOOGLE_SERVICE_ACCOUNT_EMAIL','GOOGLE_PRIVATE_KEY','WORKSPACE_SPREADSHEET_ID','VERCEL','SESSION_SECRET','ADMIN_PASSWORD'];
 const env=Object.fromEntries(names.map(k=>[k,process.env[k]]));for(const k of names)delete process.env[k];
 try{
  await mkdir(join(dir,'lib'));await mkdir(join(dir,'public'));
  for(const path of ['lib/backend.mjs','lib/model.mjs','public/schedule.js','package.json'])await cp(new URL('../'+path,import.meta.url),join(dir,path));
  await writeFile(join(dir,'lib/snapshot.json'),JSON.stringify(fixture));
  const {default:handler}=await import(pathToFileURL(join(dir,'lib/backend.mjs')));
  async function call(op,body,extra=''){
   let response;
   const res={statusCode:200,setHeader(){},end(s){response=JSON.parse(s)}};
   await handler({method:body?'POST':'GET',url:'/api/workspace?op='+op+extra,headers:{},body},res);
   return {code:res.statusCode,body:response};
  }
  let d=(await call('data')).body;
  const list=confirmationRoutine(d.classes,'2027-01',false,'Teacher A','HSC 27 SMP');
  const payload={kind:'class',teacher:'Teacher A',month:'2027-01',program:'HSC 27 SMP',versions:list.map(c=>d.routineVersions[routineKey(c)])};
  assert.equal((await call('confirmRoutine',{...payload,versions:[]})).code,409);
  assert.equal((await call('confirmRoutine',payload)).code,200);
  assert.equal((await call('confirmRoutine',payload)).code,200);
  d=(await call('data')).body;
  assert.deepEqual(d.routineConfirmed[teacherKey('Teacher A')],payload.versions);
  assert.equal(d.routineConfirmed[teacherKey('Teacher B')],undefined);
  assert.equal((await call('requestRoutine',{...payload,reason:'Please move Economics to another time.'})).code,200);
  const q=confirmationRoutine(d.classes,'2027-01',true,'Teacher A');
  const qPayload={kind:'qa',teacher:'Teacher A',month:'2027-01',program:'all',versions:q.map(c=>d.routineVersions[routineKey(c)])};
  assert.equal((await call('confirmRoutine',qPayload)).code,200);
  assert.equal((await call('request',{kind:'qa',id:q[0].id,routineKey:routineKey(q[0]),teacher:'Teacher A',updated:{topic:'Updated topic'},reason:'New chapter'})).code,200);
  const log=(await readFile(join(dir,'.local-state.json'),'utf8')).trim().split('\n').map(JSON.parse);
  assert.equal(log.filter(e=>e.type==='confirmation').length,2);
  assert.equal(log.find(e=>e.scope==='routine'&&e.type==='request').reason,'Please move Economics to another time.');
  assert.equal(log.find(e=>e.sourceId===q[0].id).updated.topic,'Updated topic');
  const changed=structuredClone(fixture);changed['HSC 27 SMP'][1][8]='New title';changed['HSC 27 SMP'][2][8]='New title';
  await writeFile(join(dir,'lib/snapshot.json'),JSON.stringify(changed));
  assert.equal((await call('confirmRoutine',payload)).code,409);
 }finally{
  for(const k of names){if(env[k]===undefined)delete process.env[k];else process.env[k]=env[k]}
  await rm(dir,{recursive:true,force:true});
 }
});
