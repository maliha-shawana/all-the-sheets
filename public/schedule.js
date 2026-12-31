// Shared by the browser and Node API. The three programs share a physical
// time-slot pool; individual program quotas describe the normal allocation.
export const TRACKS = ['HSC 27 SMP', 'HSC 28', 'Demo class'];
export const TIMES = ['16:30', '18:30', '20:30'];
export const CAPACITIES = Object.freeze({
  'HSC 27 SMP': Object.freeze([1, 2, 2]),
  'HSC 28': Object.freeze([1, 3, 2]),
  'Demo class': Object.freeze([0, 0, 1])
});
const clean = value => String(value ?? '').trim();
const unique = values => [...new Set(values.map(clean).filter(Boolean))];
export const teacherKey = value => clean(value).normalize('NFKC').toLowerCase()
  .replace(/[০-৯]/g, c => '০১২৩৪৫৬৭৮৯'.indexOf(c))
  .replace(/[^\p{L}\p{N}\p{M}]/gu, '').replace(/^(dr|md|mohammad|mohammed)/, '');
export const sessionTeachers = c => unique([...(c.teachers || []), c.teacher, c.teacher2]);
export const matchesTeacher = (c, name) => !!clean(name) &&
  sessionTeachers(c).some(t => teacherKey(t) === teacherKey(name));
export function uniqueSessions(classes) {
  const groups = new Map();
  classes.forEach((c, index) => {
    const code = clean(c.code).toLowerCase();
    // A code identifies one delivery only within its actual date/time/program.
    // Demo rows have no class code, so do not merge different code-less rows.
    const key = code && !['n/a', 'na', '-', 'pending'].includes(code)
      ? JSON.stringify([c.track, c.date, c.time, code])
      : JSON.stringify([c.track, c.date, c.time, 'row', c.row ?? index]);
    const existing = groups.get(key);
    if (!existing) {
      groups.set(key, { ...c, courses: unique(c.courses || [c.course]), teachers: sessionTeachers(c), sourceRows: [...(c.sourceRows || [c.row].filter(v => v != null))], sourceCount: c.sourceCount || 1 });
      return;
    }
    const courses = unique([...existing.courses, ...(c.courses || [c.course])]);
    existing.courses = courses;
    existing.course = courses.join(' | ');
    existing.teachers = unique([...existing.teachers, ...sessionTeachers(c)]);
    existing.sourceRows = [...new Set([...existing.sourceRows, ...(c.sourceRows || [c.row].filter(v => v != null))])];
    existing.sourceCount += c.sourceCount || 1;
    for (const field of ['teacher', 'teacher2', 'chapter', 'topic', 'mapping', 'subject'])
      if (!clean(existing[field]) && clean(c[field])) existing[field] = c[field];
  });
  return [...groups.values()];
}
export function orderRoutine(sessions) {
  return [...sessions].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)
    || TRACKS.indexOf(a.track) - TRACKS.indexOf(b.track) || clean(a.subject).localeCompare(clean(b.subject)));
}
export function monthlyRoutine(classes, month, teacher) {
  return orderRoutine(uniqueSessions(classes.filter(c => TRACKS.includes(c.track)
    && c.date.startsWith(month))).filter(c => matchesTeacher(c, teacher)));
}
export function daySlots(classes, date, teacher = '', _legacyDemoCapacity = 1, ignoreId = '') {
  const selected = uniqueSessions(classes.filter(c => c.date === date && c.id !== ignoreId));
  const booked = selected.filter(c => TRACKS.includes(c.track));
  const uncertain = booked.some(c => !c.time || !TIMES.includes(c.time));
  return TIMES.map((time, i) => {
    const occupied = booked.filter(c => c.time === time);
    const programs = TRACKS.map(track => {
      const used = occupied.filter(c => c.track === track).length;
      const capacity = CAPACITIES[track][i];
      return { track, used, capacity, free: Math.max(0, capacity - used), over: Math.max(0, used - capacity) };
    });
    const capacity = programs.reduce((sum, p) => sum + p.capacity, 0);
    const used = occupied.length;
    // An extra session above one quota consumes another still-unused place.
    // Never add the separately clamped program remainders together.
    return {
      time, occupied, programs, tracks: programs, capacity, used,
      free: Math.max(0, capacity - used), over: Math.max(0, used - capacity),
      uncertain, conflict: !!teacher && selected.some(c => c.time === time && matchesTeacher(c, teacher))
    };
  });
}
export function hasMonthlySchedule(classes, month) {
  return classes.some(c => TRACKS.includes(c.track) && c.date.startsWith(month));
}
// Program quotas can be borrowed for SMP/OB, but Demo only runs at 8:30.
export function canUseSlot(slot, track) {
  return !!slot && !slot.uncertain && slot.free > 0 && TRACKS.includes(track)
    && (track !== 'Demo class' || (slot.time === '20:30' && slot.programs.find(p => p.track === track).used < CAPACITIES[track][2]));
}

