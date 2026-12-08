import {escape as e} from './forms.js?v=c69ae8506b83';

const maxImageLength=300000;
const maxAttachments=10;
const attachable=new Set(['attendance','leaves','admissions','renewals','mpe']);
const validImage=value=>typeof value==='string'&&value.length<=maxImageLength&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(value);

const galleryTables=new Set(['admissions','renewals','mpe']);
const spreadsheetFormats={
  xlsx:{mime:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',signature:[0x50,0x4b,0x03,0x04]},
  xls:{mime:'application/vnd.ms-excel',signature:[0xd0,0xcf,0x11,0xe0,0xa1,0xb1,0x1a,0xe1]},
};
const spreadsheetLimit=1_000_000;
const spreadsheetExtension=name=>/\.(xlsx|xls)$/i.exec(name)?.[1].toLowerCase();
function validSpreadsheet({name,data}){
  const format=spreadsheetFormats[spreadsheetExtension(name)];
  return Boolean(format&&typeof data==='string'&&data.length<=1_333_500&&
    data.startsWith(`data:${format.mime};base64,`)&&/^[A-Za-z0-9+/]+={0,2}$/.test(data.split(',')[1]||''));
}
const conversions=new WeakMap();
function attachmentData(file,allowSpreadsheet){
  const format=allowSpreadsheet&&spreadsheetFormats[spreadsheetExtension(file.name)];
  if(!conversions.has(file)) conversions.set(file,format?spreadsheetData(file,format):jpeg(file));
  return conversions.get(file);
}
async function spreadsheetData(file,format){
  if(file.size>spreadsheetLimit) throw Error('엑셀 파일은 1MB 이하로 첨부하세요.');
  const header=new Uint8Array(await file.slice(0,format.signature.length).arrayBuffer());
  if(!format.signature.every((byte,index)=>header[index]===byte)) throw Error('올바른 .xlsx 또는 .xls 엑셀 파일을 선택하세요.');
  const blob=new Blob([file],{type:format.mime});
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(reader.result);
    reader.onerror=()=>reject(Error('엑셀 파일을 읽을 수 없습니다.'));
    reader.readAsDataURL(blob);
  });
}
function attachmentThumbnail({name,data}){
  if(!validImage(data)){
    const extension=spreadsheetExtension(name);
    return `<a class="attachment-thumbnail attachment-spreadsheet" href="${e(data)}" download="${e(name)}" aria-label="${e(name)} 다운로드">
      <strong>${e(extension?.toUpperCase())}</strong><span>${e(name)}</span><span>다운로드</span></a>`;
  }
  return `<button type="button" class="attachment-thumbnail" data-attachment-preview aria-label="${e(name)} 크게 보기">
    <img src="${e(data)}" alt="${e(name)}" loading="lazy"><span>${e(name)}</span>
  </button>`;
}
export function archivedAttachmentGallery(files){
  const allowed=(files||[]).filter(item=>validImage(item.data)||validSpreadsheet(item));
  return allowed.length?`<div class="attachment-gallery">${allowed.map(item=>
    `<div class="attachment-card">${attachmentThumbnail(item)}</div>`).join('')}</div>`:'<p>첨부파일 없음</p>';
}
export function attachmentFields(table,row,demo,linkedAttachments){
  if(!attachable.has(table)) return '';
  const gallery=galleryTables.has(table);
  const allowed=item=>validImage(item.data)||gallery&&validSpreadsheet(item);
  const items=(row.attachments||[]).filter(allowed);
  const label=gallery?'파일':'이미지';
  const immediate=table==='mpe';
  const remove=(item,name='remove-image')=>`<label class="field check"><input type="checkbox" name="${name}" value="${e(item.id)}"> 저장할 때 제거</label>`;
  const card=(item,linked)=>`<div class="attachment-card">${attachmentThumbnail(item)}
    ${immediate?`<button type="button" class="text-button attachment-remove" data-action="remove-mpe-image:${linked?'renewals':'mpe'}:${e(item.id)}" aria-label="${e(item.name)} 삭제">삭제</button>`
      :`<input type="hidden" name="${linked?'remove-linked-image':'remove-image'}" value="${e(item.id)}" disabled>
        <button type="button" class="text-button attachment-remove" data-toggle-attachment-removal="${e(item.name)}" aria-label="${e(item.name)} 삭제">삭제</button>`}</div>`;
  const linked=(linkedAttachments||[]).filter(allowed);
  const saved=gallery
    ?`<div class="attachment-gallery">${items.map(item=>card(item,false)).join('')}${linked.map(item=>card(item,true)).join('')}</div>`
    :items.map(item=>`<details><summary>${e(item.name)} 보기</summary><img src="${e(item.data)}" alt="${e(item.name)}" loading="lazy">${remove(item)}</details>`).join('');
  const limit=linkedAttachments?maxAttachments*2:maxAttachments;
  const input=demo?'<label class="field check"><input type="checkbox" name="sample-image"> 가상 샘플 이미지 추가</label>'
    :`<label class="field"><span>${label} 선택</span><input name="images" type="file" accept="image/*${gallery?',.xlsx,.xls':''}" multiple ${gallery?`data-attachment-files="${limit}"`:''}></label>${gallery?'<div class="attachment-gallery attachment-pending" aria-live="polite"></div>':''}`;
  const actions=immediate?`<div class="attachment-actions"><button type="button" class="secondary" data-action="save-mpe-images">파일 저장</button><span class="attachment-message" aria-live="polite"></span></div>`:'';
  return `<fieldset class="attachments" ${immediate?'data-mpe-attachments':''}><legend>${label} 첨부</legend>${saved}${input}${actions}<p>${label} 최대 ${limit}개. ${gallery?'엑셀 파일은 1MB 이하. ':''}첨부 파일은 권한 있는 위원만 열람할 수 있습니다.</p></fieldset>`;
}
export function previewAttachmentFiles(input){
  const list=input.closest('.attachments').querySelector('.attachment-pending');
  list.replaceChildren();
  const files=Array.from(input.files).slice(0,Number(input.dataset.attachmentFiles));
  return Promise.all(files.map(async file=>{
    const card=document.createElement('div');
    card.className='attachment-card';
    card.textContent=file.name+' 미리보기 준비 중…';
    list.append(card);
    try {
      const data=await attachmentData(file,true);
      card.innerHTML=attachmentThumbnail({name:file.name,data})+'<span class="attachment-pending-label">저장 전</span>';
    } catch{
      card.textContent=file.name+' · 첨부할 수 없는 파일입니다.';
    }
  }));
}
export function openAttachmentViewer(trigger){
  const image=trigger.querySelector('img');
  const data=image.getAttribute('src');
  if(!validImage(data)) return;
  const name=image.alt||'첨부 이미지';
  const download=name.replace(/\.[^.]+$/u,'')+'.jpg';
  const viewer=document.createElement('dialog');
  viewer.id='attachment-viewer';
  viewer.className='attachment-viewer';
  viewer.setAttribute('aria-labelledby','attachment-viewer-title');
  viewer.innerHTML=`<form method="dialog">
    <div class="dialog-head"><h2 id="attachment-viewer-title">${e(name)}</h2><button class="icon-button" aria-label="이미지 닫기">×</button></div>
    <div class="dialog-body"><img src="${e(data)}" alt="${e(name)}"></div>
    <footer><a class="primary attachment-download" href="${e(data)}" download="${e(download)}">이미지 다운로드</a><button class="secondary">닫기</button></footer>
  </form>`;
  document.body.append(viewer);
  viewer.addEventListener('close',()=>{viewer.remove();if(trigger.isConnected) trigger.focus({preventScroll:true});},{once:true});
  viewer.showModal();
}
async function jpeg(file){
  if(!file.type.startsWith('image/')||file.size>15_000_000) throw Error('15MB 이하의 이미지 파일을 선택하세요.');
  const url=URL.createObjectURL(file);
  try{
    const img=new Image();
    img.src=url;
    await img.decode().catch(()=>{throw Error('이미지를 열 수 없습니다. JPG 또는 PNG로 다시 선택하세요.');});
    const canvas=document.createElement('canvas');
    const context=canvas.getContext('2d');
    for(const size of [1600,1280,960]){
      const scale=Math.min(1,size/Math.max(img.width,img.height));
      canvas.width=Math.max(1,Math.round(img.width*scale));
      canvas.height=Math.max(1,Math.round(img.height*scale));
      context.fillStyle='white';
      context.fillRect(0,0,canvas.width,canvas.height);
      context.drawImage(img,0,0,canvas.width,canvas.height);
      const data=canvas.toDataURL('image/jpeg',0.78);
      if(validImage(data)) return data;
    }
    throw Error('이미지가 너무 복잡합니다. 문서 영역만 잘라 다시 선택하세요.');
  } finally {URL.revokeObjectURL(url);}
}
function sampleImage(){
  const canvas=document.createElement('canvas');
  canvas.width=600;canvas.height=220;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#f5f5f8';ctx.fillRect(0,0,600,220);
  ctx.fillStyle='#ad1734';ctx.font='bold 32px system-ui';ctx.fillText('가상 첨부 이미지',36,90);
  ctx.fillStyle='#242433';ctx.font='22px system-ui';ctx.fillText('시연용 문서 · 실제 개인정보 없음',36,143);
  return canvas.toDataURL('image/jpeg',0.8);
}
async function readAttachmentGroups(form,demo,groups,allowSpreadsheet=false){
  const data=new FormData(form);
  const retained=groups.map(({existing,removeName})=>{
    const removed=new Set(data.getAll(removeName));
    return existing.filter(item=>!removed.has(item.id));
  });
  const inputs=demo?[]:Array.from(form.elements.images.files).filter(file=>file.size>0);
  const sample=demo&&data.has('sample-image');
  const spaces=retained.reduce((total,items)=>total+Math.max(0,maxAttachments-items.length),0);
  if(inputs.length+Number(sample)>spaces) throw Error(`첨부 파일은 최대 ${groups.length*maxAttachments}개까지 저장할 수 있습니다.`);
  const uploads=[];
  if(sample) uploads.push({id:crypto.randomUUID(),name:'가상 첨부 이미지.jpg',data:sampleImage()});
  for(const file of inputs){
    const extension=spreadsheetExtension(file.name);
    const suffix=extension?file.name.slice(-extension.length-1):'';
    const name=suffix?file.name.slice(0,-suffix.length).slice(0,120-suffix.length)+suffix:file.name.slice(0,120);
    uploads.push({id:crypto.randomUUID(),name,data:await attachmentData(file,allowSpreadsheet)});
  }
  for(const items of retained) items.push(...uploads.splice(0,Math.max(0,maxAttachments-items.length)));
  return retained;
}
export async function readAttachments(form,table,existing=[],demo){
  if(!attachable.has(table)) return undefined;
  const [images]=await readAttachmentGroups(form,demo,[{existing,removeName:'remove-image'}],galleryTables.has(table));
  return images;
}
export function readRenewalAttachments(form,existing=[],linked,demo){
  const groups=[{existing,removeName:'remove-image'}];
  if(linked) groups.push({existing:linked,removeName:'remove-linked-image'});
  return readAttachmentGroups(form,demo,groups,true);
}
const reportColors={
  '정상 출석':['#e5f4eb','#176742'],'병가':['#e6f0fb','#24558c'],'대리인':['#f0e8fc','#593786'],
  '조퇴':['#e4f5f1','#1b6a5d'],'지각':['#fff0d9','#7d520f'],'결석':['#fae9ee','#972340'],
};
const meetingDateFormat=new Intl.DateTimeFormat('ko-KR',{
  year:'numeric',month:'long',day:'numeric',weekday:'short',timeZone:'UTC',
});
export async function reportPng({title,date,total,rows,guests}){
  const canvas=document.createElement('canvas');
  canvas.lang='ko';
  const ctx=canvas.getContext('2d');
  const width=720,margin=34,gap=16,cardWidth=(width-margin*2-gap)/2;
  const lineHeight=28,bodyFont='21px system-ui',labelFont='bold 20px system-ui';
  const titleFont='bold 39px system-ui';
  function wrap(value,maxWidth,font){
    ctx.font=font;
    const lines=[];
    let line='';
    for(const part of value.split(/(?<=\s)/u)){
      if(line&&ctx.measureText(line+part).width>maxWidth){lines.push(line.trimEnd());line='';}
      for(const char of part){
        if(line&&ctx.measureText(line+char).width>maxWidth){lines.push(line.trimEnd());line='';}
        if(line||char!==' ') line+=char;
      }
    }
    return [...lines,line.trimEnd()];
  }
  const titleLines=wrap(title,width-margin*2-56,titleFont);
  const headerHeight=220+Math.max(0,titleLines.length-1)*48;
  const makeGrid=items=>{
    const grid=[];
    for(let i=0;i<items.length;i+=2){
      const cards=items.slice(i,i+2).map(item=>({
        ...item,lines:wrap(item.names.join(' · ')||'—',cardWidth-44,bodyFont),
      }));
      const height=Math.max(163,...cards.map(({lines})=>118+lines.length*lineHeight));
      grid.push({cards,height});
    }
    return grid;
  };
  const attendanceGrid=makeGrid(rows);
  const guestsGrid=makeGrid(guests);
  const gridHeight=grid=>grid.reduce((height,row)=>height+row.height+gap,0);
  const guestsHeadingHeight=52;
  const height=32+headerHeight+20+gridHeight(attendanceGrid)+
    (guestsGrid.length?guestsHeadingHeight+gridHeight(guestsGrid):0)+margin-gap;
  canvas.width=width*2;
  canvas.height=height*2;
  ctx.scale(2,2);
  ctx.textBaseline='top';
  function roundedRect(x,y,w,h,radius,fill,outline){
    ctx.beginPath();
    ctx.roundRect(x,y,w,h,radius);
    ctx.fillStyle=fill;
    ctx.fill();
    if(outline){ctx.strokeStyle=outline;ctx.lineWidth=2;ctx.stroke();}
  }
  function text(value,x,y,font,color,align='left'){
    ctx.fillStyle=color;
    ctx.font=font;
    ctx.textAlign=align;
    ctx.fillText(value,x,y);
  }
  ctx.fillStyle='#f7f3f5';
  ctx.fillRect(0,0,width,height);
  roundedRect(margin,32,width-margin*2,headerHeight,26,'#ab1232');
  const headerX=margin+28,right=width-headerX;
  text('BNI',headerX,55,'bold 29px system-ui','white');
  text('membership',headerX+69,63,'bold 18px system-ui','white');
  titleLines.forEach((line,index)=>text(line,headerX,106+index*48,titleFont,'white'));
  const meeting=new Date(date+'T00:00:00Z');
  const formattedDate=Number.isNaN(meeting.getTime())?date:meetingDateFormat.formatToParts(meeting)
    .map(({type,value})=>type==='weekday'?'('+value+')':value).join('');
  text(formattedDate,headerX,headerHeight-39,'22px system-ui','#f9dfe8');
  text('총원 '+total+'명',right,headerHeight-43,'bold 26px system-ui','white','right');

  let y=32+headerHeight+20;
  function drawGrid(grid){
    for(const row of grid){
      row.cards.forEach(({status,type,count,lines},index)=>{
        const title=status||type;
        const [bg,fg]=reportColors[title]||['#f9edf1','#ab1232'];
        const x=margin+index*(cardWidth+gap);
        roundedRect(x,y,cardWidth,row.height,22,'white','#e9e2e6');
        roundedRect(x+19,y+19,140,39,14,bg);
        text(title,x+89,y+27,labelFont,fg,'center');
        if(count!==undefined) text(count+'명',x+cardWidth-23,y+20,'bold 27px system-ui',fg,'right');
        lines.forEach((line,index)=>text(line,x+22,y+94+index*lineHeight,bodyFont,'#514b54'));
      });
      y+=row.height+gap;
    }
  }
  drawGrid(attendanceGrid);
  if(guestsGrid.length){
    text('디렉터 · 앰버서더 출결',margin,y+7,'bold 24px system-ui','#241e26');
    y+=guestsHeadingHeight;
    drawGrid(guestsGrid);
  }
  return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('보고서 이미지를 만들 수 없습니다.')),'image/png'));
}

