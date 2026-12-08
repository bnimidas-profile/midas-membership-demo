import {escape as e} from './forms.js?v=873b31b9c709';
import {calendarDates,trafficScoreColor} from './model.js?v=873b31b9c709';
import {trainingEventMarkup} from './listening.js?v=873b31b9c709';

const memberWidths=[3.2,6,5.8,4.5,16,16.5,10.5,8,29.5];
const guestWidths=[4,10,18,21,12,10,25];
const tableHead=headers=>headers?'<thead><tr>'+headers.map(header=>'<th scope="col">'+e(header)+'</th>').join('')+'</tr></thead>':'';
const cols=widths=>'<colgroup>'+widths.map(width=>'<col style="width:'+width+'%">').join('')+'</colgroup>';
const part=(tag,value,classes='')=>'<'+tag+' class="edit '+classes+'">'+e(value)+'</'+tag+'>';
const heading=(index,title,aside='')=>`<div class="section-head"><span class="index">${index}</span><h2>${e(title)}</h2>${aside?'<div class="aside">'+aside+'</div>':''}</div>`;
const section=(index,title,content,aside)=>'<section class="section">'+heading(index,title,aside)+content+'</section>';
function mast(data,page,logo){
  const date=new Date(data.date+'T12:00:00Z');
  const formatted=new Intl.DateTimeFormat('ko-KR',{dateStyle:'full',timeZone:'Asia/Seoul'}).format(date);
  return `<header class="mast"><div class="mast-main"><div class="eyebrow">BNI KOREA / MIDAS CHAPTER</div>
    <h1>MIDAS <span>${page===1?'경청표':'주간 브리핑'}</span></h1>${part('div',data.week.term,'sub')}</div>
    <div class="mast-aside"><img class="logo" alt="BNI" src="${e(logo)}"><div class="date-label">${e(formatted)}</div>
    ${page===1?'<div class="attendee">성명 '+part('span',data.week.attendee)+'</div>':'<div>WEEKLY MEETING</div>'}</div></header>`;
}
function page(data,number,content,logo){
  return `<div class="page-frame"><article class="page page${number}"><div class="sheet">${mast(data,number,logo)}${content}
    <footer class="foot"><b>BNI MIDAS CHAPTER</b><span>${e(data.date)}　 /　 ${number} · 2</span></footer></div></article></div>`;
}
function roster(members){
  const counts={club:0,green:0};
  const headers=['NO','성명','BNI 직무','갱신월','회사명','전문분야','연락처','그린 유지','찾는 소개 / 메모'];
  const body=members.map(member=>{
    const color=member.club?'club':trafficScoreColor(member.score)||'neutral';
    if(color==='club'||color==='green') counts[color]++;
    const label=member.club?'그린클럽':color==='green'?'그린라이트':'';
    const months=member.club?(member.retainedMonths?'유지 '+member.retainedMonths+'개월':'시작월 미등록')
      :member.above?member.above+'/6개월':'';
    const roleClass=['의장','부의장'].includes(String(member.chapterRole||'').trim())?' class="gold-role"':'';
    return `<tr class="${color}"><td>${e(member.displayNumber)}</td><td>${part('div',member.name)}</td>
      <td${roleClass}>${part('div',member.chapterRole,'fit-text')}</td><td>${part('div',member.renewalMonth)}</td>
      <td>${part('div',member.company,'fit-text')}</td><td>${part('div',member.specialty,'fit-text')}</td><td>${part('div',member.phone)}</td>
      <td><div class="tenure ${color}">${label?'<span class="tenure-label">'+label+'</span>'+e(months):''}</div></td><td>${part('div',member.memo)}</td></tr>`;
  }).join('');
  const summary='<span class="counts">전체 '+members.length+'명 <b>그린클럽 '+counts.club+'명</b><b>그린라이트 '+counts.green+'명</b></span>';
  return section('01','미다스 멤버 명단','<table class="roster">'+cols(memberWidths)+tableHead(headers)+'<tbody>'+body+'</tbody></table>',summary);
}
function table(rows,headers,widths,classes='small-table'){
  const body=rows.map(row=>'<tr>'+widths.map((_,position)=>'<td>'+part('div',row[position])+'</td>').join('')+'</tr>').join('');
  const empty='<tr><td colspan="'+widths.length+'" style="text-align:center;color:#777;padding:7px">등록된 내용 없음</td></tr>';
  return '<table class="'+classes+'">'+cols(widths)+tableHead(headers)+'<tbody>'+(body||empty)+'</tbody></table>';
}
function guests(rows,visitor){
  const headers=['NO','성명','회사명','전문분야','연락처',visitor?'초대자':'요청자',visitor?'찾는 소개 / 메모':'구분 / 메모'];
  return section(visitor?'02':'03',visitor?'비지터 환영':'대리인 · 참관인 환영',
    table(rows.map((row,index)=>[index+1,...row]),headers,guestWidths,'guest'));
}
const lines=value=>String(value??'').split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
const columns=(value,count)=>lines(value).map(line=>{
  const parts=(line.startsWith('· ')?' '+line:line).split(/ ·(?: |$)/);
  return [...parts.slice(0,count-1),parts.slice(count-1).join(' · ')];
});
function goals(value){
  const content=columns(value,2).map(([label,amount])=>'<div class="goal">'+part('div',label,'label')+part('div',amount,'value')+'</div>').join('');
  return '<div class="goals">'+content+'</div>';
}
function features(items){
  return '<div class="feature-grid">'+items.map((feature,index)=>`<div class="feature ${index===0?'current':''}">
    <div class="kicker">${index===0?'TODAY / 오늘의 피처':'NEXT / 향후 피처'}</div>${part('div',feature.name,'feature-name')}
    <div class="feature-meta">${part('div',feature.date)}${part('div',feature.field)}</div>
    <div class="lbl">핵심고객</div>${part('div',feature.customer,'copy')}
    <div class="lbl want">희망비지터</div>${part('div',feature.visitor,'copy')}</div>`).join('')+'</div>';
}
function education(data){
  const cells=calendarDates(data.month);
  const rows=[];
  for(let index=0;index<cells.length;index+=7){
    rows.push('<tr>'+cells.slice(index,index+7).map(cell=>{
      if(!cell.inMonth) return '<td class="blank"></td>';
      const events=(data.training.days.get(cell.date)||[]).map(entry=>trainingEventMarkup(entry,'paper-training')).join('');
      return '<td><div class="date-number">'+cell.day+'</div>'+events+'</td>';
    }).join('')+'</tr>');
  }
  const title=data.month.slice(0,4)+'년 '+Number(data.month.slice(5))+'월 교육 일정';
  return section('06',title,'<table class="calendar">'+tableHead(['일','월','화','수','목','금','토'])+'<tbody>'+rows.join('')+'</tbody></table>'+
    (data.training.undated.length?part('div',data.training.undated.join('\n'),'tiny'):''));
}

