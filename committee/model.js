export const menus = [
  ['업무관리', [['home','대시보드','⌂'],['board','업무보드','▤'],['meetings','멤버십 회의','▣'],['history','회의록 수정 이력','↺'],['other','기타업무','✓']]],
  ['멤버관리', [['members','멤버현황','♙'],['visitors','비지터관리','↗'],['attendance','출결·병가','◷']]],
  ['입회 및 갱신', [['admissions','신입승인','＋'],['renewals','갱신승인','✓'],['votes','투표','☑']]],
  ['위원회 관리', [['letters','컨트롤레터','✉'],['issues','분쟁·이슈','!'],['visits','자방·개방','↔'],['settings','설정','⚙']]],
];
export const entries = menus.flatMap(([, items]) => items);
export const statuses = ['정상 출석','병가','대리인','조퇴','지각','결석','미확인'];
export const visitorTypes = ['비지터','참관인','대리인'];
export const localDate = (date = new Date()) => new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(date);
export const weeklyMeetingTime='08:30';
const seoulClock=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
export function nextMeeting(now=new Date()) {
  const date=new Date(localDate(now)+'T00:00:00Z');
  const days=(3-date.getUTCDay()+7)%7;
  date.setUTCDate(date.getUTCDate()+(days===0&&seoulClock.format(now)>=weeklyMeetingTime?7:days));
  return date.toISOString().slice(0,10);
}
function regularMeeting(date){
  return {id:'weekly-'+date,kind:'chapter-schedule',name:'주간회의',date,time:weeklyMeetingTime,
    type:'주간회의',regularDate:date,recurring:true};
}
export function upcomingMeetingDetails(state,now=new Date()){
  const records=chapterSchedule(state).filter(row=>row.type==='주간회의'||row.regularDate);
  const blocked=new Set(records.flatMap(row=>[row.date,row.regularDate].filter(Boolean)));
  const today=localDate(now);
  const time=seoulClock.format(now);
  const future=row=>row.date>today||row.date===today&&(row.time||weeklyMeetingTime)>time;
  const candidates=records.filter(row=>!row.cancelled&&row.type==='주간회의'&&future(row));
  const override=config(state).next;
  const overrideMeeting=regularMeeting(override);
  if(override&&!blocked.has(override)&&future(overrideMeeting)) candidates.push(overrideMeeting);
  const regular=new Date(nextMeeting(now)+'T00:00:00Z');
  let date=regular.toISOString().slice(0,10);
  while(blocked.has(date)){
    regular.setUTCDate(regular.getUTCDate()+7);
    date=regular.toISOString().slice(0,10);
  }
  candidates.push(regularMeeting(date));
  return candidates.sort((a,b)=>(a.date+(a.time||weeklyMeetingTime)).localeCompare(b.date+(b.time||weeklyMeetingTime),'en'))[0];
}
export const upcomingMeeting=(state,now)=>upcomingMeetingDetails(state,now).date;
export const demoChapterRole=index=>index===0?'부의장':index>=1&&index<=4?'멤버십':'';
export const seed = () => {
  const date = nextMeeting();
  return {
    members: Array.from({length:24}, (_,i) => ({id:'demo-'+i,name:'가상 멤버 '+String(i+1).padStart(2,'0'),chapterRole:demoChapterRole(i),listeningNumber:i+1,company:'샘플 기업', specialty:['컨설팅','디자인','교육','IT'][i%4], status:'활동', expiry:i<3?date:''})),
    board:[{id:'task-1',name:'갱신 대상자 인터뷰 일정 확인',status:'진행 중',due:date,priority:'긴급'},{id:'task-2',name:'주간회의 출결 정리',status:'진행 중',due:date},{id:'task-3',name:'위원회 회의 일정 공유',status:'완료',due:date}],
    visitors:[{id:'visit-1',name:'가상 방문자',date,type:'비지터',status:'참석 예정'}],
    admissions:[{id:'new-1',name:'가상 입회 신청자',status:'검토 중',date}],
    renewals:[], mpe:[], attendance:[], guests:[], leaves:[], meetings:[], other:[], votes:[], letters:[], issues:[], visits:[],
    settings:[{id:'main', next:date, report:'', menu:entries.map(([id])=>id), criteria:Array.from({length:8},(_,i)=>({name:'임시 항목 '+(i+1),scores:[0,1,2,3,4,5]})), confirmed:false}],
    audit:[],
  };
};
export const live = rows => (rows || []).filter(row=>!row.deleted);
export const ballotChoices=['찬성','반대'];
export const sampleVote={
  id:'sample-committee-approval',name:'[샘플] 다음 정기모임 안건 연습',status:'진행 중',notes:'연습용 안건입니다.',
};
export function visibleVotes(state){
  const votes=live(state.votes).filter(row=>!(row.id==='sheet-vote-7'&&row.sourceWorkbook&&!Object.hasOwn(row,'deleted')));
  return state.votes.some(row=>row.id===sampleVote.id)?votes:[sampleVote,...votes];
}
export function orderedMembers(state){
  const number=row=>Number(row.listeningNumber)>0?Number(row.listeningNumber):Infinity;
  return live(state.members).sort((a,b)=>(number(a)-number(b))||
    Number(Boolean(a.admissionId))-Number(Boolean(b.admissionId))||
    (a.admissionId&&b.admissionId?(a.createdAt||'').localeCompare(b.createdAt||'','en'):0)||
    a.id.localeCompare(b.id,'en',{numeric:true}));
}
export const isWithdrawn=status=>status==='탈회'||status==='탈퇴';
export const currentMembers=state=>live(state.members).filter(member=>member.status==='활동'||member.status==='병가');
export const isWithdrawalTransition=(before,after)=>
  Boolean(before&&!before.deleted&&!after.deleted&&!isWithdrawn(before.status)&&isWithdrawn(after.status));
