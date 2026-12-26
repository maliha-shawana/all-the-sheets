import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {normalize,date,time,daySlots,alignment,cfRow} from '../lib/model.mjs';
test('Google serial date/time normalized',()=>{assert.equal(date(46388),'2027-01-01');assert.equal(time(16.5/24),'16:30');assert.equal(time('8:30 PM'),'20:30')});
const fixture=JSON.parse(readFileSync(new URL('../lib/snapshot.json',import.meta.url)));
const d=normalize(fixture,true);
test('January schedule from exported workbook',()=>{const c=d.classes.filter(x=>x.date.startsWith('2027-01'));assert.equal(c.filter(x=>x.track==='HSC 27 SMP').length,58);assert.equal(c.filter(x=>x.track==='HSC 28').length,130);assert.equal(c.filter(x=>x.track==='Demo class').length,21);assert.equal(c.filter(x=>x.track==='Q&A').length,0)});
test('shared capacity totals exactly 2 / 6 / 5, including one Demo slot',()=>{
 const slots=daySlots([], '2026-12-30','',3); // stale legacy override ignored
 assert.deepEqual(slots.map(s=>s.capacity),[2,6,5]);
 assert.deepEqual(slots.map(s=>s.free),[2,6,5]);
 assert.deepEqual(slots.map(s=>s.programs.find(p=>p.track==='Demo class').capacity),[0,0,1]);
});
test('overflow consumes shared capacity, never invents extra free slots',()=>{
 const cs=[{id:'1',date:'2027-01-01',time:'16:30',track:'HSC 27 SMP',teacher:'A'},{id:'2',date:'2027-01-01',time:'16:30',track:'HSC 27 SMP',teacher:'B'}];
 let [s]=daySlots(cs,'2027-01-01','A');assert.equal(s.free,0);assert.equal(s.used,2);assert.equal(s.tracks[0].over,1);assert.equal(s.conflict,true);
});
test('shoot done with final NAS and no CF delivery is edit',()=>{let r=normalize({'One Shot- STEM':[['Subject','Chapter'],['Physics 1st Paper','Chapter 1','A','Done','2027-01-01','12:00','14:00']],'OPS Record Shoot S':[['Subject'],['Physics 1st Paper','Chapter 1 - Part 1','A','2027-01-01','12:00','14:00','nas-folder']]}).shoots[0];assert.equal(r.state,'edit');assert.equal(r.rawReady,true);assert.equal(r.nas,undefined)});
test('literal N/A does not mean file exists',()=>{let r=normalize({'One Shot- STEM':[['Subject','Chapter'],['Physics 1st Paper','Chapter 1','A','Done','2027-01-01']],'OPS Record Shoot S':[['Subject'],['Physics 1st Paper','Chapter 1 - Part 1','A','2027-01-01','','','N/A']]}).shoots[0];assert.equal(r.state,'missingNas')});
test('sheet exports align with exact column counts',()=>{let a=alignment({previous:{date:'2027-01-01',mapping:'old'},updated:{date:'2027-01-02',mapping:'new'},reason:'reason',changeType:'Date Change'});assert.equal(a.length,30);assert.equal(a[8],'Date Change');assert.equal(a[9],'2027-01-02');assert.equal(a[17],'Shawana Maliha');assert.match(a[19],/Topic mapping/);let cf=cfRow({kind:'STEM',subject:'Physics 1st Paper',chapter:'Chapter 2',teacher:'A',last:'2027-01-01',nas:'sample'});assert.equal(cf.length,46);assert.equal(cf[27],'sample')});