function configurePaper(){
  const pages=[...document.querySelectorAll('.page')];
  const workspace=document.querySelector('.workspace');
  function resize(){
    const padding=16;
    for(const page of pages){
      const scale=Math.min(1,(workspace.clientWidth-padding)/page.offsetWidth);
      page.style.setProperty('--screen-scale',String(scale));
      page.parentElement.style.width=page.offsetWidth*scale+'px';
      page.parentElement.style.height=page.offsetHeight*scale+'px';
    }
  }
  function resizeForPrint(){
    for(const page of pages){
      const sheet=page.querySelector('.sheet');
      sheet.style.setProperty('--print-scale','1');
      const ratio=Math.min(1,281*96/25.4/(sheet.scrollHeight+2));
      sheet.style.setProperty('--print-scale',String(ratio));
    }
  }
  document.querySelector('#paper-print').addEventListener('click',()=>window.print());
  window.addEventListener('resize',resize);
  window.addEventListener('beforeprint',resizeForPrint);
  window.addEventListener('afterprint',resize);
  resize();
  document.fonts.ready.then(()=>{resize();resizeForPrint();});
}
export function renderListeningPaper(data,css,logo){
  const week=data.week;
  const first=part('div',week.meta,'meta')+roster(data.members)+guests(data.visitors,true)+guests(data.substitutes,false)+
    '<div class="note"><b>오늘의 네트워킹 메모</b>'+part('div',week.note)+'</div>';
  const second=section('01','미다스 챕터 목표',goals(week.goals))+section('02','피처 프레젠테이션',features(data.features))+
    '<div class="split">'+section('03','이달의 미다스 MVP',table(columns(week.mvp,3),null,[31,26,43]))+
    '<div class="stack">'+section('04','갱신 대상 멤버',table(columns(week.renewals,2),null,[33,67])+part('div',week.renewNote,'tiny'))+
      section('05','멘토링 · 패스포트',table(columns(week.mentors,4),['멘토','멘티','패스포트','가입일'],[25,25,25,25]))+'</div></div>'+
    education(data)+'<div class="split bottom">'+section('07','공지사항',part('div',week.notice,'copy'))+
    section('08','기여 발표',part('div',week.contribution,'copy'))+'</div>'+
    '<div class="leaders">'+lines(data.monthly.leaders).map(leader=>part('div',leader)).join('')+'</div>';
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
    <title>${e(data.date)} MIDAS 경청표</title><style>${css}</style></head><body>
    <div class="paper-tools"><button type="button" id="paper-print">인쇄 / PDF 저장</button></div>
    <main class="workspace">${page(data,1,first,logo)}${page(data,2,second,logo)}</main>
    <script>(${configurePaper.toString()})();</script></body></html>`;
}
export async function loadListeningPaperAssets(){
  const [style,image]=await Promise.all([fetch('./listening-paper.css?v=873b31b9c709'),fetch('./listening-paper-logo.png?v=873b31b9c709')]);
  if(!style.ok||!image.ok) throw Error('경청표 원본 양식을 불러올 수 없습니다.');
  const [css,blob]=await Promise.all([style.text(),image.blob()]);
  const logo=await new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(reader.result);
    reader.onerror=()=>reject(reader.error);
    reader.readAsDataURL(blob);
  });
  return {css,logo};
}
