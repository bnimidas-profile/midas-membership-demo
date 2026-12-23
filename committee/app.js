import {chapterRoster,currentMembers,changedAuditFields,ballotChoices,visibleVotes,isWithdrawn,isWithdrawalTransition,withdrawalVisit,calendarDays,shiftCalendarMonth,memberPatchChanges,memberPatchTargets,orderedMembers,upcomingMeeting,upcomingMeetingDetails,weeklyMeetingTime,attendanceReport,attendanceFor,attendanceTotals,config,entries,live,localDate,meetingParticipants,menus,nextMeeting,currentRenewal,currentMpe,renewalSchedule,isRenewalApproved,renewalGroups,reportText,automaticMpeScore,mpeCriterionTarget,isMpeTraining,mpeTrainingCompletion,mpeScores,scoreInfo,statuses,trafficMemberScores,trafficScoreColor,visitorTypes,workbookChanges} from './model.js?v=720fd84afa11';
import {escape as e,fields,formFields,interviewFields,readFields,scheduleFields} from './forms.js?v=720fd84afa11';
import {openStore} from './storage.js?v=720fd84afa11';
import {contactBook,listeningClubHistory,listeningClubImport,listeningContactImport,listeningContacts,listeningEditor,listeningImportChanges,listeningMonth,listeningPaperData,listeningRecord,listeningScreen,listeningTraining,listeningWeek,replaceTrainingDay,saveListeningTraining,setListeningContacts,trainingEventMarkup,trainingSchedule,validListeningDate,validListeningMonth} from './listening.js?v=720fd84afa11';
import {loadListeningPaperAssets,renderListeningPaper} from './listening-paper.js?v=720fd84afa11';
import {archivedAttachmentGallery,attachmentFields,downloadBoardFile,openAttachmentViewer,previewAttachmentFiles,previewBoardFile,readAttachments,readBoardFile,readRenewalAttachments,reportPng} from './media.js?v=720fd84afa11';

const app=document.querySelector('#app');
const dialog=document.querySelector('#dialog');
let store,state,meeting,query='',boardFileQuery='',mpeMember='',attendanceMode='meeting',historyMode='all',renewalFilter='all';
let meetingPinned=false,lastUpcoming,lastMonth,calendarMonth;
let promptInstall,reportFile,reportUrl,reportRevision=0;
let toastTimer,mpeSaving=false;
let memberSort='roster';
let listeningDate,listeningCalendarMonth;
let refreshingShared=false,lastSharedRefresh=0;
window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();promptInstall=event;});
const admin=()=>store.role==='admin';
const nameOf=id=>state.members.find(row=>row.id===id)?.name||'';
const route=()=>location.hash==='#mpe'||location.hash.startsWith('#renewals/')?'renewals':location.hash.slice(1)||'home';
function go(id){
  if(id==='board'&&['traffic','listening'].includes(route())){
    if(window.history.state?.fromTrafficBoard) return window.history.back();
    return location.replace('#board');
  }
  if(route()!==id||mpeMember){location.hash=id;return;}
  query='';
  if(id==='renewals') renewalFilter='all';
  render();
  if(['board','members','renewals','history','listening'].includes(id)) refreshSharedState();
}
function syncNavigation(){
  if(!state) return;
  document.querySelector('#attachment-viewer')?.close();
  document.querySelector('#board-file-viewer')?.close();
  const list=route()==='renewals'?window.history.state?.renewalList:
    route()==='board'?window.history.state?.trafficBoard:null;
  const memberId=/^#renewals\/([a-zA-Z0-9_-]+)$/.exec(location.hash)?.[1];
  mpeMember=live(state.members).some(member=>member.id===memberId)?memberId:'';
  renewalFilter=list?.filter||'all';
  query=list?.query||'';
  boardFileQuery=route()==='board'?list?.boardFileQuery||'':'';
  render();
  if(route()==='listening'&&!canOpen('listening')) listeningDenied();
  window.scrollTo(0,mpeMember?0:list?.scroll||0);
}
const icon=(symbol)=>`<span class="symbol" aria-hidden="true">${symbol}</span>`;
const btn=(label,action,cls='secondary')=>`<button type="button" class="${cls}" data-action="${e(action)}">${label}</button>`;
const empty=label=>`<div class="empty">${label}</div>`;
const search=label=>`<label class="search"><span aria-hidden="true">⌕</span><input type="search" id="search" placeholder="${label}" aria-label="${label}" value="${e(query)}"></label>`;
const dateInput=()=>`<label class="date-field">주간회의 날짜 <input type="date" id="meeting" value="${e(meeting)}"></label>`;
const visible=()=>config(state).menu.filter(id=>entries.some(([key])=>key===id));
const canOpen=id=>id==='settings'?admin():id==='traffic'?!store.demo&&visible().includes('board'):
  id==='listening'?visible().includes('board')&&(store.demo||store.listeningPrivate&&store.listeningAccess):
  ['home','all','alerts','schedule','history'].includes(id)||visible().includes(id);
