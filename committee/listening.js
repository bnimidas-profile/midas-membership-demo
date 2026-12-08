import {calendarDates,chapterRoster,live,localDate,matchTrafficScores,shiftCalendarMonth,trafficArchive,trafficMonths,trafficScoreColor,visitorTypes} from './model.js?v=873b31b9c709';
import {escape as e} from './forms.js?v=873b31b9c709';

export const trainingSource='https://bnikorea.com/ko/training-bnikorea';
const decemberTrainingRevision='bni-korea-2026-12-capture';
const decemberTraining=[
  [1,'MSP 기본','내셔널 오피스','44,000원'],
  [2,'리퍼럴 마케팅 입문','내셔널 오피스','33,000원'],
  [3,'파워팀 입문','온라인','33,000원'],
  [4,'이달의 트레이닝 · 쉬운 비지터 초대','내셔널 오피스','33,000원'],
  [7,'직영 디렉터 포럼'],
  [8,'리퍼럴 스킬 워크숍','온라인','무료'],
  [9,'최강 파워팀 워크숍'],
  [9,'위클리 프레젠테이션','온라인','무료'],
  [10,'위너스·큐브 파워팀 워크숍'],
  [10,'드림 루틴 워크숍','내셔널 오피스','33,000원'],
  [11,'브레이크스루 파워팀 워크숍'],
  [11,'MSP 심화','온라인','무료'],
  [14,'MGF (멤버 그로스 포럼)'],
  [14,'직영 의장 포럼'],
  [15,'BNI에서의 대화법','내셔널 오피스','33,000원'],
  [15,'LT 합동 포럼'],
  [16,'피처 프레젠테이션','온라인','무료'],
  [17,'COO와 갱신 대상자 간담회','내셔널 오피스'],
  [17,'멘토 입문','내셔널 오피스','44,000원'],
  [18,'M1','내셔널 오피스','220,000원'],
  [21,'내셔널 디렉터와 신입 멤버 간담회','온라인'],
  [21,'직영 앰배서더 포럼'],
  [22,'BNI 커넥트 앱&웹','내셔널 오피스','33,000원'],
  [23,'굿챕터 파워팀 워크숍'],
  [23,'원투원 입문','내셔널 오피스','33,000원'],
  [24,'성공 지도 그리기','내셔널 오피스','44,000원'],
  [28,'MGF (멤버 그로스 포럼)'],
  [28,'런칭 리더 포럼'],
];

export const listeningWeek='listening-sheet-week';
export const listeningMonth='listening-sheet-month';
export const listeningContacts='listening-sheet-contacts';
export const listeningClubHistory='listening-sheet-club-history';
export const listeningId=(kind,period)=>kind+'-'+period;
export const listeningRecord=(state,kind,period)=>live(state.board).find(row=>row.id===listeningId(kind,period)&&row.kind===kind);
const normalize=name=>String(name??'').normalize('NFC').replace(/\s+/g,'').toLowerCase();
const colors={green:'그린라이트',amber:'앰버',red:'레드',gray:'그레이'};
export const validListeningMonth=value=>/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(value);
export function validListeningDate(value){
  if(!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) return false;
  const date=new Date(value+'T00:00:00Z');
  return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===value;
}
export function listeningTraffic(state,members,through){
  const reports=trafficArchive(state.board).snapshot?.reports||{};
  const months=trafficMonths(reports).filter(month=>!through||month<=through);
  const {starts}=clubHistory(state);
  const reportMonth=months.at(-1);
  const progress=new Map(members.map(member=>{
    const history=starts[member.id];
    const since=history?.since;
    const club=since?(!through||since<=through):Boolean(member.greenClub);
    return [member.id,{club,clubSince:club?since:undefined,retainedMonths:undefined,above:0,below:0,score:undefined}];
  }));
  let previous='';
  for(const month of months){
    const adjacent=previous&&shiftCalendarMonth(previous,1)===month;
    const scores=matchTrafficScores(reports[month].rows,members);
    for(const [id,row] of progress){
      const score=scores.get(id);
      row.above=score>=70?(adjacent?row.above:0)+1:0;
      row.below=score<70?(adjacent?row.below:0)+1:0;
      row.score=score;
      if(month<=(starts[id]?.recordedMonth||'')){
        row.below=Math.min(row.below,2);
        continue;
      }
      if(row.club&&row.below===3){
        row.club=false;
        row.clubSince=undefined;
      }
      if(!row.club&&row.above===6){
        row.club=true;
        row.clubSince=month;
      }
    }
    previous=month;
  }
  for(const [id,row] of progress){
    if(!row.clubSince) continue;
    const asOf=through||[reportMonth||'',starts[id]?.recordedMonth||''].sort().at(-1);
    row.retainedMonths=(Number(asOf.slice(0,4))-Number(row.clubSince.slice(0,4)))*12+
      Number(asOf.slice(5))-Number(row.clubSince.slice(5))+1;
  }
  return {reportMonth,progress};
}

