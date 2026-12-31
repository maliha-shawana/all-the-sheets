import {createHash} from 'node:crypto';
import {TRACKS,TIMES,CAPACITIES,daySlots,uniqueSessions,teacherKey} from '../public/schedule.js';
export {TRACKS,TIMES,daySlots,uniqueSessions,teacherKey};
export const labels={'16:30':'4:30 PM','18:30':'6:30 PM','20:30':'8:30 PM'};
export const text=x=>String(x??'').trim();
const norm=x=>text(x).normalize('NFKC').toLowerCase().replace(/[০-৯]/g,c=>'০১২৩৪৫৬৭৮৯'.indexOf(c)).replace(/য়/g,'য়').replace(/ড়/g,'ড়').replace(/ঢ়/g,'ঢ়').replace(/[^\p{L}\p{N}\p{M}]/gu,'');
const hash=(...a)=>createHash('sha256').update(a.map(text).join('|')).digest('hex').slice(0,24);
export function date(v){
 if(typeof v==='number'&&v>=20000&&v<80000)return new Date(Math.round(v-25569)*86400000).toISOString().slice(0,10);
 const s=text(v);if(/^\d{4}-\d{2}-\d{2}/.test(s))return s.slice(0,10);
 if(!s||!/[0-9]{4}/.test(s))return '';let d=new Date(s);return isNaN(d)?'':d.toISOString().slice(0,10);
}
export function time(v){
 if(typeof v==='number'&&v>=0&&v<1){let n=Math.round(v*1440)%1440;return String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0')}
 let s=text(v).match(/(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?/i);if(!s)return '';
 let h=+s[1];if(s[3])h=h%12+(s[3].toLowerCase()==='pm'?12:0);return String(h).padStart(2,'0')+':'+s[2];
}
export const tbl=(raw,k)=>raw[k]||[];
const link=x=>!!text(x)&&!['na','n/a','-','pending','none'].includes(text(x).toLowerCase());
const partless=x=>text(x).replace(/\s*[-–—]?\s*\(?\s*(?:part|পর্ব)\s*[-:]?\s*[0-9০-৯]+\s*\)?\s*$/i,'').trim();
const subjectClean=x=>text(x).replace(/\s*\(C\d+\)\s*$/i,'').trim();
const subjKey=x=>norm(subjectClean(x)).replace(/highermath|hmaths?|maths?/g,'math').replace(/1stpaper|2ndpaper/g,'');
const paperKey=x=>norm(subjectClean(x)).replace(/highermath|hmaths?/g,'math');
const chKey=x=>norm(partless(x));
const chapterNo=x=>text(x).replace(/[০-৯]/g,c=>'০১২৩৪৫৬৭৮৯'.indexOf(c)).match(/(?:অধ্যা[য়য়য]|chapter)\s*0*(\d+)/i)?.[1]||'';
const sameChapter=(a,b)=>{let x=chKey(a),y=chKey(b);return !!x&&!!y&&(x===y||(Math.min(x.length,y.length)>12&&(x.includes(y)||y.includes(x))))};
export function normalize(raw,admin=false){
 let classes=[], warnings=[];
 for(const tab of ['HSC 27','HSC 27 SMP','HSC 28','Demo class','Q&A']){
  for(const [i,r] of tbl(raw,tab).entries()){
   if(!i)continue;let item;
   if(tab==='HSC 27')item={code:r[0],date:date(r[3]),time:time(r[4]),course:'HSC 27 OB',subject:r[5]||r[2],chapter:r[6],topic:r[7],mapping:'',teacher:r[8],teacher2:r[9]};
   else if(tab==='Demo class')item={date:date(r[1]),time:time(r[2]),course:'Demo class',subject:r[4],topic:r[7],teacher:r[5]};
   else if(tab==='Q&A')item={date:date(r[4]),time:time(r[5]),course:r[0],subject:r[1],topic:r[6],teacher:r[2],classLink:r[7]};
   else item={code:r[0],date:date(r[2]),time:time(r[3]||r[4]),course:r[5],subject:r[6],chapter:r[7],topic:r[8],mapping:r[9],teacher:r[10],teacher2:r[11]};
   if(!item.date||(!item.subject&&!item.teacher&&!item.topic))continue;
   Object.keys(item).forEach(k=>item[k]=text(item[k]));
   item={...item,track:tab, id:hash(tab,item.code||[item.date,item.time,item.subject,item.teacher,item.topic].join('|')),row:i+1};
   classes.push(item);if(!item.time)warnings.push({type:'Missing start time',date:item.date,track:tab,subject:item.subject});
  }
 }
 const shoots=[];
 for(const [kind,tab,si,pi] of [['STEM','One Shot- STEM',3,4],['Non-STEM','One Shot-NonSTEM',5,6]]){
  const opsTab=kind==='STEM'?'OPS Record Shoot S':'OPS Record Shoot NS';
  let ops=tbl(raw,opsTab).slice(1).filter(r=>r[0]&&r[1]).map(r=>({subject:text(r[0]),chapter:text(r[1]),teacher:text(r[2]),date:date(r[3]),start:time(r[4]),end:time(r[5]),nas:text(r[6])}));
  for(const r of tbl(raw,tab).slice(1)){
   if(!text(r[0])||!text(r[1]))continue;
   let parts=[];for(let j=pi;j<r.length;j+=3){let d=date(r[j]);if(d||time(r[j+1])||time(r[j+2]))parts.push({part:1+(j-pi)/3,date:d,start:time(r[j+1]),end:time(r[j+2])})}
   let sorted=parts.map(p=>p.date).filter(Boolean).sort(),last=sorted.at(-1)||'',done=norm(r[si])==='done';
   let matching=ops.filter(o=>paperKey(o.subject)===paperKey(r[0])&&sameChapter(o.chapter,r[1]));
   let final=matching.filter(o=>o.date===last).sort((a,b)=>a.end.localeCompare(b.end)).at(-1);
   let nas=final?.nas||'',rawReady=link(nas);
   let factoryMatches=[];
   for(const ftab of ['CF input','Content Factory'])for(const f of tbl(raw,ftab).slice(2)){
     if(!norm(f[0]).includes('oneshot')||subjKey(f[2])!==subjKey(r[0]))continue;
     // Require matching paper when CF title includes a paper; chapter title must match.
     let title=[f[8],f[9],f[10]].filter(Boolean).join(' '),pk=paperKey(r[0]);
     let pp=norm(title).match(/([12])(?:st|nd)paper/);
     if(pp&&!pk.includes(pp[0]))continue;
     if(![f[8],f[9],f[10]].some(v=>sameChapter(v,r[1])))continue;
     factoryMatches.push({tab:ftab,nas:text(f[27]),delivery:text(f[42]),edit:text(f[38]),upload:text(f[31]),project:text(f[0])});
   }
   let delivered=factoryMatches.some(f=>link(f.delivery)),uploaded=factoryMatches.some(f=>norm(f.upload)==='done'),alreadyInput=factoryMatches.some(f=>link(f.nas));
   let state=done?(uploaded?'uploaded':delivered?'ready':rawReady?'edit':'missingNas'):(sorted.length?'ongoing':'notStarted');
   let id=hash(kind,r[0],r[1]);shoots.push({id,kind,subject:text(r[0]),chapter:text(r[1]),teacher:text(r[2]),status:text(r[si]),parts,last,first:sorted[0]||'',state,rawReady,alreadyInput,matchedOps:matching.length, ...(admin?{nas,delivery:factoryMatches.find(f=>link(f.delivery))?.delivery||'',factoryMatches}: {})});
  }
 }
 const teachers=new Map();for(const c of classes)for(const t of [c.teacher,c.teacher2])if(t)teachers.set(teacherKey(t),t);
 for(const s of shoots)if(s.teacher)teachers.set(teacherKey(s.teacher),s.teacher);
 return {classes,shoots,teachers:[...teachers.values()].sort((a,b)=>a.localeCompare(b)),warnings};
}
export function capacities(){return Object.fromEntries(Object.entries(CAPACITIES).map(([k,v])=>[k,[...v]]))}
export function alignment(r){const a=r.previous||{},b=r.updated||{};let fields=x=>[x.date,x.time,x.course,x.subject,x.topic,x.teacher,x.teacher2,x.teacher3];return [...fields(a),r.changeType,...fields(b),'Shawana Maliha','',(r.reason||'')+(a.mapping!==b.mapping?' | Topic mapping: '+text(a.mapping)+' → '+text(b.mapping):'')+(a.chapter!==b.chapter?' | Chapter: '+text(a.chapter)+' → '+text(b.chapter):''),'Confirm','','','','','','','','',''].map(text)}
export function cfRow(s,uploadDate='',uploadTime='19:00'){
 const row=Array(46).fill('');let base=subjectClean(s.subject).replace(/\s+[12](?:st|nd) Paper/i,'').trim();
 Object.assign(row,{0:s.kind==='STEM'?'HSC 27 OB Oneshot':'HSC OB Oneshot',1:'All HSC',2:base,3:s.teacher,4:'Pending',5:uploadDate,6:uploadTime,7:'[10MS] Web/App',8:subjectClean(s.subject)+' - '+s.chapter,9:chapterNo(s.chapter)||'N/A',10:s.chapter,14:'N/A',15:'Pending',16:'Teacher',22:'Class Ops',23:'Done',24:s.last,27:s.nas||'',29:'N/A',31:'Pending',32:'Pending',38:'Pending',39:'Pending'});return row;
}
