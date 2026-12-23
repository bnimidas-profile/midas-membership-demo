import {applyChanges,ballotChoices,demoChapterRole,sampleVote,seed,visibleVotes} from './model.js?v=720fd84afa11';
const key='midas-fictional-v1';
const conflict=()=>Object.assign(Error('다른 위원이 먼저 수정했습니다. 최신 기록을 확인한 뒤 변경 내용을 다시 입력해 주세요.'),{code:'40001'});
const boardFilesUnavailable=()=>Error('운영 데이터베이스에 자료 보관함 설정을 적용한 뒤 파일을 사용할 수 있습니다.');
const ballotLabel=choice=>choice==='승인'?'찬성':choice==='거절'?'반대':choice;
const privateListeningRecord=row=>/^listening-sheet-/.test(row?.id||'')||
  ['listening-sheet-week','listening-sheet-month'].includes(row?.kind);
function visibleWorkspace(data){
  if(data.listeningAccess===true&&data.listeningPrivate===true) return data.state;
  return {...data.state,board:data.state.board.filter(row=>!privateListeningRecord(row)),
    audit:data.state.audit.filter(entry=>entry.table!=='board'||
      !privateListeningRecord(entry.before)&&!privateListeningRecord(entry.after)&&!privateListeningRecord({id:entry.recordId}))};
}
function localBallot(key,agenda,choice,voterName){
  if(!agenda) throw Error('투표 안건을 찾을 수 없습니다.');
  const ballots=JSON.parse(localStorage.getItem(key)||'[]');
  const own=ballots.find(row=>row.id===agenda.id);
  if(choice){
    if(!ballotChoices.includes(choice)) throw Error('찬성 또는 반대를 선택하세요.');
    if(own) throw Error('이미 제출한 투표입니다.');
    if(agenda.status!=='진행 중') throw Error('진행 중인 안건만 투표할 수 있습니다.');
    ballots.push({id:agenda.id,choice});
    localStorage.setItem(key,JSON.stringify(ballots));
  }
  const selected=ballotLabel(own?.choice||choice);
  return {status:agenda.status,choice:selected,total:Number(Boolean(selected)),
    yes:Number(selected==='찬성'),no:Number(selected==='반대'),legacyAbstain:Number(selected==='기권'),
    yesVoters:selected==='찬성'?[voterName]:[],noVoters:selected==='반대'?[voterName]:[]};
}
export async function openStore() {
  const controller=new AbortController();
  let stage='CONFIG';
  let timer;
  const deadline=new Promise((_,reject)=>{
    timer=setTimeout(()=>{
      const error=Object.assign(Error('서버 연결 시간이 초과되었습니다.'),{startupCode:stage+'-TIMEOUT'});
      reject(error);
      controller.abort(error);
    },15000);
  });
  try {return await Promise.race([loadStore(controller.signal,next=>{stage=next;}),deadline]);}
  catch(error){
    if(error.startupCode) throw error;
    throw Object.assign(Error(error.message,{cause:error}),{startupCode:stage+'-ERROR'});
  }
  finally {clearTimeout(timer);}
}
async function loadStore(signal,setStage){
  const response=await fetch('./deployment.json',{cache:'no-store',signal});
  if(!response.ok) throw Error('배포 설정을 읽을 수 없습니다. 다시 시도해 주세요.');
  const config=await response.json();
  if(config.mode==='demo') {
    let state=JSON.parse(localStorage.getItem(key)||'null')||seed();
    state.members=state.members.map(member=>{
      const id=/^demo-(\d+)$/.exec(member.id);
      return id?{chapterRole:demoChapterRole(Number(id[1])),listeningNumber:Number(id[1])+1,...member}:member;
    });
    return {demo:true,role:'admin',state,refresh(){
      state=JSON.parse(localStorage.getItem(key)||'null')||state;
      return state;
    },save(changes){
      const current=JSON.parse(localStorage.getItem(key)||'null');
      if(current && current.audit.length!==state.audit.length) throw conflict();
      state=applyChanges(state,changes,'가상 위원');
      localStorage.setItem(key,JSON.stringify(state));
      return state;
    },ballot(id,choice){
      return localBallot(key+'-ballots',visibleVotes(state).find(row=>row.id===id),choice,'가상 위원');
    },auditFiles(id){
      const entry=state.audit.find(row=>row.id===id);
      return entry?.filesBefore&&{before:entry.filesBefore,after:entry.filesAfter};
    }};
  }
  if(!config.supabaseUrl||!config.publishableKey) throw Error('공동 사용 환경 설정이 필요합니다.');
  setStage('APP');
  const {createClient}=await import('./supabase-client.js?v=720fd84afa11');
  if(signal.aborted) throw signal.reason;
  setStage('AUTH');
  const client=createClient(config.supabaseUrl,config.publishableKey,{global:{fetch:(input,options)=>{
    const requestSignal=options?.signal??input?.signal;
    const combinedSignal=requestSignal&&requestSignal!==signal?
      (AbortSignal.any?.([requestSignal,signal])??requestSignal):signal;
    return fetch(input,{...options,signal:combinedSignal});
  }}});
  const login=async()=>{
    const {error}=await client.auth.signInWithOAuth({provider:'google',options:{redirectTo:location.href.split('#')[0]}});
    if(error) throw error;
  };
  const logout=async()=>{await client.auth.signOut(); location.replace(location.href.split('#')[0]);};
  const {data:{session},error:authError}=await client.auth.getSession();
  if(signal.aborted) throw signal.reason;
  const sessionEnded=authError?.name==='AuthSessionMissingError'||
    ['session_not_found','refresh_token_not_found','refresh_token_already_used'].includes(authError?.code);
  if(authError&&!sessionEnded){
    throw Error('로그인 상태를 확인하지 못했습니다. 다시 시도해 주세요.');
  }
  if(!session) return {login};
  setStage('DATA');
  const request=client.rpc('membership_read');
  const {data,error}=await (request.abortSignal?.(signal)??request);
  if(error?.code==='42501') return {denied:true,logout};
  if(error||!data?.state) throw Error('서버에서 업무 데이터를 가져오지 못했습니다. 다시 시도해 주세요.');
  let revision=data.revision;
  const rpc=async(name,args)=>{
    const {data,error}=await client.rpc(name,args);
    if(error?.code==='40001') throw conflict();
    if(error?.code==='PGRST202'&&['membership_add_board_file','membership_board_file'].includes(name)) throw boardFilesUnavailable();
    if(error?.code==='PGRST202'&&name==='membership_vote_names') throw Error('Supabase에서 투표 표시 이름 설정 SQL을 먼저 실행해 주세요.');
    if(error) throw Error(error.message);
    return data;
  };
  const write=async(name,values)=>{
    const saved=await rpc(name,{expected_revision:revision,...values});
    revision=saved.revision;
    return visibleWorkspace(saved);
  };
  return {userId:session.user.id,role:data.role,state:visibleWorkspace(data),logout,
    listeningPrivate:data.listeningPrivate===true,listeningAccess:data.listeningAccess===true,
    async refresh(canApply){
    const readFromRevision=revision;
    const latest=await rpc('membership_read');
    const listeningPrivate=latest.listeningPrivate===true;
    const listeningAccess=latest.listeningAccess===true;
    if(canApply&&(!canApply()||revision!==readFromRevision||latest.revision===revision&&latest.role===this.role&&
      listeningPrivate===this.listeningPrivate&&listeningAccess===this.listeningAccess)) return null;
    revision=latest.revision;
    this.role=latest.role;
    this.listeningPrivate=listeningPrivate;
    this.listeningAccess=listeningAccess;
    return visibleWorkspace(latest);
  },async ballot(id,choice=null){
    // The existing RPC accepts 승인 and 거절 as write values.
    const rpcChoice=choice==='찬성'?'승인':choice==='반대'?'거절':choice;
    const {data,error}=await client.rpc('membership_ballot',{vote_id:id,ballot_choice:rpcChoice});
    if(error&&id===sampleVote.id&&(error.code==='PGRST202'||
      error.code==='P0001'&&error.message==='투표 안건을 찾을 수 없습니다.')){
      return {...localBallot(key+'-sample-'+session.user.id,sampleVote,choice,'나'),localPractice:true};
    }
    if(error) throw Error(error.code==='PGRST202'?'공동 투표를 사용하려면 Supabase에 투표 설정을 적용해야 합니다.':error.message);
    return {...data,choice:ballotLabel(data.choice)};
  },roles:()=>rpc('membership_roles'),setRoles:changes=>rpc('membership_set_roles',{changes}),
  voteNames:(changes=null)=>rpc('membership_vote_names',{changes}),
  pendingMembers:()=>rpc('membership_pending_members'),
  preapprove:(email,allow)=>rpc('membership_preapprove',{member_email:email,allow_access:allow}),
  auditFiles:id=>rpc('membership_audit_files',{event_id:id}),
  boardFile:id=>rpc('membership_board_file',{file_id:id}),
  saveBoardFile:(title,file)=>write('membership_add_board_file',{title,file_name:file.name,file_base64:file.base64}),
  save:changes=>write('membership_write',{changes})};
}