const textField=(key,label,type='textarea')=>({key,label,type});
const presentationFields=[['name','발표자'],['date','발표일'],['field','전문분야'],['customer','핵심고객'],['visitor','희망 비지터']];
const featureTitle=index=>index===0?'이번 주 피처':'예정 피처 '+index;
const featureFields=index=>presentationFields.map(([key,label])=>textField('feature'+index+key,label,'text'));
const weeklyFields=[
  textField('term','기수·표제','text'),textField('attendee','경청표 성명','text'),textField('meta','챕터 안내'),textField('note','네트워킹 메모'),
  textField('goals','챕터 목표'),textField('mvp','이달의 MVP'),textField('mentors','멘토 배정'),
  textField('renewals','갱신 안내'),textField('renewNote','갱신 메모'),textField('notice','공지'),
  textField('contribution','기여 및 소개'),
];
const guestKeys={비지터:'visitorLines',참관인:'observerLines',대리인:'substituteLines'};
const guestFields=visitorTypes.map(type=>textField(guestKeys[type],type+' 추가 명단'));
const leadersFields=[textField('leaders','네트워킹 리더 · 한 줄에 한 명')];
const trainingFields=[textField('training','교육 일정 · 한 줄에 한 건')];
const trainingDayFields=[textField('dayTraining','시간 · 교육명 (한 줄에 한 건)')];
const memberFields=[textField('phone','연락처','tel'),textField('memo','찾는 소개 / 메모')];

const lines=value=>String(value??'').split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
const paragraphs=value=>lines(value).map(line=>'<p>'+e(line)+'</p>').join('');
const cell=value=>'<td>'+e(value??'')+'</td>';
const featureIndexes=[0,1,2];
const block=(title,items)=>'<fieldset><legend>'+title+'</legend>'+items+'</fieldset>';
const detailsFor=(week,id)=>week.rosterDetails?.[id]||{};
export const contactBook=state=>live(state.board).find(row=>row.id===listeningContacts&&row.kind===listeningContacts)||
  {id:listeningContacts,kind:listeningContacts,name:'경청표 회원 연락처',contacts:{}};
const clubHistory=state=>live(state.board).find(row=>row.id===listeningClubHistory&&row.kind===listeningClubHistory)||
  {id:listeningClubHistory,kind:listeningClubHistory,name:'경청표 그린클럽 유지기간',starts:{}};