// Monthly confirmations share the same deduplicated sessions as the slot checker.
export const CONFIRMATION_TRACKS = ['HSC 27 SMP', 'HSC 28', 'Demo class', 'HSC 27'];
export const routineProgram = (c, qa = false) => qa ? clean(c.course) : c.track;
export const routineKey = c => {
  const code = clean(c.code).toLowerCase();
  const coded = code && !['n/a','na','-','pending'].includes(code);
  return JSON.stringify([c.track,c.date,c.time,coded ? code : c.id,coded ? '' : c.row ?? '']);
};
export function confirmationRoutine(classes, month, qa = false, teacher = '', program = 'all') {
  return orderRoutine(uniqueSessions(classes.filter(c => c.date.startsWith(month) &&
    (qa ? c.track === 'Q&A' && !!(c.course || c.subject || sessionTeachers(c).length) : CONFIRMATION_TRACKS.includes(c.track))))
    .filter(c => (!teacher || matchesTeacher(c, teacher)) &&
      (program === 'all' || routineProgram(c, qa) === program)));
}
export function routineTeachers(classes) {
  return [...new Map(classes.flatMap(sessionTeachers).filter(Boolean)
    .map(t => [teacherKey(t), t])).values()].sort((a,b) => a.localeCompare(b));
}