const boardFileTypes={pdf:'application/pdf',jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp'};
const boardFileLimit=5_000_000;
const boardFileType=name=>boardFileTypes[name.split('.').at(-1)?.toLowerCase()];

export async function readBoardFile(file){
  if(!file||!boardFileType(file.name)) throw Error('PDF, JPG, PNG, WEBP 파일을 선택하세요.');
  if(file.size===0||file.size>boardFileLimit) throw Error('비어 있지 않은 5MB 이하 파일을 선택하세요.');
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve({name:file.name,base64:reader.result.split(',')[1]});
    reader.onerror=()=>reject(Error('파일을 읽을 수 없습니다.'));
    reader.readAsDataURL(file);
  });
}

function boardFileBytes(file){
  if(!file||file.type!==boardFileType(file.name)||!file.type) throw Error('파일 형식을 확인할 수 없습니다.');
  return Uint8Array.from(atob(file.base64),character=>character.charCodeAt(0));
}

function boardFileUrl(file,bytes=boardFileBytes(file)){
  return URL.createObjectURL(new Blob([bytes],{type:file.type}));
}

export function downloadBoardFile(file){
  const url=boardFileUrl(file);
  const link=document.createElement('a');
  link.href=url;
  link.download=file.name;
  link.click();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}

async function showBoardPdf(viewer,bytes){
  const assets=new URL('./pdf/',import.meta.url);
  const version=new URL(import.meta.url).search;
  const {getDocument,GlobalWorkerOptions,AnnotationMode}=await import(assets.href+'pdf.min.js'+version);
  if(!viewer.open) return;
  GlobalWorkerOptions.workerSrc=assets.href+'pdf.worker.min.js'+version;
  const request=getDocument({data:bytes,cMapUrl:assets.href+'cmaps/',
    standardFontDataUrl:assets.href+'standard_fonts/',wasmUrl:assets.href+'wasm/',iccUrl:assets.href+'iccs/',
    maxImageSize:16_000_000});
  viewer.addEventListener('close',()=>request.destroy().catch(()=>{}),{once:true});
  const pdf=await request.promise;
  if(!viewer.open) return;
  const controls=viewer.querySelector('.board-pdf-controls');
  const previous=controls.querySelector('[data-pdf-prev]');
  const next=controls.querySelector('[data-pdf-next]');
  const progress=controls.querySelector('output');
  const pageHost=viewer.querySelector('.board-pdf-page');
  const message=viewer.querySelector('.board-file-status');
  const canvas=pageHost.querySelector('canvas');
  let pageNumber=1;
  async function draw(number){
    previous.disabled=next.disabled=true;
    message.textContent='페이지를 불러오는 중…';
    try {
      const page=await pdf.getPage(number);
      const size=page.getViewport({scale:1});
      const scale=Math.min(pageHost.clientWidth/size.width,1.5);
      const resolution=Math.min(devicePixelRatio||1,2,3600/(Math.max(size.width,size.height)*scale));
      const viewport=page.getViewport({scale:scale*resolution});
      canvas.width=Math.ceil(viewport.width);
      canvas.height=Math.ceil(viewport.height);
      canvas.style.width=Math.floor(viewport.width/resolution)+'px';
      await page.render({canvas,viewport,annotationMode:AnnotationMode.DISABLE}).promise;
      pageNumber=number;
      progress.textContent=pageNumber+' / '+pdf.numPages;
      message.textContent='';
      canvas.hidden=false;
    } catch {
      if(viewer.open) message.textContent='페이지를 표시할 수 없습니다. 다운로드해서 열어 주세요.';
    } finally {
      previous.disabled=pageNumber===1;
      next.disabled=pageNumber===pdf.numPages;
    }
  }
  controls.hidden=pdf.numPages<=1;
  previous.addEventListener('click',()=>draw(pageNumber-1));
  next.addEventListener('click',()=>draw(pageNumber+1));
  await draw(1);
}