const memberContact=(contacts,member,detail)=>contacts[member.id]??(detail.phone||member.phone||'');
export const setListeningContacts=(book,contacts)=>({...book,contacts:{...book.contacts,...contacts}});
export function trainingSchedule(value,month){
  const days=new Map();
  const undated=[];
  for(const line of lines(value)){
    const dateAndTitle=/^(?:(\d{4})\s*[-./년]\s*)?(\d{1,2})\s*[-./월]\s*(\d{1,2})(?:\s*일)?(?:[.)])?\s+(.+)$/.exec(line);
    if(!dateAndTitle){undated.push(line);continue;}
    const [,year=month.slice(0,4),m,d,title]=dateAndTitle;
    const date=year+'-'+m.padStart(2,'0')+'-'+d.padStart(2,'0');
    if(!validListeningDate(date)||date.slice(0,7)!==month){undated.push(line);continue;}
    if(!days.has(date)) days.set(date,[]);
    days.get(date).push(title);
  }
  return {days,undated};
}
const trainingText=({days,undated})=>[
  ...[...days].sort(([a],[b])=>a.localeCompare(b)).flatMap(([day,titles])=>titles.map(title=>day+' '+title)),
  ...undated,
].join('\n');
export function replaceTrainingDay(value,date,items){
  const schedule=trainingSchedule(value,date.slice(0,7));
  schedule.days.set(date,lines(items));
  return trainingText(schedule);
}
export function trainingEntry(text){
  const mode=/온라인/.test(text)?'online':/오프라인|내셔널\s*오피스/.test(text)?'offline':'';
  const amount=/\d[\d,]*\s*원/.exec(text)?.[0]||'';
  const fee=/무료/.test(text)||/^0\s*원$/.test(amount)?'free':/유료/.test(text)||amount?'paid':'';
  return {mode,fee,amount};
}
const courseKey=text=>text.replace(/^이달의 트레이닝\s*·\s*/,'').replace(/워크샵/g,'워크숍')
  .toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
export function listeningTraining(row,month){
  if(month!=='2026-12'||row.trainingSource===decemberTrainingRevision) return row.training||'';
  const schedule=trainingSchedule(row.training,month);
  for(const [day,title,format,price] of decemberTraining){
    const date=month+'-'+String(day).padStart(2,'0');
    const entries=schedule.days.get(date)||[];
    const key=courseKey(title);
    const index=entries.findIndex(entry=>courseKey(entry).includes(key));
    if(index<0) entries.push([title,format,price].filter(Boolean).join(' · '));
    else {
      if(/^[^·]{2,18} · (?:유료|무료) · (?:온라인|오프라인)$/.test(entries[index+1]||'')){
        entries[index]+=' · '+entries.splice(index+1,1)[0];
      }
      const current=trainingEntry(entries[index]);
      const addPrice=!current.fee||current.fee==='paid'&&!current.amount&&price!=='무료';
      entries[index]=[entries[index],!current.mode&&format,addPrice&&price].filter(Boolean).join(' · ');
    }
    schedule.days.set(date,entries);
  }
  return trainingText(schedule);
}
export const saveListeningTraining=(row,training)=>({...row,training,
  ...(row.month==='2026-12'?{trainingSource:decemberTrainingRevision}:{})});
