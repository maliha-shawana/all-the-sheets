import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {normalize} from '../lib/model.mjs';
import {auditSchedule,daySlots,smpGroups,placementError,slotSessionKey} from '../public/schedule.js';
const make=(code,track='HSC 27 SMP',course='Science',teacher='Teacher '+code,time='18:30',extra={})=>({id:code,code,track,course,subject:'Subject '+code,topic:'Topic '+code,teacher,time,date:'2027-01-18',...extra});
const by=(rows,type)=>auditSchedule(rows).filter(i=>i.type===type);
test('6:30 PM shared quota is 5; unused HSC 28 seat is borrowable without a capacity clash',()=>{
 const rows=[make('S1'),make('S2','HSC 27 SMP','Business'),make('S3','HSC 27 SMP','Humanities'),make('O1','HSC 28','OB'),make('O2','HSC 28','OB')];
 const slot=daySlots(rows,'2027-01-18')[1];assert.equal(slot.capacity,5);assert.equal(slot.used,5);assert.equal(slot.free,0);assert.equal(slot.programs[0].over,1);
 assert.equal(auditSchedule(rows).length,0);
 const extra=make('O3','HSC 28','OB');const flags=by([...rows,extra],'capacity');
 assert.equal(flags.length,1);assert.equal(flags[0].sessions.length,6);assert.match(flags[0].detail,/1 extra/);
});
test('same Economics code for humanities and business is one session, not a teacher or group clash',()=>{
 const eco=make('E','HSC 27 SMP','HSC 27 শেষ মুহূর্তের প্রস্তুতি কোর্স [ব্যবসায় শিক্ষা বিভাগ]','Md. Kaif','20:30',{row:10,subject:'Economics'});
 const other={...eco,course:'HSC 27 শেষ মুহূর্তের প্রস্তুতি কোর্স [মানবিক বিভাগ]',row:11};
 assert.equal(auditSchedule([eco,other]).length,0);
 const science=make('P','HSC 27 SMP','বিজ্ঞান বিভাগ','Teacher P','20:30');
 assert.equal(auditSchedule([eco,other,science]).length,0);
 const business=make('A','HSC 27 SMP','ব্যবসায় শিক্ষা বিভাগ','Teacher A','20:30');
 const flag=by([eco,other,business],'group')[0];assert.match(flag.label,/Business Studies/);assert.equal(flag.sessions.length,2);
 assert.deepEqual(flag.sessions.find(c=>c.code==='E').sourceRows,[10,11]);
});
test('BEI course counts as common to all groups and flags only the relevant overlapping group',()=>{
 const common=make('B','HSC 27 SMP','HSC 27 শেষ মুহূর্তের প্রস্তুতি কোর্স [বাংলা, ইংরেজি, ICT]','Teacher B');
 assert.deepEqual(smpGroups(common),['Science','Business Studies','Humanities']);
 const science=make('S','HSC 27 SMP','বিজ্ঞান বিভাগ','Teacher S');
 const flags=by([common,science],'group');assert.equal(flags.length,1);assert.match(flags[0].label,/Science/);
 assert.equal(by([common,make('O','HSC 28','Science','Teacher O')],'group').length,0);
});
test('teacher double-booking spans all three programs and co-teachers; does not count a merged stream twice',()=>{
 const a=make('A','HSC 27 SMP','Science','Md. Abdullah Al Mahin','20:30');
 const b=make('B','HSC 28','OB','Other','20:30',{teacher2:'Abdullah Al Mahin'});
 const c=make('C','Demo class','Demo','Abdullah Al Mahin','20:30');
 const flags=by([a,b,c],'teacher');assert.equal(flags.length,1);assert.equal(flags[0].sessions.length,3);
 assert.equal(by([a,{...b,date:'2027-01-19'}],'teacher').length,0);
 assert.equal(by([a,{...b,time:'18:30'}],'teacher').length,0);
 assert.equal(by([{...a,teacher:'N/A'},{...b,teacher:'N/A',teacher2:''}],'teacher').length,0);
});
test('demo maximum is one at 8:30; missing or unusual start times and unknown group are reviewable',()=>{
 const d1=make('D1','Demo class','Demo','A','20:30'),d2=make('D2','Demo class','Demo','B','20:30');
 assert.equal(by([d1,d2],'capacity').length,1);
 assert.equal(by([{...d1,time:'18:30'}],'capacity').length,1);
 assert.equal(by([make('X','HSC 28','OB','T','19:00')],'schedule').length,1);
 assert.equal(by([make('X','HSC 27 SMP','Unmapped','T')],'schedule').length,1);
 assert.equal(by([{...d1,time:''},{...d2,time:'',teacher:'A'}],'teacher').length,0);
});
test('proposed placement rejects SMP group conflicts and co-teacher conflicts, permits fixes to existing unrelated clashes',()=>{
 const a=make('A','HSC 27 SMP','Science','T','16:30');
 const b=make('B','HSC 27 SMP','Science','Other');
 const c=make('C','HSC 28','OB','Co');
 assert.match(placementError([a,b,c],a,{...a,time:'18:30'}),/SMP group/);
 assert.match(placementError([a,c],a,{...a,time:'18:30',teacher2:'Co'}),/teacher/);
 assert.equal(placementError([a,b],a,{...a,time:'18:30',course:'Humanities'}),'');
 assert.equal(placementError([a,{...b,time:'16:30'}],a,{...a,teacher:'New teacher'}),'');
});
test('dated workbook snapshot reveals capacity and teacher alerts from January onward',()=>{
 const rows=normalize(JSON.parse(readFileSync(new URL('../lib/snapshot.json',import.meta.url)))).classes;
 const flags=auditSchedule(rows).filter(i=>i.date>='2026-12-31');
 assert.equal(flags.filter(i=>i.type==='capacity').length,2);
 assert.equal(flags.filter(i=>i.type==='teacher').length,3);
 assert.deepEqual(flags.filter(i=>i.type==='capacity').map(i=>i.date),['2027-01-18','2027-01-25']);
 assert.equal(new Set(flags.flatMap(i=>i.sessions.map(slotSessionKey))).size,18);
});
