// Shared by the browser and Node API. The three programs share a physical
// time-slot pool; individual program quotas describe the normal allocation.
export const TRACKS = ['HSC 27 SMP', 'HSC 28', 'Demo class'];
export const TIMES = ['16:30', '18:30', '20:30'];
export const CAPACITIES = Object.freeze({
  'HSC 27 SMP': Object.freeze([1, 3, 2]),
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
      groups.set(key, { ...c, courses: unique(c.courses || [c.course]), teachers: sessionTeachers(c), sourceRows: [c.row].filter(v => v != null), sourceCount: c.sourceCount || 1 });
      return;
    }
    const courses = unique([...existing.courses, ...(c.courses || [c.course])]);
    existing.courses = courses;
    existing.course = courses.join(' | ');
    existing.teachers = unique([...existing.teachers, ...sessionTeachers(c)]);
    existing.sourceRows.push(...[c.row].filter(v => v != null));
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