export function trainingEventMarkup(text,classes='',details=false){
  const {mode,fee,amount}=trainingEntry(text);
  const modeLabel={online:'온라인',offline:'오프라인'}[mode];
  const feeLabel={free:'무료',paid:'유료'}[fee];
  const badge=feeLabel?'<span class="training-fee training-'+fee+'">'+feeLabel+(details&&fee==='paid'&&amount?' '+e(amount):'')+'</span>':'';
  return '<span class="training-event'+(mode?' training-'+mode:'')+' '+classes+'">'+
    '<span class="training-title">'+e(details?text:text.split(/ · (?=(?:온라인|오프라인|내셔널\s*오피스|무료|유료|[\d,]+\s*원)(?:$| · ))/)[0])+'</span>'+
    (details&&modeLabel?'<span class="training-mode">'+modeLabel+'</span>':'')+badge+'</span>';
}
export function listeningEditor(state,view,period,memberId,formFields){
  const monthly=['leaders','training','training-day'].includes(view);
  const kind=monthly?listeningMonth:listeningWeek;
  const row=listeningRecord(state,kind,period)||{id:listeningId(kind,period),kind,name:'경청표 '+period,[monthly?'month':'date']:period};
  const fields={weekly:weeklyFields,guests:guestFields,leaders:leadersFields,training:trainingFields,'training-day':trainingDayFields,member:memberFields}[view];
  if(!fields&&view!=='features') return;
  const title={weekly:'주간 브리핑 수정',guests:'추가 방문자 명단 수정',leaders:'네트워킹 리더 수정',
    training:'교육 일정 일괄 수정','training-day':memberId+' 교육 일정',member:'회원 경청표 정보 수정',features:'피처 프레젠테이션 수정'}[view];
  const details=detailsFor(row,memberId);
  const member=view==='member'?state.members.find(item=>item.id===memberId):null;
  const training=monthly?listeningTraining(row,period):'';
  const formValues=member?{...details,phone:memberContact(contactBook(state).contacts,member,details)}:view==='training-day'?
    {dayTraining:(trainingSchedule(training,period).days.get(memberId)||[]).join('\n')}:view==='training'?{...row,training}:row;
  const body=view==='features'?featureIndexes.map(index=>block(featureTitle(index),formFields(featureFields(index),row,state))).join('')
    :formFields(fields,formValues,state);
  return {row,title,formValues,fields:fields||featureIndexes.flatMap(featureFields),body:
    (view==='training'?'<p class="muted">공식 페이지에서 확인한 일정을 붙여넣으세요. 한 줄에 날짜와 교육명을 입력하면 달력에 표시됩니다. 예: '+e(period)+'-08 14:00 교육명</p>':'')+body};
}