export function withdrawalVisit(state,member,date){
  const exists=(state.visits||[]).some(row=>row.member===member&&(
    row.kind==='member-withdrawal'&&row.withdrawnOn===date||
    !row.deleted&&row.status!=='취소'&&row.date===date));
  if(exists) return null;
  return {id:crypto.randomUUID(),kind:'member-withdrawal',member,date,withdrawnOn:date,type:'탈회',status:'완료'};
}
export function chapterRoster(state){
  let inactiveBefore=0;
  return orderedMembers(state).flatMap(member=>{
    const number=Number(member.listeningNumber);
    const inactive=isWithdrawn(member.status)||member.status==='휴회';
    const displayNumber=number>0&&!inactive?number-inactiveBefore:null;
    if(number>0&&inactive) inactiveBefore++;
    return isWithdrawn(member.status)?[]:[{...member,displayNumber}];
  });
}
export function trafficArchive(board){
  const rows=live(board);
  const settings=rows.find(row=>row.id==='midas-traffic-light'&&row.kind==='traffic-light-report')?.snapshot;
  const months=Object.fromEntries(rows.filter(row=>row.kind==='traffic-light-month').map(row=>[row.month,row.report]));
  const reports={...settings?.reports,...months};
  return {
    snapshot:Object.keys(reports).length?{...settings,reports}:undefined,
    archived:new Set(Object.keys(months)),
    legacy:Boolean(settings?.reports),
  };
}
const trafficName=name=>String(name??'').normalize('NFC').replace(/\s+/g,'').toLowerCase();
export function trafficMonths(reports){
  return Object.keys(reports)
    .filter(month=>/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(month)&&Array.isArray(reports[month]?.rows)&&reports[month].rows.length)
    .sort();
}
export function trafficMemberScores(board,members){
  const reports=trafficArchive(board).snapshot?.reports||{};
  return matchTrafficScores(reports[trafficMonths(reports).at(-1)]?.rows||[],members);
}
export function matchTrafficScores(rows,members){
  const scores=new Map();
  for(const row of rows){
    const name=trafficName(row?.name);
    if(name) scores.set(name,scores.has(name)?null:row.total);
  }
  const nameCounts=new Map();
  for(const member of members){
    const name=trafficName(member.name);
    nameCounts.set(name,(nameCounts.get(name)||0)+1);
  }
  const memberScores=new Map();
  for(const member of members){
    const name=trafficName(member.name);
    const score=scores.get(name);
    if(!name||nameCounts.get(name)!==1||!Number.isFinite(score)||score<0||score>100) continue;
    memberScores.set(member.id,score);
  }
  return memberScores;
}
export const trafficScoreColor=score=>score===undefined?'':score>=70?'green':score>=50?'amber':score>=30?'red':'gray';
export function chapterSchedule(state){
  return live(state.other).filter(row=>row.kind==='chapter-schedule')
    .sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time,'en'));
}
export function shiftCalendarMonth(month,offset){
  const date=new Date(month+'-01T00:00:00Z');
  date.setUTCMonth(date.getUTCMonth()+offset);
  return date.toISOString().slice(0,7);
}
export function calendarDates(month){
  const start=new Date(month+'-01T00:00:00Z');
  const next=new Date(start);
  next.setUTCMonth(next.getUTCMonth()+1);
  const day=new Date(start);
  day.setUTCDate(day.getUTCDate()-day.getUTCDay());
  const cells=[];
  do {
    const date=day.toISOString().slice(0,10);
    const weekday=day.getUTCDay();
    cells.push({date,day:day.getUTCDate(),weekday,inMonth:date.startsWith(month)});
    day.setUTCDate(day.getUTCDate()+1);
  } while(day<next||day.getUTCDay()!==0);
  return cells;
}
export function calendarDays(state,month){
  const records=chapterSchedule(state);
  return calendarDates(month).map(cell=>{
    const {date,weekday}=cell;
    const items=records.filter(row=>!row.cancelled&&row.date<=date&&date<=(row.endDate||row.date));
    const cancelled=records.filter(row=>row.cancelled&&row.date===date&&row.type==='주간회의');
    if(weekday===3&&!records.some(row=>row.regularDate===date||row.date===date&&row.type==='주간회의')){
      items.push(regularMeeting(date));
      items.sort((a,b)=>(a.time||'').localeCompare(b.time||'','en'));
    }
    return {...cell,items,cancelled};
  });
}
const committeeRole=member=>String(member.chapterRole||'').replace(/\s+/g,'');
export function meetingParticipants(state){
  return currentMembers(state).filter(member=>
    ['부의장','멤버십','멤버십위원','멤버십위원장'].includes(committeeRole(member)));
}