// Conflict audit: physical capacity is shared; group membership is specific to SMP.
export const SMP_GROUPS = ['Science', 'Business Studies', 'Humanities'];
const usableTeacher = t => !!teacherKey(t) && !/^(?:na|tba|tbd|pending|none|unassigned|teacherpending)$/i.test(teacherKey(t));
export function smpGroups(c) {
  if(c.track !== 'HSC 27 SMP') return [];
  const courses = (c.courses?.length ? c.courses : [c.course]).join(' ').normalize('NFC').toLowerCase();
  const groups = [];
  if(/বিজ্ঞান|science/.test(courses)) groups.push('Science');
  if(/ব্যবসা|business|commerce/.test(courses)) groups.push('Business Studies');
  if(/মানবিক|humanities|\barts\b/.test(courses)) groups.push('Humanities');
  // The common Bangla/English/ICT package is shared by all three SMP bundles.
  if(/(?:বাংলা|bangla).*(?:ইংরেজি|english).*(?:ict|আইসিটি)/i.test(courses)
     || (!groups.length && /^(?:bangla|english|ict|বাংলা|ইংরেজি|আইসিটি)(?:\b|\s|$)/i.test(clean(c.subject)))) return [...SMP_GROUPS];
  return groups;
}
export const slotCapacity = time => {
  const i = TIMES.indexOf(time);
  return i < 0 ? 0 : TRACKS.reduce((sum, t) => sum + CAPACITIES[t][i], 0);
};
export const slotSessionKey = c => routineKey(c);
export const slotKey = (date,time) => JSON.stringify([date,time]);
export function auditSchedule(classes) {
  const rows = orderRoutine(uniqueSessions(classes.filter(c => TRACKS.includes(c.track) && !!c.date)));
  const buckets = new Map(), issues = [];
  for (const c of rows) {
    const k = slotKey(c.date,c.time);
    if(!buckets.has(k)) buckets.set(k,[]);
    buckets.get(k).push(c);
  }
  for(const sessions of buckets.values()){
    const {date,time} = sessions[0];
    const emit = (type, label, detail, affected, discriminator='') => issues.push({
      id:JSON.stringify([date,time,type,discriminator]), date,time,type,label,detail,sessions:affected
    });
    const capacity = slotCapacity(time);
    if(!capacity) emit('schedule','Start time needs review','This start time is outside the three configured slots.',sessions);
    else if(sessions.length > capacity) emit('capacity','Shared capacity exceeded',
      sessions.length+' unique classes / '+capacity+' available · '+(sessions.length-capacity)+' extra',sessions);
    const demos = sessions.filter(c=>c.track==='Demo class');
    if(demos.length && (time!=='20:30'||demos.length>1)) emit('capacity','Demo allocation exceeded',
      time==='20:30'?demos.length+' demo classes / 1 allowed':'Demo classes are assigned only at 8:30 PM.',demos,'demo');
    if(!time) continue; // Missing start times cannot establish a simultaneous clash.
    for(const group of SMP_GROUPS){
      const affected=sessions.filter(c=>smpGroups(c).includes(group));
      if(affected.length>1) emit('group','SMP group clash · '+group,
        affected.length+' distinct classes assigned to the same SMP group at the same time.',affected,group);
    }
    const byTeacher=new Map();
    for(const c of sessions) for(const name of sessionTeachers(c).filter(usableTeacher)){
      const k=teacherKey(name);
      if(!byTeacher.has(k)) byTeacher.set(k,{name,sessions:new Map()});
      byTeacher.get(k).sessions.set(slotSessionKey(c),c);
    }
    for(const [k,t] of byTeacher) if(t.sessions.size>1) emit('teacher','Teacher clash · '+t.name,
      t.sessions.size+' distinct classes assigned to this teacher at the same time.',[...t.sessions.values()],k);
    const unknown=sessions.filter(c=>c.track==='HSC 27 SMP'&&!smpGroups(c).length);
    if(unknown.length) emit('schedule','SMP group mapping needs review','Bundle group could not be determined from the course name.',unknown,'group-mapping');
  }
  return issues.sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time)||a.type.localeCompare(b.type)||a.label.localeCompare(b.label));
}
// Validate a proposed reschedule against the latest source without excluding other dates
// that happen to reuse a class code. Physical spare capacity does not guarantee no clash.
export function placementError(classes, source, proposed) {
  const remaining=uniqueSessions(classes).filter(c=>slotSessionKey(c)!==slotSessionKey(source));
  const slot=daySlots(remaining,proposed.date).find(s=>s.time===proposed.time);
  const moves=source.date!==proposed.date||source.time!==proposed.time;
  const changesGroup=JSON.stringify(smpGroups(source))!==JSON.stringify(smpGroups(proposed));
  if(moves&&(!hasMonthlySchedule(classes,proposed.date.slice(0,7)) || !canUseSlot(slot,source.track))) return 'Selected time has no verified overall capacity. Choose another slot.';
  const simultaneous=remaining.filter(c=>c.date===proposed.date&&c.time===proposed.time);
  const names=sessionTeachers(proposed).filter(usableTeacher);
  if(names.some(t=>simultaneous.some(c=>matchesTeacher(c,t))))return 'A selected teacher already has a class at this time. Choose another slot.';
  const groups=smpGroups(proposed);
  if((moves||changesGroup)&&groups.some(g=>simultaneous.some(c=>smpGroups(c).includes(g))))return 'This SMP group already has another class at this time. Choose another slot.';
  return '';
}