function guestsFor(state,week,date,type){
  const current=live(state.visitors).filter(visitor=>visitor.date===date&&visitor.type===type&&visitor.status!=='불참');
  const names=new Set(current.map(visitor=>normalize(visitor.name)));
  const extra=lines(week[guestKeys[type]]).filter(line=>!names.has(normalize(line.split(' · ')[0])));
  return {current,extra};
}
export function listeningPaperData(state,date,month){
  const week=listeningRecord(state,listeningWeek,date)||{};
  const monthly=listeningRecord(state,listeningMonth,month)||{};
  const members=chapterRoster(state);
  const {contacts}=contactBook(state);
  const dateMonth=date.slice(0,7);
  const {progress}=listeningTraffic(state,members,dateMonth<localDate().slice(0,7)?dateMonth:'');
  const buildGuests=type=>{
    const {current,extra}=guestsFor(state,week,date,type);
    const contact=id=>state.members.find(member=>member.id===id)?.name||'';
    return [...current.map(visitor=>[
      visitor.name,visitor.company,visitor.specialty,visitor.phone,contact(visitor.inviter||visitor.member),
      [type==='비지터'?'':type,visitor.notes].filter(Boolean).join(' · '),
    ]),...extra.map(line=>{
      const fields=line.split(' · ');
      if(type!=='비지터'&&!fields.some(field=>field.includes(type))) fields[5]=[type,fields[5]].filter(Boolean).join(' · ');
      return fields;
    })];
  };
  return {
    date,month,week,monthly,
    members:members.map(member=>{
      const detail=detailsFor(week,member.id);
      return {...member,...detail,phone:memberContact(contacts,member,detail),...progress.get(member.id)};
    }),
    visitors:buildGuests('비지터'),
    substitutes:[...buildGuests('대리인'),...buildGuests('참관인')],
    features:featureIndexes.map(index=>Object.fromEntries(presentationFields.map(([key])=>[key,week['feature'+index+key]]))),
    training:trainingSchedule(listeningTraining(monthly,month),month),
  };
}
function memberRows(state,week,date,ui){
  const members=chapterRoster(state);
  const {contacts}=contactBook(state);
  const todayMonth=localDate().slice(0,7);
  const month=date.slice(0,7);
  const {reportMonth,progress}=listeningTraffic(state,members,month<todayMonth?month:'');
  const counts=members.filter(member=>progress.get(member.id).club).length;
  const rows=members.map(member=>{
    const {club,retainedMonths,above,below,score}=progress.get(member.id);
    const color=trafficScoreColor(score);
    const detail=detailsFor(week,member.id);
    const status=club?'그린클럽 · '+(retainedMonths?'유지 '+retainedMonths+'개월':'시작월 미등록')+
      (below?' · 70점 미만 '+below+'개월 연속':'')
      :above?'그린라이트 · '+above+'/6개월':colors[color]||'점수 미등록';
    const name='<span'+(color?' class="member-traffic traffic-'+color+'"':'')+'>'+e(member.name)+'</span>';
    return '<tr>'+cell(member.displayNumber)+
      '<td>'+name+ui.btn('수정','listening-edit:member:'+member.id,'text-button listening-controls')+'</td>'+
      [member.chapterRole,member.renewalMonth,member.company,member.specialty,memberContact(contacts,member,detail),status,
       score,detail.memo].map(cell).join('')+'</tr>';
  }).join('');
  const heading='미다스 멤버 명단';
  return ui.section(heading,'<p class="muted">전체 '+members.length+'명 · 그린클럽 '+counts+'명 · '+
    (reportMonth?e(reportMonth)+' 트래픽라이트 적용':'공용 트래픽라이트 보고서 없음')+'</p>'+
    '<p class="muted">그린클럽 진입은 6개월 연속 70점 이상, 유지 자격 상실은 3개월 연속 70점 미만입니다.</p>'+
    '<div class="listening-table"><table><thead><tr>'+
    ['번호','성명','챕터 직무','갱신월','회사명','전문분야','연락처','그린 유지','점수','찾는 소개 / 메모']
      .map(label=>'<th scope="col">'+label+'</th>').join('')+'</tr></thead><tbody>'+rows+'</tbody></table></div>');
}
function weeklyGuests(state,week,date,ui){
  return ui.section('주간 방문자','<div class="listening-grid">'+visitorTypes.map((type,index)=>{
    const {current,extra}=guestsFor(state,week,date,type);
    const guests=current.map(row=>{
      const detail=[row.company,row.specialty,row.notes].filter(Boolean).join(' · ');
      return '<li><strong>'+e(row.name)+'</strong>'+(detail?'<span>'+e(detail)+'</span>':'')+
        ui.btn('수정','edit:visitors:'+row.id,'text-button listening-controls')+'</li>';
    }).join('')+extra.map(line=>'<li>'+e(line)+'</li>').join('');
    return '<div class="panel listening-card"><h3>'+type+'</h3>'+
      (guests?'<ul>'+guests+'</ul>':ui.empty('등록된 명단이 없습니다.'))+
      ui.btn('＋ '+type+' 등록','listening-guest:'+index,'secondary listening-controls')+'</div>';
  }).join('')+'</div>',ui.btn('추가 명단 수정','listening-edit:guests','secondary listening-controls'));
}
function features(week,ui){
  return ui.section('피처 프레젠테이션','<div class="listening-grid">'+featureIndexes.map(index=>{
    const presentations=featureFields(index).filter(field=>week[field.key]);
    return '<div class="panel listening-card"><h3>'+featureTitle(index)+'</h3>'+
      (presentations.length?'<dl>'+presentations.map(field=>'<dt>'+field.label+'</dt><dd>'+e(week[field.key])+'</dd>').join('')+'</dl>'
        :ui.empty('발표 일정이 없습니다.'))+'</div>';
  }).join('')+'</div>',ui.btn('피처 수정','listening-edit:features','secondary listening-controls'));
}
function trainingCalendar(month,value,ui){
  const {days,undated}=trainingSchedule(value,month);
  const today=localDate();
  const weekdays=['일','월','화','수','목','금','토'];
  const monthText=month.slice(0,4)+'년 '+Number(month.slice(5))+'월';
  const cells=calendarDates(month).map(({date,day,weekday,inMonth})=>{
    const events=inMonth?days.get(date)||[]:[];
    const css='calendar-day'+(!inMonth?' outside':weekday===0?' sunday':weekday===6?' saturday':'');
    const number='<span class="calendar-number">'+day+'</span>';
    if(!inMonth) return '<div class="'+css+'" aria-hidden="true">'+number+'</div>';
    const label=date+' 교육 일정 '+events.length+'건';
    return '<button type="button" class="'+css+'" data-action="listening-training-day:'+date+
      '" aria-label="'+label+'"'+(date===today?' aria-current="date"':'')+'>'+number+
      events.map(title=>trainingEventMarkup(title,'calendar-event')).join('')+'</button>';
  }).join('');
  return '<section id="listening-training" class="calendar-panel training-calendar">'+
    '<div class="calendar-header"><h2>교육 일정표</h2><div class="calendar-month">'+
    '<button type="button" class="text-button listening-controls" data-action="listening-training-month:-1" aria-label="이전 교육 일정 월">‹</button>'+
    '<strong>'+monthText+'</strong>'+
    '<button type="button" class="text-button listening-controls" data-action="listening-training-month:1" aria-label="다음 교육 일정 월">›</button>'+
    '</div><div class="training-calendar-tools listening-controls">'+
    '<a href="'+trainingSource+'" target="_blank" rel="noopener noreferrer">공식 교육 일정 ↗</a>'+
    ui.btn('일괄 수정','listening-edit:training')+'</div></div>'+
    '<div class="training-legend"><span class="training-event training-online">온라인</span><span class="training-event training-offline">오프라인</span>'+
    '<span class="training-fee training-paid">유료</span><span class="training-fee training-free">무료</span></div>'+
    '<div class="calendar-grid">'+weekdays.map((day,index)=>'<span class="calendar-weekday'+
      (index===0?' sunday':index===6?' saturday':'')+'">'+day+'</span>').join('')+cells+'</div>'+
    (undated.length?'<div class="listening-card"><h3>날짜 미지정 일정</h3>'+paragraphs(undated.join('\n'))+'</div>':'')+
    '</section>';
}
export function listeningScreen(state,date,month,ui){
  const week=listeningRecord(state,listeningWeek,date)||{};
  const monthData=listeningRecord(state,listeningMonth,month)||{};
  const updates=live(state.board).filter(row=>row.kind===listeningWeek).map(row=>row.date).filter(validListeningDate).sort().reverse();
  const weeklyDetails=weeklyFields.filter(field=>!['term','attendee','meta','note'].includes(field.key)&&week[field.key]);
  const history='<label class="field listening-controls">주간 기록<select id="listening-history"><option value="">날짜 선택</option>'+
    [...new Set([date,...updates])].sort().reverse().map(day=>'<option'+(day===date?' selected':'')+'>'+e(day)+'</option>').join('')+'</select></label>';
  return '<div class="listening-head">'+
    '<div class="toolbar listening-controls">'+ui.btn('← 업무보드','go:board','text-button')+
    ui.btn('원본 양식 미리보기','listening-preview','primary')+
    ui.btn('HTML 저장','listening-html')+
    (ui.shared?ui.btn('기존 경청표 가져오기','listening-import'):'')+'</div>'+
    '<h1>MIDAS 경청표</h1><p>'+e(date)+(week.term?' · '+e(week.term):'')+'</p>'+paragraphs(week.meta)+
    '<div class="toolbar listening-controls"><label class="field">회의 날짜<input id="listening-date" type="date" value="'+e(date)+'"></label>'+history+'</div></div>'+
    memberRows(state,week,date,ui)+weeklyGuests(state,week,date,ui)+features(week,ui)+
    ui.section('주간 브리핑','<div class="panel listening-card">'+(week.note?'<h3>네트워킹 메모</h3>'+paragraphs(week.note):'')+
      (weeklyDetails.length?weeklyDetails.map(field=>'<h3>'+field.label+'</h3>'+paragraphs(week[field.key])).join(''):
        !week.note?ui.empty('등록된 브리핑이 없습니다.'):'')+'</div>',
      ui.btn('브리핑 수정','listening-edit:weekly','secondary listening-controls'))+
    '<div class="toolbar listening-controls"><label class="field">리더·교육 일정 월<input id="listening-month" type="month" value="'+e(month)+'"></label></div>'+
    ui.section(e(month)+' 네트워킹 리더','<div class="panel listening-card">'+(paragraphs(monthData.leaders)||ui.empty('등록된 리더가 없습니다.'))+'</div>',
      ui.btn('리더 수정','listening-edit:leaders','secondary listening-controls'))+
    trainingCalendar(month,listeningTraining(monthData,month),ui);
}

