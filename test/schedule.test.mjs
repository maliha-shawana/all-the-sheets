import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {normalize} from '../lib/model.mjs';
import {daySlots,uniqueSessions,monthlyRoutine,canUseSlot,hasMonthlySchedule} from '../public/schedule.js';
const rows=normalize(JSON.parse(readFileSync(new URL('../lib/snapshot.json',import.meta.url)))).classes;
test('Dec 30 8:30 PM regression: Economics duplicate is one class and 1 overall slot remains',()=>{
 const slot=daySlots(rows,'2026-12-30').find(x=>x.time==='20:30');
 assert.equal(slot.capacity,5);assert.equal(slot.used,4);assert.equal(slot.free,1);
 assert.deepEqual(slot.programs.map(p=>p.used),[2,2,0]);
 const eco=slot.occupied.find(c=>c.code==='CHSC27SMPEco004');
 assert.equal(eco.sourceCount,2);assert.equal(eco.courses.length,2);
 assert.ok(eco.course.includes('মানবিক বিভাগ'));assert.ok(eco.course.includes('ব্যবসায় শিক্ষা বিভাগ'));
 assert.equal(canUseSlot(slot,'HSC 27 SMP'),true);assert.equal(canUseSlot(slot,'HSC 28'),true);assert.equal(canUseSlot(slot,'Demo class'),true);
});
test('overall availability independent of selected teacher',()=>{
 const a=daySlots(rows,'2026-12-30'),b=daySlots(rows,'2026-12-30','Md Kaif');
 assert.deepEqual(a.map(s=>[s.free,s.used,s.capacity]),b.map(s=>[s.free,s.used,s.capacity]));
 assert.equal(b[2].conflict,true);
});
test('code-less Demo classes count separately; duplicate code on different dates is not collapsed',()=>{
 const base={track:'HSC 27 SMP',date:'2027-01-03',time:'20:30',code:'X',teacher:'T'};
 const cs=[{...base,course:'Business'},{...base,course:'Humanities'},{...base,date:'2027-01-04'},{...base,track:'Demo class',code:'',row:10},{...base,track:'Demo class',code:'',row:11}];
 assert.equal(uniqueSessions(cs).length,4);assert.equal(daySlots(cs,'2027-01-03')[2].used,3);assert.equal(canUseSlot(daySlots(cs,'2027-01-03')[2],'Demo class'),false);
});
test('teacher routine uses only three tracks, deduplicates, and is sorted by date/time',()=>{
 const r=monthlyRoutine(rows,'2027-01','Abdullah Al Mahin');
 assert.equal(r.length,5);assert.equal(r.filter(c=>c.track==='HSC 28').length,4);assert.equal(r.filter(c=>c.track==='Demo class').length,1);assert.equal(r[0].date,'2027-01-14');
 const eco=monthlyRoutine(rows,'2026-12','Md Kaif').filter(c=>c.code==='CHSC27SMPEco004');assert.equal(eco.length,1);assert.equal(eco[0].courses.length,2);
});
test('January 1 snapshot has no entries and January 2 has 1/2/2 booked',()=>{
 const day1=daySlots(rows,'2027-01-01'),day2=daySlots(rows,'2027-01-02');
 assert.deepEqual(day1.map(s=>s.used),[0,0,0]);assert.deepEqual(day1.map(s=>s.free),[2,6,5]);
 assert.deepEqual(day2.map(s=>s.used),[1,2,2]);assert.deepEqual(day2.map(s=>s.free),[1,4,3]);
 assert.equal(hasMonthlySchedule(rows,'2027-01'),true);
});
test('Demo can use only its single 8:30 place; overflow elsewhere reserves actual capacity',()=>{
 const cs=Array.from({length:3},(_,i)=>({track:'HSC 27 SMP',date:'2027-01-03',time:'20:30',code:'S'+i}));
 cs.push({track:'HSC 28',date:'2027-01-03',time:'20:30',code:'OB'}, {track:'Demo class',date:'2027-01-03',time:'20:30',row:1});
 const slots=daySlots(cs,'2027-01-03');assert.equal(slots[2].used,5);assert.equal(slots[2].free,0);assert.equal(canUseSlot(slots[0],'Demo class'),false);
});
test('reschedule excludes original duplicated coded class exactly once',()=>{
 const from=rows.find(x=>x.code==='CHSC27SMPEco004');
 const s=daySlots(rows,'2026-12-30','',1,from.id)[2];assert.equal(s.used,3);assert.equal(s.free,2);
});
test('missing time and empty month remain unverified',()=>{
 const s=daySlots([{date:'2027-01-01',track:'HSC 28',time:'',code:'N'}],'2027-01-01');
 assert.ok(s.every(x=>x.uncertain));assert.equal(canUseSlot(s[0],'HSC 28'),false);
 assert.equal(hasMonthlySchedule(rows,'2030-01'),false);
});
