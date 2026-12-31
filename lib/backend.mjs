import { readFile,appendFile } from 'node:fs/promises';
import { createSign,createHmac,timingSafeEqual,randomUUID,createHash } from 'node:crypto';
import { normalize,daySlots,alignment,cfRow,teacherKey,TRACKS,TIMES,text,uniqueSessions } from './model.mjs';
import {canUseSlot,matchesTeacher,hasMonthlySchedule,confirmationRoutine,routineKey,sessionTeachers} from '../public/schedule.js';
const planner=()=>process.env.PLANNER_SPREADSHEET_ID||'1hUIm5fkhfNRe5szxbYUHxYRyaOoQQr6VmeS5ioVXJ3s';
const tabs=['HSC 27','HSC 27 SMP','HSC 28','Demo class','Q&A','One Shot- STEM','One Shot-NonSTEM','OPS Record Shoot S','OPS Record Shoot NS','CF input','Content Factory'];
const live=()=>!!(process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL&&process.env.GOOGLE_PRIVATE_KEY);
const shared=()=>live()&&!!process.env.WORKSPACE_SPREADSHEET_ID;
const demo=()=>1;
const secret=()=>process.env.SESSION_SECRET;
let tokenCache,rawCache,rawAt=0;
const b64=x=>Buffer.from(x).toString('base64url');
async function token(){
 if(tokenCache&&tokenCache.expires>Date.now()+60000)return tokenCache.token;
 const now=Math.floor(Date.now()/1000), claim=b64(JSON.stringify({iss:process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,scope:'https://www.googleapis.com/auth/spreadsheets',aud:'https://oauth2.googleapis.com/token',iat:now,exp:now+3600}));
 const unsigned=b64(JSON.stringify({alg:'RS256',typ:'JWT'}))+'.'+claim;
 const sign=createSign('RSA-SHA256').update(unsigned).sign(process.env.GOOGLE_PRIVATE_KEY.replace(/\\n/g,'\n'),'base64url');
 const r=await fetch('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion:unsigned+'.'+sign})});
 if(!r.ok)throw Error('Google service account authentication failed. Check Vercel credentials.');
 const d=await r.json();tokenCache={token:d.access_token,expires:Date.now()+d.expires_in*1000};return tokenCache.token;
}
async function google(id,path,opts={}){
 const res=await fetch('https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(id)+path,{...opts,headers:{Authorization:'Bearer '+await token(),'Content-Type':'application/json',...opts.headers},cache:'no-store'});
 if(!res.ok)throw Error('Google Sheets returned '+res.status+'. Check spreadsheet sharing and tab names.');
 return res.json();
}
async function raw(force=false){
 if(!force&&rawCache&&Date.now()-rawAt<30000)return rawCache;
 if(live()){
  const p=new URLSearchParams({valueRenderOption:'UNFORMATTED_VALUE',dateTimeRenderOption:'SERIAL_NUMBER'});
  for(const tab of tabs)p.append('ranges',"'"+tab.replace(/'/g,"''")+"'");
  const result=await google(planner(),'/values:batchGet?'+p);
  rawCache=Object.fromEntries(tabs.map((t,i)=>[t,result.valueRanges?.[i]?.values||[]]));
 }else{
  if(process.env.VERCEL&&process.env.ALLOW_SNAPSHOT!=='true')throw Error('Live connection is not configured. Set Google service account variables in Vercel.');
  rawCache=JSON.parse(await readFile(new URL('./snapshot.json',import.meta.url),'utf8'));
 }
 rawAt=Date.now();return rawCache;
}
const stateFile=new URL('../.local-state.json',import.meta.url);
async function events(){
 if(shared()){
 const x=await google(process.env.WORKSPACE_SPREADSHEET_ID,'/values/'+encodeURIComponent("'Events'!A2:D"));
 return (x.values||[]).flatMap(r=>{try{return [JSON.parse(r[3])]}catch{return []}});
 }
 if(process.env.VERCEL)return [];
 try{return (await readFile(stateFile,'utf8')).split('\n').filter(Boolean).map(x=>JSON.parse(x))}catch(e){if(e.code==='ENOENT')return [];throw e}
}
async function append(e){
 if(shared()){
  await google(process.env.WORKSPACE_SPREADSHEET_ID,'/values/'+encodeURIComponent("'Events'!A:D")+':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS',{method:'POST',body:JSON.stringify({values:[[e.time,e.type,e.id,JSON.stringify(e)]]})});
 }else{
  if(process.env.VERCEL)throw Error('Shared request storage is not configured. Set WORKSPACE_SPREADSHEET_ID.');
  await appendFile(stateFile,JSON.stringify(e)+'\n',{mode:0o600});
 }
}
function newEvent(type,data){return {id:randomUUID(),type,time:new Date().toISOString(),...data}}
function isAdmin(req){
 if(!secret())return false;let match=(req.headers.cookie||'').match(/(?:^|;\s*)ats_session=([^;]+)/);if(!match)return false;
 let [payload,signature]=match[1].split('.');if(!payload||!signature)return false;
 let expected=createHmac('sha256',secret()).update(payload).digest('base64url');
 try{return timingSafeEqual(Buffer.from(signature),Buffer.from(expected))&&JSON.parse(Buffer.from(payload,'base64url')).exp>Date.now()}catch{return false}
}
function session(){const p=b64(JSON.stringify({exp:Date.now()+8*3600000,nonce:randomUUID()}));return p+'.'+createHmac('sha256',secret()).update(p).digest('base64url')}
function equal(a,b){const h=v=>createHash('sha256').update(v).digest();return timingSafeEqual(h(a),h(b))}
function json(res,status,value){res.statusCode=status;res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('Cache-Control','no-store');res.end(JSON.stringify(value))}
let attempts=new Map();
async function body(req){if(req.body&&typeof req.body==='object')return req.body;if(typeof req.body==='string'){if(req.body.length>30000)throw Error('Request too large');return JSON.parse(req.body)}let s='';for await(const c of req){s+=c;if(s.length>30000)throw Error('Request too large')}return s?JSON.parse(s):{}}
const fields=['date','time','topic','mapping','teacher','teacher2','subject','course','chapter'];
const changes={date:'Date Change',time:'Time Change',topic:'Topic Change',mapping:'Topic Mapping Change',teacher:'Teacher Change',teacher2:'Teacher 2 Change',subject:'Subject Change',course:'Course Change',chapter:'Chapter Change'};
function requestState(es){let status=new Map(es.filter(e=>e.type==='resolution').map(e=>[e.requestId,e.status]));return es.filter(e=>['request','confirmation'].includes(e.type)).map(e=>({...e,status:status.get(e.id)||'Pending',alignment:e.type==='request'&&e.scope!=='routine'?alignment(e):undefined})).reverse()}
// Fingerprints pin a confirmation to the actual schedule the teacher reviewed.
const routineVersion=c=>createHash('sha256').update(JSON.stringify([
 routineKey(c),c.course,c.subject,c.chapter,c.topic,c.mapping,sessionTeachers(c).map(teacherKey).sort()
])).digest('hex');
function routineVersions(classes){
 return Object.fromEntries(uniqueSessions(classes).map(c=>[routineKey(c),routineVersion(c)]));
}
function routineConfirmed(es){
 const statuses=new Map(es.filter(e=>e.type==='resolution').map(e=>[e.requestId,e.status]));
 const result=Object.create(null);
 for(const e of es){
  if(e.type!=='confirmation'||e.scope!=='routine'||statuses.get(e.id)==='Declined')continue;
  const k=teacherKey(e.teacher);if(!result[k])result[k]=new Set();
  for(const v of e.versions||[])result[k].add(v);
 }
 return Object.fromEntries(Object.entries(result).map(([k,v])=>[k,[...v]]));
}
function stateMap(data){return Object.fromEntries([...uniqueSessions(data.classes.filter(c=>c.date>='2027-01-01')).map(c=>['class:'+c.id,{label:c.subject+' · '+c.teacher,date:c.date,time:c.time,topic:c.topic,mapping:c.mapping,teacher:c.teacher,teacher2:c.teacher2,course:c.course}]),...data.shoots.map(s=>['shoot:'+s.id,{label:s.subject+' · '+s.chapter,state:s.state,last:s.last,teacher:s.teacher,status:s.status,rawReady:s.rawReady,alreadyInput:s.alreadyInput}])])}
async function checkpoint(data,es){
 let prev=Object.assign({},...es.filter(e=>e.type==='baseline').slice(-100).filter(e=>e.group===es.filter(x=>x.type==='baseline').at(-1)?.group).map(e=>e.items));
 let current=stateMap(data),diff=[];
 if(Object.keys(prev).length){for(const [k,v] of Object.entries(current)){if(!prev[k])diff.push({kind:'Added',label:v.label});else if(JSON.stringify(prev[k])!==JSON.stringify(v))diff.push({kind:'Changed',label:v.label,before:prev[k],after:v})}for(const [k,v] of Object.entries(prev))if(!current[k])diff.push({kind:'Removed',label:v.label})}
 if(Object.keys(prev).length&&!diff.length)return [];
 let group=randomUUID(),items={},n=0;for(const [k,v] of Object.entries(current)){if(n+JSON.stringify(v).length>25000){await append(newEvent('baseline',{group,items}));items={};n=0}items[k]=v;n+=JSON.stringify(v).length+k.length+8}await append(newEvent('baseline',{group,items}));
 // Save notification records for later admin sessions.
 for(const d of diff.slice(0,250))await append(newEvent('sheetChange',{change:d}));
 return diff;
}
export default async function handler(req,res){
 try{
  const url=new URL(req.url,'http://localhost'),op=url.searchParams.get('op')||'data',admin=isAdmin(req);
  if(req.method==='GET'&&op==='cron'){
   const supplied=text(req.headers.authorization);if(!process.env.CRON_SECRET||!equal(supplied,'Bearer '+process.env.CRON_SECRET))return json(res,401,{error:'Cron authorization required.'});
   if(!shared())return json(res,503,{error:'Shared storage or live source unavailable.'});
   const d=normalize(await raw(true),true),es=await events(),diff=await checkpoint(d,es);return json(res,200,{ok:true,changes:diff.length})
  }
  if(req.method==='GET'&&op==='data'){
   const d=normalize(await raw(url.searchParams.get('refresh')==='1'),false);
   let confirmed={},routineStatusUnavailable=false;
   try{confirmed=routineConfirmed(await events())}catch{routineStatusUnavailable=true}
   return json(res,200,{...d,routineVersions:routineVersions(d.classes),routineConfirmed:confirmed,routineStatusUnavailable,mode:live()?'live':'snapshot',syncedAt:new Date(rawAt).toISOString(),demoCapacity:demo(),shared:shared(),admin});
  }
  if(req.method==='POST'&&op==='login'){
   const ip=text(req.headers['x-forwarded-for']||req.socket?.remoteAddress).split(',')[0],a=attempts.get(ip)||{count:0,start:Date.now()};if(Date.now()-a.start>15*60000){a.count=0;a.start=Date.now()}if(a.count>=8)return json(res,429,{error:'Try again in 15 minutes.'});
   const b=await body(req);if(!secret()||!process.env.ADMIN_PASSWORD)return json(res,503,{error:'Set ADMIN_PASSWORD and SESSION_SECRET on the server first.'});
   if(typeof b.password!=='string'||!equal(b.password,process.env.ADMIN_PASSWORD)){a.count++;attempts.set(ip,a);return json(res,401,{error:'Incorrect admin key.'})}
   attempts.delete(ip);res.setHeader('Set-Cookie','ats_session='+session()+'; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800'+(process.env.VERCEL?'; Secure':''));return json(res,200,{ok:true})
  }
  if(req.method==='POST'&&op==='logout'){res.setHeader('Set-Cookie','ats_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');return json(res,200,{ok:true})}
  if(req.method==='POST'&&['confirmRoutine','requestRoutine'].includes(op)){
   const b=await body(req),teacher=text(b.teacher),month=text(b.month),program=text(b.program)||'all',qa=b.kind==='qa';
   if(!['class','qa'].includes(b.kind)||!teacher||!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))return json(res,400,{error:'Select a valid month and teacher.'});
   const d=normalize(await raw(true)),list=confirmationRoutine(d.classes,month,qa,teacher,program);
   if(!list.length)return json(res,400,{error:'No assigned classes in this routine.'});
   const versions=list.map(routineVersion).sort(),reviewed=Array.isArray(b.versions)?[...b.versions].sort():[];
   if(JSON.stringify(versions)!==JSON.stringify(reviewed))return json(res,409,{error:'The schedule has changed. Refresh and review the latest routine before submitting.'});
   const es=await events(),confirmed=new Set(routineConfirmed(es)[teacherKey(teacher)]||[]);
   const meta={scope:'routine',teacher,kind:b.kind,month,program,count:list.length,versions,
    previous:{date:month,course:program==='all'?(qa?'All Q&A programs':'All class programs'):program,subject:list.length+' scheduled '+(qa?'sessions':'classes'),teacher,topic:'Monthly routine · '+list[0].date+' to '+list.at(-1).date}};
   if(op==='confirmRoutine'){
    if(!versions.every(v=>confirmed.has(v)))await append(newEvent('confirmation',{...meta,changeType:'Routine confirmed',reason:'Teacher confirmed the selected monthly routine.'}));
    return json(res,200,{ok:true,versions});
   }
   const reason=text(b.reason);
   if(!reason||reason.length>2000)return json(res,400,{error:'Describe the requested changes (maximum 2,000 characters).'});
   await append(newEvent('request',{...meta,changeType:'Monthly routine change request',reason}));
   return json(res,200,{ok:true});
  }
  if(req.method==='POST'&&['request','confirm'].includes(op)){
   const b=await body(req),d=normalize(await raw(true)),isShoot=b.kind==='shoot',source=isShoot?d.shoots.find(x=>x.id===b.id):uniqueSessions(d.classes).find(x=>b.routineKey?routineKey(x)===b.routineKey:x.id===b.id);
   if(!source)return json(res,400,{error:'Selected class or shoot no longer exists. Refresh and try again.'});
   const teacher=text(b.teacher);if(!teacher||!matchesTeacher(source,teacher))return json(res,400,{error:'Select a teacher assigned to this class.'});
   if(op==='confirm'){const existing=(await events()).some(e=>e.type==='confirmation'&&e.previous?.id===source.id&&teacherKey(e.teacher)===teacherKey(teacher));if(existing)return json(res,200,{ok:true,alreadyConfirmed:true});await append(newEvent('confirmation',{teacher,kind:b.kind||'class',previous:source,changeType:'Confirmed',reason:'Teacher confirmed schedule'}));return json(res,200,{ok:true})}
   let reason=text(b.reason);if(!reason||reason.length>2000)return json(res,400,{error:'Please provide a reason (maximum 2,000 characters).'});
   let previous=isShoot?{date:source.parts.find(p=>p.part===Number(b.part))?.date,time:source.parts.find(p=>p.part===Number(b.part))?.start,course:'One Shot '+source.kind,subject:source.subject,topic:source.chapter+' · Part '+b.part,teacher:source.teacher}:source;
   if(isShoot&&!previous.date)return json(res,400,{error:'Select a scheduled shoot part.'});
   let updated={...previous};let changed=[];for(const f of fields){if(b.updated?.[f]!==undefined&&text(b.updated[f])!==text(previous[f])){if(text(b.updated[f]).length>2000)throw Error('Input too long');updated[f]=text(b.updated[f]);changed.push(f)}}
   if(!changed.length)return json(res,400,{error:'Enter at least one changed field.'});
   if(changed.includes('date')&&!/^\d{4}-\d{2}-\d{2}$/.test(updated.date))return json(res,400,{error:'Choose a valid date.'});
   if(changed.includes('time')&&!/^\d{2}:\d{2}$/.test(updated.time))return json(res,400,{error:'Choose a valid time.'});
   if(!isShoot&&TRACKS.includes(source.track)&&(changed.includes('date')||changed.includes('time')||changed.includes('teacher'))){
    const slot=daySlots(d.classes,updated.date,updated.teacher,demo(),source.id).find(s=>s.time===updated.time);
    if(!hasMonthlySchedule(d.classes,updated.date.slice(0,7))||!canUseSlot(slot,source.track))return json(res,409,{error:'Selected time has no verified overall capacity. Choose another slot.'});
    if(slot.conflict)return json(res,409,{error:'The selected teacher already has a class at this time. Choose another slot.'});
   }
   await append(newEvent('request',{teacher,kind:b.kind||'class',sourceId:source.id,previous,updated,changeType:changed.map(f=>changes[f]).join(' + '),reason}));return json(res,200,{ok:true})
  }
  if(!admin)return json(res,401,{error:'Admin login required.'});
  if(req.method==='GET'&&op==='admin'){
   const d=normalize(await raw(url.searchParams.get('refresh')==='1'),true),es=await events();
   const copied=new Set(es.filter(e=>e.type==='cfCopied').map(e=>e.shootId));
   return json(res,200,{requests:requestState(es),changes:es.filter(e=>e.type==='sheetChange').reverse(),shoots:d.shoots.map(s=>({...s,copied:copied.has(s.id),cfRow:cfRow(s)})),baseline:es.some(e=>e.type==='baseline'),shared:shared()});
  }
  if(req.method==='POST'&&op==='sync'){const d=normalize(await raw(true),true),es=await events();let diff=await checkpoint(d,es);return json(res,200,{ok:true,changes:diff.length})}
  if(req.method==='POST'&&op==='resolve'){let b=await body(req),es=await events();if(!es.some(e=>e.id===b.id&&['request','confirmation'].includes(e.type))||!['Applied','Declined','Pending'].includes(b.status))throw Error('Invalid request/status');await append(newEvent('resolution',{requestId:b.id,status:b.status}));return json(res,200,{ok:true})}
  if(req.method==='POST'&&op==='copied'){let b=await body(req),d=normalize(await raw(true),true);if(!d.shoots.some(s=>s.id===b.id&&s.rawReady))throw Error('Chapter not ready for CF input');await append(newEvent('cfCopied',{shootId:b.id}));return json(res,200,{ok:true})}
  return json(res,404,{error:'Not found'});
 }catch(e){console.error(e.message);return json(res,500,{error:e.message||'Workspace error'})}
}