export const config = state => live(state.settings)[0] || {...seed().settings[0],next:'',criteria:[]};
export const isRenewalApproved=status=>status==='승인'||status==='조건부 승인';
export function renewalSchedule(member,today=localDate()){
  const storedExpiry=member.expiry||'';
  const monthNumber=/^(?:[1-9]|1[0-2])(?=월$)/.exec(member.renewalMonth)?.[0];
  if(!monthNumber) return {month:storedExpiry.slice(0,7),expiry:storedExpiry};
  const monthSuffix='-'+monthNumber.padStart(2,'0');
  const storedMonth=storedExpiry.slice(0,7);
  let year=/^[1-9][0-9]{3}$/.test(member.renewalYear)?String(member.renewalYear):'';
  if(!year&&/^[1-9][0-9]{3}-(?:0[1-9]|1[0-2])$/.test(storedMonth)){
    const following=shiftCalendarMonth(storedMonth,1);
    year=(following.endsWith(monthSuffix)?following:storedMonth).slice(0,4);
  }
  if(!year){
    year=today.slice(0,4);
    if(year+monthSuffix<today.slice(0,7)) year=String(Number(year)+1);
  }
  const month=year+monthSuffix;
  const end=new Date(month+'-01T00:00:00Z');
  end.setUTCDate(0);
  return {month,expiry:end.toISOString().slice(0,10)};
}
function matchesRenewalCycle(schedule,cycle){
  const month=cycle?.slice(0,7);
  return Boolean(month&&(month===schedule.month||month===schedule.expiry.slice(0,7)));
}
export function currentRenewal(state,member,today){
  const schedule=renewalSchedule(member,today);
  if(!schedule.month) return undefined;
  const earliest=shiftCalendarMonth(schedule.month,-3)+'-01';
  return live(state.renewals).filter(row=>{
    if(row.member!==member.id) return false;
    const cycleDate=row.cycle??row.due;
    return cycleDate?matchesRenewalCycle(schedule,cycleDate):row.date>=earliest;
  }).sort((a,b)=>(b.approvedOn||b.date||'').localeCompare(a.approvedOn||a.date||'','en')||
    (b.updatedAt||'').localeCompare(a.updatedAt||'','en'))[0];
}
export function currentMpe(state,member){
  const schedule=renewalSchedule(member);
  return live(state.mpe).find(row=>row.member===member.id&&
    (schedule.month?matchesRenewalCycle(schedule,row.cycle):!row.cycle));
}
export function renewalGroups(state,today=localDate()){
  const month=today.slice(0,7);
  const bands=new Map([0,1,2,3].map((offset,index)=>[
    shiftCalendarMonth(month,offset),['current','one','two','three'][index],
  ]));
  const groups={current:[],one:[],two:[],three:[],expired:[]};
  const members=currentMembers(state)
    .map(member=>({member,schedule:renewalSchedule(member,today)}))
    .filter(({schedule})=>schedule.month)
    .sort((a,b)=>a.schedule.expiry.localeCompare(b.schedule.expiry,'en')||a.member.name.localeCompare(b.member.name,'ko'));
  for(const {member,schedule} of members){
    const decision=currentRenewal(state,member,today);
    const approvedMonth=(decision?.approvedOn||decision?.date||'').slice(0,7);
    if(isRenewalApproved(decision?.status)&&approvedMonth&&approvedMonth<month&&schedule.month<=month) continue;
    const band=schedule.month<month?'expired':bands.get(schedule.month);
    if(band) groups[band].push(member);
  }
  return groups;
}
export const renewalTargets=(state,today)=>Object.values(renewalGroups(state,today)).flat();
export function attendanceFor(state,date,member) {
  const proxy = live(state.visitors).find(row=>row.date===date && row.member===member && row.type==='대리인' && row.status==='참석');
  const row = live(state.attendance).find(row=>row.date===date && row.member===member);
  const leave = live(state.leaves).find(row=>row.member===member && row.status==='승인' && row.start<=date && date<=row.end);
  if (proxy) return {...row,status:'대리인',proxy:proxy.name};
  return row || {status:leave?'병가':'미확인'};
}
export function attendanceTotals(state,date,members=currentMembers(state)) {
  const counts = Object.fromEntries(statuses.map(status=>[status,0]));
  let both = 0;
  for (const member of members) {
    const row=attendanceFor(state,date,member.id);
    counts[row.status]++;
    if (row.status==='지각' && row.early) both++;
  }
  return {counts,both,total:members.length};
}
export function attendanceReport(state,date) {
  const members=currentMembers(state);
  const {counts,total}=attendanceTotals(state,date,members);
  const names=Object.fromEntries(statuses.map(status=>[status,[]]));
  for(const member of members){
    const row=attendanceFor(state,date,member.id);
    if(row.status==='정상 출석') continue;
    const detail=row.status==='지각'&&row.early?' (조퇴도 해당)':'';
    names[row.status].push(member.name+detail);
  }
  const guests=live(state.guests).filter(row=>row.date===date);
  return {
    title:config(state).reportTitle||'미다스챕터 주간회의 출결 보고',
    date,total,
    rows:statuses.filter(status=>status!=='미확인').map(status=>({status,count:counts[status],names:names[status]})),
    guests:['디렉터','앰버서더'].flatMap(type=>{
      const records=guests.filter(row=>row.type===type);
      return records.length?[{type,names:records.map(row=>row.name+' '+row.status)}]:[];
    }),
  };
}
export function reportText({title,date,total,rows,guests}){
  return [
    title,`주간회의 날짜  ${date}`,`총원  ${total}명`,'',
    ...rows.flatMap(({status,count,names})=>[`${status} ${count}명`,...(names.length?[names.join(' · ')]:[])]),
    ...guests.map(({type,names})=>type+' · '+names.join(', ')),
  ].join('\n');
}
export const reportFor=(state,date)=>reportText(attendanceReport(state,date));
function importMemberMatches(state,id,name,aliases,listeningNumber){
  const available=live(state.members);
  const byId=available.find(row=>row.id===id);
  if(byId) return [byId];
  const normalize=value=>String(value||'').normalize('NFC').replace(/\s+/g,'');
  const names=new Set([name,...(aliases||[])].map(normalize).filter(Boolean));
  const matches=available.filter(row=>names.has(normalize(row.name)));
  const numbered=listeningNumber?matches.filter(row=>Number(row.listeningNumber)===Number(listeningNumber)):[];
  return numbered.length?numbered:matches;
}
export function workbookChanges(state,changes,criteria){
  const idMap=new Map();
  for(const {row} of changes.filter(change=>change.table==='members')){
    const matches=importMemberMatches(state,row.id,row.name,row.sourceAliases,row.listeningNumber);
    if(matches.length>1) throw Error('같은 회원으로 보이는 기존 기록이 여러 개 있습니다.');
    idMap.set(row.id,matches[0]?.id||row.id);
  }
  if(new Set(idMap.values()).size!==idMap.size) throw Error('여러 명단이 같은 기존 회원과 일치합니다.');
  const output=changes.flatMap(({table,row})=>{
    const translated={...row};
    if(table==='members') translated.id=idMap.get(row.id);
    for(const field of ['member','inviter']){
      if(idMap.has(row[field])) translated[field]=idMap.get(row[field]);
    }
    if(Array.isArray(row.attendeeIds)) translated.attendeeIds=row.attendeeIds.map(id=>idMap.get(id)||id);
    const before=(state[table]||[]).find(item=>item.id===translated.id);
    if(before?.sourceWorkbook||before?.deleted) return [];
    if(table==='mpe'&&live(state.mpe).some(item=>item.member===translated.member&&item.cycle===translated.cycle)) return [];
    return [{table,row:table==='members'?{...before,...translated}:translated}];
  });
  const current=config(state);
  if(!current.confirmed){
    if(!Array.isArray(criteria)||criteria.length!==8||criteria.some(item=>!item?.name||JSON.stringify(item.scores)!=='[0,1]')) {
      throw Error('스프레드시트 평가표 형식이 올바르지 않습니다.');
    }
    output.push({table:'settings',row:{...current,criteria,confirmed:true,mpeMinimum:5}});
  }
  return output;
}
export function memberPatchTargets(state,patches){
  if(!Array.isArray(patches)||!patches.length||patches.length>100||
     patches.some(patch=>!patch||typeof patch!=='object'||!patch.name)){
    throw Error('멤버 수정 파일 형식이 올바르지 않습니다.');
  }
  const targets=patches.map(patch=>{
    const matches=importMemberMatches(state,patch.id,patch.name,patch.aliases,patch.listeningNumber);
    return matches.length===1?matches[0].id:'';
  });
  return targets.map(id=>targets.indexOf(id)===targets.lastIndexOf(id)?id:'');
}
export function memberPatchChanges(state,patches,targetIds){
  const targets=targetIds||memberPatchTargets(state,patches);
  const members=new Map(live(state.members).map(row=>[row.id,row]));
  if(targets.length!==patches.length||new Set(targets).size!==targets.length||targets.some(id=>!members.has(id))){
    throw Error('수정 항목마다 서로 다른 기존 회원을 선택하세요.');
  }
  const fields=['name','chapterRole','committeeDuty','listeningNumber','greenClub','goldClub','communityBuilder','bniRole'];
  return patches.map((patch,index)=>{
    const row=members.get(targets[index]);
    const updated={...row};
    if(patch.removeViceChair&&committeeRole(row)==='부의장') updated.chapterRole='';
    for(const field of fields){
      if(Object.hasOwn(patch,field)) updated[field]=patch[field];
    }
    return {table:'members',row:updated};
  }).filter(({row})=>{
    const previous=state.members.find(member=>member.id===row.id);
    return fields.some(field=>previous[field]!==row[field]);
  });
}
function auditRecord(row){
  if(!Array.isArray(row?.attachments)) return row;
  return {...row,attachments:row.attachments.map(({data,...metadata})=>metadata)};
}
export function changedAuditFields(before,after){
  const same=(left,right)=>{
    if(left===right) return true;
    if(!left||!right||typeof left!=='object'||typeof right!=='object'||Array.isArray(left)!==Array.isArray(right)) return false;
    const keys=Object.keys(left);
    return keys.length===Object.keys(right).length&&keys.every(key=>Object.hasOwn(right,key)&&same(left[key],right[key]));
  };
  return [...new Set([...Object.keys(before||{}),...Object.keys(after||{})])]
    .filter(key=>!['id','actor','createdBy','updatedBy','updatedAt'].includes(key)&&!same(before?.[key],after?.[key])).sort();
}
const wonMultipliers={'천만':10_000_000,'백만':1_000_000,'만':10_000,'천':1_000};
export function mpeCriterionTarget(item){
  if(item.scores.length!==2||!item.scores.includes(0)||!item.scores.includes(1)) return undefined;
  const annual=/\(연\s*([0-9][0-9,]*(?:\.[0-9]+)?)\s*(회|건|명|점)\s*\)/u.exec(item.name);
  if(annual) return {minimum:Number(annual[1].replaceAll(',','')),unit:annual[2],period:'연간'};
  const match=/([0-9][0-9,]*(?:\.[0-9]+)?)\s*(천만|백만|만|천)?\s*(원|점|회|건|명)\s*이상/u.exec(item.name);
  if(!match) return undefined;
  const [,value,magnitude,unit]=match;
  const minimum=Number(value.replaceAll(',',''))*(wonMultipliers[magnitude]||1);
  if(!Number.isFinite(minimum)) return undefined;
  const period=/주\s*평균/u.test(item.name)?'주 평균':/월\s*평균/u.test(item.name)?'월 평균':
    /연간|연\s*\d/u.test(item.name)?'연간':'';
  return {minimum,unit,period};
}
export function automaticMpeScore(item,value){
  const target=mpeCriterionTarget(item);
  if(target&&Number.isFinite(value)&&value>=0) return Number(value>=target.minimum);
}
export function isMpeTraining(item){
  const name=item.name.replace(/\s+/g,'');
  return item.scores.length===2&&item.scores.includes(0)&&item.scores.includes(1)&&
    name.includes('멘토입문교육')&&/MSP/i.test(name);
}
export function mpeTrainingCompletion(completion,previousScore){
  return completion??{mentor:previousScore===1,msp:previousScore===1};
}
export function mpeScores(criteria,scores={},achieved={},trainingCompletions={}){
  const result={...scores};
  criteria.forEach((item,index)=>{
    if(isMpeTraining(item)){
      const {mentor,msp}=mpeTrainingCompletion(trainingCompletions[index],scores[index]);
      result[index]=Number(mentor===true&&msp===true);
      return;
    }
    const score=automaticMpeScore(item,achieved[index]);
    if(score!==undefined) result[index]=score;
  });
  return result;
}
export function scoreInfo(criteria,scores={}) {
  const selected=criteria.filter((item,i)=>item.scores.includes(scores[i]));
  return {answered:selected.length,total:selected.reduce((sum,item)=>sum+scores[criteria.indexOf(item)],0),max:criteria.reduce((sum,item)=>sum+Math.max(...item.scores),0)};
}
export function applyChanges(state, changes, actor, now=new Date().toISOString()) {
  const next={...state,audit:[...(state.audit||[])]};
  for(const {table,row} of changes) {
    if(table==='audit'||!Array.isArray(next[table])||!row.id) throw Error('잘못된 변경입니다.');
    const before=next[table].find(item=>item.id===row.id)||null;
    const after={...row,createdBy:before?.createdBy||actor,updatedBy:actor,updatedAt:now};
    next[table]=[...next[table].filter(item=>item.id!==row.id),after];
    const changedFields=changedAuditFields(before,after);
    const entry={id:crypto.randomUUID(),table,actor,date:now,recordId:row.id,
      before:auditRecord(before),after:auditRecord(after),changedFields};
    if(changedFields.includes('attachments')){
      entry.filesBefore=before?.attachments||[];
      entry.filesAfter=after.attachments||[];
    }
    const evaluationEdit=changedFields.some(key=>['date','interviewDate','interviewNotes','interviewerIds','interviewScore',
      'interviewAssessment','scores','achieved','trainingCompletions','assessment','opinion','notes','decision','attachments'].includes(key));
    if(evaluationEdit&&['admissions','renewals','mpe'].includes(table)){
      const member=table==='mpe'&&state.members.find(member=>member.id===row.member);
      const approval=member&&currentMpe({...state,mpe:[row]},member) ? currentRenewal(state,member) : before;
      if(isRenewalApproved(approval?.status)&&(table==='mpe'||isRenewalApproved(after.status))&&!after.deleted){
        entry.approvalRecordId=approval.id;
        entry.approvalTable=table==='admissions'?'admissions':'renewals';
      }
    }
    next.audit.push(entry);
  }
  let result=next;
  for(const {table,row} of changes){
    if(table!=='admissions') continue;
    const application=result.admissions.find(item=>item.id===row.id);
    const name=String(application.name??'').trim();
    if(application.deleted||application.status!=='승인'||!name||result.members.some(member=>
      member.admissionId===application.id||trafficName(member.name)===trafficName(name))) continue;
    const numbers=live(result.members).map(member=>Number(member.listeningNumber)||0);
    const hasUnnumbered=chapterRoster(result).some(member=>!Number(member.listeningNumber));
    const member={
      id:crypto.randomUUID(),admissionId:application.id,name,company:application.company||'',specialty:application.specialty||'',
      status:'활동',listeningNumber:hasUnnumbered?null:Math.max(0,...numbers)+1,
      joined:application.approvedOn||application.date||localDate(new Date(now)),createdAt:now,
    };
    result=applyChanges(result,[{table:'members',row:member}],actor,now);
  }
  return result;
}