export function previewBoardFile(title,file){
  const bytes=boardFileBytes(file);
  const url=boardFileUrl(file,bytes);
  const pdf=file.type==='application/pdf';
  const viewer=document.createElement('dialog');
  viewer.id='board-file-viewer';
  viewer.setAttribute('aria-labelledby','board-file-title');
  viewer.innerHTML=`<form method="dialog">
    <div class="dialog-head"><h2 id="board-file-title">${e(title)}</h2><button class="icon-button" aria-label="미리보기 닫기">×</button></div>
    <div class="dialog-body">${pdf?`<div class="board-pdf-controls" hidden>
      <button class="secondary" type="button" data-pdf-prev disabled>이전 페이지</button>
      <output aria-live="polite"></output>
      <button class="secondary" type="button" data-pdf-next disabled>다음 페이지</button>
    </div><p class="board-file-status" role="status">PDF를 불러오는 중…</p>
    <div class="board-pdf-page"><canvas aria-label="PDF 페이지" hidden></canvas></div>`:
    `<img class="board-preview-image" src="${e(url)}" alt="${e(file.name)}">`}</div>
    <footer><a class="primary attachment-download" href="${e(url)}" download="${e(file.name)}">다운로드</a><button class="secondary">닫기</button></footer>
  </form>`;
  document.body.append(viewer);
  viewer.addEventListener('close',()=>{viewer.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);},{once:true});
  viewer.showModal();
  if(pdf) showBoardPdf(viewer,bytes).catch(()=>{
    if(viewer.open) viewer.querySelector('.board-file-status').textContent='PDF를 표시할 수 없습니다. 다운로드해서 열어 주세요.';
  });
}