function importedText(value){
  return typeof value==='string'?value.trim().slice(0,4000):'';
}
function importedLines(items){
  if(!Array.isArray(items)) return '';
  return items.map(item=>Array.isArray(item)?item.map(importedText).filter(Boolean).join(' · '):importedText(item)).filter(Boolean).join('\n');
}
function listeningMemberIds(state){
  const ids=new Map();
  for(const member of chapterRoster(state)){
    const key=normalize(member.name);
    ids.set(key,ids.has(key)?null:member.id);
  }
  return ids;
}
export function listeningContactImport(state,source){
  if(!Array.isArray(source?.members)) throw Error('연락처가 포함된 원본 경청표 HTML 또는 연락처 JSON을 선택하세요.');
  const memberIds=listeningMemberIds(state);
  const book=contactBook(state);
  const sourceContacts=new Map();
  for(const row of source.members){
    const name=normalize(row?.name);
    const phone=importedText(row?.phone);
    if(name&&phone) sourceContacts.set(name,sourceContacts.has(name)?'':phone);
  }
  const matches=[...sourceContacts].filter(([name,phone])=>memberIds.get(name)&&phone);
  const contacts=Object.fromEntries(matches.map(([name,phone])=>[memberIds.get(name),phone]));
  const row=matches.some(([name,phone])=>book.contacts[memberIds.get(name)]!==phone)?setListeningContacts(book,contacts):null;
  return {row,matched:matches.length,unmatched:sourceContacts.size-matches.length};
}
export function listeningClubImport(state,source){
  if(!validListeningDate(source?.date)||!Array.isArray(source.members)){
    throw Error('그린클럽 유지기간이 포함된 원본 경청표 HTML 또는 JSON을 선택하세요.');
  }
  const recordedMonth=source.date.slice(0,7);
  const ids=listeningMemberIds(state);
  const history=clubHistory(state);
  const entries=new Map();
  for(const member of source.members){
    const name=normalize(member?.name);
    const months=Number(member?.months);
    if(!name||member.status!=='club'||!Number.isInteger(months)||months<1||months>1200) continue;
    entries.set(name,entries.has(name)?null:{since:shiftCalendarMonth(recordedMonth,1-months),recordedMonth});
  }
  const matches=[...entries].filter(([name,entry])=>entry&&ids.get(name));
  const starts={...history.starts};
  let changed=false;
  for(const [name,entry] of matches){
    const id=ids.get(name);
    const previous=starts[id];
    if(previous?.recordedMonth>entry.recordedMonth||previous?.since===entry.since&&previous.recordedMonth===entry.recordedMonth) continue;
    starts[id]=entry;
    changed=true;
  }
  return {row:changed?{...history,starts}:null,matched:matches.length,unmatched:entries.size-matches.length};
}
const briefingKeys=['goals','mvp','renewals','renewNote','mentors','notice','contribution'];
function importedBriefingValue(value){
  if(!Array.isArray(value)) return importedText(value);
  return value.filter(Array.isArray).map(row=>row.map(importedText))
    .filter(row=>row.some(Boolean)).map(row=>row.join(' · ')).join('\n');
}
export function listeningImportChanges(state,backup,{secondPageOnly=false}={}){
  const records=backup?.version===1?Object.values(backup.records||{}):[backup];
  if(!records.length||records.length>100||
    records.some(row=>!row||!validListeningDate(row.date)||!secondPageOnly&&!Array.isArray(row.members))){
    throw Error('기존 경청표 HTML 또는 경청표 JSON 백업을 선택하세요.');
  }
  const existing=new Map(state.board.map(row=>[row.id,row]));
  const memberIds=listeningMemberIds(state);
  const next=new Map();
  const mergeBase=row=>{
    const previous=existing.get(row.id);
    return next.get(row.id)||(secondPageOnly&&previous?.kind===row.kind?{...row,...previous}:row);
  };
  for(const source of records.sort((a,b)=>a.date.localeCompare(b.date))){
    const date=source.date;
    const week={id:listeningId(listeningWeek,date),kind:listeningWeek,name:'경청표 '+date,date};
    const values={};
    if(!secondPageOnly){
      for(const {key} of weeklyFields) values[key]=importedText(source[key]);
      values.rosterDetails=Object.fromEntries(source.members.filter(member=>memberIds.get(normalize(member?.name)))
        .map(member=>[memberIds.get(normalize(member.name)),{phone:importedText(member.phone),memo:importedText(member.memo)}]));
      values.visitorLines=importedLines(source.visitors);
      const substitutes=Array.isArray(source.substitutes)?source.substitutes.filter(Array.isArray):[];
      values.observerLines=importedLines(substitutes.filter(row=>row.some(value=>typeof value==='string'&&value.includes('참관'))));
      values.substituteLines=importedLines(substitutes.filter(row=>!row.some(value=>typeof value==='string'&&value.includes('참관'))));
    }
    for(const key of briefingKeys){
      const value=importedBriefingValue(source[key]);
      if(value) values[key]=value;
    }
    for(const index of featureIndexes){
      for(const [key] of presentationFields){
        const value=importedText(source.features?.[index]?.[key]);
        if(value) values['feature'+index+key]=value;
      }
    }
    if(Object.keys(values).length) next.set(week.id,{...mergeBase(week),...values});
    const month=date.slice(0,7);
    const monthRow={id:listeningId(listeningMonth,month),kind:listeningMonth,name:'경청표 '+month,month};
    const leaders=importedLines(source.leaders);
    if(leaders) next.set(monthRow.id,{...mergeBase(monthRow),leaders});
    if(!validListeningMonth(source.calendarMonth)||!source.events||typeof source.events!=='object') continue;
    const trainingMonth=source.calendarMonth;
    const trainingId=listeningId(listeningMonth,trainingMonth);
    const events=Object.entries(source.events).map(([day,value])=>[trainingMonth+'-'+day.padStart(2,'0'),importedText(value)])
      .filter(([eventDate,value])=>validListeningDate(eventDate)&&value).sort(([a],[b])=>a.localeCompare(b));
    if(!events.length) continue;
    const trainingBase=mergeBase({id:trainingId,kind:listeningMonth,name:'경청표 '+trainingMonth,month:trainingMonth});
    const training=events.reduce((value,[eventDate,titles])=>replaceTrainingDay(value,eventDate,titles),
      secondPageOnly?trainingBase.training:'');
    next.set(trainingId,{...trainingBase,training});
  }
  return [...next.values()].filter(row=>{
    const previous=existing.get(row.id);
    return !previous||secondPageOnly&&!previous.deleted&&previous.kind===row.kind&&
      Object.keys(row).some(key=>row[key]!==previous[key]);
  }).map(row=>({table:'board',row}));
}
