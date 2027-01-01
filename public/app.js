import { TRACKS, TIMES, daySlots, uniqueSessions, monthlyRoutine, sessionTeachers, matchesTeacher, hasMonthlySchedule, orderRoutine, confirmationRoutine, routineTeachers, routineProgram, routineKey, teacherKey, auditSchedule, slotSessionKey, slotKey, slotCapacity, smpGroups, CAPACITIES } from './schedule.js';
const $=s=>document.querySelector(s),app=$('#app'),nav=$('#navigation');
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const safe=x=>esc(x||'—'), times=TIMES, timeLabel=t=>({ '16:30':'4:30 PM','18:30':'6:30 PM','20:30':'8:30 PM'}[t]||t||'Unscheduled');
const tracks=TRACKS, nowDhaka=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Dhaka',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const today=nowDhaka(),defaultMonth=today<'2027-01-01'?'2027-01':today.slice(0,7);
let data={classes:[],shoots:[],teachers:[],warnings:[],demoCapacity:1},page='overview',slotView='date',slotTeacher='',month=defaultMonth,day=month+'-01',teacher='',kind='all',status='notStarted',search='',adminData=null,adminTab='requests',captionType='SOTM',loaded=false,refreshError='',busy=false;
let clashScope='upcoming',clashMonth=defaultMonth,clashType='all',auditSource=null,auditCache=null;
let routineTeacher='',routineSubject='',routineProgramFilter='all',routineDate='';
const modules=[['overview','⌂','Overview','Your operations at a glance'],['slots','▦','Slot checker','Overall free capacity and monthly teacher routines'],['oneshot','◉','One Shot tracker','Track shoot, editing, and upload readiness'],['classes','✓','Class confirmation','Teacher-wise monthly class routine'],['qa','?','Q&A confirmation','Confirm the monthly Q&A schedule'],['shoots','◷','Shoot changes','Request changes to scheduled shoot parts'],['captions','✎','Caption maker','SOTM, TC, class routine and Q&A posts'],['admin','⚿','Changes alignment','Review notifications and prepare sheet rows']];
const teacherPages=['classes','qa'];
const primaryModules=teacherPages.map(id=>modules.find(m=>m[0]===id));
const stateLabels={notStarted:'Not started · Date update pending',ongoing:'Shoot ongoing · Last date mentioned',edit:'Shoot done · Pending to edit',missingNas:'Shoot done · NAS pending',ready:'Ready to upload',uploaded:'Uploaded'};
const stateColor={notStarted:'red',ongoing:'amber',edit:'blue',missingNas:'amber',ready:'green',uploaded:'green'};
const tag=(str,style='')=>'<span class="tag '+style+'">'+esc(str)+'</span>';
const key=t=>String(t||'').toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}\p{M}]/gu,'').replace(/^(dr|md|mohammad|mohammed)/,'');
const match=(c,t)=>!t||[c.teacher,c.teacher2].some(x=>key(x)===key(t));
const selected=()=>data.classes.filter(c=>c.date.startsWith(month));
const months=()=>[...new Set([defaultMonth,month,...data.classes.map(c=>c.date.slice(0,7))])].filter(x=>x>='2026-12').sort();
const monthName=m=>new Date(m+'-01T12:00:00').toLocaleDateString('en-GB',{month:'long',year:'numeric'});
const fmtDate=d=>d?new Date(d+'T12:00:00').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'}):'—';
const monthField=()=>'<div class="field compact"><label for="month">Month</label><input id="month" type="month" value="'+esc(month)+'"></div>';
const teacherField=(names=data.teachers)=>'<div class="field"><label for="teacher">Teacher</label><input id="teacher" list="teachers" placeholder="Search or select a teacher" value="'+esc(teacher)+'"><datalist id="teachers">'+names.map(t=>'<option value="'+esc(t)+'"></option>').join('')+'</datalist></div>';
const navRender=()=>{nav.innerHTML='<p class="nav-label">WORKSPACE</p>'+[...primaryModules,...modules.filter(m=>!teacherPages.includes(m[0])&&m[0]!=='admin')].map(m=>'<button class="nav '+(page===m[0]?'active':'')+'" data-page="'+m[0]+'"><span class="symbol">'+m[1]+'</span>'+m[2]+'</button>').join('')+'<p class="nav-label">ADMINISTRATION</p><button class="nav '+(page==='admin'?'active':'')+'" data-page="admin"><span class="symbol">⚿</span>Changes alignment' +(data.admin&&actualClashes(upcomingIssues()).length?'<span class="nav-alert">'+actualClashes(upcomingIssues()).length+'</span>':'')+'</button>'};
const title=(name,desc,extra='')=>'<div class="pagehead"><div><div class="eyebrow">HSC Program Operations</div><h1>'+name+'</h1><p>'+desc+'</p></div>'+extra+'</div>';
const empty=msg=>'<div class="empty">'+esc(msg)+'</div>';
const table=(heads,rows,rowStyles=[])=>rows.length?'<div class="tablewrap"><table><thead><tr>'+heads.map(h=>'<th>'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+rows.map((row,i)=>'<tr'+(rowStyles[i]?' class="'+rowStyles[i]+'"':'')+'>'+row.map(c=>'<td>'+c+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>':empty('No matching records in this view.');
const metric=(l,n,s)=>'<div class="metric"><label>'+esc(l)+'</label><strong>'+esc(n)+'</strong><small>'+esc(s)+'</small></div>';
const note=(s,style='')=>'<div class="note '+style+'">'+esc(s)+'</div>';
let toastTimeout;function toast(msg){$('#toast').textContent=msg;$('#toast').style.display='block';clearTimeout(toastTimeout);toastTimeout=setTimeout(()=>$('#toast').style.display='none',4800)}
async function api(op='data',payload,query=''){let r=await fetch('/api/workspace?op='+op+query,{method:payload===undefined?'GET':'POST',headers:payload===undefined?{}:{'Content-Type':'application/json'},body:payload===undefined?undefined:JSON.stringify(payload)});let b=await r.json();if(!r.ok)throw Error(b.error||'Request failed');return b}
async function sync(force=false,quiet=false){if(busy)return;busy=true;try{data=await api('data',undefined,force?'&refresh=1':'');loaded=true;refreshError='';$('#connection').className='connection '+data.mode;$('#connection').innerHTML='<i></i>'+ (data.mode==='live'?'Live Sheets':'Snapshot · 26 Dec');$('#admin').textContent=adminKeyText();if(!quiet)render();if(force)toast(data.mode==='live'?'Google Sheets refreshed.':'Snapshot reloaded. Live Sheets is not configured.');}catch(e){refreshError=e.message;$('#connection').className='connection';$('#connection').innerHTML='<i></i> Connection unavailable';if(!quiet)render();}finally{busy=false}}
const slots = d => daySlots(data.classes,d);
const dayList=m=>Array.from({length:new Date(+m.slice(0,4),+m.slice(5),0).getDate()},(_,i)=>m+'-'+String(i+1).padStart(2,'0'));
function overview(){let c=selected(),active=uniqueSessions(c.filter(c=>tracks.includes(c.track))),s=data.shoots,days=dayList(month),free=days.reduce((n,d)=>n+slots(d).reduce((n,x)=>n+x.free,0),0);
return '<section class="teacher-home" aria-labelledby="teacherHomeTitle"><div class="teacher-home-head"><h1 id="teacherHomeTitle">Teacher confirmation</h1><p>Select a routine, choose your name and confirm your classes.</p></div><div class="teacher-home-cards">'+primaryModules.map(([id,icon,label])=>'<button class="teacher-entry '+(id==='qa'?'teacher-entry-qa':'')+'" data-page="'+id+'"><span class="teacher-entry-icon" aria-hidden="true">'+icon+'</span><span class="teacher-entry-copy"><strong>'+(id==='qa'?'Q&A Confirmation':'Class Confirmation')+'</strong><small>'+(id==='qa'?'View Q&A schedule & class links':'View your monthly class routine')+'</small><span class="teacher-entry-cta">Open & confirm</span></span><span class="teacher-entry-arrow" aria-hidden="true">→</span></button>').join('')+'</div></section><div class="section-head workspace-overview-head"><h2>Workspace overview</h2></div>'+(!loaded?note('Connect Google Sheets to see actual records.','warn'):'')+(!c.length?note('No schedule rows loaded for '+monthName(month)+'. Availability is not confirmed by the planner.','warn'):'')+'<div class="controls">'+monthField()+'</div><div class="metrics">'+metric('Scheduled classes',active.length,monthName(month))+metric('Overall free slots',active.length?free:'—','Across three live streams')+metric('Shoot ongoing',s.filter(x=>x.state==='ongoing').length,'STEM + Non-STEM')+metric('Ready to upload',s.filter(x=>x.state==='ready').length,'Content Factory delivery')+'</div><div class="section-head"><h2>Your workspace</h2><span class="muted">Choose a task</span></div><div class="modules">'+modules.filter(m=>m[0]!=='overview'&&!teacherPages.includes(m[0])).map(m=>'<button class="module" data-page="'+m[0]+'"><span class="glyph">'+m[1]+'</span><h3>'+m[2]+'</h3><p>'+m[3]+'</p><span class="open">Open workspace</span></button>').join('')+'</div><div class="section-head"><h2>Connected sheets</h2></div><div class="panel"><div class="actions"><a class="btn ghost" target="_blank" rel="noopener" href="https://docs.google.com/spreadsheets/d/1hUIm5fkhfNRe5szxbYUHxYRyaOoQQr6VmeS5ioVXJ3s/edit">HSC 27 + HSC 28 Planner</a><a class="btn ghost" target="_blank" rel="noopener" href="https://docs.google.com/spreadsheets/d/1misJcLQNGS1pFKK6HUMc6tvyYLYPJFtnhUkrEei-jvA/edit">Changes Alignment Log</a></div></div>'}
function clashAudit(){
 if(auditSource===data.classes&&auditCache)return auditCache;
 const issues=auditSchedule(data.classes),bySession=new Map(),bySlot=new Map(),byDay=new Map();
 for(const i of issues){
  const k=slotKey(i.date,i.time);
  if(!bySlot.has(k))bySlot.set(k,[]);bySlot.get(k).push(i);
  if(!byDay.has(i.date))byDay.set(i.date,[]);byDay.get(i.date).push(i);
  for(const c of i.sessions){const k=slotSessionKey(c);if(!bySession.has(k))bySession.set(k,[]);bySession.get(k).push(i)}
 }
 auditSource=data.classes;auditCache={issues,bySession,bySlot,byDay};return auditCache;
}
const upcomingIssues=()=>clashAudit().issues.filter(i=>i.date>=nowDhaka());
const actualClashes=issues=>issues.filter(i=>i.type!=='schedule');
const adminKeyText=()=>data.admin?'⚿ Admin unlocked'+(actualClashes(upcomingIssues()).length?' · '+actualClashes(upcomingIssues()).length+' clashes':''):'⚿ Admin key';
const flagged=issues=>issues.some(i=>i.type!=='schedule');
const rowFlag=issues=>flagged(issues)?'clash-row':issues.length?'review-row':'';
const sourceRows=c=>c.sourceRows?.length?c.sourceRows.join(', '):c.row||'—';
const rowSource=c=>safe(c.code)+'<span class="sub">'+safe(c.track)+' · row '+safe(sourceRows(c))+'</span>';
const flagLabels={capacity:'Capacity',group:'SMP group',teacher:'Teacher',schedule:'Review'};
const issueBadge=i=>tag(flagLabels[i.type]||i.type,i.type==='schedule'?'amber':'red');
function flagDetails(issues){return issues.length?issues.map(i=>'<div class="flag-detail">'+issueBadge(i)+'<span>'+safe(i.label)+'</span></div>').join(''):tag('Clear','green')}
function slotStatus(x,unknown=false){
 return unknown?'No data':x.uncertain?'Check time':x.over?x.over+' over capacity':x.free===0?'Full':x.free+' free';
}
function slotStatusColor(x,unknown=false,issues=[]){return flagged(issues)||x.over?'red':unknown||x.uncertain||issues.length||x.free===0?'amber':'green'}
function courseLabels(c){return (c.courses?.length?c.courses:[c.course]).filter(Boolean).map(x=>'<span class="sub">'+safe(x)+'</span>').join('')}
function sessionRow(c,request=false){
 const issues=clashAudit().bySession.get(slotSessionKey(c))||[],groups=smpGroups(c);
 return [
 '<strong>'+fmtDate(c.date)+'</strong><span class="sub">'+safe(routineTime(c.time))+'</span>',
 tag(c.track)+'<strong>'+safe(c.subject)+'</strong>'+courseLabels(c)+(groups.length?'<span class="sub">Groups: '+esc(groups.join(' / '))+'</span>':''),
 rowSource(c),safe(c.topic),safe(sessionTeachers(c).join(' / ')),flagDetails(issues),
 ...(request?['<button class="btn ghost mini" data-slot-change="'+esc(c.id)+'">Request change</button>']:[])
 ];
}
function availabilityTable(){
 const unknown=!hasMonthlySchedule(data.classes,month),audit=clashAudit();
 const days=dayList(month),rows=days.map(d=>{
  let s=slots(d),booked=s.reduce((sum,x)=>sum+x.used,0),issues=audit.byDay.get(d)||[];
  return ['<strong>'+fmtDate(d)+'</strong>'+(!booked?'<span class="sub">No classes recorded</span>':'')+(issues.length?'<span class="sub">'+actualClashes(issues).length+' clashes'+(issues.some(i=>i.type==='schedule')?' · review needed':'')+'</span>':''),
   ...s.map(x=>{const flags=audit.bySlot.get(slotKey(d,x.time))||[];return tag(slotStatus(x,unknown),slotStatusColor(x,unknown,flags))+'<span class="sub">'+x.used+' / '+x.capacity+' booked</span>'+(flags.length?'<span class="slot-alert">'+(flagged(flags)?actualClashes(flags).length+' clash'+(actualClashes(flags).length===1?'':'es'):'Review')+'</span>':'')}),
   '<button class="btn ghost mini" data-date="'+d+'">View day</button>'];
 });
 return '<div class="panel"><div class="panel-title"><div><h2>'+esc(monthName(month))+' · Overall availability</h2><span class="sub">Free physical slots are shared. Red rows require a scheduling review.</span></div><button class="btn ghost mini" id="copySlots">Copy free slots</button></div>'+table(['Date','4:30 PM','6:30 PM','8:30 PM',''],rows,days.map(d=>rowFlag(audit.byDay.get(d)||[])))+'</div>';
}
function dateSlotView(){
 const sl=slots(day),unknown=!hasMonthlySchedule(data.classes,month),occupied=orderRoutine(uniqueSessions(data.classes.filter(c=>tracks.includes(c.track)&&c.date===day))),audit=clashAudit(),issues=audit.byDay.get(day)||[];
 return '<div class="panel slot-day"><div class="controls">'+monthField()+'<div class="field compact"><label for="day">Select date</label><input id="day" type="date" value="'+esc(day)+'"></div></div><div class="panel-title"><div><h2>'+fmtDate(day)+' · Slot breakdown</h2><span class="sub">Shared capacity · '+TIMES.reduce((n,t)=>n+slotCapacity(t),0)+' slots per day</span></div><div class="actions">'+tag(unknown?'No schedule data':sl.some(x=>x.uncertain)?'Check start times':sl.reduce((n,x)=>n+x.free,0)+' overall free',unknown||sl.some(x=>x.uncertain)?'amber':'green')+(issues.length?tag(actualClashes(issues).length+' clashes'+(issues.some(i=>i.type==='schedule')?' · review':''),flagged(issues)?'red':'amber'):'')+'</div></div>'+
 (unknown?note('This month has no schedule records. Availability is unverified.','warn'):!occupied.length?note('No classes recorded on this date. Empty capacity may include holidays or unplanned dates.','warn'):'')+
 (sl.some(x=>x.uncertain)?note('A class has a missing or nonstandard start time. Check the source planner before moving classes.','warn'):'')+
 '<div class="slotgrid">'+sl.map(s=>{const flags=audit.bySlot.get(slotKey(day,s.time))||[];return '<article class="slot '+(flagged(flags)?'slot-clash':'')+'"><div class="slothead"><strong>'+timeLabel(s.time)+'</strong>'+tag(slotStatus(s,unknown),slotStatusColor(s,unknown,flags))+'</div><div class="slot-count"><strong>'+s.used+' / '+s.capacity+'</strong> booked'+(flags.length?'<span class="slot-alert">'+(flagged(flags)?actualClashes(flags).length+' clash'+(actualClashes(flags).length===1?'':'es'):'Review')+'</span>':'')+'</div><div class="progress"><span style="width:'+Math.min(100,s.used/Math.max(1,s.capacity)*100)+'%"></span></div><span class="sub">Program booked / normal allocation</span>'+s.programs.filter(p=>p.capacity||p.used).map(p=>'<div class="trackline"><span>'+esc(p.track)+'</span><b>'+p.used+' / '+p.capacity+(p.over?' · +'+p.over+' shared':'')+'</b></div>').join('')+'</article>'}).join('')+'</div></div>'+
 '<div class="panel"><div class="panel-title"><h2>Scheduled classes · '+occupied.length+'</h2><span class="sub">Rows with clashes are marked red.</span></div>'+table(['Date / Time','Program / Subject','Class code / Source row','Class title','Teacher','Flag'],occupied.map(c=>sessionRow(c)),occupied.map(c=>rowFlag(audit.bySession.get(slotSessionKey(c))||[])))+'</div>'+availabilityTable();
}
function teacherSlotView(){
 let all=uniqueSessions(selected().filter(c=>tracks.includes(c.track)));
 let names=[...new Map(all.flatMap(sessionTeachers).map(t=>[key(t),t])).values()].sort((a,b)=>a.localeCompare(b));
 let list=monthlyRoutine(data.classes,month,slotTeacher),audit=clashAudit();
 return '<div class="panel"><div class="controls">'+monthField()+'<div class="field"><label for="slotTeacher">Select teacher</label><select id="slotTeacher"><option value="">Choose a teacher</option>'+names.map(t=>'<option value="'+esc(t)+'" '+(slotTeacher&&key(t)===key(slotTeacher)?'selected':'')+'>'+esc(t)+'</option>').join('')+'</select></div></div>'+
 (!all.length?note('No routine has been entered for these programs in this month.','warn'):slotTeacher?'<div class="panel-title"><div><h2>'+safe(slotTeacher)+' · '+esc(monthName(month))+'</h2><span class="sub">'+list.length+' unique classes across the three programs</span></div><div class="actions"><button class="btn mini" id="viewSlotRoutine" '+(!list.length?'disabled':'')+'>View routine</button><button class="btn ghost mini" id="copySlotRoutine">Copy routine</button></div></div><div class="routine-counts">'+tracks.map(t=>'<span class="tag">'+esc(t)+' · '+list.filter(c=>c.track===t).length+'</span>').join('')+'</div>'+table(['Date / Time','Program / Subject','Class code / Source row','Class title','Teacher(s)','Flag','Actions'],list.map(c=>sessionRow(c,true)),list.map(c=>rowFlag(audit.bySession.get(slotSessionKey(c))||[]))):empty('Choose a teacher to see their monthly class routine.'))+
 '</div>'+availabilityTable();
}
function clashesForScope(){return clashScope==='month'?clashAudit().issues.filter(i=>i.date.startsWith(clashMonth)):upcomingIssues()}
const visibleClashes=()=>clashesForScope().filter(i=>clashType==='all'||i.type===clashType);
function clashMonitor(){
 const base=clashesForScope(),visible=visibleClashes(),bySlot=new Map(),classes=new Set(base.flatMap(i=>i.sessions.map(slotSessionKey)));
 for(const i of visible){let k=slotKey(i.date,i.time);if(!bySlot.has(k))bySlot.set(k,[]);bySlot.get(k).push(i)}
 const counters=[['capacity','Capacity overflow'],['group','SMP group overlap'],['teacher','Teacher double-booking'],['schedule','Needs review']];
 const cards=counters.map(([t,label])=>'<button class="audit-metric '+(clashType===t?'selected':'')+'" data-clash-type="'+t+'"><span>'+label+'</span><strong class="'+(base.some(i=>i.type===t)?(t==='schedule'?'audit-warn':'audit-red'):'')+'">'+base.filter(i=>i.type===t).length+'</strong></button>').join('');
 const blocks=[...bySlot.values()].map(group=>{
  const {date,time}=group[0],sessions=new Map();
  for(const i of group)for(const c of i.sessions)sessions.set(slotSessionKey(c),c);
  const list=orderRoutine([...sessions.values()]);
  return '<div class="clash-block '+(flagged(group)?'critical':'')+'"><div class="clash-block-head"><div><h3>'+fmtDate(date)+' · '+safe(routineTime(time))+'</h3><span class="sub">'+list.length+' affected classes · '+group.length+' flagged checks</span></div><button class="btn ghost mini" data-clash-day="'+esc(date)+'">View day</button></div><div class="clash-reasons">'+group.map(i=>'<div>'+issueBadge(i)+' <strong>'+safe(i.label)+'</strong><span class="sub">'+safe(i.detail)+'</span></div>').join('')+'</div>'+
   table(['Program / Subject','Class title','Teacher(s)','Code / Sheet row','Affected by'],list.map(c=>[tag(c.track)+'<strong>'+safe(c.subject)+'</strong>'+courseLabels(c)+(smpGroups(c).length?'<span class="sub">Groups: '+esc(smpGroups(c).join(' / '))+'</span>':''),safe(c.topic),safe(sessionTeachers(c).join(' / ')),rowSource(c),flagDetails(group.filter(i=>i.sessions.some(r=>slotSessionKey(r)===slotSessionKey(c))))]),list.map(c=>rowFlag(group.filter(i=>i.sessions.some(r=>slotSessionKey(r)===slotSessionKey(c))))))+'</div>';
 }).join('');
 const scopeControl='<div class="field"><label for="clashScope">Scan period</label><select id="clashScope"><option value="upcoming" '+(clashScope==='upcoming'?'selected':'')+'>All upcoming scheduled dates</option><option value="month" '+(clashScope==='month'?'selected':'')+'>A specific month</option></select></div>'+(clashScope==='month'?'<div class="field compact"><label for="clashMonth">Month</label><input id="clashMonth" type="month" value="'+esc(clashMonth)+'"></div>':'');
 return '<div class="panel clash-monitor"><div class="panel-title"><div><h2>Clash monitor</h2><span class="sub">'+actualClashes(base).length+' clashes · '+classes.size+' flagged class records · '+new Set(base.map(i=>i.date)).size+' dates</span></div><button class="btn ghost mini" id="copyClashes" '+(!visible.length?'disabled':'')+'>Copy flagged rows</button></div><div class="controls">'+scopeControl+'<div class="field"><label for="clashType">Show</label><select id="clashType"><option value="all">All checks</option>'+counters.map(([t,label])=>'<option value="'+t+'" '+(clashType===t?'selected':'')+'>'+label+'</option>').join('')+'</select></div></div><div class="audit-metrics">'+cards+'</div>'+
 '<div class="audit-list">'+(blocks||empty((clashScope==='month'?!hasMonthlySchedule(data.classes,clashMonth):!data.classes.some(c=>tracks.includes(c.track)&&c.date>=nowDhaka()))?'No scheduled classes loaded in this period.':base.length?'No flags match this filter.':'No clashes found in the loaded schedule.'))+'</div></div>';
}
function slotPage(){
 const all=upcomingIssues(),number=actualClashes(all).length;
 return '<div class="slot-page-heading"><div><h1>Slot checker</h1><span class="sub">Availability, teacher schedules and conflict review</span></div><button class="btn '+(number?'danger':'ghost')+'" data-slot-view="clashes">'+number+' upcoming clashes'+(all.length>number?' · '+(all.length-number)+' review':'')+'</button></div>'+
 '<div class="panel slot-switch"><div class="filters" role="group" aria-label="Slot checker view">'+[['date','Date-wise availability'],['teacher','Teacher-wise routine'],['clashes','Clash monitor']].map(([v,label])=>'<button class="filter '+(slotView===v?'active':'')+'" data-slot-view="'+v+'" aria-pressed="'+(slotView===v)+'">'+label+(v==='clashes'&&number?' · '+number:'')+'</button>').join('')+'</div><span class="sub">Daily maximum: '+TIMES.map(t=>timeLabel(t)+' · '+slotCapacity(t)).join(' | ')+'</span></div>'+
 (slotView==='clashes'?clashMonitor():slotView==='teacher'?teacherSlotView():dateSlotView());
}
function oneshot(){
 let groups=['notStarted','ongoing','edit','missingNas','ready','uploaded'],ss=data.shoots.filter(s=>(kind==='all'||s.kind===kind)&&s.state===status&&(!search||(s.subject+' '+s.chapter+' '+s.teacher).toLowerCase().includes(search.toLowerCase())));
 return title('One Shot tracker','Follow chapters from teacher inputs to Content Factory delivery.')+'<div class="metrics">'+metric('Date update pending',data.shoots.filter(s=>s.state==='notStarted').length,'No valid shoot date')+metric('In progress',data.shoots.filter(s=>s.state==='ongoing').length,'Recorded parts scheduled')+metric('Pending to edit',data.shoots.filter(s=>s.state==='edit').length,'Done + last NAS available')+metric('Ready to upload',data.shoots.filter(s=>s.state==='ready').length,'Delivery link available')+'</div><div class="panel"><div class="filters">'+groups.map(k=>'<button class="filter '+(status===k?'active':'')+'" data-status="'+k+'">'+esc(stateLabels[k])+' · '+data.shoots.filter(s=>s.state===k).length+'</button>').join('')+'</div><div class="controls"><div class="field compact"><label for="kind">Stream</label><select id="kind">'+['all','STEM','Non-STEM'].map(k=>'<option value="'+k+'" '+(kind===k?'selected':'')+'>'+ (k==='all'?'All streams':k)+'</option>').join('')+'</select></div><div class="field"><label for="search">Find chapter, subject or teacher</label><input id="search" value="'+esc(search)+'" placeholder="Search records"></div><button class="btn ghost" id="copyShots">Copy list</button></div>'+note(status==='edit'?'Only Done chapters with a valid final-part G-column NAS link. Blank or literal N/A is flagged separately. Admin can copy CF input rows.':status==='ongoing'?'Last date means the latest valid date entered, not a confirmed completion deadline.':'Status follows current teacher inputs and Content Factory records.')+table(['Stream / Subject','Chapter','Teacher','Shoot dates','Status'],ss.map(s=>[tag(s.kind)+'<strong>'+safe(s.subject)+'</strong>',safe(s.chapter),safe(s.teacher),'<strong>'+fmtDate(s.last)+'</strong><span class="sub">'+s.parts.filter(p=>p.date).length+' dated part(s)'+(s.first?' · First '+fmtDate(s.first):'')+'</span>',tag(stateLabels[s.state],stateColor[s.state])]))+'</div>';
}
const programName=p=>p==='HSC 27'?'HSC 27 OB':p==='HSC 28'?'HSC 28 OB':p;
const validClassLink=value=>{try{const u=new URL(value);return ['https:','http:'].includes(u.protocol)?u.href:''}catch{return ''}};
function routineState(qa=page==='qa'){
 const all=confirmationRoutine(data.classes,month,qa);
 const programs=[...new Set(all.map(c=>routineProgram(c,qa)).filter(Boolean))].sort();
 const names=routineTeachers(all),chosen=names.find(t=>teacherKey(t)===teacherKey(routineTeacher))||'';
 const program=programs.includes(routineProgramFilter)?routineProgramFilter:'all';
 const scoped=confirmationRoutine(data.classes,month,qa,chosen,program);
 const q=routineSubject.trim().toLocaleLowerCase();
 const list=scoped.filter(c=>(!routineTeacher||chosen)&&(!q||c.subject?.toLocaleLowerCase().includes(q))&&(!qa||!routineDate||c.date===routineDate));
 const versions=scoped.map(c=>data.routineVersions?.[routineKey(c)]).filter(Boolean);
 const confirmed=new Set(data.routineConfirmed?.[teacherKey(chosen)]||[]);
 return {all,programs,names,chosen,program,scoped,list,versions,confirmedCount:versions.filter(v=>confirmed.has(v)).length};
}
function routineHeaders(qa,forCopy=false){return qa?['Date','Time','Program','Subject','Assigned teacher','Chapter / Topic','Class link','Actions']:[...(forCopy?['Date','Time']:['Date / Time']),'Program / Course','Subject','Chapter','Class title','Teacher(s)','Actions']}
const routineTime=t=>{const m=String(t||'').match(/^(\d{2}):(\d{2})$/);return m?(+m[1]%12||12)+':'+m[2]+' '+(+m[1]>=12?'PM':'AM'):timeLabel(t)};
function routineValues(c,qa){
 return qa?[c.date,routineTime(c.time),c.course,c.subject,sessionTeachers(c).join(' / '),c.topic,validClassLink(c.classLink)]:
 [c.date,routineTime(c.time),programName(c.track)+' · '+(c.course||''),c.subject,c.chapter,c.topic,sessionTeachers(c).join(' / ')];
}
function teacherPage(qa=false){
 const r=routineState(qa),{all,programs,names,chosen,program,scoped,list,versions,confirmedCount}=r;
 const confirmed=!!chosen&&scoped.length>0&&versions.length===scoped.length&&confirmedCount===scoped.length;
 const scopeLabel=program==='all'?'All programs':programName(program);
 const selectTeacher='<div class="field routine-name-field"><label for="routineTeacher">Select your name</label><div class="routine-teacher-picker"><input id="routineTeacher" list="routineTeachers" placeholder="All teachers — search by name" value="'+esc(routineTeacher)+'" autocomplete="off"><button class="btn ghost mini" id="clearRoutineTeacher" title="Show all teachers">All</button></div><datalist id="routineTeachers">'+names.map(t=>'<option value="'+esc(t)+'"></option>').join('')+'</datalist></div>';
 const primaryFilters='<div class="controls routine-primary-controls">'+selectTeacher+monthField()+'</div>';
 const filters='<div class="controls routine-controls routine-extra-controls">'+
 '<div class="field"><label for="routineProgram">Program</label><select id="routineProgram"><option value="all">All programs</option>'+programs.map(p=>'<option value="'+esc(p)+'" '+(p===program?'selected':'')+'>'+esc(programName(p))+'</option>').join('')+'</select></div>'+
 '<div class="field"><label for="routineSubject">Subject</label><input id="routineSubject" value="'+esc(routineSubject)+'" placeholder="Search Biology, Bangla, English…"></div>'+
 (qa?'<div class="field compact"><label for="routineDate">Date (optional)</label><input type="date" id="routineDate" min="'+month+'-01" max="'+dayList(month).at(-1)+'" value="'+esc(routineDate)+'"></div>':'')+'</div>';
 const top=chosen&&scoped.length?'<div class="routine-banner"><div><h2>'+safe(chosen)+' · '+esc(monthName(month))+'</h2><span class="sub">'+esc(scopeLabel)+' · '+scoped.length+' '+(qa?'sessions':'classes')+'</span><div class="routine-status">'+tag(confirmed?'Confirmed':confirmedCount?confirmedCount+' / '+scoped.length+' confirmed':'Awaiting confirmation',confirmed?'green':'amber')+'</div></div><div class="actions"><button class="btn" id="confirmRoutine" '+(confirmed||versions.length!==scoped.length||data.routineStatusUnavailable?'disabled':'')+'>'+(confirmed?'Confirmed':'Confirm routine')+'</button><button class="btn ghost" id="requestRoutine" '+(versions.length!==scoped.length?'disabled':'')+'>Request change</button></div></div>'+
 ((routineSubject||routineDate)?note('Subject and date filters only change the table. Confirm / Request change applies to the entire selected teacher and program routine ('+scoped.length+' records).'):''):
 note('Showing the selected month for everyone. Select your name to confirm a full routine or request changes.');
 const rows=list.map(c=>{
  const row=qa?[safe(fmtDate(c.date)),safe(routineTime(c.time)),safe(c.course),safe(c.subject),safe(sessionTeachers(c).join(' / ')),safe(c.topic),
    validClassLink(c.classLink)?'<a class="btn ghost mini routine-link" target="_blank" rel="noopener noreferrer" href="'+esc(validClassLink(c.classLink))+'">Open class link</a>':tag('Link pending')]:
   ['<strong>'+safe(fmtDate(c.date))+'</strong><span class="sub">'+safe(routineTime(c.time))+'</span>',tag(programName(c.track))+'<span class="sub">'+safe(c.course)+'</span>',safe(c.subject),safe(c.chapter),safe(c.topic),safe(sessionTeachers(c).join(' / '))];
  return [...row,sessionTeachers(c).length?'<button class="btn ghost mini" data-routine-change="'+esc(routineKey(c))+'">Request change</button>':tag('Teacher pending')];
 });
 return '<nav class="teacher-switch" aria-label="Teacher confirmations">'+primaryModules.map(([id,icon])=>'<button class="teacher-switch-btn '+(page===id?'active':'')+'" data-page="'+id+'" aria-current="'+(page===id?'page':'false')+'"><span aria-hidden="true">'+icon+'</span>'+(id==='qa'?'Q&A Confirmation':'Class Confirmation')+'</button>').join('')+'</nav><div class="teacher-page-heading"><h1>'+(qa?'Q&A Confirmation':'Class Confirmation')+'</h1><p>Select your name and month to review and confirm your routine.</p></div>'+
 '<div class="panel routine-panel">'+primaryFilters+
 (!all.length?note('No routine has been entered for this month in the source sheet.','warn'):top)+
 (data.routineStatusUnavailable?note('Confirmation status could not be loaded. Refresh before confirming.','warn'):'')+filters+
 '<div class="panel-title routine-table-head"><div><h2>'+(chosen?safe(chosen):'All teachers')+' · '+esc(monthName(month))+'</h2><span class="sub">'+list.length+' displayed '+(qa?'sessions':'classes')+' · '+routineTeachers(list).length+' teachers</span></div><div class="actions">'+(chosen&&scoped.length?'<button class="btn mini" id="viewRoutine">View routine</button>':'')+'<button class="btn ghost mini" id="copyRoutine" '+(!list.length?'disabled':'')+'>Copy routine</button></div></div>'+
 '<div class="routine-table'+(qa?'':' class-routine')+'">'+table(routineHeaders(qa),rows)+'</div></div>';
}
// A standalone document-style view; the print stylesheet exports only this routine.
let previewReturnFocus=null,previewPreviousTitle='';
function openRoutinePreview(fromSlots=false){
 const qa=!fromSlots&&page==='qa',r=fromSlots?null:routineState(qa);
 const name=fromSlots?slotTeacher:r.chosen;
 const list=fromSlots?monthlyRoutine(data.classes,month,slotTeacher):r.scoped;
 if(!name||!list.length)return toast('Select a teacher with a scheduled routine.');
 const scope=fromSlots?'All three slot programs':r.program==='all'?'All programs':programName(r.program);
 const count=list.length,heading=qa?'Q&A Routine':'Class Routine';
 const rows=orderRoutine(list).map(c=>{
  const dateLabel=new Date(c.date+'T12:00:00').toLocaleDateString('en-GB',{day:'numeric',month:'short'});
  const weekday=new Date(c.date+'T12:00:00').toLocaleDateString('en-GB',{weekday:'short'});
  const program=qa?c.course:programName(c.track);
  const courses=qa?[]:(c.courses?.length?c.courses:[c.course]).filter(Boolean).filter(x=>x!==program);
  const teachers=sessionTeachers(c);
  const link=qa?validClassLink(c.classLink):'';
  const assignment=(teachers.length?safe(teachers.join(' / ')):'—')+
   (qa?'<span class="preview-link">'+(link?'<a href="'+esc(link)+'" target="_blank" rel="noopener noreferrer">Open class link</a>':'Link pending')+'</span>':'');
  return '<tr class="preview-row"><td class="preview-date"><strong>'+esc(dateLabel)+'</strong><span>'+esc(weekday)+'</span><b>'+safe(routineTime(c.time))+'</b></td>'+
   '<td class="preview-subject"><span class="preview-program">'+safe(program)+'</span><strong>'+safe(c.subject)+'</strong>'+courses.map(v=>'<small>'+safe(v)+'</small>').join('')+'</td>'+
   '<td class="preview-topic">'+(!qa&&c.chapter?'<strong>'+safe(c.chapter)+'</strong>':'')+(c.topic?'<span>'+safe(c.topic)+'</span>':!c.chapter||qa?'<span>—</span>':'')+'</td>'+
   '<td class="preview-assignment">'+assignment+'</td></tr>';
 }).join('');
 const synced=data.mode==='snapshot'?'Snapshot · 26 Dec 2026':data.syncedAt?'Last synced '+new Date(data.syncedAt).toLocaleString('en-GB',{timeZone:'Asia/Dhaka',day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'}):'Current loaded schedule';
 previewReturnFocus=document.activeElement;previewPreviousTitle=document.title||'allthesheets!';
 document.title=name+' - '+heading+' - '+monthName(month);
 $('#routinePreview').innerHTML='<div class="preview-toolbar"><button class="btn ghost" id="closeRoutinePreview">← Back</button><span class="preview-toolbar-title">Routine preview</span><button class="btn preview-print" id="printRoutinePreview">Print / Save PDF</button></div>'+
 '<div class="preview-paper"><header class="preview-heading"><div><span class="preview-brand">10 Minute School</span><h1 id="previewTitle">'+esc(heading)+' · '+esc(monthName(month))+'</h1><h2>'+safe(name)+'</h2><div class="preview-meta">'+esc(scope)+' <span>·</span> '+count+' '+(qa?'sessions':'classes')+' <span>·</span> Asia/Dhaka</div></div><div class="preview-count"><strong>'+count+'</strong><span>'+(qa?'Sessions':'Classes')+'</span></div></header>'+
 '<div class="preview-table-wrap"><table class="preview-table"><thead><tr><th>Date / Time</th><th>Program / Subject</th><th>'+(qa?'Topic':'Chapter / Class title')+'</th><th>'+(qa?'Assigned teacher / Link':'Teacher(s)')+'</th></tr></thead><tbody>'+rows+'</tbody></table></div>'+
 '<footer class="preview-footer"><span>allthesheets! · HSC Program Team</span><span>'+safe(synced)+'</span></footer></div>';
 $('#routinePreview').hidden=false;$('#routinePreview').scrollTop=0;
 document.body.classList.add('routine-preview-open');
 $('main').inert=true;$('.sidebar').inert=true;
 $('#closeRoutinePreview').focus();
}
function closeRoutinePreview(){
 $('#routinePreview').hidden=true;document.body.classList.remove('routine-preview-open');
 $('main').inert=false;$('.sidebar').inert=false;
 if(previewPreviousTitle)document.title=previewPreviousTitle;previewPreviousTitle='';
 previewReturnFocus?.focus?.();previewReturnFocus=null;
}
function routineAction(request=false){
 const qa=page==='qa',r=routineState(qa);
 if(!r.chosen||!r.scoped.length||r.versions.length!==r.scoped.length)return toast('Select your teacher and refresh the routine.');
 const payload={teacher:r.chosen,kind:qa?'qa':'class',month,program:r.program,versions:r.versions};
 const scopeLabel=r.program==='all'?'All programs':programName(r.program);
 openModal('<h2 id="dialogTitle">'+(request?'Request routine change':'Confirm monthly routine')+'</h2><p>'+safe(r.chosen)+' · '+esc(monthName(month))+' · '+esc(scopeLabel)+'</p>'+
 '<div class="note">'+r.scoped.length+' '+(qa?'sessions':'classes')+' · '+fmtDate(r.scoped[0].date)+' to '+fmtDate(r.scoped.at(-1).date)+'. This applies to the entire selected program routine, not just visible filtered rows.</div>'+
 '<form id="routineForm">'+(request?'<div class="field"><label for="routineReason">If any changes needed, please describe in details</label><textarea id="routineReason" name="reason" required maxlength="2000" placeholder="Mention the affected date, subject, requested change and reason."></textarea></div>':'<p>I have reviewed all the classes in this routine and confirm the schedule.</p>')+
 '<div class="actions"><button type="button" class="btn ghost" id="cancel">Cancel</button><button type="submit" class="btn">'+(request?'Submit request':'Confirm all '+r.scoped.length)+' </button></div></form>');
 $('#cancel').onclick=close;
 $('#routineForm').onsubmit=async e=>{e.preventDefault();const submit=e.target.querySelector('button[type=submit]');if(submit)submit.disabled=true;
 try{const reason=request?new FormData(e.target).get('reason'):'';
  const result=await api(request?'requestRoutine':'confirmRoutine',{...payload,...(request?{reason}:{})});
  if(!request){data.routineConfirmed??={};let k=teacherKey(payload.teacher);data.routineConfirmed[k]=[...new Set([...(data.routineConfirmed[k]||[]),...result.versions])];}
  close();render();toast(request?'Routine change request submitted to admin.':'Monthly routine confirmed.');
 }catch(err){toast(err.message)}finally{if(submit)submit.disabled=false}};
}
function shootPage(){let names=[...new Set(data.shoots.map(s=>s.teacher).filter(Boolean))].sort(),ss=teacher?data.shoots.filter(s=>key(s.teacher)===key(teacher)):[];return title('Record shoot changes','Review booked parts and submit date or time change requests.')+'<div class="panel"><div class="controls">'+teacherField(names)+'</div>'+(teacher?table(['Chapter / Subject','Part','Date / Time','Status','Request'],ss.flatMap(s=>s.parts.filter(p=>p.date).map(p=>['<strong>'+safe(s.subject)+'</strong>'+safe(s.chapter),'Part '+p.part,fmtDate(p.date)+'<span class="sub">'+timeLabel(p.start)+' – '+timeLabel(p.end)+'</span>',tag(s.status||'Scheduled'),'<button class="btn ghost mini" data-shoot="'+s.id+'|'+p.part+'">Request change</button>']))):empty('Select a teacher to see scheduled shoot parts.'))+'</div>'}
function captionPage(){return title('Caption maker','Prepare reusable monthly post captions.')+'<div class="panel"><div class="filters">'+['SOTM','Top Contributor','Class routine','Q&A routine'].map(x=>'<button class="filter '+(captionType===x?'active':'')+'" data-caption="'+x+'">'+x+'</button>').join('')+'</div><div class="controls">'+monthField()+'<div class="field"><label for="batch">Batch</label><select id="batch"><option>HSC 27</option><option>HSC 28</option><option>HSC 27 ও HSC 28</option></select></div></div><div class="field"><label for="captionTemplate">Caption template</label><textarea id="captionTemplate" rows="5" placeholder="Paste your preferred caption format here. Use {month}, {batch} and {details}.">'+esc(localStorage.getItem('ats_template_'+captionType)||'')+'</textarea></div><div class="field"><label for="captionDetails">Names / routine details</label><textarea id="captionDetails" placeholder="Add list or announcement details"></textarea></div><div class="actions"><button class="btn" id="generateCaption">Generate caption</button><button class="btn ghost" id="saveTemplate">Save template in this browser</button></div><div class="section-head"><h2>Preview</h2></div><div id="captionOutput" class="caption-output">Enter a template to preview a caption.</div><button class="btn ghost" id="copyCaption">Copy caption</button></div>'}
function adminPage(){if(!data.admin)return title('Changes alignment','Admin only: teacher requests, sheet changes and CF exports.')+'<div class="panel"><h2>Admin access</h2><p>Enter your private admin key to unlock the inbox.</p><br><button class="btn" id="loginButton">Unlock admin</button></div>';
 if(!adminData)return title('Changes alignment','Review teacher requests and update your alignment sheet.')+'<div class="panel"><p>Loading admin records…</p></div>';
 let requests=adminData.requests||[],pending=requests.filter(r=>r.status==='Pending').length,cf=adminData.shoots.filter(s=>s.state==='edit'&&!s.alreadyInput&&!s.copied),ready=adminData.shoots.filter(s=>s.state==='ready');
 let content='';
 if(adminTab==='requests')content=requests.length?requests.map(r=>'<div class="request-card"><div class="panel-title"><div><h3>'+safe(r.teacher)+'</h3><span class="sub">'+new Date(r.time).toLocaleString('en-GB',{timeZone:'Asia/Dhaka'})+' · '+safe(r.changeType)+'</span></div>'+tag(r.status,r.status==='Applied'?'green':r.status==='Declined'?'red':'amber')+'</div>'+(r.scope==='routine'?'<div class="details"><div class="wide"><b>'+safe(monthName(r.month))+' · '+safe(r.program==='all'?'All programs':programName(r.program))+'</b><p>'+r.count+' '+(r.kind==='qa'?'Q&A sessions':'classes')+'</p><p>'+safe(r.previous?.topic)+'</p></div></div><p><b>'+(r.type==='confirmation'?'Confirmation':'Requested changes / reason')+':</b></p><p class="history">'+safe(r.reason)+'</p>':'<div class="details"><div><b>Previous details</b>'+summary(r.previous)+'</div><div><b>Updated details</b>'+summary(r.updated||r.previous)+'</div></div><p><b>Reason:</b> '+safe(r.reason)+'</p>')+'<div class="actions" style="margin-top:12px">'+(r.type==='request'&&r.scope!=='routine'?'<button class="btn ghost mini" data-align="'+r.id+'">Copy Changes A–AD</button>':'')+'<button class="btn mini" data-resolve="'+r.id+'|Applied">Mark applied</button><button class="btn danger mini" data-resolve="'+r.id+'|Declined">Decline</button></div></div>').join(''):empty('No requests submitted yet.');
 if(adminTab==='cf')content=note('Copy one row into CF input (A–AT). Raw Footage NAS Link is AB. Existing CF inputs and marked-copied rows are excluded. Snapshot NAS paths are masked. Review matching before copying.')+table(['Subject / chapter','Teacher','Last shoot','NAS / action'],cf.map(s=>['<strong>'+safe(s.subject)+'</strong>'+safe(s.chapter),safe(s.teacher),fmtDate(s.last),'<span class="sub">'+safe(s.nas)+'</span><div class="actions"><button class="btn mini" data-cf="'+s.id+'" '+(data.mode==='snapshot'?'disabled':'')+'>Copy CF row</button><button class="btn ghost mini" data-copied="'+s.id+'">Mark entered</button></div>']));
 if(adminTab==='ready')content=table(['Subject / chapter','Teacher','Delivery link','Status'],ready.map(s=>['<strong>'+safe(s.subject)+'</strong>'+safe(s.chapter),safe(s.teacher),safe(s.delivery),tag('Ready to upload','green')]));
 if(adminTab==='clashes')content=clashMonitor();
 if(adminTab==='changes')content=note(adminData.baseline?'Sheet changes are checked while admin is open. Use comparison refresh for an immediate check.':'Create the first baseline to detect later changes. Existing records are not considered new.')+(adminData.changes.length?adminData.changes.map(e=>'<div class="request-card"><div class="panel-title"><h3>'+safe(e.change.label)+'</h3>'+tag(e.change.kind,'blue')+'</div><span class="sub">'+new Date(e.time).toLocaleString('en-GB',{timeZone:'Asia/Dhaka'})+'</span><div class="details"><div><b>Before</b><p class="history">'+esc(JSON.stringify(e.change.before||{},null,2))+'</p></div><div><b>After</b><p class="history">'+esc(JSON.stringify(e.change.after||{},null,2))+'</p></div></div></div>').join(''):empty('No new changes recorded.'));
 return title('Changes alignment','Admin inbox · Requests, source changes and content handoff.','<button class="btn ghost" id="logout">Lock admin</button>')+(!adminData.shared?note('Shared storage is not configured. Local mode persists only on this computer; Vercel submissions require the Events spreadsheet.','warn'):'')+'<div class="metrics">'+metric('Pending requests',pending,'Teacher updates & confirmations')+metric('New CF input',cf.length,'Shoot done, NAS available')+metric('Ready to upload',ready.length,'AQ delivery link available')+metric('Sheet notifications',adminData.changes.length,'Recorded differences')+'</div><div class="admin-clash-notice '+(actualClashes(upcomingIssues()).length?'has-clashes':'')+'"><div><strong>'+actualClashes(upcomingIssues()).length+' upcoming slot clashes</strong><span class="sub">Live capacity, SMP group and teacher checks · '+upcomingIssues().length+' total flags</span></div><button class="btn ghost mini" data-admintab="clashes">Review clashes</button></div><div class="panel"><div class="panel-title"><div class="filters" style="margin:0">'+[['requests','Teacher requests'],['clashes','Slot clashes ('+actualClashes(upcomingIssues()).length+')'],['cf','CF input queue'],['ready','Ready to upload'],['changes','Sheet changes']].map(([k,v])=>'<button class="filter '+(adminTab===k?'active':'')+'" data-admintab="'+k+'">'+v+'</button>').join('')+'</div><button class="btn ghost mini" id="compare">Compare sheets</button></div>'+content+'</div>';
}
const summary=x=>'<p>'+safe(x.date)+' · '+safe(timeLabel(x.time))+'</p><p>'+safe(x.course)+' / '+safe(x.subject)+'</p><p>'+safe(x.topic)+'</p>'+(x.chapter?'<p>Chapter: '+safe(x.chapter)+'</p>':'')+(x.mapping?'<p>Mapping: '+safe(x.mapping)+'</p>':'')+'<p>'+safe(x.teacher)+(x.teacher2?' · '+safe(x.teacher2):'')+'</p>';
function render(){navRender();$('#breadcrumb').textContent='Workspace / '+modules.find(m=>m[0]===page)[2];if(!loaded&&refreshError){app.innerHTML=title('Connect your workspace','Google Sheets connection is required.')+note(refreshError,'error')+'<div class="panel"><p>Set the server environment variables following the README, or run the project locally for the dated workbook snapshot.</p><br><button class="btn" id="retry">Retry connection</button></div>';return}
 app.innerHTML=(refreshError?note('Last refresh failed: '+refreshError+' · Showing last loaded records.','warn'):'')+(data.mode==='snapshot'?note('Snapshot preview · Data exported 26 Dec 2026. Live sync and cross-device requests require server setup.','warn'):'')+({overview,slots:slotPage,oneshot,classes:()=>teacherPage(false),qa:()=>teacherPage(true),shoots:shootPage,captions:captionPage,admin:adminPage}[page]());
}
function go(p){if(page!==p){const previousTeacher=teacherPages.includes(page)&&teacherPages.includes(p)?routineState().chosen:'';routineTeacher=previousTeacher?(routineTeachers(confirmationRoutine(data.classes,month,p==='qa')).find(t=>teacherKey(t)===teacherKey(previousTeacher))||''):'';routineSubject='';routineProgramFilter='all';routineDate=''}page=p;search='';$('#modal').hidden=true;$('.sidebar').classList.remove('show');render();window.scrollTo({top:0});if(p==='admin'&&data.admin)loadAdmin()}
function openModal(html){$('#dialogBody').innerHTML=html;$('#modal').hidden=false;$('.dialog input, .dialog select')?.focus()}
const close=()=>$('#modal').hidden=true;$('#close').onclick=close;$('#modal').onclick=e=>{if(e.target===$('#modal'))close()};document.addEventListener('keydown',e=>{if(e.key==='Escape'){if(!$('#routinePreview').hidden)closeRoutinePreview();else close()}});
function login(){openModal('<h2 id="dialogTitle">Admin key</h2><p>Only authorized program admin may access requests and private NAS details.</p><form id="loginForm"><div class="field"><label>Admin password</label><input name="password" type="password" required autocomplete="current-password"></div><div class="actions"><button type="submit" class="btn">Unlock admin</button></div></form>');$('#loginForm').onsubmit=async e=>{e.preventDefault();try{await api('login',{password:new FormData(e.target).get('password')});data.admin=true;$('#admin').textContent=adminKeyText();close();go('admin');toast('Admin unlocked.')}catch(e){toast(e.message)}}}
async function loadAdmin(){try{adminData=await api('admin');if(page==='admin')render()}catch(e){toast(e.message)}}
function formInput(label,name,value,type='text'){return '<div class="field"><label>'+label+'</label><input type="'+type+'" name="'+name+'" value="'+esc(value||'')+'"></div>'}
function change(c,pre=null,shoot=null,actingTeacher=null,isRoutineRow=false){
 let previous=shoot?{date:shoot.date,time:shoot.start,topic:c.chapter,teacher:c.teacher,subject:c.subject}:c;
 let qa=c.track==='Q&A',fields=shoot?['date','time']:qa?['date','time','topic','teacher']:['date','time','chapter','topic','mapping','teacher','teacher2'];
 const assigned=sessionTeachers(c),chooseActor=isRoutineRow&&!actingTeacher;
 let newDate=pre?.date||previous.date,newTime=pre?.time||previous.time;
 openModal('<h2 id="dialogTitle">'+(shoot?'Request shoot change':'Request class change')+'</h2><p>'+safe(c.subject)+' · '+safe(c.teacher)+'</p><div class="details"><div class="wide"><b>Previous schedule</b>'+summary(previous)+'</div></div><form id="changeForm"><div class="split">'+formInput('New date','date',newDate,'date')+formInput('New start time','time',newTime,'time')+'</div>'+(!shoot?(qa?formInput('Chapter / Topic','topic',previous.topic)+formInput('Assigned teacher','teacher',previous.teacher):formInput('Chapter','chapter',previous.chapter)+formInput('Class title','topic',previous.topic)+formInput('Topic mapping','mapping',previous.mapping)+formInput('Teacher 1','teacher',previous.teacher)+formInput('Teacher 2','teacher2',previous.teacher2)):'')+(chooseActor?'<div class="field"><label>Submitting as</label><select name="actor" required>'+assigned.map(t=>'<option value="'+esc(t)+'">'+esc(t)+'</option>').join('')+'</select></div>':'')+'<div class="field"><label>Reason / remarks</label><textarea name="reason" required placeholder="Explain why the change is needed"></textarea></div><div class="actions"><button type="button" class="btn ghost" id="cancel">Cancel</button><button class="btn" type="submit">Submit request</button></div></form>');$('#cancel').onclick=close;
 $('#changeForm').onsubmit=async e=>{e.preventDefault();const f=Object.fromEntries(new FormData(e.target)),updated=Object.fromEntries(fields.map(k=>[k,f[k]]));try{await api('request',{kind:shoot?'shoot':c.track==='Q&A'?'qa':'class',id:c.id,part:shoot?.part,teacher:actingTeacher||(chooseActor?f.actor:teacher||c.teacher),...(isRoutineRow?{routineKey:routineKey(c)}:{}),updated,reason:f.reason});close();toast('Request submitted to admin.')}catch(e){toast(e.message)}};
}
const tsv=rows=>rows.map(row=>row.map(v=>String(v??'').replace(/[\t\r\n]/g,' ')).join('\t')).join('\n');async function copy(s){try{await navigator.clipboard.writeText(s);toast('Copied to clipboard.')}catch{openModal('<h2>Copy content</h2><div class="field"><textarea rows="10" readonly>'+esc(s)+'</textarea></div>')}}
function applyFilter(){let old=document.activeElement?.id;render();if(old==='search'){let x=$('#search');x?.focus();x?.setSelectionRange(x.value.length,x.value.length)}}
document.addEventListener('change',e=>{let t=e.target;if(t.id==='month'){if(!t.value)return;month=t.value;day=month+'-01';routineDate='';routineProgramFilter='all';routineTeacher='';routineSubject='';if(page==='slots'){const names=uniqueSessions(selected().filter(c=>tracks.includes(c.track))).flatMap(sessionTeachers);if(!names.some(t=>key(t)===key(slotTeacher)))slotTeacher=''}render()}if(t.id==='day'&&t.value){day=t.value;month=day.slice(0,7);render()}if(t.id==='teacher'){teacher=t.value.trim();render()}if(t.id==='slotTeacher'){slotTeacher=t.value;render()}if(t.id==='kind'){kind=t.value;render()}if(t.id==='routineTeacher'){routineTeacher=t.value.trim();render()}if(t.id==='routineProgram'){routineProgramFilter=t.value;render()}if(t.id==='routineDate'){routineDate=t.value;render()}if(t.id==='clashScope'){clashScope=t.value;render()}if(t.id==='clashMonth'&&t.value){clashMonth=t.value;render()}if(t.id==='clashType'){clashType=t.value;render()}});document.addEventListener('input',e=>{if(e.target.id==='search'){search=e.target.value;applyFilter()}if(e.target.id==='routineSubject'){let pos=e.target.selectionStart;routineSubject=e.target.value;render();const x=$('#routineSubject');x?.focus();x?.setSelectionRange(pos,pos)}});
document.addEventListener('click',async e=>{
 let b=e.target.closest('button');if(!b)return;let d=b.dataset,id=b.id;
 try{
 if(d.page){go(d.page);return}if(d.status){status=d.status;render();return}if(d.slotView){slotView=d.slotView;if(d.slotView==='clashes'){clashScope='upcoming';clashType='all'}render();return}if(d.clashDay){day=d.clashDay;month=day.slice(0,7);slotView='date';go('slots');return}if(d.clashType){clashType=clashType===d.clashType?'all':d.clashType;render();return}if(d.date){day=d.date;slotView='date';render();window.scrollTo({top:0,behavior:'smooth'});return}if(d.slotChange){const c=monthlyRoutine(data.classes,month,slotTeacher).find(x=>x.id===d.slotChange);if(c)change(c,null,null,slotTeacher);return}if(d.routineChange){const c=uniqueSessions(data.classes).find(c=>routineKey(c)===d.routineChange);if(c)change(c,null,null,routineState().chosen,true);return}if(d.change){change(uniqueSessions(data.classes).find(c=>c.id===d.change));return}if(d.shoot){let [id,p]=d.shoot.split('|'),c=data.shoots.find(s=>s.id===id);change(c,null,c.parts.find(p2=>p2.part===+p));return}if(d.confirm){let c=data.classes.find(c=>c.id===d.confirm);await api('confirm',{id:c.id,teacher,kind:c.track==='Q&A'?'qa':'class'});b.textContent='Confirmed';b.disabled=true;toast('Confirmation submitted.');return}if(d.caption){captionType=d.caption;render();return}if(d.admintab){adminTab=d.admintab;if(adminTab==='clashes'){clashScope='upcoming';clashType='all'}render();return}
 if(d.align){await copy(tsv([adminData.requests.find(r=>r.id===d.align).alignment]));return}if(d.resolve){let [id,status]=d.resolve.split('|');await api('resolve',{id,status});await loadAdmin();toast('Request status updated.');return}if(d.cf){let s=adminData.shoots.find(s=>s.id===d.cf);openModal('<h2 id="dialogTitle">Prepare CF input row</h2><p>'+safe(s.subject)+' · '+safe(s.chapter)+'</p><form id="cfForm">'+formInput('Upload date (optional)','date','','date')+formInput('Upload time','time','19:00','time')+'<div class="field"><label>Raw footage NAS link (AB)</label><textarea readonly>'+esc(s.nas)+'</textarea></div><button type="submit" class="btn">Copy A–AT row</button></form>');$('#cfForm').onsubmit=async e=>{e.preventDefault();let f=new FormData(e.target),r=[...s.cfRow];r[5]=f.get('date');r[6]=f.get('time');await copy(tsv([r]));close()};return}if(d.copied){await api('copied',{id:d.copied});await loadAdmin();toast('Marked as entered in Content Factory.');return}
 if(id==='refresh'||id==='retry'){await sync(true);if(page==='admin'&&data.admin)await loadAdmin();return}if(id==='menu'){$('.sidebar').classList.toggle('show');return}if(id==='admin'||id==='loginButton'){data.admin?go('admin'):login();return}if(id==='logout'){await api('logout',{});data.admin=false;adminData=null;$('#admin').textContent='⚿ Admin key';render();return}
 if(id==='compare'){b.disabled=true;try{let r=await api('sync',{});await sync(true,true);await loadAdmin();toast(r.changes+' source changes detected.')}finally{b.disabled=false}return}
 if(id==='copyClashes'){const rows=visibleClashes().flatMap(i=>i.sessions.map(c=>[i.date,routineTime(i.time),i.label,i.detail,c.track,sourceRows(c),c.code,c.course,c.subject,c.topic,sessionTeachers(c).join(' / '),smpGroups(c).join(' / ')]));await copy(tsv([['Date','Time','Flag','Reason','Sheet tab','Sheet row(s)','Class code','Course','Subject','Class title','Teacher(s)','SMP groups'],...rows]));return}
 if(id==='copySlots'){const unknown=!hasMonthlySchedule(data.classes,month);await copy(tsv([['Date','4:30 PM free','6:30 PM free','8:30 PM free'],...dayList(month).map(d=>[d,...slots(d).map(s=>unknown?'No data':s.uncertain?'Check time':s.free)])]));return}
 if(id==='viewSlotRoutine'){openRoutinePreview(true);return}
 if(id==='viewRoutine'){openRoutinePreview(false);return}
 if(id==='closeRoutinePreview'){closeRoutinePreview();return}
 if(id==='printRoutinePreview'){if(!$('#routinePreview').hidden)window.print();return}
 if(id==='copySlotRoutine'){await copy(tsv([['Date','Time','Program','Course(s)','Class code','Subject','Chapter','Topic','Teacher(s)','Flag'],...monthlyRoutine(data.classes,month,slotTeacher).map(c=>[c.date,c.time,c.track,c.course,c.code,c.subject,c.chapter,c.topic,sessionTeachers(c).join(' / '),(clashAudit().bySession.get(slotSessionKey(c))||[]).map(i=>i.label).join(' | ')])]));return}
 if(id==='copyShots'){await copy(tsv([['Stream','Subject','Chapter','Teacher','Last Date','Status'],...data.shoots.filter(s=>s.state===status&&(kind==='all'||s.kind===kind)&&(!search||(s.subject+' '+s.chapter+' '+s.teacher).toLowerCase().includes(search.toLowerCase()))).map(s=>[s.kind,s.subject,s.chapter,s.teacher,s.last,stateLabels[s.state]])]));return}
 if(id==='clearRoutineTeacher'){routineTeacher='';render();return}
 if(id==='confirmRoutine'){routineAction(false);return}
 if(id==='requestRoutine'){routineAction(true);return}
 if(id==='copyRoutine'){const qa=page==='qa';await copy(tsv([routineHeaders(qa,true).slice(0,-1),...routineState(qa).list.map(c=>routineValues(c,qa))]));return}
 if(id==='saveTemplate'){localStorage.setItem('ats_template_'+captionType,$('#captionTemplate').value);toast('Template saved in this browser.');return}
 if(id==='generateCaption'){let template=$('#captionTemplate').value;if(!template){toast('Paste your preferred format first.');return}$('#captionOutput').textContent=template.replaceAll('{month}',monthName(month)).replaceAll('{batch}',$('#batch').value).replaceAll('{details}',$('#captionDetails').value);return}
 if(id==='copyCaption'){await copy($('#captionOutput').textContent);return}
 }catch(e){toast(e.message)}
});
navRender();sync();setInterval(async()=>{if(!document.hidden){await sync(false,true);if(page==='admin'&&data.admin){try{await api('sync',{});await loadAdmin()}catch(e){toast(e.message)}}else if(!$('#modal').hidden||page==='captions'||document.activeElement?.matches('input,textarea,select')){}else render()}},120000);