function notify(message){
  const toast=document.querySelector('#toast');
  toast.textContent=message;
  clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>toast.textContent='',4000);
}
const busyOperations=new Map();
let busyTimer,busyDialog;
function updateBusyDialog(){
  const message=[...busyOperations.values()].at(-1);
  if(busyDialog) busyDialog.querySelector('p').textContent=message;
}
function beginBusy(message){
  const operation=Symbol();
  busyOperations.set(operation,message);
  if(busyOperations.size===1){
    busyTimer=setTimeout(()=>{
      busyDialog=document.createElement('dialog');
      busyDialog.className='busy-dialog';
      busyDialog.setAttribute('aria-labelledby','busy-message');
      busyDialog.innerHTML='<span class="busy-spinner" aria-hidden="true"></span><p id="busy-message" role="status"></p>';
      busyDialog.addEventListener('cancel',event=>event.preventDefault());
      updateBusyDialog();
      document.body.append(busyDialog);
      busyDialog.showModal();
    },180);
  } else updateBusyDialog();
  return ()=>{
    busyOperations.delete(operation);
    if(busyOperations.size){updateBusyDialog();return;}
    clearTimeout(busyTimer);
    busyDialog?.close();
    busyDialog?.remove();
    busyDialog=null;
  };
}
async function withBusy(message,work){
  const finish=beginBusy(message);
  try {return await work();}
  finally {finish();}
}
function clearReport(){
  reportRevision++;
  if(reportUrl) URL.revokeObjectURL(reportUrl);
  reportFile=reportUrl=undefined;
}
function closeDialog(){
  if(dialog.querySelector('#report-image')) clearReport();
  if(dialog.open) dialog.close();
}
dialog.addEventListener('close',()=>{if(!dialog.open&&dialog.querySelector('#report-image')) clearReport();updateMeetingDate();});
function modal(title,body,onSubmit,submit='저장'){
  closeDialog();
  dialog.innerHTML=`<form><div class="dialog-head"><h2>${title}</h2>${btn('×','close','icon-button')}</div><div class="dialog-body">${body}</div><div class="form-error" role="alert"></div><footer>${btn('닫기','close')} ${onSubmit?`<button class="primary" type="submit">${submit}</button>`:''}</footer></form>`;
  if(onSubmit) dialog.querySelector('form').onsubmit=async event=>{
    event.preventDefault();
    const form=event.currentTarget;
    const button=form.querySelector('[type=submit]');
    button.disabled=true;
    try {await withBusy(submit==='저장'?'저장 중…':'실행 중…',()=>onSubmit(form));if(form.isConnected) closeDialog();}
    catch(error){showSaveError(form.querySelector('.form-error'),error);button.disabled=false;}
  };
  dialog.showModal();
  dialog.querySelectorAll('textarea[name="agenda-detail"]').forEach(resizeAgenda);
  const period=dialog.querySelector('.schedule-period');
  if(period) period.querySelector('[name=endDate]').min=period.querySelector('[name=date]').value;
}
function showSaveError(target,error){
  target.textContent=error.message;
  if(error.code==='40001') target.insertAdjacentHTML('beforeend',' '+btn('최신 기록 확인','reload-record'));
}
async function save(changes,{refresh=true}={}){
  state=await withBusy('저장 중…',()=>store.save(changes));
  if(refresh) render();
  notify('저장했습니다.');
}
function canRefreshSharedState(){
  return state&&!store.demo&&route()!=='traffic'&&!document.hidden&&!busyOperations.size&&!mpeSaving&&
    !document.querySelector('dialog[open],#mpe-form[data-dirty]')&&
    !document.activeElement?.matches('input,textarea,select');
}
async function refreshSharedState(){
  if(refreshingShared||Date.now()-lastSharedRefresh<1000||!canRefreshSharedState()) return;
  refreshingShared=true;
  lastSharedRefresh=Date.now();
  try {
    const latest=await store.refresh(canRefreshSharedState);
    if(!latest) return;
    state=latest;
    updateMeetingDate();
    render();
  } catch {
    // Keep the current records visible when the connection is temporarily unavailable.
  } finally {
    refreshingShared=false;
  }
}
const upsert=(table,row)=>({table,row});
function header(){
  return `<header class="top"><div class="top-inner"><button class="brand" data-action="go:home" aria-label="홈"><img class="brand-icon" src="icon-192.png?v=5" alt="BNI membership" width="54" height="54"><span><strong>미다스챕터</strong><small>멤버십위원회</small></span></button><div class="top-actions"><button class="icon-button bell" data-action="go:alerts" aria-label="알림"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 12a2 2 0 0 0 4 0"/></svg></button> <button class="icon-button" data-action="go:all" aria-label="전체 메뉴">☰</button></div></div></header>`;
}
function nav(){
  const active=['traffic','listening'].includes(route())?'board':route();
  return `<nav class="bottom" aria-label="주 메뉴"><div>${[['home','홈','⌂'],['board','업무','▤'],['members','멤버','♙'],['renewals','갱신','↻'],['all','전체','⊞']].filter(([id])=>canOpen(id)).map(([id,label,symbol])=>`<button data-action="go:${id}" ${active===id?'aria-current="page"':''}>${icon(symbol)}<span>${label}</span></button>`).join('')}</div></nav>`;
}
const heading=(title,description='')=>`<div class="page-head"><h1>${title}</h1>${description?`<p>${description}</p>`:''}</div>`;
const section=(title,body,extra='')=>`<section><div class="section-head"><h2>${title}</h2>${extra}</div>${body}</section>`;
const prettyDate=date=>date?new Intl.DateTimeFormat('ko-KR',{month:'long',day:'numeric',weekday:'short',timeZone:'UTC'}).format(new Date(date+'T00:00:00Z')):'미정';
const statusColors={'정상 출석':'green','참석':'green','완료':'green','갱신완료':'green','승인':'green','조건부 승인':'amber','승인 후 수정됨':'amber','활동':'green','충족':'green','미충족':'red','병가':'blue','대리인':'violet','조퇴':'teal','지각':'amber','결석':'red','불참':'red','보완 필요':'red','미갱신':'red','휴회':'gray','미확인':'gray'};
const statusPill=status=>status?`<span class="pill ${statusColors[status]||''}">${e(status)}</span>`:'';
const renewalStatus=status=>status==='승인'?'갱신완료':status;
const memberBadges=[
  ['goldClub','골드클럽','gold'],
  ['greenClub','그린클럽','green'],
  ['communityBuilder','커뮤니티 빌더','plum'],
  ['director','디렉터','blue'],
  ['ambassador','엠버서더','yellow'],
  ['passportInProgress','패스포트 진행 중','teal'],
];
function hasMemberBadge(member,key){
  if(key==='director') return member.director??(member.bniRole==='디렉터');
  if(key==='ambassador') return member.ambassador??['앰버서더','엠버서더'].includes(member.bniRole);
  return Boolean(member[key]);
}
function rowCard(title,sub,action,end='',badges='',titleMarkup=e(title)){
  return `<button class="list-row" data-action="${e(action)}"><span><span class="row-title"><strong>${titleMarkup}</strong>${badges}</span><small>${e(sub)}</small></span><span class="row-end">${end}<span class="chevron">›</span></span></button>`;
}
const boardDocument='board-document',boardFavorite='board-favorite';
const isBoardResource=row=>[boardDocument,boardFavorite,'traffic-light-report','traffic-light-month',listeningWeek,listeningMonth,listeningContacts,listeningClubHistory].includes(row.kind);
const boardTasks=()=>live(state.board).filter(row=>!isBoardResource(row));
const urgent=()=>[...boardTasks(),...live(state.issues)].filter(row=>row.priority==='긴급'&&!['완료','해결'].includes(row.status));
const admissionsTitle='신규 입회 멤버';
const admissionStatus=status=>!status||status==='검토 중'?'진행 중':status;
const admissionDate=row=>String((row.status==='승인'&&row.approvedOn)||row.date||'');
const upcomingRenewalBands=[['one','1개월 전'],['two','2개월 전'],['three','3개월 전']];
function metricCard([id,label,value,unit,symbol,detail]){
  const breakdown=Array.isArray(value);
  const style=id==='members'?' metric-members':breakdown?' metric-with-breakdown':'';
  const accessibleLabel=breakdown?'':` aria-label="${label} ${value}${unit}"`;
  const content=breakdown
    ?`${detail?`<span class="metric-detail">${detail}</span>`:''}<span class="metric-breakdown">${value.map(([period,count])=>
      `<span class="metric-breakdown-row"><span>${period}</span><strong>${count}${unit}</strong></span>`).join('')}</span>`
    :`<strong>${value}<small>${unit}</small></strong><span class="metric-detail">${detail}</span>`;
  return `<button class="metric${style}" data-action="go:${id}"${accessibleLabel}><div class="metric-top">${icon(symbol)}<span class="chevron" aria-hidden="true">↗</span></div><span class="metric-label">${label}</span>${content}</button>`;
}
function admissionCounts(month){
  const counts=new Map();
  for(const row of live(state.admissions)){
    if(admissionDate(row).slice(0,7)!==month) continue;
    const status=admissionStatus(row.status);
    counts.set(status,(counts.get(status)||0)+1);
  }
  return ['승인','진행 중','보류','반려'].filter((status,index)=>index<2||counts.has(status))
    .map(status=>[status,counts.get(status)||0]);
}
function dashboard(){
  const planned=upcomingMeetingDetails(state);
  const date=planned.date;
  const members=currentMembers(state);
  const board=boardTasks();
  const renewals=renewalGroups(state);
  const renewalCounts=upcomingRenewalBands.map(([key,label])=>[label,renewals[key].length]);
  const metrics=[
    ['members','BNI 전체 멤버',members.length,'명','♙','활동·병가 멤버 기준'],
    ['admissions',admissionsTitle,admissionCounts(localDate().slice(0,7)),'건','＋','이번 달'],
    ['renewals','갱신 대상 멤버',renewalCounts,'명','↻'],
  ];
  return `<div class="welcome"><div><h1>멤버십 대시보드</h1><p>미다스챕터 멤버십위원회 전용 업무관리 서비스</p></div>${statusPill(store.demo?'가상 데이터':admin()?'관리자':'위원')}</div>${store.demo?'<p class="demo-note">시연 모드 · 실제 회원 정보는 입력하지 마세요.</p>':''}
  <div class="hero"><div class="hero-art" aria-hidden="true"></div><div class="hero-info"><span class="hero-label">◷　다음 주간회의</span><h2>${prettyDate(date)} · ${e(planned.time||weeklyMeetingTime)}</h2><p>한국시간 · 주간회의${planned.location?' · '+e(planned.location):''}</p></div><div class="hero-actions">${canOpen('attendance')?btn('출결 기록　→','go:attendance','hero-button'):''}${btn('주간보고 만들기　↗','report','hero-outline')}</div></div>
  ${calendar()}
  ${section('운영 현황',`<div class="metrics">${metrics.filter(([id])=>canOpen(id)).map(metricCard).join('')}</div><div class="dashboard-shortcuts">${[
    ['meetings','멤버십 회의',live(state.meetings).length,'건','▣','회의록 바로 가기'],
    ['board','업무보드',board.length,'건','▤','전체 업무 바로 가기'],
  ].filter(([id])=>canOpen(id)).map(metricCard).join('')}</div>`)}
  <div class="lower-grid">${section('긴급 확인 사항',urgent().length?urgent().slice(0,3).map(row=>rowCard(row.name,row.due||row.date||'일정 미정','go:alerts',statusPill('긴급'))).join(''):empty('긴급 확인 사항이 없습니다.'),btn('전체 보기','go:alerts','text-button'))}
  ${section('최근 수정 이력',state.audit.length?state.audit.slice(-3).reverse().map(row=>rowCard(auditTitle(row),auditSubtitle(row),'audit:'+row.id)).join(''):empty('아직 수정 이력이 없습니다.'),canOpen('history')?btn('전체 보기','history:all','text-button'):'')}</div>`;
}
const labelOf=id=>entries.find(([key])=>key===id)?.[1]||({leaves:'병가',guests:'디렉터·앰버서더',roles:'위원 권한',mpe:'MPE 평가'})[id]||id;
function allMenus(){
  const accountActions=!admin()?btn('홈 화면에 설치','install')+(store.logout?btn('로그아웃','logout'):''):'';
  const menu=visible();
  return heading('전체 메뉴')+`<div class="toolbar">${btn('챕터 일정표','go:schedule')}${accountActions}</div>`+menus.map(([group,items])=>section(group,`<div class="menu-grid">${[...items].sort((a,b)=>menu.indexOf(a[0])-menu.indexOf(b[0])).filter(([id])=>id==='settings'?admin():menu.includes(id)).map(([id,label,symbol])=>btn(icon(symbol)+e(label),'go:'+id,'menu-tile')).join('')}</div>`)).join('');
}
function monthlyRecordSections(records,table){
  const admissions=table==='admissions';
  const dateOf=row=>admissions?admissionDate(row):String(row.date||'');
  const current=localDate().slice(0,7);
  const months=new Map(query.trim()?[]:[[current,[]]]);
  const undated=[];
  for(const row of records){
    const month=dateOf(row).slice(0,7);
    if(!/^[1-9]\d{3}-(?:0[1-9]|1[0-2])$/.test(month)){undated.push(row);continue;}
    if(!months.has(month)) months.set(month,[]);
    months.get(month).push(row);
  }
  const cards=rows=>rows.map(row=>{
    const detail=[dateOf(row),admissions&&(row.company||row.owner)].filter(Boolean).join(' · ');
    return rowCard(row.name||(admissions?'입회 기록':'회의록'),detail,'edit:'+table+':'+row.id,
      statusPill(admissions?admissionStatus(row.status):row.status),approvalBadge(table,row));
  }).join('');
  const ordered=[...months.keys()].filter(month=>month!==current).sort((a,b)=>b.localeCompare(a,'en'));
  if(months.has(current)) ordered.unshift(current);
  const sections=ordered.map(month=>{
    const rows=months.get(month).sort((a,b)=>dateOf(b).localeCompare(dateOf(a),'en'));
    return section(monthLabel(month),cards(rows)||empty(admissions?'등록된 입회 기록이 없습니다.':'등록된 회의록이 없습니다.'));
  });
  if(undated.length) sections.push(section(admissions?'입회·심사 날짜 미등록':'회의 날짜 미등록',cards(undated)));
  return sections.join('')||empty('표시할 기록이 없습니다.');
}
function listContent(table){
  const records=table==='members'?chapterRoster(state):table==='votes'?visibleVotes(state):table==='board'?boardTasks():
    live(state[table]).filter(row=>table!=='other'||row.kind!=='chapter-schedule');
  const candidates=table==='renewals'&&renewalFilter==='conditional'?records.filter(row=>row.status==='조건부 승인'):records;
  const filtered=candidates.filter(row=>[table==='visits'?'':row.name,nameOf(row.member),row.displayNumber,row.company,row.status,table==='admissions'?admissionStatus(row.status):'',row.type,row.date,table==='admissions'?row.approvedOn:'',row.notes].join(' ').toLowerCase().includes(query.toLowerCase()));
  if(table==='meetings'||table==='admissions') return monthlyRecordSections(filtered,table);
  if(table==='visits') filtered.sort((a,b)=>String(b.date||'').localeCompare(String(a.date||''),'en'));
  const trafficScores=table==='members'?trafficMemberScores(state.board,records):null;
  if(trafficScores&&memberSort==='score'){
    filtered.sort((a,b)=>(trafficScores.get(b.id)??-1)-(trafficScores.get(a.id)??-1));
  }
  return filtered.map(row=>{
    if(table==='members'){
      const badges=memberBadges.filter(([key])=>hasMemberBadge(row,key)).map(([,label,color])=>
        `<span class="member-badge badge-${color}">${label}</span>`).join('');
      const number=row.displayNumber?row.displayNumber+'. ':'';
      const color=trafficScoreColor(trafficScores.get(row.id));
      const titleMarkup=color?`${e(number)}<span class="member-traffic traffic-${color}">${e(row.name)}</span>`:undefined;
      const work=[row.company,row.specialty].filter(Boolean).join(' · ');
      const details=rowCard(number+row.name,work,'edit:members:'+row.id,statusPill(row.status),badges,titleMarkup);
      const settings=admin()?`<button type="button" class="badge-settings" data-action="member-badges:${e(row.id)}" aria-label="${e(row.name)} 표시 설정">표시 설정</button>`:'';
      return `<div class="member-row">${details}${settings}</div>`;
    }
    const title=table==='visits'?(nameOf(row.member)||row.type):row.name||nameOf(row.member);
    const renewalMember=table==='renewals'&&live(state.members).find(member=>member.id===row.member);
    const action=table==='votes'?'ballot:'+row.id:renewalMember&&currentRenewal(state,renewalMember)?.id===row.id
      ?'renewal:'+renewalMember.id:'edit:'+table+':'+row.id;
    const detail=table==='votes'&&row.status==='진행 중'?'개인 투표하기':row.date||row.due;
    return rowCard(title||'기록',[row.type,detail,row.company||row.owner].filter(Boolean).join(' · '),action,statusPill(table==='renewals'?renewalStatus(row.status):row.status),approvalBadge(table,row));
  }).join('')||empty('표시할 기록이 없습니다.');
}
function boardShortcuts(){
  const shortcuts=['letters','issues','visits','votes']
    .map(id=>entries.find(([key])=>key===id))
    .filter(([id])=>canOpen(id))
    .map(([id,label,symbol])=>btn(icon(symbol)+e(label),'go:'+id,'menu-tile'))
    .join('');
  const calculator=canOpen('traffic')?btn(icon('▦')+'트래픽라이트 계산기','traffic-open','menu-tile'):'';
  const listening=btn(icon('▤')+'경청표','listening-open','menu-tile');
  return shortcuts||calculator||listening?`<div class="menu-grid board-shortcuts" aria-label="업무 바로가기">${shortcuts}${calculator}${listening}</div>`:'';
}
function openBoardPage(page){
  if(page==='listening'&&!canOpen(page)) return listeningDenied();
  if(route()!=='board'||!canOpen(page)) return;
  window.history.replaceState({...window.history.state,trafficBoard:{query,boardFileQuery,scroll:window.scrollY}},'');
  window.history.pushState({fromTrafficBoard:true},'','#'+page);
  syncNavigation();
  if(page==='listening') refreshSharedState();
}
function listeningDenied(){
  const pending=admin()&&!store.demo&&!store.listeningPrivate;
  return modal(pending?'경청표 보안 설정 필요':'경청표 접근 권한 없음',
    pending?'<p>운영 데이터베이스에 경청표 소유자 설정을 적용한 뒤 열 수 있습니다.</p>':
      '<p>경청표는 지정된 소유자만 열 수 있습니다.</p>');
}
function trafficCalculator(){
  return `<div class="traffic-toolbar">${btn('← 업무보드','traffic-back','text-button')}<h1>트래픽라이트 계산기</h1></div>
    <iframe class="traffic-frame" title="트래픽라이트 계산기" src="traffic.html?v=720fd84afa11"></iframe>`;
}
const listeningDay=()=>listeningDate||upcomingMeeting(state);
const listeningPeriod=()=>listeningCalendarMonth||listeningDay().slice(0,7);
async function showListeningPaper(download){
  const data=listeningPaperData(state,listeningDay(),listeningPeriod());
  const {css,logo}=await withBusy('경청표 양식을 만드는 중…',loadListeningPaperAssets);
  const html=renderListeningPaper(data,css,logo);
  if(download){
    const url=URL.createObjectURL(new Blob([html],{type:'text/html;charset=utf-8'}));
    const link=document.createElement('a');
    link.href=url;
    link.download='미다스_경청표_'+data.date+'.html';
    link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
    return;
  }
  if(route()!=='listening') return;
  modal('원본 양식 미리보기',btn('HTML 저장','listening-html','secondary')+
    '<iframe class="listening-paper-preview" title="A4 경청표 원본 양식" sandbox="allow-scripts allow-modals"></iframe>');
  dialog.querySelector('.listening-paper-preview').srcdoc=html;
}
function editListening(view,memberId){
  if(!canOpen('listening')) return;
  if(view==='member'&&!chapterRoster(state).some(member=>member.id===memberId)) return;
  const trainingDay=view==='training-day';
  if(trainingDay&&!validListeningDate(memberId)) return;
  const period=trainingDay?memberId.slice(0,7):['leaders','training'].includes(view)?listeningPeriod():listeningDay();
  const editor=listeningEditor(state,view,period,memberId,formFields);
  if(!editor) return;
  modal(editor.title,editor.body,async form=>{
    const values=readFields(form,editor.fields);
    if(trainingDay){
      const training=replaceTrainingDay(listeningTraining(editor.row,period),memberId,values.dayTraining);
      return save([upsert('board',saveListeningTraining(editor.row,training))]);
    }
    if(view==='training') return save([upsert('board',saveListeningTraining(editor.row,values.training))]);
    if(view==='member'){
      const {phone,memo}=values;
      const changes=[];
      if(memo!==(editor.formValues.memo||'')){
        const rosterDetails={...editor.row.rosterDetails,[memberId]:{...editor.row.rosterDetails?.[memberId],memo}};
        changes.push(upsert('board',{...editor.row,rosterDetails}));
      }
      if(phone!==editor.formValues.phone){
        changes.push(upsert('board',setListeningContacts(contactBook(state),{[memberId]:phone})));
      }
      if(changes.length) await save(changes);
      return;
    }
    await save([upsert('board',{...editor.row,...values})]);
  });
}
function showListeningTrainingDay(date){
  if(!canOpen('listening')||!validListeningDate(date)) return;
  const month=date.slice(0,7);
  const training=listeningTraining(listeningRecord(state,listeningMonth,month)||{},month);
  const entries=trainingSchedule(training,month).days.get(date)||[];
  modal(e(date)+' 교육 일정',
    (entries.length?'<ul class="training-day-list">'+entries.map(entry=>'<li>'+trainingEventMarkup(entry,'training-detail',true)+'</li>').join('')+'</ul>':
      empty('이 날짜에 등록된 교육 일정이 없습니다.'))+
    btn('이 날짜 일정 수정','listening-edit:training-day:'+date,'primary'));
}
function importListening(){
  if(store.demo||!canOpen('listening')) return;
  modal('기존 경청표 가져오기',
    '<p>원본 HTML이나 기존 경청표에서 내려받은 JSON을 선택하세요. 2장만 반영하면 파일에 내용이 있는 항목과 교육 날짜를 갱신합니다.</p>'+
    '<label class="field">가져올 내용<select name="listeningImportMode"><option value="all">전체 가져오기 · 새 기록만</option><option value="second">2장 내용만 반영</option><option value="contacts">회원 연락처만 반영</option><option value="club">그린클럽 유지기간만 반영</option></select></label>'+
    '<label class="field">경청표 파일<input name="listeningFile" type="file" accept=".html,.htm,.json" required></label>',async form=>{
      const file=form.elements.listeningFile.files[0];
      if(!file||file.size>2000000) throw Error('2MB 이하의 경청표 파일을 선택하세요.');
      const source=await file.text();
      const html=/\.html?$/i.test(file.name);
      const contents=html?/<script\b[^>]*\bid=["']seed["'][^>]*>([\s\S]*?)<\/script\s*>/i.exec(source)?.[1]:source;
      let backup;
      try {backup=JSON.parse(contents);} catch {throw Error('경청표 원본 또는 JSON 백업의 형식을 확인하세요.');}
      const mode=form.elements.listeningImportMode.value;
      if(mode==='contacts'||mode==='club'){
        const label=mode==='contacts'?'연락처':'그린클럽 유지기간';
        const {row,matched,unmatched}=mode==='contacts'?listeningContactImport(state,backup):listeningClubImport(state,backup);
        if(!matched) throw Error('현재 명단과 이름이 일치하는 회원의 '+label+' 기록이 없습니다.');
        if(row) await save([upsert('board',row)]);
        const skipped=unmatched?' · 이름 확인 필요 '+unmatched+'명':'';
        notify(label+' '+matched+'명 확인'+skipped);
        return;
      }
      const secondPageOnly=mode==='second';
      const changes=listeningImportChanges(state,backup,{secondPageOnly});
      if(!changes.length){notify('새로 반영할 내용이 없습니다.');return;}
      const briefing=secondPageOnly?(backup.version===1?Object.values(backup.records):[backup])
        .reduce((latest,record)=>!latest||record.date>latest.date?record:latest,null):null;
      const latest=briefing?.date||changes.filter(change=>change.row.kind===listeningWeek).map(change=>change.row.date).sort().at(-1);
      await save(changes,{refresh:false});
      if(latest){
        listeningDate=latest;
        listeningCalendarMonth=validListeningMonth(briefing?.calendarMonth)?briefing.calendarMonth:latest.slice(0,7);
      }
      render();
      notify('경청표를 가져왔습니다.');
    },'가져오기');
}
function favoriteAddress(value){
  try {
    const url=new URL(value);
    if(['http:','https:'].includes(url.protocol)&&!url.username&&!url.password&&url.href.length<=2048) return url.href;
  } catch {}
  return '';
}
function boardResource(kind,id){
  return live(state.board).find(row=>row.kind===kind&&row.id===id);
}
const removeBoardResource=row=>admin()?btn('삭제','delete:board:'+row.id,'text-button'):'';
function boardDocumentList(){
  const keyword=boardFileQuery.trim().normalize('NFC').toLowerCase();
  const documents=[...live(state.board)].reverse().filter(row=>row.kind===boardDocument&&
    [row.name,row.fileName].some(value=>String(value||'').normalize('NFC').toLowerCase().includes(keyword)));
  return documents.map(row=>`<article class="board-resource">
    <div><h3>${e(row.name)}</h3><small>${e(row.fileName)}</small></div>
    <div class="board-resource-actions">${btn('바로 보기','board-file-preview:'+row.id)}
      ${btn('다운로드','board-file-download:'+row.id)}${removeBoardResource(row)}</div></article>`).join('')||
    empty(keyword?'검색 결과가 없습니다.':store.demo?'파일 등록은 위원 전용 운영판에서 할 수 있습니다.':'등록된 자료가 없습니다.');
}
function boardResources(){
  const favorites=[...live(state.board)].reverse().filter(row=>row.kind===boardFavorite).map(row=>{
    const url=favoriteAddress(row.url);
    return `<article class="board-resource"><div><h3>${e(row.name)}</h3><small>${e(url||'주소를 확인해 주세요.')}</small></div>
      <div class="board-resource-actions">${url?`<a class="secondary" href="${e(url)}" target="_blank" rel="noopener noreferrer">바로가기</a>
      ${btn('복사하기','board-link-copy:'+row.id)}`:''}${btn('수정','board-link-edit:'+row.id,'text-button')}${removeBoardResource(row)}</div></article>`;
  }).join('');
  return section('자료 보관함',`<div class="toolbar"><label class="search"><span aria-hidden="true">⌕</span>
    <input id="board-file-search" type="search" aria-label="자료 검색" placeholder="제목 또는 파일명 검색" value="${e(boardFileQuery)}"></label></div>
    <div id="board-file-results" aria-live="polite">${boardDocumentList()}</div>`,
    store.demo?'':btn('＋ 파일 추가','board-file-add','primary'))+
    section('즐겨찾는 주소',favorites||empty('등록된 주소가 없습니다.'),btn('＋ 주소 추가','board-link-edit','primary'));
}
function editBoardFavorite(id){
  const existing=boardResource(boardFavorite,id);
  if(id&&!existing) return;
  modal(existing?'즐겨찾는 주소 수정':'즐겨찾는 주소 추가',`
    <label class="field">제목<input name="name" value="${e(existing?.name)}" required maxlength="120"></label>
    <label class="field">주소<input name="url" type="url" value="${e(existing?.url)}" required maxlength="2048"
      inputmode="url" placeholder="https://"></label>`,async form=>{
    const name=form.elements.name.value.trim();
    const url=favoriteAddress(form.elements.url.value.trim());
    if(!name||!url) throw Error('제목과 올바른 웹 주소를 입력하세요.');
    await save([upsert('board',{...existing,id:existing?.id||crypto.randomUUID(),kind:boardFavorite,name,url})]);
  });
  if(existing) Object.assign(dialog.querySelector('form').dataset,{recordTable:'board',recordId:existing.id});
}
function addBoardFile(){
  if(store.demo) return;
  modal('자료 보관함에 파일 추가',`
    <label class="field">제목<input name="name" required maxlength="120"></label>
    <label class="field">파일<input name="file" type="file" required accept=".pdf,.jpg,.jpeg,.png,.webp"></label>
    <p class="muted">PDF, JPG, PNG, WEBP · 파일 하나당 최대 5MB</p>`,async form=>{
    const title=form.elements.name.value.trim();
    if(!title) throw Error('제목을 입력하세요.');
    state=await store.saveBoardFile(title,await readBoardFile(form.elements.file.files[0]));
    render();
    notify('자료를 저장했습니다.');
  });
}
function renewalGroupList(){
  const groups=renewalGroups(state);
  return [...upcomingRenewalBands.map(([key,label])=>[key,'갱신 '+label]),['current','이번 달 갱신'],['expired','갱신일 경과']]
    .map(([key,title])=>{
      const rows=groups[key].filter(row=>[row.name,row.renewalMonth,renewalSchedule(row).expiry].join(' ').toLowerCase().includes(query.toLowerCase()));
      if(['current','expired'].includes(key)&&!rows.length) return '';
      return `<div class="renewal-group renewal-${key}">${section(title,
        rows.map(row=>rowCard(row.name,[row.renewalMonth&&row.renewalMonth+' 갱신','만료일 '+renewalSchedule(row).expiry].filter(Boolean).join(' · '),'renewal:'+row.id,statusPill(renewalStatus(currentRenewal(state,row)?.status)),approvalBadge('renewals',currentRenewal(state,row)))).join('')||empty('해당 회원이 없습니다.'),
        `<span class="renewal-count">${rows.length}명</span>`)}</div>`;
    }).join('');
}
function generic(table){
  const renewals=table==='renewals';
  const allMembers=renewals&&renewalFilter==='members';
  const targets=renewals&&renewalFilter==='all'?`<div id="renewal-targets">${renewalGroupList()}</div>`:'';
  const create=allMembers||table==='members'&&!admin()?'':btn('＋ 새 기록','edit:'+table,'primary');
  const tabs=renewals?`<div class="tabs">${[['all','전체 기록'],['conditional','조건부 승인'],['members','전체 회원']]
    .map(([filter,label])=>btn(label,'renewal-filter:'+filter,renewalFilter===filter?'selected':'secondary')).join('')}</div>`:'';
  const sort=table==='members'?`<select id="member-sort" class="secondary" aria-label="회원 정렬">
    <option value="roster">경청표 순서</option>
    <option value="score" ${memberSort==='score'?'selected':''}>트래픽 점수순</option>
  </select>`:'';
  const records=`<div class="toolbar">${search(allMembers?'멤버 이름 검색':'이름 또는 기록 검색')}${sort}${create}</div><div id="results">${allMembers?renewalMemberList():listContent(table)}</div>`;
  return heading(table==='admissions'?admissionsTitle:labelOf(table))+tabs+targets+
    (table==='board'?boardShortcuts()+boardResources()+section('일반 업무',records):renewals&&!allMembers?section('갱신 기록',records):records);
}
function resizeAgenda(input){
  input.style.height='auto';
  const borders=input.offsetHeight-input.clientHeight;
  input.style.height=(input.scrollHeight+borders)+'px';
}
function agendaFields(item={}){
  return `<fieldset class="agenda-item"><legend>안건</legend><label class="field">안건 제목<input name="agenda-title" required value="${e(item.title)}"></label><label class="field">논의 내용 및 결정 사항<textarea name="agenda-detail" rows="3">${e(item.detail)}</textarea></label>${btn('안건 제거','remove-agenda','text-button')}</fieldset>`;
}
function meetingFields(row){
  const checked=new Set(row.attendeeIds||[]);
  const members=meetingParticipants(state);
  const agendas=row.agendas?.length?row.agendas:[{title:row.agenda||(row.notes?'이전 회의 내용':''),detail:row.notes||''}];
  return formFields(fields.meetings,row,state)+
    `<fieldset class="meeting-attendees"><legend>참석자 체크 · 부의장 및 멤버십위원</legend>${members.map(member=>`<label><input type="checkbox" name="attendees" value="${e(member.id)}" ${checked.has(member.id)?'checked':''}> ${e(member.name)} <small>${e([member.chapterRole,member.committeeDuty].filter(Boolean).join(' · '))}</small></label>`).join('')||'<p>멤버현황에서 부의장 또는 멤버십 직무를 지정하세요.</p>'}</fieldset>`+
    (row.attendees?`<p class="muted">이전 참석자 기록 · ${e(row.attendees)}</p>`:'')+
    `<h3>안건별 회의 내용</h3><div id="agendas">${agendas.map(agendaFields).join('')}</div>${btn('＋ 안건 추가','add-agenda')}`+
    (row.sourceHistory?.length?`<details><summary>원본 수정 이력 ${row.sourceHistory.length}건</summary>${row.sourceHistory.map(change=>`<p>${e(change.date)} · ${e(change.field)}<br>수정 전 · ${e(change.before)}<br>수정 후 · ${e(change.after)}</p>`).join('')}</details>`:'');
}
function guestAttendance(){
  const records=live(state.guests);
  const today=records.filter(row=>row.date===meeting);
  const regular=records.filter(row=>!row.date);
  const rows=[...regular.map(person=>({
    person,
    record:today.find(row=>row.guestId===person.id)||today.find(row=>!row.guestId&&row.name===person.name&&row.type===person.type),
  })),...today.filter(row=>!regular.some(person=>row.guestId===person.id||!row.guestId&&row.name===person.name&&row.type===person.type)).map(row=>({person:row,record:row}))];
  return rows.map(({person,record})=>`<div class="guest-row"><div><button type="button" class="text-button guest-name" data-action="edit:guests:${e(person.id)}">${e(person.name)}</button><small>${e(person.type)}</small></div><div class="guest-options" role="group" aria-label="${e(person.name)} 참석 여부">${['참석','불참'].map(status=>`<button type="button" class="secondary guest-choice ${record?.status===status?statusColors[status]:''}" aria-pressed="${record?.status===status}" data-action="guest:${e(person.id)}:${status}">${status}</button>`).join('')}</div></div>`).join('')||empty('이름을 등록하면 회의 날짜별로 참석을 체크할 수 있습니다.');
}
const scheduleTimeLabels={time:'시작 시간',endTime:'종료 시간'};
const twoDigits=value=>String(value).padStart(2,'0');
function scheduleTimeField(name,value){
  const label=scheduleTimeLabels[name];
  return `<div class="field"><span>${label}</span>
    <input type="hidden" name="${name}" value="${e(value)}">
    <button type="button" class="secondary schedule-time" data-action="schedule-clock:${name}"
      aria-label="${label} 선택" aria-expanded="false" aria-controls="schedule-clock">${e(value||'시간 선택')}</button>
  </div>`;
}
function scheduleForm(row){
  const values={...row,endDate:row.endDate||row.date};
  return formFields(scheduleFields.slice(0,1),values,state)+
    `<div class="schedule-period">
      <fieldset><legend>시작</legend>${formFields(scheduleFields.slice(1,2),values,state)}${scheduleTimeField('time',row.time)}</fieldset>
      <fieldset><legend>종료</legend>${formFields(scheduleFields.slice(3,4),values,state)}${scheduleTimeField('endTime',row.endTime)}</fieldset>
    </div>
    <section id="schedule-clock" class="schedule-clock" hidden></section>`+formFields(scheduleFields.slice(5),values,state);
}
function setScheduleTime(name,value){
  const trigger=dialog.querySelector(`[data-action="schedule-clock:${name}"]`);
  dialog.querySelector(`input[name="${name}"]`).value=value;
  trigger.textContent=value||'시간 선택';
}
function closeScheduleClock(){
  const panel=dialog.querySelector('#schedule-clock');
  panel.hidden=true;
  panel.replaceChildren();
  dialog.querySelectorAll('.schedule-time').forEach(trigger=>trigger.setAttribute('aria-expanded','false'));
}
function openScheduleClock(name){
  closeScheduleClock();
  const panel=dialog.querySelector('#schedule-clock');
  const trigger=dialog.querySelector(`[data-action="schedule-clock:${name}"]`);
  const stored=dialog.querySelector(`input[name="${name}"]`).value;
  const initial=stored||dialog.querySelector('input[name="time"]').value||weeklyMeetingTime;
  const values=initial.split(':').map(Number);
  setScheduleTime(name,initial);
  const wheel=(label,length)=>`<div class="clock-wheel" tabindex="0" role="group" aria-label="${label} 선택">
    ${Array.from({length},(_,value)=>`<button type="button" tabindex="-1" aria-label="${twoDigits(value)}${label}" aria-pressed="false">${twoDigits(value)}</button>`).join('')}
    </div>`;
  panel.innerHTML=`<h3>${scheduleTimeLabels[name]}</h3>
    <div class="clock-columns">${wheel('시',24)}<span aria-hidden="true">:</span>${wheel('분',60)}</div>
    <div class="clock-actions">${btn('시간 지우기','schedule-clock-clear:'+name,'text-button')}${btn('시간 적용','schedule-clock-close','primary')}</div>`;
  panel.hidden=false;
  trigger.setAttribute('aria-expanded','true');
  panel.querySelectorAll('.clock-wheel').forEach((column,index)=>{
    const options=[...column.querySelectorAll('button')];
    const step=options[0].offsetHeight;
    const select=value=>{
      const bounded=Math.max(0,Math.min(value,options.length-1));
      options[values[index]].setAttribute('aria-pressed','false');
      options[bounded].setAttribute('aria-pressed','true');
      values[index]=bounded;
      setScheduleTime(name,values.map(twoDigits).join(':'));
      return bounded;
    };
    const move=value=>{column.scrollTop=select(value)*step;};
    move(values[index]);
    column.addEventListener('scroll',()=>select(Math.round(column.scrollTop/step)),{passive:true});
    column.addEventListener('click',event=>{
      const option=event.target.closest('button');
      if(option) move(options.indexOf(option));
    });
    column.addEventListener('keydown',event=>{
      const delta={ArrowUp:-1,ArrowDown:1,PageUp:-5,PageDown:5}[event.key];
      if(!delta)return;
      event.preventDefault();
      move(values[index]+delta);
    });
  });
}
function updateMemberExpiry(form){
  const {renewalMonth,renewalYear,expiry}=form.elements;
  if(!renewalMonth) return;
  expiry.readOnly=Boolean(renewalMonth.value);
  renewalYear.disabled=!renewalMonth.value;
  if(!renewalMonth.value) return;
  const schedule=renewalSchedule({renewalMonth:renewalMonth.value,renewalYear:renewalYear.value,expiry:expiry.value});
  if(!renewalYear.value) renewalYear.value=schedule.month.slice(0,4);
  expiry.value=schedule.expiry;
}
function edit(table,id='',defaults={}){
  if(!Object.hasOwn(fields,table)||table==='mpe'||!admin()&&table==='settings') return;
  const existing=state[table].find(row=>row.id===id);
  if(table==='board'&&existing?.kind===boardFavorite) return editBoardFavorite(id);
  if(table==='board'&&existing?.kind===boardDocument) return;
  if(table==='members'&&!admin()){if(existing) modal(e(existing.name),`<p>${e(existing.company)} · ${e(existing.specialty)}</p><p>경청표 번호 ${e(chapterRoster(state).find(member=>member.id===id)?.displayNumber||'미등록')} · 챕터 직무 ${e(existing.chapterRole||'미등록')} · 갱신월 ${e(existing.renewalMonth||'미등록')}</p><p>갱신 만료일 ${e(renewalSchedule(existing).expiry||'미등록')}</p>`);return;}
  const row=existing||{id:crypto.randomUUID(),date:['visits','admissions'].includes(table)?localDate():meeting,applied:localDate(),...defaults};
  const schedule=table==='members'?renewalSchedule(row):null;
  const initial=schedule?{...row,status:isWithdrawn(row.status)?'탈회':row.status,expiry:schedule.expiry,
    renewalYear:row.renewalMonth?schedule.month.slice(0,4):''}:table==='admissions'?{...row,status:admissionStatus(row.status)}:row;
  const isSchedule=table==='other'&&row.kind==='chapter-schedule';
  const inputs=isSchedule?scheduleFields:table==='renewals'?[...fields.renewals,...interviewFields]:fields[table];
  const originalTally=table==='votes'&&['yes','no','abstain'].some(key=>Object.hasOwn(row,key));
  const editorFields=originalTally?[...inputs,...[
    ['yes','기존 수기 찬성'],['no','기존 수기 반대'],['abstain','기존 수기 기권'],
  ].map(([key,label])=>({key,label,type:'number'}))]:inputs;
  const weekly=isSchedule&&(row.type==='주간회의'||row.regularDate);
  const meetingOption=weekly?btn(row.cancelled?'주간회의 다시 표시':'이 날 주간회의 없음','weekly-toggle:'+row.date+':'+row.id):'';
  const trash=existing&&admin()&&!weekly?`<div class="editor-meta">등록 ${e(existing.createdBy||'샘플')} · 수정 ${e(existing.updatedBy||'—')} ${btn('휴지통으로 이동','delete:'+table+':'+existing.id,'danger')}</div>`:'';
  const withdrawalDate=table==='members'&&existing&&!existing.deleted&&!isWithdrawn(existing.status)?
    `<div data-withdrawal-date hidden><label class="field">탈회 확인 날짜<input name="withdrawnOn" type="date" value="${localDate()}"></label></div>`:'';
  modal(e(isSchedule?'챕터 일정':labelOf(table))+(existing||row.regularDate?' 수정':' 등록'),approvalNotice(table,existing)+(table==='meetings'?meetingFields(row):isSchedule?scheduleForm(row):formFields(editorFields,initial,state))+withdrawalDate+attachmentFields(table,row,store.demo)+meetingOption+trash,async form=>{
    const updated={...row,...readFields(form,editorFields)};
    let visit;
    if(inputs.some(field=>field.key==='name')&&!updated.name) throw Error('이름 또는 제목을 입력하세요.');
    if(table==='members'&&updated.listeningNumber!==null){
      if(!Number.isInteger(updated.listeningNumber)||updated.listeningNumber<1) throw Error('경청표 번호는 1 이상의 정수로 입력하세요.');
      if(live(state.members).some(member=>member.id!==row.id&&Number(member.listeningNumber)===updated.listeningNumber)) throw Error('이미 사용 중인 경청표 번호입니다.');
    }
    if(table==='members'){
      if(updated.renewalMonth&&!/^[1-9][0-9]{3}$/.test(updated.renewalYear)) throw Error('갱신 연도를 네 자리로 입력하세요.');
      updated.renewalYear=updated.renewalMonth?updated.renewalYear:null;
      updated.expiry=renewalSchedule(updated).expiry;
      if(isWithdrawalTransition(existing,updated)){
        const date=form.elements.withdrawnOn.value;
        if(!validRecordDate(date)) throw Error('탈회 확인 날짜를 입력하세요.');
        updated.withdrawnOn=date;
        visit=withdrawalVisit(state,updated.id,date);
      } else if(!isWithdrawn(updated.status)) delete updated.withdrawnOn;
    }
    if(isSchedule){
      updated.endDate=updated.endDate||updated.date;
      if(updated.endDate<updated.date||updated.endDate===updated.date&&updated.time&&updated.endTime&&updated.endTime<updated.time){
        throw Error('종료 날짜와 시간은 시작보다 앞설 수 없습니다.');
      }
      if(weekly&&updated.type!=='주간회의'){
        throw Error('주간회의를 변경하려면 일정 구분을 주간회의로 유지하세요.');
      }
      if(weekly&&!updated.regularDate&&updated.date!==row.date&&new Date(row.date+'T00:00:00Z').getUTCDay()===3){
        updated.regularDate=row.date;
      }
      calendarMonth=updated.date.slice(0,7);
    }
    if(table==='meetings'){
      const data=new FormData(form);
      const eligible=new Set(meetingParticipants(state).map(member=>member.id));
      const previous=(row.attendeeIds||[]).filter(id=>!eligible.has(id));
      updated.attendeeIds=[...new Set([...previous,...data.getAll('attendees').filter(id=>eligible.has(id))])];
      updated.agendas=data.getAll('agenda-title').map((title,index)=>({title:title.trim(),detail:data.getAll('agenda-detail')[index].trim()}));
      if(!updated.agendas.length||updated.agendas.some(item=>!item.title)) throw Error('안건 제목을 하나 이상 입력하세요.');
    }
    if(table==='guests'&&!existing){
      if(live(state.guests).some(record=>!record.date&&record.name===updated.name&&record.type===updated.type)) throw Error('이미 등록된 이름입니다.');
      updated.date='';
    }
    if(table==='visitors'){
      if(updated.type!=='대리인') updated.member='';
      if(updated.type==='대리인'&&!updated.member) throw Error('대리 참석 대상 멤버를 선택하세요.');
      if(updated.type==='대리인'&&updated.status==='참석'&&live(state.visitors).some(v=>v.id!==row.id&&v.type==='대리인'&&v.status==='참석'&&v.date===updated.date&&v.member===updated.member)) throw Error('이 멤버의 대리 참석이 이미 등록되어 있습니다.');
    }
    if(['leaves','renewals','letters','visits'].includes(table)&&!updated.member) throw Error('대상 멤버를 선택하세요.');
    if(table==='admissions'){
      omitUnusedInterviewFields(updated,row);
      if(updated.status!=='승인') updated.approvedOn='';
      else if(!existing||updated.date!==row.date) updated.approvedOn=updated.date;
      else updated.approvedOn=row.status==='승인'?(row.approvedOn||row.date):localDate();
    }
    if(table==='renewals'){
      omitUnusedInterviewFields(updated,row);
      Object.assign(updated,renewalDecision(row,updated));
    }
    if(table==='leaves'&&updated.end<updated.start) throw Error('종료일은 시작일 이후여야 합니다.');
    if(table==='attendance'){
      updated.early=updated.status==='지각'&&updated.early;
      if(updated.status==='대리인'&&!updated.proxy) throw Error('대리인 성명을 입력하세요.');
    }
    const attachments=await readAttachments(form,table,row.attachments,store.demo);
    if(attachments) updated.attachments=attachments;
    await save(visit?[upsert(table,updated),upsert('visits',visit)]:[upsert(table,updated)]);
    if(visit) notify('탈회 기록을 자방·개방에 등록했습니다.');
  });
  const form=dialog.querySelector('form');
  if(existing) Object.assign(form.dataset,{recordTable:table,recordId:existing.id});
  if(table==='members') updateMemberExpiry(form);
}
function attendance(){
  const members=currentMembers(state);
  const {counts}=attendanceTotals(state,meeting,members);
  let content;
  if(attendanceMode==='leave') content=section('병가 신청',listContent('leaves'),btn('＋ 병가 등록','edit:leaves','primary'));
  else if(attendanceMode==='stats') content=section('개인별 출결 통계',members.map(member=>rowCard(member.name,member.company,'stats:'+member.id)).join('')||empty('멤버를 먼저 등록하세요.'));
  else content=`<div class="toolbar">${dateInput()}${btn('일괄 출석','bulk','secondary')}${btn('주간보고','report','primary')}</div><div class="counts">${statuses.map(status=>`<span class="pill ${statusColors[status]}">${status} <strong>${counts[status]}</strong></span>`).join('')}</div>`+
    section('디렉터 · 앰버서더',guestAttendance(),btn('＋ 이름 등록','edit:guests'))+
    section('멤버 출결',members.map(member=>{const row=attendanceFor(state,meeting,member.id);return rowCard(member.name,[row.proxy,row.early&&row.status==='지각'?'조퇴도 기록됨':''].filter(Boolean).join(' · '),'attendance:'+member.id,statusPill(row.status));}).join('')||empty('멤버를 먼저 등록하세요.'));
  return heading('출결·병가','회의 날짜별 출결과 개인별 이력을 관리합니다.')+`<div class="tabs">${[['meeting','주간 출결'],['leave','병가'],['stats','개인 통계']].map(([id,label])=>btn(label,'mode:'+id,attendanceMode===id?'selected':'secondary')).join('')}</div>`+content;
}
function stats(member,months=1){
  const end=localDate();
  const cutoff=new Date(end+'T00:00:00Z');
  const day=cutoff.getUTCDate();
  cutoff.setUTCDate(1); cutoff.setUTCMonth(cutoff.getUTCMonth()-months);
  const lastDay=new Date(Date.UTC(cutoff.getUTCFullYear(),cutoff.getUTCMonth()+1,0)).getUTCDate();
  cutoff.setUTCDate(Math.min(day,lastDay));
  const start=cutoff.toISOString().slice(0,10);
  const dates=[...new Set([...live(state.attendance),...live(state.visitors),...live(state.guests)].map(row=>row.date))].filter(date=>date>=start&&date<=end).sort().reverse();
  const rows=dates.map(date=>({date,...attendanceFor(state,date,member)}));
  modal(e(nameOf(member))+' 출결 이력',`<div class="tabs">${[1,3,6,12].map(n=>btn(n===12?'1년':n+'개월','stats:'+member+':'+n,n===months?'selected':'secondary')).join('')}</div><div class="counts">${statuses.map(status=>`<span>${status} <strong>${rows.filter(row=>row.status===status).length}</strong></span>`).join('')}</div>`+(rows.map(row=>`<p class="stat-line"><strong>${e(row.date)}</strong> ${e(row.status)} ${row.early&&row.status==='지각'?'· 조퇴':''} ${e(row.proxy||'')}</p>`).join('')||empty('기간 내 회의 기록이 없습니다.')));
}
function renewalDecision(previous,updated){
  const member=live(state.members).find(row=>row.id===updated.member);
  const expiry=renewalSchedule(member||{}).expiry;
  const sameMember=previous.member===updated.member;
  const cycle=sameMember?(previous.cycle??previous.due??expiry):expiry;
  const previouslyApproved=sameMember&&isRenewalApproved(previous.status);
  const approvedOn=isRenewalApproved(updated.status)
    ?(previouslyApproved?(previous.approvedOn||previous.date||localDate()):localDate()):'';
  return {cycle,approvedOn};
}
function renewalRecord(member,date=localDate()){
  return currentRenewal(state,member)||{id:crypto.randomUUID(),member:member.id,date};
}
const renewalDetailsFields=fields.renewals.filter(field=>field.key!=='member').map(field=>
  field.key==='date'?{...field,key:'renewalDate'}:field);
function renewalDetails(member){
  const row=renewalRecord(member);
  const editorFields=renewalDetailsFields.map(field=>field.key==='status'&&row.status&&!field.options.includes(row.status)
    ?{...field,options:[row.status,...field.options]}:field);
  return `<div id="renewal-details" class="panel form-panel">
    ${formFields(editorFields,{...row,renewalDate:row.date},state)}
  </div>`;
}
function renewalMemberList(){
  const evaluated=new Set(live(state.mpe).map(row=>row.member));
  const members=live(state.members).filter(row=>!isWithdrawn(row.status)||evaluated.has(row.id));
  return members.filter(row=>row.name.toLowerCase().includes(query.toLowerCase())).map(row=>{
    const evaluation=currentMpe(state,row);
    const info=evaluation?scoreInfo(evaluation.criteria,mpeScores(evaluation.criteria,evaluation.scores,evaluation.achieved,evaluation.trainingCompletions)):null;
    return rowCard(row.name,'만료일 '+(renewalSchedule(row).expiry||'미등록')+(info?' · '+info.answered+'/'+evaluation.criteria.length+' 항목':''),'renewal:'+row.id,
      statusPill(evaluation?.assessment)+statusPill(evaluation?.status==='임시 저장'?'진행 중':evaluation?.status||'미완료'),
      approvalBadge('renewals',currentRenewal(state,row)));
  }).join('')||empty('표시할 회원이 없습니다.');
}
function renewalMemberScreen(){
  const member=live(state.members).find(row=>row.id===mpeMember);
  if(!member) return empty('멤버를 찾을 수 없습니다.');
  const expiry=renewalSchedule(member).expiry;
  const back=renewalFilter==='members'?'← 전체 회원':'← 갱신 대상 목록';
  return btn(back,'mpeback','text-button')+
    heading(e(member.name),expiry?'갱신 만료일 '+e(expiry):'')+
    `<form id="mpe-form" data-member="${e(member.id)}">${renewalMemberFields(member)}</form>`;
}
function renewalMemberFields(member){
  return `<div data-renewal-approval>${approvalNotice('renewals',currentRenewal(state,member))}</div>`+
    section('MPE 평가',mpeFields(member))+section('갱신 정보',renewalDetails(member))+
    `<p class="form-error" role="alert"></p><div class="toolbar"><button class="primary" type="submit">저장</button></div>`;
}
const contributionAmount=name=>/기여\s*금액|기여액/.test(name);
const wonFormat=new Intl.NumberFormat('en-US',{maximumFractionDigits:20});
function mpeMeasure(item,index,value){
  const amount=contributionAmount(item.name);
  const displayed=amount&&typeof value==='number'?wonFormat.format(value):value??'';
  const attributes=amount?'type="text" data-contribution-amount':'type="number" min="0" step="any"';
  const target=mpeCriterionTarget(item);
  const label=amount?'달성 수치 (원)':target?
    `${target.period?`${target.period} `:''}달성 수치 (${target.unit})`:'달성 수치';
  return `<label class="criterion-measure"><span>${label}</span>
    <input ${attributes} name="achieved-${index}" inputmode="decimal" value="${e(displayed)}" placeholder="${amount?'70,000,000':'점수·횟수'}"></label>`;
}
function formatContributionInput(input){
  const clean=value=>value.replace(/[^0-9.]/g,'');
  const prefix=clean(input.value.slice(0,input.selectionStart));
  const [whole,...fraction]=clean(input.value).split('.');
  const formatted=whole.replace(/\B(?=(\d{3})+(?!\d))/g,',')+(fraction.length?'.'+fraction.join(''):'');
  if(formatted===input.value) return;
  input.value=formatted;
  let caret=0;
  while(caret<formatted.length&&clean(formatted.slice(0,caret)).length<prefix.length) caret++;
  input.setSelectionRange(caret,caret);
}
function formatCompactDate(input){
  const digits=value=>value.replace(/\D/g,'');
  const before=digits(input.value.slice(0,input.selectionStart)).length;
  const date=digits(input.value).slice(0,8);
  const formatted=[date.slice(0,4),date.slice(4,6),date.slice(6)].filter(Boolean).join('-');
  if(formatted===input.value) return;
  input.value=formatted;
  const caret=before+Number(before>4)+Number(before>6);
  input.setSelectionRange(caret,caret);
}
function validRecordDate(value){
  if(!/^[1-9]\d{3}-\d{2}-\d{2}$/u.test(value)) return false;
  const date=new Date(value+'T00:00:00Z');
  return !Number.isNaN(date.getTime())&&date.toISOString().slice(0,10)===value;
}
function interviewerOptions(row){
  const options=new Map(meetingParticipants(state).map(member=>[member.id,member.name]));
  for(const id of row.interviewerIds||[]){
    if(!options.has(id)) options.set(id,nameOf(id)||'이전 위원');
  }
  return options;
}
function interviewerFields(row){
  const options=interviewerOptions(row);
  const selected=new Set(row.interviewerIds||[]);
  const choices=[...options].map(([id,name])=>`<label>
    <input type="checkbox" name="interviewer" value="${e(id)}" ${selected.has(id)?'checked':''}> ${e(name)}
  </label>`).join('');
  return `<fieldset class="meeting-attendees"><legend>인터뷰 참여 위원</legend>${choices||empty('등록된 위원이 없습니다.')}</fieldset>`;
}
function trainingResult(score){
  return [[0,'미충족','red'],[1,'충족','green']].map(([value,label,color])=>
    `<span class="${value===score?'training-selected '+color:''}" ${value===score?'aria-current="true"':''}>${label}</span>`).join('');
}
const mpeSummary=(info,minimum,count)=>minimum?'충족 '+info.total+' / '+count+' 항목':info.total+' / '+info.max+'점';
const mpeAssessmentSummary=(info,minimum,count)=>'('+(minimum?'충족 '+info.total+'/'+count:mpeSummary(info,minimum,count))+')';
function mpeCriterionControls(item,index,row,scores){
  if(isMpeTraining(item)){
    const completion=mpeTrainingCompletion(row.trainingCompletions?.[index],row.scores[index]);
    const choices=[['mentor','멘토입문교육'],['msp','MSP']].map(([key,label])=>
      `<label><input type="checkbox" name="training-${index}-${key}" data-training-index="${index}" ${completion[key]?'checked':''}> ${label}</label>`).join('');
    return `<div class="score-options" data-training-result="${index}" aria-live="polite">${trainingResult(scores[index])}</div>
      <div class="training-choices">${choices}</div>`;
  }
  const radios=item.scores.map(score=>`<label><input type="radio" name="score-${index}" value="${e(score)}" ${scores[index]===score?'checked':''}>
    <span class="${row.mpeMinimum?(score===1?'green':'red'):''}">${row.mpeMinimum?(score===1?'충족':'미충족'):e(score)}</span></label>`).join('');
  return `<div class="score-options">${radios}</div>${mpeMeasure(item,index,row.achieved?.[index])}`;
}
function mpeRecord(member){
  const settings=config(state);
  return currentMpe(state,member)||{id:crypto.randomUUID(),member:member.id,cycle:renewalSchedule(member).expiry,
    date:localDate(),criteria:settings.criteria,confirmed:settings.confirmed,mpeMinimum:settings.mpeMinimum,scores:{},status:'임시 저장'};
}
function mpeAttachmentFields(member,row=mpeRecord(member)){
  const renewal=currentRenewal(state,member);
  return attachmentFields('mpe',row,store.demo,renewal?renewal.attachments||[]:undefined);
}
function mpeFields(member){
  const row=mpeRecord(member);
  const scores=mpeScores(row.criteria,row.scores,row.achieved,row.trainingCompletions);
  const info=scoreInfo(row.criteria,scores);
  const minimum=row.mpeMinimum;
  const [evaluationDate,...details]=fields.mpe;
  return `${!row.confirmed?'<div class="notice">임시 평가표입니다. 실제 8개 항목과 배점을 확인한 뒤 설정에서 교체하세요.</div>':''}
    <div class="panel eval-progress"><div><strong id="score">${mpeSummary(info,minimum,row.criteria.length)}</strong><span id="progress-label">${info.answered} / ${row.criteria.length} 항목</span></div><progress id="progress" value="${info.answered}" max="${row.criteria.length||1}"></progress>${minimum?`<p>스프레드시트 기준 · ${minimum}개 이상 충족</p>`:''}</div>
    ${row.criteria.map((item,i)=>`<fieldset class="panel criterion" aria-labelledby="criterion-${i}"><h3 class="criterion-title" id="criterion-${i}">${e(item.name)}</h3><div class="criterion-controls">${mpeCriterionControls(item,i,row,scores)}</div></fieldset>`).join('')}
    <div class="panel form-panel"><fieldset class="assessment" aria-labelledby="assessment-title"><h3 class="criterion-title" id="assessment-title">MPE 종합 판정 <span id="mpe-assessment-total" aria-live="polite">${mpeAssessmentSummary(info,minimum,row.criteria.length)}</span></h3><div class="score-options">${['충족','보완 필요'].map(value=>`<label><input type="radio" name="assessment" value="${value}" ${row.assessment===value?'checked':''}><span class="${statusColors[value]}">${value}</span></label>`).join('')}</div></fieldset>${formFields([evaluationDate],row,state)}${interviewerFields(row)}${formFields(details,row,state)}${mpeAttachmentFields(member,row)}</div>`;
}
function setMpeSaving(form){
  if(mpeSaving){notify('저장 중입니다. 잠시 기다려 주세요.');return null;}
  mpeSaving=true;
  const submit=form.querySelector('[type=submit]');
  submit.disabled=true;
  return ()=>{mpeSaving=false;submit.disabled=false;};
}
async function saveMpeImages(form,removeTable,removeId){
  const member=live(state.members).find(row=>row.id===form?.dataset.member);
  if(!member) return;
  const gallery=form.querySelector('[data-mpe-attachments]');
  const message=gallery.querySelector('.attachment-message');
  const mpe=mpeRecord(member);
  const renewal=currentRenewal(state,member);
  const removing=removeTable==='mpe'?mpe:removeTable==='renewals'?renewal:null;
  if(removeId){
    if(!removing?.attachments?.some(image=>image.id===removeId)||!window.confirm('이 파일을 삭제할까요?')) return;
  } else if(!form.elements.images?.files.length&&!form.elements['sample-image']?.checked){
    message.textContent='저장할 파일을 선택하세요.';
    return;
  }
  const finish=setMpeSaving(form);
  if(!finish) return;
  message.textContent=removeId?'파일 삭제 중…':'파일 저장 중…';
  const finishBusy=beginBusy(message.textContent);
  try {
    const changes=[];
    if(removeId){
      changes.push(upsert(removeTable,{...removing,attachments:removing.attachments.filter(image=>image.id!==removeId)}));
      gallery.disabled=true;
    } else {
      const pending=readRenewalAttachments(form,mpe.attachments,renewal?renewal.attachments||[]:undefined,store.demo);
      gallery.disabled=true;
      const [images,linked]=await pending;
      if(images.length!==(mpe.attachments||[]).length) changes.push(upsert('mpe',{...mpe,attachments:images}));
      if(linked&&linked.length!==(renewal.attachments||[]).length) changes.push(upsert('renewals',{...renewal,attachments:linked}));
    }
    await save(changes,{refresh:false});
    if(gallery.isConnected){
      form.querySelector('[data-renewal-approval]').innerHTML=approvalNotice('renewals',currentRenewal(state,member));
      gallery.outerHTML=mpeAttachmentFields(member);
      form.querySelector('.attachment-message').textContent=removeId?'파일을 삭제했습니다.':'파일을 저장했습니다.';
    }
  } catch(error){
    showSaveError(message,error);
  } finally {
    gallery.disabled=false;
    finishBusy();
    finish();
  }
}
function readScores(form,criteria){
  const data=new FormData(form);
  return Object.fromEntries(criteria.flatMap((_,i)=>data.has('score-'+i)?[[i,Number(data.get('score-'+i))]]:[]));
}
function readTrainingCompletions(data,criteria){
  return Object.fromEntries(criteria.flatMap((item,index)=>isMpeTraining(item)?[[index,{
    mentor:data.has('training-'+index+'-mentor'),
    msp:data.has('training-'+index+'-msp'),
  }]]:[]));
}
function readMpeMeasure(value){
  return value===''||value==null?undefined:Number(value.replaceAll(',',''));
}
function updateMpeProgress(form,index,clearChoice=false){
  const member=state.members.find(row=>row.id===form.dataset.member);
  const evaluation=currentMpe(state,member)||config(state);
  const criteria=evaluation.criteria;
  const item=criteria[index];
  const score=automaticMpeScore(item,readMpeMeasure(form.elements['achieved-'+index]?.value));
  if(score!==undefined||clearChoice&&mpeCriterionTarget(item)){
    for(const choice of form.querySelectorAll(`[name="score-${index}"]`)){
      choice.checked=Number(choice.value)===score;
    }
  }
  const completion=readTrainingCompletions(new FormData(form),criteria);
  const scores=mpeScores(criteria,readScores(form,criteria),{},completion);
  const trainingDisplay=form.querySelector(`[data-training-result="${index}"]`);
  if(trainingDisplay) trainingDisplay.innerHTML=trainingResult(scores[index]);
  const info=scoreInfo(criteria,scores);
  const summary=mpeSummary(info,evaluation.mpeMinimum,criteria.length);
  form.querySelector('#score').textContent=summary;
  form.querySelector('#mpe-assessment-total').textContent=mpeAssessmentSummary(info,evaluation.mpeMinimum,criteria.length);
  form.querySelector('#progress-label').textContent=info.answered+' / '+criteria.length+' 항목';
  form.querySelector('#progress').value=info.answered;
}
function settings(){
  const cfg=config(state);
  const actions=[['평가 항목과 배점','criteria'],['메뉴 표시와 순서','menu'],['회의 날짜와 보고서 양식','preferences'],['백업 다운로드','backup'],['백업 기록 복구','import'],['휴지통과 복구','trash'],['전체 변경 이력','history:all'],['위원 권한 관리','roles'],['홈 화면에 설치','install']];
  return heading('설정',store.demo?'가상 데이터 작업 공간':'승인된 위원 작업 공간')+
    (admin()?actions.map(([label,action])=>rowCard(label,'',action)).join(''):rowCard('홈 화면에 설치','','install'))+
    (store.logout?rowCard('로그아웃','','logout'):'')+
    `<p class="muted">평가 기준 ${cfg.confirmed?'확정':'임시'} · 서비스 공식 표시와 독립된 위원회 업무 공간</p>`;
}
function settingsModal(kind){
  const cfg=config(state);
  if(kind==='criteria'){
    modal('MPE 평가표',`<p class="notice">변경한 배점은 새 평가에 적용됩니다. 기존 평가에는 당시 기준을 보관합니다.</p>${Array.from({length:8},(_,i)=>`<div class="form-panel"><strong>${i+1}번 항목</strong><label class="field"><span>항목명</span><input required name="title${i}" value="${e(cfg.criteria[i]?.name)}"></label><label class="field"><span>선택 가능한 점수 (쉼표로 구분)</span><input required name="points${i}" value="${e(cfg.criteria[i]?.scores.join(', '))}"></label></div>`).join('')}<label class="field check">실제 평가 기준을 확인했습니다 <input type="checkbox" name="confirmed" ${cfg.confirmed?'checked':''}></label>`,async form=>{
      const data=new FormData(form);
      const criteria=Array.from({length:8},(_,i)=>{
        const name=data.get('title'+i).trim();
        const tokens=data.get('points'+i).split(',').map(value=>value.trim());
        if(!name||tokens.length>30||tokens.some(token=>!/^\d{1,4}(\.\d{1,2})?$/.test(token))) throw Error('항목명과 올바른 배점을 입력하세요.');
        return {name,scores:[...new Set(tokens.map(Number))].sort((a,b)=>a-b)};
      });
      await save([upsert('settings',{...cfg,criteria,confirmed:data.has('confirmed'),mpeMinimum:criteria.every(item=>JSON.stringify(item.scores)==='[0,1]')?cfg.mpeMinimum:undefined})]);
    });
  }
  if(kind==='preferences'){
    modal('회의 및 보고서 설정',`<label class="field"><span>다음 주간회의 날짜</span><input type="date" required name="next" value="${e(cfg.next||nextMeeting())}"></label><label class="field"><span>보고서 제목</span><input name="reportTitle" value="${e(cfg.reportTitle)}" placeholder="미다스챕터 멤버십위원회 주간보고"></label>`,async form=>{
      const data=new FormData(form);
      await save([upsert('settings',{...cfg,next:data.get('next'),reportTitle:data.get('reportTitle').trim()})]);
      updateMeetingDate();
    });
  }
  if(kind==='menu'){
    const ordered=[...visible(),...entries.map(([id])=>id).filter(id=>!cfg.menu.includes(id))];
    modal('메뉴 표시와 순서',ordered.filter(id=>!['home','settings'].includes(id)).map((id,i)=>`<div class="menu-setting"><label><input type="checkbox" name="visible-${id}" ${cfg.menu.includes(id)?'checked':''}> ${labelOf(id)}</label><label>순서 <input type="number" name="order-${id}" required min="1" max="99" value="${i+1}"></label></div>`).join(''),async form=>{
      const data=new FormData(form);
      const menu=['home',...ordered.filter(id=>data.has('visible-'+id)).sort((a,b)=>Number(data.get('order-'+a))-Number(data.get('order-'+b))),'settings'];
      await save([upsert('settings',{...cfg,menu})]);
    });
  }
}
function omitUnusedInterviewFields(values,previous){
  for(const key of ['interviewDate','interviewNotes','interviewScore','interviewAssessment']){
    if((values[key]===''||values[key]===null)&&!Object.hasOwn(previous,key)) delete values[key];
  }
}
function approvalEdit(table,row){
  if(!['admissions','renewals'].includes(table)||!isRenewalApproved(row?.status)||row.deleted) return;
  const latest=state.audit.findLast(entry=>
    (entry.approvalTable===table&&entry.approvalRecordId===row.id)||
    (entry.table===table&&entry.after?.id===row.id&&isRenewalApproved(entry.after.status)&&!isRenewalApproved(entry.before?.status)));
  return latest?.approvalRecordId===row.id?latest:undefined;
}
const approvalBadge=(table,row)=>approvalEdit(table,row)?statusPill('승인 후 수정됨'):'';
function approvalNotice(table,row){
  const edit=approvalEdit(table,row);
  return edit?`<div class="notice approval-notice">${statusPill('승인 후 수정됨')} ${btn('변경 전후 보기','audit:'+edit.id,'text-button')}</div>`:'';
}
const auditFields={
  agenda:'안건',agendas:'안건 및 회의 내용',attendeeIds:'회의 참석자',interviewerIds:'인터뷰 참여 위원',
  scores:'항목별 점수·충족 여부',achieved:'달성 수치',trainingCompletions:'교육별 이수 여부',assessment:'MPE 종합 판정',
  attachments:'첨부파일',approvedOn:'승인일',criteria:'평가 항목과 배점',mpeMinimum:'최소 충족 항목 수',
  confirmed:'평가표 확정 여부',deleted:'휴지통 상태',role:'접근 권한',email:'이메일',user_id:'계정 ID',
  menu:'메뉴 구성',next:'다음 회의 날짜',report:'보고서 양식',early:'조퇴 여부',cycle:'갱신 주기',
};
const auditFieldLabel=(table,key)=>fields[table]?.find(field=>field.key===key)?.label||
  (table==='members'?memberBadges.find(([id])=>id===key)?.[1]:null)||auditFields[key]||key;
const auditDate=date=>new Date(date).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'});
const auditTitle=entry=>entry.after?.name||entry.before?.name||
  nameOf(entry.after?.member||entry.before?.member)||entry.after?.email||entry.before?.email||entry.recordLabel||
  entry.recordId||labelOf(entry.table);
const auditSubtitle=entry=>{
  const kind=(entry.after||entry.before)?.kind;
  const label=entry.table==='board'&&kind===boardDocument?'자료 보관함':
    entry.table==='board'&&kind===boardFavorite?'즐겨찾는 주소':
    entry.table==='board'&&['traffic-light-report','traffic-light-month'].includes(kind)?'트래픽라이트 계산기':labelOf(entry.table);
  return [label,auditDate(entry.date),entry.actor].join(' · ');
};
function auditValue(value,key,entry){
  if(value==null||value==='') return '—';
  if(Array.isArray(value)){
    if(key==='attachments') return value.map(file=>file?.name).filter(Boolean).join('\n')||'—';
    if(key==='attendeeIds'||key==='interviewerIds') return value.map(id=>nameOf(id)||id).join(', ')||'—';
    if(key==='agendas') return value.map(item=>[item?.title,item?.detail].filter(Boolean).join('\n')).join('\n\n')||'—';
  }
  if(typeof value==='object'&&['scores','achieved','trainingCompletions'].includes(key)){
    const criteria=entry.after?.criteria||entry.before?.criteria||[];
    return Object.entries(value).map(([index,result])=>{
      const criterion=criteria[index];
      const scoreLabel=key==='scores'&&(entry.after?.mpeMinimum||entry.before?.mpeMinimum)?
        (result===1?'충족':result===0?'미충족':result):result;
      return (criterion?.name||('항목 '+(Number(index)+1)))+' · '+
        (typeof scoreLabel==='object'?JSON.stringify(scoreLabel):scoreLabel);
    }).join('\n')||'—';
  }
  if(typeof value==='boolean') return value?'예':'아니요';
  return typeof value==='object'?JSON.stringify(value,null,2):String(value);
}
function showAudit(entry){
  if(!entry) return;
  const keys=entry.changedFields||changedAuditFields(entry.before,entry.after);
  const details=keys.map(key=>`<div class="audit-change"><h3>${e(auditFieldLabel(entry.table,key))}</h3>
    <div class="audit-values">${[['before','수정 전'],['after','수정 후']].map(([side,label])=>
      `<div><strong>${label}</strong><div class="audit-value">${e(auditValue(entry[side]?.[key],key,entry))}</div></div>`).join('')}</div></div>`).join('');
  const attachmentSection=Object.hasOwn(entry,'filesBefore')?
    '<section class="audit-files"><button type="button" class="secondary" data-archived-files>이전·이후 첨부파일 보기</button><div class="archived-files-content" aria-live="polite"></div></section>':
    keys.includes('attachments')?'<p class="muted">이 이력에는 파일 이름만 기록되어 있습니다.</p>':'';
  const viewer=document.createElement('dialog');
  viewer.className='audit-viewer';
  viewer.setAttribute('aria-label','변경 내용');
  viewer.innerHTML=`<form method="dialog"><div class="dialog-head"><h2>변경 내용</h2><button class="icon-button" aria-label="닫기">×</button></div>
    <div class="dialog-body"><h3>${e(auditTitle(entry))}</h3><p>${e(auditSubtitle(entry))}</p>
    ${entry.approvalRecordId?statusPill('승인 후 수정됨'):''}<div class="audit-changes">${details||empty('변경된 업무 항목이 없습니다.')}</div>
    ${attachmentSection}</div><footer><button class="secondary">닫기</button></footer></form>`;
  document.body.append(viewer);
  viewer.addEventListener('close',()=>viewer.remove(),{once:true});
  const filesButton=viewer.querySelector('[data-archived-files]');
  filesButton?.addEventListener('click',async()=>{
    const content=viewer.querySelector('.archived-files-content');
    filesButton.disabled=true;
    try {
      const files=await withBusy('변경 이력의 파일을 불러오는 중…',()=>store.auditFiles(entry.id));
      content.innerHTML=files?`<h3>수정 전 파일</h3>${archivedAttachmentGallery(files.before)}
        <h3>수정 후 파일</h3>${archivedAttachmentGallery(files.after)}`:'<p>보존된 첨부파일이 없습니다.</p>';
      filesButton.hidden=true;
    } catch(failure){
      content.textContent=failure.message;
      filesButton.disabled=false;
    }
  });
  viewer.showModal();
}
function history(){
  const rows=[...state.audit].reverse().filter(row=>historyMode==='all'||row.table==='meetings');
  return heading(historyMode==='all'?'변경 이력':'회의록 수정 이력')+`<div class="tabs">
    ${btn('회의록','history:meetings',historyMode==='meetings'?'selected':'secondary')}
    ${btn('전체 변경','history:all',historyMode==='all'?'selected':'secondary')}</div>`+
    (rows.map(row=>rowCard(auditTitle(row),auditSubtitle(row),'audit:'+row.id, row.approvalRecordId?statusPill('승인 후 수정됨'):'')).join('')||
      empty('기록된 변경이 없습니다.'));
}
const monthLabel=month=>new Intl.DateTimeFormat('ko-KR',{year:'numeric',month:'long',timeZone:'UTC'})
  .format(new Date(month+'-01T00:00:00Z'));
function calendar(){
  const today=localDate();
  const month=calendarMonth||today.slice(0,7);
  const cells=calendarDays(state,month);
  const addDate=today.startsWith(month)?today:month+'-01';
  return `<section class="calendar-panel" aria-labelledby="calendar-title">
    <div class="calendar-header">
      <h2 id="calendar-title">${route()==='schedule'?'월간 일정':'챕터 일정표'}</h2>
      <div class="calendar-month">
        <button type="button" class="text-button" data-action="calendar-month:-1" aria-label="이전 달">‹</button>
        <strong>${e(monthLabel(month))}</strong>
        <button type="button" class="text-button" data-action="calendar-month:1" aria-label="다음 달">›</button>
      </div>
      <div class="calendar-tools">${btn('오늘','calendar-today')}${btn('＋ 일정','calendar-add:'+addDate,'primary')}</div>
    </div>
    <div class="calendar-grid">
      ${['일','월','화','수','목','금','토'].map((label,index)=>`<span class="calendar-weekday ${index===0?'sunday':index===6?'saturday':''}">${label}</span>`).join('')}
      ${cells.map(cell=>`<button type="button" class="calendar-day ${cell.inMonth?'':'outside'} ${cell.weekday===0?'sunday':cell.weekday===6?'saturday':''}" data-action="calendar-day:${cell.date}" aria-label="${cell.date}${cell.date===today?' 오늘':''} 일정 ${cell.items.length}건" ${cell.date===today?'aria-current="date"':''}>
        <span class="calendar-date-head">
          <span class="calendar-number">${cell.day}</span>
          ${cell.date===today?'<span class="calendar-today-label"><img src="icon-192.png?v=5" alt="" width="10" height="10">오늘</span>':''}
        </span>
        ${cell.items.slice(0,1).map(item=>`<span class="calendar-event ${item.recurring?'recurring':''}">${e(item.name)}</span>`).join('')}
        ${cell.items.length>1?`<span class="calendar-more">+${cell.items.length-1}</span>`:''}
      </button>`).join('')}
    </div>
  </section>`;
}
function calendarDay(date){
  return calendarDays(state,date.slice(0,7)).find(cell=>cell.date===date);
}
function scheduleDescription(item){
  const endDate=item.endDate||item.date;
  const time=[item.time,item.endTime].filter(Boolean).join(' – ');
  const span=endDate!==item.date?
    [item.date,item.time].filter(Boolean).join(' ')+' → '+[endDate,item.endTime].filter(Boolean).join(' '):
    time;
  return [span,item.location,item.type].filter(Boolean).join(' · ');
}
function showCalendarDay(date){
  const day=calendarDay(date);
  const rows=day.items.map(item=>{
    const editAction=item.recurring?'edit-weekly:'+date:'edit-schedule:'+item.id;
    const weekly=item.type==='주간회의';
    const remove=weekly?'weekly-toggle:'+item.date+':'+item.id:'delete:other:'+item.id;
    return `<article class="schedule-day-row">
      <button class="schedule-day-title" type="button" data-action="${e(editAction)}"><strong>${e(item.name)}</strong><small>${e(scheduleDescription(item))}</small></button>
      <div class="schedule-day-actions">
        ${btn('수정',editAction)}
        ${weekly||admin()?btn('삭제',remove,'danger'):''}
      </div>
    </article>`;
  }).join('');
  const restore=day.cancelled.map(item=>btn('주간회의 다시 표시','weekly-toggle:'+date+':'+item.id)).join('');
  modal(e(prettyDate(date))+' 일정',`<div class="toolbar">${btn('＋ 일정 등록','calendar-add:'+date,'primary')}${restore}</div>`+(rows||empty('등록된 일정이 없습니다.')));
}
function schedule(){
  return heading('챕터 일정표','매주 수요일 08:30 · 한국시간')+calendar();
}
function updateMeetingDate(){
  if(!state||dialog.open) return;
  const date=upcomingMeeting(state);
  const month=localDate().slice(0,7);
  const meetingChanged=date!==lastUpcoming;
  const monthChanged=month!==lastMonth;
  if(!meetingChanged&&!monthChanged) return;
  lastUpcoming=date;
  lastMonth=month;
  if(!meetingPinned) meeting=date;
  const view=route();
  if((meetingChanged&&['home','attendance'].includes(view))||
     (monthChanged&&(['home','meetings','admissions'].includes(view)||view==='renewals'&&!mpeMember))) render();
}
function render(){
  if(!state) return;
  const id=route();
  let body;
  if(!canOpen(id)) body=heading('메뉴를 열 수 없습니다.')+btn('홈으로','go:home');
  else if(id==='home') body=dashboard();
  else if(id==='traffic') body=trafficCalculator();
  else if(id==='listening') body=listeningScreen(state,listeningDay(),listeningPeriod(),{section,btn,empty,shared:!store.demo});
  else if(id==='all') body=allMenus();
  else if(id==='attendance') body=attendance();
  else if(id==='schedule') body=schedule();
  else if(id==='history') body=history();
  else if(id==='renewals'&&mpeMember) body=renewalMemberScreen();
  else if(id==='settings') body=settings();
  else if(id==='alerts') body=heading('긴급 확인 사항')+(urgent().map(row=>rowCard(row.name,row.due||row.date||'','edit:'+(state.issues.includes(row)?'issues':'board')+':'+row.id,statusPill(row.status))).join('')||empty('긴급 확인 사항이 없습니다.'));
  else body=generic(id);
  app.innerHTML=header()+`<main id="main"${['traffic','listening'].includes(id)?' class="'+id+'-main"':''}>${body}</main>`+nav();
}
async function updateReport(date){
  clearReport();
  const revision=reportRevision;
  const image=dialog.querySelector('#report-image');
  const buttons=[...dialog.querySelectorAll('.report-actions button')];
  buttons.forEach(button=>button.disabled=true);
  image.hidden=true;
  image.removeAttribute('src');
  const report=attendanceReport(state,date);
  const blob=await withBusy('보고서 만드는 중…',()=>reportPng(report));
  if(revision!==reportRevision||!dialog.open) return;
  reportFile=new File([blob],`midas-attendance-${date}.png`,{type:'image/png'});
  reportUrl=URL.createObjectURL(reportFile);
  image.src=reportUrl;
  image.alt=reportText(report);
  image.hidden=false;
  buttons.forEach(button=>button.disabled=false);
}
function showReport(){
  const date=route()==='home'?upcomingMeeting(state):meeting;
  modal('주간회의 출결 보고',`<label class="date-field">주간회의 날짜 <input id="report-date" type="date" value="${e(date)}"></label><img class="report-image" id="report-image" hidden><div class="toolbar report-actions">${btn('이미지 다운로드','download-report','primary')}${btn('이미지 공유','share-report')}</div>`);
  return updateReport(date);
}
function reviewMemberPatches(patches,targets){
  const members=orderedMembers(state);
  const rows=patches.map((patch,index)=>`<label class="field">
    <span>${e([patch.listeningNumber?patch.listeningNumber+'번':'',patch.name,patch.chapterRole].filter(Boolean).join(' · '))}으로 바꿀 기존 회원</span>
    <select name="member-patch-${index}" required>
      <option value="">기존 회원 선택</option>
      ${members.map(member=>`<option value="${e(member.id)}" ${targets[index]===member.id?'selected':''}>${e([member.listeningNumber?member.listeningNumber+'번':'',member.name,member.company,member.chapterRole].filter(Boolean).join(' · '))}</option>`).join('')}
    </select>
  </label>`).join('');
  modal('수정할 회원 확인','<p>번호와 회사명을 보고 각 항목이 바꿀 기존 회원을 선택하세요. 선택을 확인한 뒤에만 저장합니다.</p>'+rows,async form=>{
    const data=new FormData(form);
    const selected=patches.map((_,index)=>data.get('member-patch-'+index));
    const pending=memberPatchChanges(state,patches,selected);
    if(pending.length) await save(pending);else notify('이미 반영된 멤버 수정입니다.');
  },'선택한 회원에 적용');
}
function editMemberBadges(id){
  if(!admin()) return;
  const member=live(state.members).find(row=>row.id===id&&!isWithdrawn(row.status));
  if(!member) return;
  const options=memberBadges.map(([key,label,color])=>`<label class="badge-option">
    <input type="checkbox" name="${key}" ${hasMemberBadge(member,key)?'checked':''}>
    <span class="member-badge badge-${color}">${label}</span>
  </label>`).join('');
  modal(e(member.name)+' · 표시 설정',`<fieldset class="badge-options"><legend>이름 옆에 표시할 항목</legend>${options}</fieldset>`,async form=>{
    const data=new FormData(form);
    const badges=Object.fromEntries(memberBadges.map(([key])=>[key,data.has(key)]));
    if(memberBadges.some(([key])=>badges[key]!==hasMemberBadge(member,key))){
      await save([upsert('members',{...member,...badges})]);
    }
  });
}
async function openBallot(id){
  const row=visibleVotes(state).find(vote=>vote.id===id);
  if(!row) return;
  const details=[row.date,row.notes].filter(Boolean).map(value=>`<p>${e(value)}</p>`).join('');
  const management=live(state.votes).some(vote=>vote.id===id)?btn('안건 수정','edit:votes:'+id):'';
  const legacy=[['찬성',row.yes],['반대',row.no],['기권',row.abstain]];
  const previous=legacy.some(([,count])=>Number(count)>0)
    ?`<p>기존 수기 결과 · ${legacy.map(([label,count])=>label+' '+e(count||0)+'표').join(' · ')}</p>`:'';
  modal(e(row.name),details+previous+`<div id="ballot-panel"><div class="ballot-summary" aria-live="polite">투표를 불러오는 중…</div><div class="ballot-form"></div></div>`+management);
  const panel=dialog.querySelector('#ballot-panel');
  const summary=panel.querySelector('.ballot-summary');
  const form=panel.querySelector('.ballot-form');
  const isOpen=()=>panel.isConnected&&dialog.open;
  let latest;
  let summaryMarkup;
  let submitting=false;
  let submissionCount=0;
  const draw=result=>{
    latest=result;
    const totals=[['찬성',result.yes,result.yesVoters],['반대',result.no,result.noVoters]];
    const majority=totals.find(([,count])=>count>=3);
    const decision=majority?`<p><strong class="pill ${majority[0]==='찬성'?'green':'red'}">결과 확정 · ${majority[0]} ${e(majority[1])}표</strong></p>`:'';
    const results=totals.map(([label,count,voters])=>{
      const names=voters?.length?`<ul role="list">${voters.map(name=>`<li>${e(name)}</li>`).join('')}</ul>`:'';
      return `<div class="ballot-result">${label}<strong>${e(count)}표</strong>${names}</div>`;
    }).join('');
    const namesPending=!result.yesVoters||!result.noVoters;
    const namesNotice=namesPending?'<p class="notice">서버의 투표 설정을 업데이트하면 이름을 볼 수 있습니다.</p>':'';
    const mine=result.choice?`<p>내 투표 · <strong>${e(result.choice)}</strong></p>`:'';
    const practice=result.localPractice?'<p class="notice">연습 투표는 현재 기기에만 저장됩니다.</p>':'';
    const abstained=result.legacyAbstain||result.abstain;
    const historical=abstained?`<p>이전 기권 ${e(abstained)}표</p>`:'';
    const markup=`<p>참여 ${e(result.total)} / 5명 · ${e(result.status)}</p>${decision}<div class="ballot-results" role="group" aria-label="투표 결과">${results}</div>${namesNotice}${historical}${mine}${practice}`;
    if(markup!==summaryMarkup){
      summary.innerHTML=markup;
      summaryMarkup=markup;
    }
    if(result.status!=='진행 중'||result.total>=5||result.choice) form.replaceChildren();
    else if(!form.firstChild){
      form.innerHTML=`<p class="notice">투표자 이름과 선택은 위원에게 공개됩니다.</p><fieldset class="ballot-choices"><legend>내 선택</legend>${ballotChoices.map(label=>`<label><input type="radio" name="ballot-choice" value="${label}"> ${label}</label>`).join('')}${btn('투표 제출','ballot-submit:'+id,'primary')}</fieldset>`;
    }
  };
  const refresh=async()=>{
    if(!isOpen()||latest?.status!=='진행 중') return;
    if(!document.hidden&&!submitting){
      const before=submissionCount;
      try {
        const result=await store.ballot(id);
        if(isOpen()&&before===submissionCount) draw(result);
      } catch { /* Retry on the next refresh. */ }
    }
    if(isOpen()&&latest?.status==='진행 중') setTimeout(refresh,3000);
  };
  panel.addEventListener('click',async event=>{
    const button=event.target.closest('[data-action]');
    if(button?.dataset.action!=='ballot-submit:'+id||button.disabled) return;
    const selected=panel.querySelector('input:checked');
    if(!selected){notify('찬성 또는 반대를 선택하세요.');return;}
    submissionCount++;
    submitting=true;
    button.disabled=true;
    try {
      const result=await withBusy('투표 저장 중…',()=>store.ballot(id,selected.value));
      if(isOpen()) draw(result);
      notify('내 투표를 제출했습니다.');
    } catch(error){
      if(isOpen()) notify(error.message);
      button.disabled=false;
    } finally {submitting=false;}
  });
  try {
    const result=await withBusy('투표 불러오는 중…',()=>store.ballot(id));
    if(isOpen()){
      draw(result);
      if(!store.demo&&!result.localPractice&&result.status==='진행 중') setTimeout(refresh,3000);
    }
  } catch(error){
    if(isOpen()) summary.textContent=error.message;
  }
}
async function action(value){
  const [type,a,b]=value.split(':');
  if(type==='go'){if(state) return go(a);return;}
  if(!state && !['login','logout'].includes(type)) return;
  if(type==='traffic-open') return openBoardPage('traffic');
  if(type==='listening-open') return openBoardPage('listening');
  if(type==='listening-edit') return editListening(a,b);
  if(type==='listening-training-month'&&route()==='listening'&&['-1','1'].includes(a)){
    const month=shiftCalendarMonth(listeningPeriod(),Number(a));
    if(validListeningMonth(month)){listeningCalendarMonth=month;render();}
    return;
  }
  if(type==='listening-import') return importListening();
  if(type==='listening-training-day'&&route()==='listening') return showListeningTrainingDay(a);
  if(['listening-preview','listening-html'].includes(type)&&route()==='listening'&&canOpen('listening')) return showListeningPaper(type==='listening-html');
  if(type==='listening-guest'&&route()==='listening'&&canOpen('listening')&&visitorTypes[a]){
    return edit('visitors','',{date:listeningDay(),type:visitorTypes[a]});
  }
  if(type==='traffic-back'&&route()==='traffic') return go('board');
  if(type==='board-file-add') return addBoardFile();
  if(type==='board-link-edit') return editBoardFavorite(a);
  if(type==='board-file-preview'||type==='board-file-download'){
    const row=boardResource(boardDocument,a);
    if(!row||!store.boardFile) return;
    const file=await withBusy('파일을 불러오는 중…',()=>store.boardFile(row.id));
    if(type==='board-file-download') return downloadBoardFile(file);
    if(route()==='board') return previewBoardFile(row.name,file);
    return;
  }
  if(type==='board-link-copy'){
    const url=favoriteAddress(boardResource(boardFavorite,a)?.url);
    if(!url) return;
    try {
      await navigator.clipboard.writeText(url);
      notify('주소를 복사했습니다.');
    } catch {
      modal('주소 복사',`<label class="field">주소<input readonly name="copyUrl" value="${e(url)}"></label>`);
      const input=dialog.querySelector('[name=copyUrl]');
      input.focus();
      input.select();
    }
    return;
  }
  if(type==='close') return closeDialog();
  if(type==='reload-record'){
    const hasDraft=dialog.open?Boolean(dialog.querySelector('[type=submit]')):Boolean(document.querySelector('#mpe-form'));
    if(hasDraft&&!window.confirm('최신 기록으로 바꾸면 이 화면에서 저장하지 않은 입력이 사라집니다. 계속하시겠습니까?')) return;
    const {recordTable,recordId}=(dialog.open?dialog.querySelector('form')?.dataset:null)||{};
    state=await withBusy('최신 기록을 불러오는 중…',()=>store.refresh());
    closeDialog();
    render();
    if(recordId&&live(state[recordTable]).some(row=>row.id===recordId)) edit(recordTable,recordId);
    return;
  }
  if(type==='edit') return edit(a,b);
  if(type==='member-badges') return editMemberBadges(a);
  if(type==='ballot') return openBallot(a);
  if(type==='mode'){attendanceMode=a;return render();}
  if(type==='calendar-month'){calendarMonth=shiftCalendarMonth(calendarMonth||localDate().slice(0,7),Number(a));return render();}
  if(type==='calendar-today'){calendarMonth=localDate().slice(0,7);return render();}
  if(type==='calendar-day') return showCalendarDay(a);
  if(type==='calendar-add') return edit('other','',{kind:'chapter-schedule',date:a});
  if(type==='edit-weekly'){
    const item=calendarDay(a).items.find(row=>row.recurring);
    if(item){
      const {recurring,...defaults}=item;
      return edit('other',item.id,defaults);
    }
  }
  if(type==='weekly-toggle'){
    const saved=live(state.other).find(row=>row.id===b&&row.kind==='chapter-schedule');
    const item=saved||calendarDay(a).items.find(row=>row.id===b&&row.recurring);
    if(!item) return;
    const {recurring,...row}=item;
    const cancelled=!row.cancelled;
    const label=cancelled?'주간회의 없음':'주간회의 다시 표시';
    return modal(label, `<p>${e(prettyDate(a))}의 주간회의를 ${cancelled?'취소합니다.':'다시 표시합니다.'}</p>`,
      ()=>save([upsert('other',{...row,cancelled})]),label);
  }
  if(type==='schedule-clock'&&Object.hasOwn(scheduleTimeLabels,a)) return openScheduleClock(a);
  if(type==='schedule-clock-close') return closeScheduleClock();
  if(type==='schedule-clock-clear'&&Object.hasOwn(scheduleTimeLabels,a)){
    setScheduleTime(a,'');
    return closeScheduleClock();
  }
  if(type==='edit-schedule') return edit('other',a,{kind:'chapter-schedule',date:localDate()});
  if(type==='renewal-filter'){renewalFilter=a;return render();}
  if(type==='renewal'){
    if(route()!=='renewals'||mpeMember||!live(state.members).some(member=>member.id===a)) return;
    const renewalList={filter:renewalFilter,query,scroll:window.scrollY};
    window.history.replaceState({...window.history.state,renewalList},'');
    window.history.pushState({renewalList,fromRenewalList:true},'','#renewals/'+a);
    return syncNavigation();
  }
  if(type==='save-mpe-images'||type==='remove-mpe-image'){
    return saveMpeImages(document.querySelector('#mpe-form'),a,b);
  }
  if(type==='edit-evaluation-date'){
    const input=document.querySelector('#mpe-date');
    input?.focus();
    input?.select();
    return;
  }
  if(type==='mpeback'){
    if(window.history.state?.fromRenewalList) window.history.back();
    else location.replace('#renewals');
    return;
  }
  if(type==='history'){historyMode=a;return go('history');}
  if(type==='stats') return stats(a,Number(b)||1);
  if(type==='guest'){
    const person=live(state.guests).find(row=>row.id===a);
    if(!person||!['참석','불참'].includes(b)) return;
    const records=live(state.guests).filter(row=>row.date===meeting);
    const row=person.date?person:records.find(record=>record.guestId===person.id)||records.find(record=>!record.guestId&&record.name===person.name&&record.type===person.type);
    if(row?.status===b) return;
    return save([upsert('guests',{...row,id:row?.id||crypto.randomUUID(),guestId:person.date?row?.guestId:person.id,name:person.name,type:person.type,date:meeting,status:b})]);
  }
  if(type==='add-agenda'){
    const list=dialog.querySelector('#agendas');
    list.insertAdjacentHTML('beforeend',agendaFields());
    list.lastElementChild.querySelector('input').focus();
    return;
  }
  if(type==='attendance'){
    const row=attendanceFor(state,meeting,a);
    if(row.status==='대리인'&&live(state.visitors).some(v=>v.member===a&&v.date===meeting&&v.type==='대리인'&&v.status==='참석')) return modal('대리인 연동',`<p>${e(row.proxy)} 님을 참석 처리한 비지터 기록과 연동되어 있습니다.</p>${btn('비지터관리','visitlink')}`);
    const id=meeting+'-'+a;
    return edit('attendance',id,{id,date:meeting,member:a,status:row.status});
  }
  if(type==='visitlink'){closeDialog();return go('visitors');}
  if(type==='bulk') return modal('전체 멤버 출석 처리','<p>현재 미확인인 활동 멤버를 정상 출석으로 기록합니다. 기존 출결과 승인된 병가를 보존합니다.</p>',async()=>{
    const changes=live(state.members).filter(member=>member.status==='활동'&&attendanceFor(state,meeting,member.id).status==='미확인').map(member=>{
      const id=meeting+'-'+member.id;
      const existing=live(state.attendance).find(record=>record.id===id);
      return upsert('attendance',{...existing,id,date:meeting,member:member.id,status:'정상 출석'});
    });
    if(changes.length) await save(changes);else notify('미확인 멤버가 없습니다.');
  },'일괄 출석 처리');
  if(type==='report') return showReport();
  if(type==='download-report'&&reportFile){
    const link=document.createElement('a');link.href=reportUrl;link.download=reportFile.name;link.click();return;
  }
  if(type==='share-report'&&reportFile){
    const payload={files:[reportFile]};
    if(navigator.canShare?.(payload)&&navigator.share) return navigator.share(payload);
    return notify('이 브라우저는 이미지 공유를 지원하지 않습니다. 이미지를 다운로드해 공유하세요.');
  }
  if(type==='audit') return showAudit(state.audit.find(item=>item.id===a));
  if(type==='login') return withBusy('로그인하는 중…',()=>store.login());
  if(type==='logout') return withBusy('로그아웃하는 중…',()=>store.logout());
  if(type==='install'){
    if(!promptInstall) return modal('홈 화면에 설치','<p>iPhone Safari에서는 공유 메뉴의 <strong>홈 화면에 추가</strong>를 선택하세요. Android Chrome에서는 메뉴의 <strong>앱 설치</strong> 또는 <strong>홈 화면에 추가</strong>를 선택하세요.</p>');
    await promptInstall.prompt();promptInstall=null;return;
  }
  if(!admin()) return;
  if(['criteria','preferences','menu'].includes(type)) return settingsModal(type);
  if(type==='roles'){
    if(store.demo) return modal('위원 권한','<p>가상 작업 공간입니다. 공동 사용 환경에서는 승인된 Google 계정에 관리자 또는 위원 역할을 설정합니다.</p>');
    const rows=await withBusy('위원 권한 불러오는 중…',()=>store.roles());
    return modal('위원 권한',rows.map(row=>`<label class="field"><span>${e(row.email)}</span><select name="role-${e(row.user_id)}" ${row.user_id===store.userId?'disabled':''}>${(row.role==='admin'?['admin']:['member','revoked']).map(role=>`<option ${row.role===role?'selected':''} value="${role}">${{admin:'관리자',member:'위원',revoked:'접근 차단'}[role]}</option>`).join('')}</select></label>`).join('')+btn('위원 추가 및 가입 대기 목록','pending-members')+btn('투표 표시 이름','vote-names'),async form=>{
      const data=new FormData(form);
      const changes=rows.filter(row=>data.has('role-'+row.user_id)&&data.get('role-'+row.user_id)!==row.role).map(row=>({user_id:row.user_id,role:data.get('role-'+row.user_id)}));
      if(changes.length){await store.setRoles(changes);location.reload();}
      notify('권한을 저장했습니다.');
    });
  }
  if(type==='vote-names'){
    const rows=await withBusy('위원 이름 불러오는 중…',()=>store.voteNames());
    return modal('투표 표시 이름',rows.map(row=>`<label class="field">
      <span>${e(row.email)}${row.profile_name?' · '+e(row.profile_name):''}</span>
      <input name="${e(row.user_id)}" value="${e(row.display_name||'')}" maxlength="60" placeholder="한글 이름">
    </label>`).join(''),async form=>{
      const values=new FormData(form);
      const changes=rows.map(row=>({user_id:row.user_id,display_name:values.get(row.user_id).trim()}))
        .filter((row,index)=>row.display_name!==(rows[index].display_name||''));
      if(changes.length) await store.voteNames(changes);
      notify('투표 표시 이름을 저장했습니다.');
    });
  }
  if(type==='pending-members'){
    const pending=await withBusy('가입 대기 목록을 불러오는 중…',()=>store.pendingMembers());
    return modal('위원 추가',`<div class="toolbar">${btn('위원 권한 목록','roles')}</div>
      <label class="field">Google 로그인 이메일<input name="memberEmail" type="email" maxlength="254" required></label>
      <h3>가입 대기</h3>${pending.length?pending.map(email=>`<p>${e(email)} ${btn('등록 취소','cancel-preapproval:'+encodeURIComponent(email),'text-button')}</p>`).join(''):empty('가입 대기 중인 계정이 없습니다.')}`,async form=>{
      await store.preapprove(form.elements.memberEmail.value,true);
      state=await store.refresh();
      render();
      notify('가입을 승인했습니다.');
      await action('pending-members');
    },'가입 승인');
  }
  if(type==='cancel-preapproval'){
    const email=decodeURIComponent(a);
    return modal('가입 승인 취소',`<p>${e(email)}의 가입 승인을 취소합니다.</p>`,async()=>{
      await store.preapprove(email,false);
      state=await store.refresh();
      render();
      await action('pending-members');
    },'가입 승인 취소');
  }
  if(type==='delete'||type==='restore'){
    const row=state[a].find(item=>item.id===b);
    return modal(type==='delete'?'휴지통으로 이동':'기록 복구','<p>변경 이력에 작업을 기록합니다.</p>',()=>save([upsert(a,{...row,deleted:type==='delete'})]),type==='delete'?'휴지통으로 이동':'기록 복구');
  }
  if(type==='trash') return modal('휴지통',Object.keys(fields).flatMap(table=>(state[table]||[]).filter(row=>row.deleted).map(row=>rowCard(row.name||nameOf(row.member)||labelOf(table),labelOf(table),'restore:'+table+':'+row.id))).join('')||empty('삭제된 기록이 없습니다.'));
  if(type==='import') return modal('백업 기록 복구','<p>백업에 있는 기록을 현재 작업 공간에 병합합니다. 같은 ID의 기록은 백업 내용으로 갱신하며, 변경 이력이 새로 남습니다. 현재에만 있는 기록은 보존됩니다.</p><label class="field">백업 파일 <input name="file" type="file" accept=".json,application/json"></label><label class="field">또는 JSON 내용 붙여넣기<textarea name="backupText" rows="4" spellcheck="false"></textarea></label>',async form=>{
    const file=form.elements.file.files[0];
    const text=file?await file.text():form.elements.backupText.value.trim();
    if(!text||new Blob([text]).size>8000000) throw Error('8MB 이하의 백업 파일을 선택하거나 JSON 내용을 붙여넣으세요.');
    const backup=JSON.parse(text);
    const tables=[...Object.keys(fields),'settings'];
    if((backup.privateRoster||backup.workbookImport||backup.memberPatches)&&store.demo) throw Error('실제 명단은 승인된 공동 사용 환경에서만 등록할 수 있습니다.');
    if(backup.version===1&&backup.memberPatches){
      const targets=memberPatchTargets(state,backup.memberPatches);
      if(targets.some(id=>!id)) return reviewMemberPatches(backup.memberPatches,targets);
      const pending=memberPatchChanges(state,backup.memberPatches,targets);
      if(pending.length) await save(pending);else notify('이미 반영된 멤버 수정입니다.');
      return;
    }
    if(backup.version!==1||!tables.every(table=>Array.isArray(backup.state?.[table]))) throw Error('지원하는 백업 파일이 아닙니다.');
    const changes=tables.flatMap(table=>backup.state[table].map(row=>upsert(table,row)));
    if(changes.length>1000||changes.some(({row})=>!row||typeof row!=='object'||!(/^[a-zA-Z0-9_-]{1,128}$/).test(row.id))) throw Error('백업의 기록 형식 또는 개수 제한을 확인하세요.');
    const pending=backup.workbookImport?workbookChanges(state,changes,backup.workbookCriteria):changes;
    if(pending.length) await save(pending);else notify('이미 가져온 기록입니다.');
  },'병합 복구');
  if(type==='backup'){
    const url=URL.createObjectURL(new Blob([JSON.stringify({version:1,state},null,2)],{type:'application/json'}));
    const link=document.createElement('a');link.href=url;link.download='midas-backup-'+localDate()+'.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    return notify('백업 파일을 다운로드했습니다.');
  }
}
document.addEventListener('focusin',event=>{
  if(!event.target.matches('[data-compact-date]')) return;
  event.target.dataset.selectDate='true';
  event.target.select();
});
document.addEventListener('click',event=>{
  if(event.target.matches('[data-compact-date][data-select-date]')){
    delete event.target.dataset.selectDate;
    event.target.select();
  }
  const removal=event.target.closest('[data-toggle-attachment-removal]');
  if(removal){
    const card=removal.closest('.attachment-card');
    const pending=card.classList.toggle('is-removing');
    card.querySelector('input[type="hidden"]').disabled=!pending;
    removal.textContent=pending?'삭제 취소':'삭제';
    removal.setAttribute('aria-label',removal.dataset.toggleAttachmentRemoval+' '+removal.textContent);
    return;
  }
  const preview=event.target.closest('[data-attachment-preview]');
  if(preview) return openAttachmentViewer(preview);
  const button=event.target.closest('[data-action]');
  if(button?.dataset.action==='remove-agenda'){
    const list=dialog.querySelector('#agendas');
    if(list.children.length>1) button.closest('fieldset').remove();
    else notify('안건을 하나 이상 남겨 주세요.');
    return;
  }
  if(button) action(button.dataset.action).catch(error=>{
    if(error.code==='40001') return modal('다른 위원이 먼저 수정했습니다',`<p>${e(error.message)}</p>${btn('최신 기록 확인','reload-record')}`);
    if(error.name!=='AbortError') notify(error.message);
  });
});
document.addEventListener('input',event=>{
  if(event.target.id==='board-file-search'){
    boardFileQuery=event.target.value;
    document.querySelector('#board-file-results').innerHTML=boardDocumentList();
    return;
  }
  if(event.target.form?.id==='mpe-form') event.target.form.dataset.dirty='true';
  if(event.target.matches('[data-compact-date]')){
    delete event.target.dataset.selectDate;
    return formatCompactDate(event.target);
  }
  if(event.target.form?.id==='mpe-form'&&event.target.name.startsWith('achieved-')){
    if(event.target.matches('[data-contribution-amount]')) formatContributionInput(event.target);
    updateMpeProgress(event.target.form,Number(event.target.name.slice('achieved-'.length)),event.target.value==='');
    return;
  }
  if(event.target.matches('textarea[name="agenda-detail"]')) return resizeAgenda(event.target);
  if(event.target.id!=='search')return;
  query=event.target.value;
  document.querySelector('#results').innerHTML=route()==='renewals'&&renewalFilter==='members'?renewalMemberList():listContent(route());
  const targets=document.querySelector('#renewal-targets');
  if(targets) targets.innerHTML=renewalGroupList();
});
document.addEventListener('change',event=>{
  if(['listening-date','listening-history'].includes(event.target.id)){
    if(validListeningDate(event.target.value)){
      listeningDate=event.target.value;
      listeningCalendarMonth=listeningDate.slice(0,7);
      render();
    }
    return;
  }
  if(event.target.id==='listening-month'){
    if(validListeningMonth(event.target.value)){listeningCalendarMonth=event.target.value;render();}
    return;
  }
  if(event.target.id==='member-sort'){
    memberSort=event.target.value;
    document.querySelector('#results').innerHTML=listContent('members');
    return;
  }
  if(event.target.matches('#dialog [name=status]')){
    const withdrawal=event.target.form.querySelector('[data-withdrawal-date]');
    if(withdrawal) withdrawal.hidden=!isWithdrawn(event.target.value);
  }
  if(event.target.form?.id==='mpe-form') event.target.form.dataset.dirty='true';
  if(event.target.matches('[data-attachment-files]')){
    if(event.target.form?.id==='mpe-form'&&event.target.files.length){
      previewAttachmentFiles(event.target);
      return saveMpeImages(event.target.form);
    }
    return withBusy('파일 미리보기 만드는 중…',()=>previewAttachmentFiles(event.target));
  }
  if(event.target.form?.id==='mpe-form'&&event.target.name==='sample-image'&&event.target.checked){
    return saveMpeImages(event.target.form);
  }
  if(event.target.matches('dialog [name=renewalMonth],dialog [name=renewalYear]')){
    updateMemberExpiry(event.target.form);
    return;
  }
  if(event.target.matches('.schedule-period [name=date]')){
    const end=dialog.querySelector('.schedule-period [name=endDate]');
    const start=event.target.value;
    if(start&&(!end.value||end.value===end.min||end.value<start)) end.value=start;
    end.min=start;
    return;
  }
  if(event.target.id==='meeting'){if(event.target.value){meeting=event.target.value;meetingPinned=true;render();}return;}
  if(event.target.id==='report-date'&&event.target.value){updateReport(event.target.value).catch(error=>notify(error.message));return;}
  const form=event.target.form;
  if(form?.id==='mpe-form'&&event.target.matches('[data-training-index]')){
    updateMpeProgress(form,Number(event.target.dataset.trainingIndex));
  } else if(form?.id==='mpe-form'&&event.target.name.startsWith('score-')){
    updateMpeProgress(form,Number(event.target.name.slice('score-'.length)));
  }
});
document.addEventListener('submit',async event=>{
  const form=event.target;
  if(form.id!=='mpe-form') return;
  event.preventDefault();
  const member=state.members.find(row=>row.id===form.dataset.member);
  if(!member) return;
  const row=mpeRecord(member);
  const error=form.querySelector('.form-error');
  const data=new FormData(form);
  const assessment=data.get('assessment')||'';
  const details=readFields(form,fields.mpe);
  omitUnusedInterviewFields(details,row);
  if(!validRecordDate(details.date)){
    error.textContent='평가 날짜를 실제 날짜로 입력하세요. 예: 20261122';
    form.elements.date.focus();
    return;
  }
  const allowedInterviewers=interviewerOptions(row);
  const interviewerIds=[...new Set(data.getAll('interviewer'))].filter(id=>allowedInterviewers.has(id));
  const achieved=Object.fromEntries(row.criteria.flatMap((item,index)=>{
    const value=isMpeTraining(item)?row.achieved?.[index]:readMpeMeasure(data.get('achieved-'+index));
    return value===undefined?[]:[[index,value]];
  }));
  const trainingCompletions=readTrainingCompletions(data,row.criteria);
  const scores=mpeScores(row.criteria,readScores(form,row.criteria),achieved,trainingCompletions);
  const complete=Boolean(assessment)&&scoreInfo(row.criteria,scores).answered===row.criteria.length;
  if(Object.values(achieved).some(value=>!Number.isFinite(value)||value<0)){
    error.textContent='달성 수치는 0 이상의 숫자로 입력하세요.';
    return;
  }
  const renewal=renewalRecord(member,form.elements.renewalDate.defaultValue);
  const {renewalDate,...renewalValues}=readFields(form,renewalDetailsFields);
  const renewalChanged=renewalDate!==(renewal.date||'')||
    renewalValues.status!==(renewal.status||'검토 중')||renewalValues.notes!==(renewal.notes||'').trim();
  if(renewalChanged&&!validRecordDate(renewalDate)){
    error.textContent='갱신 결정 날짜를 입력하세요.';
    form.elements.renewalDate.focus();
    return;
  }
  const finish=setMpeSaving(form);
  if(!finish) return;
  const gallery=form.querySelector('[data-mpe-attachments]');
  error.textContent='';
  const finishBusy=beginBusy('저장 중…');
  try {
    const previous=currentRenewal(state,member)?renewal.attachments||[]:undefined;
    const pending=readRenewalAttachments(form,row.attachments,previous,store.demo);
    gallery.disabled=true;
    const [attachments,linked]=await pending;
    const owner=row.owner||(complete?(store.userId||'가상 위원'):'');
    const changes=[upsert('mpe',{...row,...details,interviewerIds,scores,achieved,trainingCompletions,owner,assessment,attachments,status:complete?'완료':'임시 저장'})];
    const linkedChanged=linked&&(linked.length!==previous.length||linked.some((item,index)=>item!==previous[index]));
    if(renewalChanged||linkedChanged){
      const updated={...renewal};
      if(renewalChanged){
        Object.assign(updated,renewalValues,{date:renewalDate});
        Object.assign(updated,renewalDecision(renewal,updated));
      }
      if(linkedChanged) updated.attachments=linked;
      changes.push(upsert('renewals',updated));
    }
    await save(changes,{refresh:false});
    if(form.isConnected){
      form.innerHTML=renewalMemberFields(member);
      delete form.dataset.dirty;
    }
  }
  catch(failure){showSaveError(error,failure);}
  finally {gallery.disabled=false;finishBusy();finish();}
});
window.addEventListener('hashchange',()=>{
  syncNavigation();
  if(['board','history','members','renewals','listening'].includes(route())&&!mpeMember) refreshSharedState();
});
async function boot(){
  store=await openStore();
  if(!store.state){
    app.innerHTML=header()+`<main>${heading('BNI 미다스 멤버십위원회','승인된 위원 전용 업무 공간')}${store.denied?'<p class="notice">이 계정에 접근 권한이 없습니다.</p>'+btn('로그아웃','logout'):btn('Google 계정으로 로그인','login','primary')}</main>`;
    return;
  }
  state=store.state;meeting=lastUpcoming=upcomingMeeting(state);lastMonth=localDate().slice(0,7);syncNavigation();
  setInterval(()=>{
    updateMeetingDate();
    if(['members','listening'].includes(route())) refreshSharedState();
  },15000);
  if(!store.demo){
    lastSharedRefresh=Date.now();
    window.addEventListener('focus',refreshSharedState);
  }
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden) return;
    updateMeetingDate();
    refreshSharedState();
  });
  if(store.demo&&'serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(console.warn);
}
boot().catch(error=>{
  window.dispatchEvent(new CustomEvent('midas-startup-error',{
    detail:error.startupCode||'APP-ERROR',
  }));
});
