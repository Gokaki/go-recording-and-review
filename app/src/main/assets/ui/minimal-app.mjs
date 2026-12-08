import * as G from './game.mjs';
import {checkCorners,validateHttpUrl} from './core.mjs';
import {nativeGameRepository} from './game-repository.mjs';
import {validateSavedPhoto} from './photo-observation.mjs';
import {cameraCapacity} from './camera-session.mjs';
import {nativeCall,setAwake} from './minimal-native.mjs';
import {AutomaticRecorder} from './minimal-recorder.mjs';
import {MinimalAnalysisQueue} from './minimal-analysis.mjs';
import {positionInsights,buildVariationPreview} from './analysis-insights.mjs';
import {DEFAULT_THEME,THEMES,themeText,validTheme,applyTheme,readThemePreference,saveThemePreference,trendGeometry} from './themes.mjs';

const $=id=>document.getElementById(id),copy=x=>JSON.parse(JSON.stringify(x));
const CONNECTION_KEY='go-minimal-connections-v1',LAST_KEY='go-minimal-last-game-v1';
const messages={
 en:{title:'Go record',ready:'Ready',recording:'Recording',paused:'Paused',saved:'Game saved',saving:'Saving',opening:'Opening…',start:'Start game',resume:'Resume recording',end:'End game',ending:'Finishing…',reconnect:'Reconnect',initial:'Start',position:'Starting position',turn:n=>`Move ${n}`,total:(n,p)=>`${n} ${n===1?'move':'moves'}${p?' · '+(p==='B'?'Black':'White')+' played':''}`,previous:'Previous move',next:'Next move',analysis:'Position',waiting:'Waiting for the first move',analysing:'Analysing…',analysisError:'Analysis is not ready yet',equal:'The position is even',lead:(p,n)=>`${p==='B'?'Black':'White'} leads by ${n} points`,detail:(win,move)=>`Black win rate ${win}%${move?' · Next '+(move==='pass'?'pass':move):''}`,connection:'Connect devices',camera:'Camera address',computer:'Computer address',password:'Connection password',language:'Language',defaults:'19 × 19 · Japanese rules · 6.5 komi',cancel:'Cancel',connect:'Connect and start',locating:'Reading the board…',unclear:'The board is unclear. Trying the next photo.',unclearPaused:'The board is still unclear. Recording is paused.',gap:'Photos stopped arriving. Recording is paused.',missing:'Some changes could not be followed. This record has been saved.',retry:'Check the camera and computer connections.',storage:'The game could not be saved. Recording is paused.',loadError:'The previous game could not be opened.',setup:'Starting position read. Waiting for the next move.',ended:'Game saved.',needNative:'Open the installed mobile app.',badConfig:'Enter valid device addresses and the connection password.'}
};
let language='en';
let currentTheme=DEFAULT_THEME,palette=THEMES[currentTheme],themeBusy=true,themeFailed=false,lastTrendPosition=null;
applyTheme(currentTheme,document);
Object.assign(messages.en,{trend:'Black win rate',chartAxis:'Move',trendEmpty:'Waiting for analysis',chartLabel:'Review win rate by move',suggestions:'Suggested next moves',variation:'Continuation',noSuggestions:'Suggestions appear after analysis',variationBoard:a=>`Variation ${a}`,returnGame:'Back to game',sourcePosition:n=>`Game · move ${n}`});
try{const saved=window.GoNative?.getLanguage?.()||localStorage.getItem('go-record.ui-language.v1');if(messages[saved])language=saved;}catch{}
const tr=(key,...args)=>typeof messages[language][key]==='function'?messages[language][key](...args):messages[language][key];
let config={camera:'',gateway:'',password:''};
try{const old=JSON.parse(localStorage.getItem('go-photo-connections-v1')||'{}');config={camera:old.camera||'',gateway:old.gateway||'',password:'',...JSON.parse(localStorage.getItem(CONNECTION_KEY)||'{}')};}catch{}
let repository=null,game=null,selectedTurn=0,followLatest=true,ready=false,starting=false,ending=false,run=null,saveCount=0,connectionFailed=false;
let noticeKey=null,noticeError=false,lastBoardKey=null,openingFailed=false;
const analysisRetryCounts=new Map(),analysisRetryTimers=new Map();
const summaryHistory=new Map();let historyScope=null,selectedCandidate=0,candidateTurn=null,currentInsights=null,showingVariation=false;
function syncHistory(){const scope=game?JSON.stringify([game.id,game.initial_states,game.initial_player,game.rules,game.komi]):null;if(historyScope!==scope){summaryHistory.clear();historyScope=scope;selectedCandidate=0;candidateTurn=null;showingVariation=false;}}

function clearAnalysisRetries(){for(const timer of analysisRetryTimers.values())clearTimeout(timer);analysisRetryTimers.clear();analysisRetryCounts.clear();}
function scheduleAnalysisRetry(event){
 const attempts=analysisRetryCounts.get(event.prefix)??0;
 if(attempts>=2||analysisRetryTimers.has(event.prefix))return;
 analysisRetryCounts.set(event.prefix,attempts+1);
 const timer=setTimeout(()=>{
  analysisRetryTimers.delete(event.prefix);
  if(game?.id!==event.gameId)return;
  const current=analysis.get(game,event.turn);
  if(current?.status!=='error'||current.prefix!==event.prefix)return;
  try{analysis.retry(game,event.turn);}catch(error){console.error('Analysis retry',error);}
 },attempts===0?1200:3000);
 analysisRetryTimers.set(event.prefix,timer);
}
function enqueueSavedMoves(){
 if(!game)return;
 for(let turn=game.minimal_initialized&&(!game.prior_history_unknown||game.minimal_player_inferred)?0:1;turn<=game.moves.length;turn++){
  const current=analysis.get(game,turn);
  if(current?.status==='error'||current?.status==='cancelled'){
   const timer=analysisRetryTimers.get(current.prefix);if(timer)clearTimeout(timer);
   analysisRetryTimers.delete(current.prefix);analysisRetryCounts.delete(current.prefix);analysis.retry(game,turn);
  }else analysis.enqueue(game,turn);
 }
}

function notice(key,error=false){noticeKey=key;noticeError=error;renderNotice();}
function renderNotice(){const element=$('notice');element.hidden=!noticeKey;element.textContent=noticeKey?tr(noticeKey):'';element.classList.toggle('error',noticeError);}
function staticText(){
 document.documentElement.lang=language==='zh'?'zh-Hans':language;document.title=tr('title');
 const appearance=themeText(language),themeControl=$('quickTheme');themeControl.value=currentTheme;themeControl.disabled=themeBusy;themeControl.setAttribute('aria-label',appearance.label);
 for(const option of themeControl.options??[])option.textContent=appearance[option.value];
 $('themeError').hidden=!themeFailed;$('themeError').textContent=appearance.error;$('trendScrollHint').textContent=appearance.scroll;
 $('quickLanguage').value=language;$('quickLanguage').setAttribute('aria-label',tr('language'));$('board').setAttribute('aria-label',tr('turn',selectedTurn));
 $('trendTitle').textContent=tr('trend');$('winrateChart').setAttribute('aria-label',tr('chartLabel'));$('trendEmpty').textContent=tr('trendEmpty');$('recommendationTitle').textContent=tr('suggestions');$('variationLabel').textContent=tr('variation');$('exitVariation').textContent=tr('returnGame');
 for(const [id,key] of [['appTitle','title'],['analysisTitle','analysis'],['connectionTitle','connection'],['cameraLabel','camera'],['computerLabel','computer'],['passwordLabel','password'],['languageLabel','language'],['gameDefaults','defaults'],['connectionCancel','cancel'],['connectionSave','connect']])$(id).textContent=tr(key);
 $('previous').setAttribute('aria-label',tr('previous'));$('next').setAttribute('aria-label',tr('next'));renderNotice();
}
function analysisState(){return game?analysis.get(game,selectedTurn):null;}
function renderAnalysis(){
 syncHistory();
 const result=analysisState();
 if(result?.status==='complete'&&result.summary){
  const summary=result.summary,score=summary.blackScoreLead;
  $('evaluation').textContent=Math.abs(score)<.05?tr('equal'):tr('lead',score>0?'B':'W',Math.abs(score).toFixed(1));
  $('analysisDetail').textContent=tr('detail',(summary.blackWinrate*100).toFixed(1),summary.recommendedMove);
 }else{
  $('evaluation').textContent=result?.status==='error'?tr('analysisError'):selectedTurn>0?tr('analysing'):tr('waiting');
  $('analysisDetail').textContent='';
 }
 renderInsights(result?.status==='complete'?result.summary:null);renderTrend();
}
function renderInsights(summary){
 if(candidateTurn!==selectedTurn){selectedCandidate=0;candidateTurn=selectedTurn;showingVariation=false;}
 currentInsights=game?positionInsights(game,selectedTurn,summary,summaryHistory.get(selectedTurn-1),language):null;
 $('moveChange').textContent=currentInsights?.changeText??'';
 const list=$('candidateList');list.replaceChildren();
 const candidates=currentInsights?.candidates??[];selectedCandidate=Math.min(selectedCandidate,Math.max(0,candidates.length-1));
 for(const [i,c] of candidates.entries()){const button=document.createElement('button');button.type='button';button.className='candidate-choice';const label=document.createElement('span');label.textContent=c.label;const value=document.createElement('span');value.className='candidate-win';value.textContent=(c.winrate*100).toFixed(1)+'%';button.append(label,value);button.setAttribute('aria-pressed',String(i===selectedCandidate));button.addEventListener('click',()=>chooseCandidate(i));list.append(button);}
 $('candidateReason').textContent=candidates[selectedCandidate]?.reason??tr('noSuggestions');if(candidates.length){const p=candidates[0].player;$('recommendationTitle').textContent=(p==='B'?'Black to play':'White to play');}
 const variation=candidates[selectedCandidate]?.pvText;$('candidateVariation').textContent=variation?variation:'';
 if(!candidates[selectedCandidate]?.pv.length)showingVariation=false;
 $('variationToolbar').hidden=!showingVariation;$('variationCaption').textContent=tr('variationBoard',String.fromCharCode(65+selectedCandidate));
 $('analysisTitle').textContent=showingVariation?tr('sourcePosition',selectedTurn):tr('analysis');$('board').classList.toggle('interactive',!showingVariation&&candidates.length>0);
}
function renderTrend(){
 const svg=$('winrateChart'),group=$('trendDrawing'),viewport=$('trendViewport'),total=game?.moves.length??0;
 const plot=trendGeometry(summaryHistory,total,selectedTurn),{left,right,top,bottom}=plot,y=w=>bottom-(bottom-top)*w;
 svg.setAttribute('viewBox',`0 0 ${plot.width} 105`);svg.style.width=plot.dense?plot.width+'px':'100%';svg.style.height=plot.dense?'105px':'auto';
 svg.setAttribute('aria-valuemax',String(total));svg.setAttribute('aria-valuenow',String(selectedTurn));
 svg.setAttribute('aria-valuetext',tr('turn',selectedTurn)+(plot.selected?' · '+(plot.selected.value*100).toFixed(1)+'%':''));
 $('trendSelection').textContent=plot.selected?(plot.selected.value*100).toFixed(1)+'%':'—';$('trendScrollHint').hidden=!plot.dense;
 const ns='http://www.w3.org/2000/svg',make=(tag,attrs,text)=>{const e=document.createElementNS(ns,tag);for(const[k,v]of Object.entries(attrs))e.setAttribute(k,String(v));if(text!==undefined)e.textContent=text;return e;};group.replaceChildren();
 for(const value of [0,50,100]){const py=y(value/100);group.append(make('line',{x1:left,y1:py,x2:right,y2:py,class:value===50?'guide midline':'guide'}),make('text',{x:35,y:py+4,'text-anchor':'end'},value+'%'));}
 group.append(make('text',{x:left,y:100,'text-anchor':'middle'},'0'),make('text',{x:(left+right)/2,y:100,'text-anchor':'middle'},tr('chartAxis')),make('text',{x:right,y:100,'text-anchor':'end'},String(total)));
 for(const segment of plot.segments){
  if(segment.length>1)group.append(make('path',{d:segment.map((p,i)=>`${i?'L':'M'}${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' '),class:'curve'}));
  for(const point of segment)group.append(make('circle',{cx:point.x,cy:point.y,r:3.4,class:'data-point','data-turn':point.turn}));
 }
 group.append(make('line',{x1:plot.selectionX,y1:top,x2:plot.selectionX,y2:bottom,class:'selection'}));
 if(plot.selected){group.append(make('circle',{cx:plot.selected.x,cy:plot.selected.y,r:6.3,class:'selected-point'}),make('circle',{cx:plot.selected.x,cy:plot.selected.y,r:2.7,class:'selected-center'}));}
 $('trendEmpty').hidden=plot.segments.length>0;
 const position=JSON.stringify([game?.id,total,selectedTurn]);
 if(position!==lastTrendPosition){lastTrendPosition=position;if(plot.dense){const width=viewport.clientWidth||340;if(plot.selectionX<viewport.scrollLeft+20||plot.selectionX>viewport.scrollLeft+width-20)viewport.scrollLeft=Math.max(0,plot.selectionX-width/2);}else viewport.scrollLeft=0;}
}

function selectTurn(turn){if(!game)return;showingVariation=false;selectedTurn=Math.max(0,Math.min(game.moves.length,turn));followLatest=selectedTurn===game.moves.length;render();}
function chooseCandidate(index){
 const candidate=currentInsights?.candidates[index];if(!candidate)return;selectedCandidate=index;showingVariation=candidate.pv.length>0;if(showingVariation)followLatest=false;renderInsights(analysisState()?.summary);drawBoard();if(showingVariation)$('variationToolbar').scrollIntoView?.({block:'start',behavior:'smooth'});
}
function leaveVariation(){showingVariation=false;followLatest=selectedTurn===(game?.moves.length??0);render();}
function paintWood(ctx,width,height){
 ctx.fillStyle=palette.board;ctx.fillRect(0,0,width,height);
 // Fine stationary grain is drawn with the board; no texture bitmap or animation.
 let seed=1731;const random=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
 for(let i=0;i<112;i++){
  const x=random()*width,phase=random()*6.283,amplitude=1.5+random()*4;
  const rgb=[1,3,5].map(i=>parseInt(palette.grid.slice(i,i+2),16));ctx.strokeStyle=`rgba(${rgb.join(',')},${(.025+random()*.04).toFixed(3)})`;ctx.lineWidth=.45+random()*1.15;ctx.beginPath();
  for(let y=0;y<=height;y+=24){const px=x+Math.sin(y/145+phase)*amplitude+Math.sin(y/53+phase)*.65;y===0?ctx.moveTo(px,y):ctx.lineTo(px,y);}ctx.stroke();
 }
 ctx.fillStyle='rgba(252,249,246,.12)';ctx.fillRect(width*.28,0,width*.25,height);
}
function drawBoard(){
 const n=game?.board_size??19,summary=analysisState()?.summary;
 const suggested=currentInsights?.candidates??[];
 const key=JSON.stringify([game?.id,game?.initial_states,game?.initial_player,game?.moves.slice(0,selectedTurn),suggested.map(c=>[c.move,c.pv]),selectedCandidate,showingVariation,language,currentTheme,summary?.recommendedMove]);
 if(key===lastBoardKey)return;lastBoardKey=key;
 const canvas=$('board'),ctx=canvas.getContext('2d'),margin=43,step=(canvas.width-2*margin)/(n-1);
 const preview=showingVariation&&game?buildVariationPreview(game,selectedTurn,suggested[selectedCandidate]?.pv):null;
 const board=preview?.states??(game?G.replay(game.initial_states,game.moves.slice(0,selectedTurn),n,game.initial_player,game.rules).states:Array(n*n).fill(0));
 const numbers=new Map((preview?.numbers??[]).map(label=>[label.point,label.number]));
 paintWood(ctx,canvas.width,canvas.height);ctx.strokeStyle=palette.grid;ctx.lineWidth=1.2;
 for(let i=0;i<n;i++){const p=margin+i*step;ctx.beginPath();ctx.moveTo(margin,p);ctx.lineTo(canvas.width-margin,p);ctx.moveTo(p,margin);ctx.lineTo(p,canvas.height-margin);ctx.stroke();}
 ctx.fillStyle=palette.grid;const stars=n===19?[3,9,15]:n===13?[3,6,9]:[2,4,6];
 for(const x of stars)for(const y of stars){ctx.beginPath();ctx.arc(margin+x*step,margin+y*step,3.8,0,Math.PI*2);ctx.fill();}
 ctx.font='22px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
 for(let i=0;i<n;i++){ctx.fillText(G.coordinate(i,n)[0],margin+i*step,18);ctx.fillText(String(n-i),17,margin+i*step);}
 for(let i=0;i<board.length;i++)if(board[i]){
  ctx.beginPath();ctx.arc(margin+i%n*step,margin+Math.floor(i/n)*step,step*.44,0,Math.PI*2);ctx.fillStyle=board[i]===1?palette.black:palette.white;ctx.fill();ctx.strokeStyle=board[i]===1?palette.blackBorder:palette.whiteBorder;ctx.lineWidth=1.4;ctx.stroke();
  if(numbers.has(i)){const number=numbers.get(i);ctx.fillStyle=board[i]===1?palette.white:palette.black;ctx.font=`600 ${number>9?26:32}px system-ui`;ctx.fillText(String(number),margin+i%n*step,margin+Math.floor(i/n)*step+1);}
 }
 if(!showingVariation&&game&&selectedTurn){const move=game.moves[selectedTurn-1],point=G.point(move[1],n);if(point!==null){ctx.beginPath();ctx.arc(margin+point%n*step,margin+Math.floor(point/n)*step,step*.1,0,Math.PI*2);ctx.fillStyle=move[0]==='B'?palette.white:palette.black;ctx.fill();}}
 if(!showingVariation)for(const [i,c] of suggested.entries())if(c.move!=='pass')try{const p=G.point(c.move,n);if(board[p]===0){const px=margin+p%n*step,py=margin+Math.floor(p/n)*step;ctx.beginPath();ctx.arc(px,py,step*.5,0,Math.PI*2);ctx.fillStyle=i===selectedCandidate?palette.candidate:palette.secondary;ctx.fill();ctx.strokeStyle=palette.white;ctx.lineWidth=3;ctx.stroke();ctx.fillStyle=palette.white;ctx.font='600 32px system-ui';ctx.fillText(String.fromCharCode(65+i),px,py+1);}}catch{}
 canvas.setAttribute('aria-label',showingVariation?tr('variationBoard',String.fromCharCode(65+selectedCandidate)):tr('turn',selectedTurn));
}
function render(){
 staticText();const recording=!!run&&!run.stopped;
 $('recordingStatus').textContent=!ready?tr('opening'):recording?tr('recording'):saveCount?tr('saving'):game?(game.status==='ended'?tr('saved'):tr('paused')):tr('ready');
 $('recordingStatus').classList.toggle('live',recording);
 $('turn').textContent=selectedTurn?tr('turn',selectedTurn):game?.prior_history_unknown?tr('position'):tr('initial');
 $('total').textContent=tr('total',game?.moves.length??0,selectedTurn?game.moves[selectedTurn-1][0]:null);
 $('previous').disabled=selectedTurn===0;$('next').disabled=!game||selectedTurn>=game.moves.length;
 $('mainAction').disabled=!ready||starting||ending||openingFailed;
 $('mainAction').textContent=ending?tr('ending'):starting?tr('locating'):!ready?tr('opening'):recording?tr('end'):connectionFailed?tr('reconnect'):game?.status==='paused'?tr('resume'):tr('start');
 $('finishPaused').hidden=!ready||starting||!!run||game?.status!=='paused';$('finishPaused').disabled=ending||openingFailed;$('finishPaused').textContent=tr('end');
 renderAnalysis();drawBoard();
}
async function persist(change,observations=[]){
 const id=game?.id;if(!id||!repository)throw Error('No open game.');saveCount++;render();
 try{
  await repository.update(current=>{if(current.id!==id)throw Error('Game changed before saving.');return {...change(current),updated_at:new Date().toISOString()};},observations);
  if(game?.id===id){game=repository.current.core;analysis.setGame(game);}
  return game;
 }finally{saveCount--;render();}
}
const analysis=new MinimalAnalysisQueue({
 request:async body=>(await nativeCall('analyse',[config.gateway+'/analyse-history',config.password,JSON.stringify(body)],120000)).body,
 cancel:async queryId=>{if(!config.gateway)return;await nativeCall('analyse',[config.gateway+'/analyse-history/cancel',config.password,JSON.stringify({query_id:queryId})],10000);},
 onUpdate:event=>{
  if(event.gameId!==game?.id)return;
  syncHistory();if(event.status==='complete'&&event.summary)summaryHistory.set(event.turn,event.summary);
  if(event.status==='error')scheduleAnalysisRetry(event);
  if(event.status==='complete'){
   const timer=analysisRetryTimers.get(event.prefix);if(timer)clearTimeout(timer);analysisRetryTimers.delete(event.prefix);
   const entry=analysis.snapshot(game).find(item=>item.turn===event.turn);
   const alreadySaved=entry&&(game.minimal_analysis??[]).some(saved=>saved.turn===entry.turn&&saved.prefix===entry.prefix&&JSON.stringify(saved.summary)===JSON.stringify(entry.summary));
   if(entry&&!alreadySaved)persist(current=>({...current,minimal_analysis:[...(current.minimal_analysis??[]).filter(item=>item.turn!==entry.turn),entry]})).catch(()=>{notice('storage',true);if(run)run.stopped=true;setAwake(false);render();});
  }
  renderAnalysis();drawBoard();
 }
});

function readConfig(){
 const camera=validateHttpUrl(config.camera),gateway=validateHttpUrl(config.gateway,{base:true});
 if(typeof config.password!=='string'||config.password.length<12||config.password.length>256||/[\r\n]/.test(config.password))throw Error('Connection password is missing.');
 return {...config,camera,gateway};
}
function rememberGame(id){
 const bridge=window.GoNative;
 if(typeof bridge?.setLastGameId==='function'){
  if(bridge.setLastGameId(id)!==true){const error=Error('The latest game could not be saved.');error.storageFailure=true;throw error;}
  try{localStorage.setItem(LAST_KEY,id);}catch{/* Native preference has already committed. */}
 }else localStorage.setItem(LAST_KEY,id);
}
function openConnection(){
 $('cameraAddress').value=config.camera;$('computerAddress').value=config.gateway;$('connectionPassword').value=config.password;$('language').value=language;$('connectionError').hidden=true;
 $('connection').showModal();
}
function makeObservation(photo,recognition,status,record){
 const calibration=recognition?.corners?{corners:copy(recognition.corners),raster_width:photo.width,raster_height:photo.height,encoded_width:photo.width,encoded_height:photo.height,source:'automatic-corners',photo_id:photo.id}:record.minimal_calibration?{...copy(record.minimal_calibration),source:'previous-photo-grid',for_photo_id:photo.id}:null;
 if(!calibration)return null;
 const observation={id:photo.id,at:photo.received_at,board_size:record.board_size,photo:copy(photo),calibration,status,source:{kind:'camera-snapshot',url:run?.camera??config.camera},source_timestamp:photo.source_timestamp??null};
 if(recognition){observation.states=[...recognition.states];observation.recognition={model:recognition.recognizer??recognition.model??null,model_sha256:recognition.model_sha256??null,corner_source:recognition.corner_source??null,source:'automatic',photo_id:photo.id,sha256:photo.sha256};}
 return observation;
}
async function retainStoppedPhoto(photo,recognition=null){
 const observation=makeObservation(photo,recognition,'original-saved',game);
 await persist(current=>({...current,minimal_last_photo:copy(photo)}),observation?[observation]:[]);
}
async function begin(){
 if(starting||ending||run||!ready)return;
 try{config=readConfig();}catch{openConnection();return;}
 if(connectionFailed){openConnection();return;}
 starting=true;notice(null);render();
 const oldGame=game,oldRepository=repository;
 try{
  if(repository?.current?.requires_reload&&game){
   const reopened=nativeGameRepository(window);await reopened.open(game.id);repository=reopened;game=repository.current.core;
   selectedTurn=Math.min(selectedTurn,game.moves.length);analysis.setGame(game);analysis.hydrate(game,game.minimal_analysis??[]);
  }
  if(!game||game.status==='ended'){
   const allocated=await nativeCall('recordStore',[JSON.stringify({op:'allocateId'})]);
   const fresh={...G.createGame({id:allocated.uuid,board_size:19,rules:'japanese',komi:6.5}),status:'recording',minimal_version:1,minimal_analysis:[],minimal_initialized:false,minimal_source_url:config.camera};
   const nextRepository=nativeGameRepository(window);await nextRepository.create(fresh);
   repository=nextRepository;game=repository.current.core;selectedTurn=0;followLatest=true;lastBoardKey=null;
   rememberGame(game.id);clearAnalysisRetries();analysis.setGame(game);
  }else{
   await persist(current=>({...current,status:'recording',minimal_source_url:config.camera}));
   rememberGame(game.id);analysis.setGame(game);enqueueSavedMoves();
  }
  const info=(await nativeCall('longGameStorageInfo',[game.id])).storage;
  const capacity=cameraCapacity(info,game.id,{sessionFrames:info.max_session_frames??65536,sessionBytes:info.max_session_bytes??4*1024**3});
  const active={gameId:game.id,camera:config.camera,gateway:config.gateway,password:config.password,stopped:false,finishStatus:'paused',frames:0,bytes:0,...capacity,recorder:new AutomaticRecorder(game)};
  run=active;setAwake(true);notice('locating');active.done=captureLoop(active);
 }catch(error){
  console.error(error);
  if(!game||game.id===oldGame?.id){game=oldGame;repository=oldRepository;}
  const storageFailure=error.storageFailure||repository?.current?.requires_reload;
  connectionFailed=!storageFailure;notice(storageFailure?'storage':'retry',true);
  if(game?.status==='recording')try{await persist(current=>({...current,status:'paused'}));}catch{}
 }finally{starting=false;render();}
}
async function captureLoop(active){
 let receivedPhoto=null,recognized=null;
 try{
  while(!active.stopped&&game?.id===active.gameId){
   if(active.frames>=active.maxFrames||active.bytes>=active.maxBytes)throw Error('Photo storage limit reached.');
   const started=performance.now();receivedPhoto=null;recognized=null;
   receivedPhoto=(await nativeCall('captureLongSaved',[active.camera,active.gameId],25000)).photo;
   validateSavedPhoto(receivedPhoto,active.gameId);active.frames++;active.bytes+=receivedPhoto.bytes;
   if(active.stopped||document.hidden){await retainStoppedPhoto(receivedPhoto);break;}
   const result=await nativeCall('recognizeLongPhoto',[active.gateway+'/recognize-photo',active.password,active.gameId,receivedPhoto.id],35000);
   recognized=result.recognition;
   if(recognized?.photo_id!==receivedPhoto.id||recognized.sha256!==receivedPhoto.sha256||recognized.board_size!==game.board_size)throw Error('Recognition differs from the saved photo.');
   if(recognized.status==='unresolved'&&recognized.corners===null){
    if(!Array.isArray(recognized.states)||recognized.states.length!==361||!recognized.states.every(value=>value===-1))throw Error('Invalid unresolved recognition.');
   }else checkCorners(recognized.corners,receivedPhoto.width,receivedPhoto.height);
   if(active.stopped||document.hidden){await retainStoppedPhoto(receivedPhoto,recognized);break;}
   const decision=active.recorder.observe(game,recognized.states,{receivedAt:receivedPhoto.received_at,fingerprint:receivedPhoto.sha256});
   const observation=makeObservation(receivedPhoto,recognized,decision.kind==='move'?'confirmed':'recognized',game);
   const next=decision.record??game;
   if(decision.kind==='move'||recognized.states.every((value,i)=>value===next.current_states[i])){
    if(observation){observation.confirmed_turn=next.moves.length;observation.confirmed_moves=copy(next.moves);}
   }
   const fields=['initial_states','initial_player','moves','current_states','player_to_move','minimal_initialized','prior_history_unknown','minimal_player_inferred'];
   await persist(current=>{
    const merged={...current,minimal_last_photo:copy(receivedPhoto)};
    if(recognized.corners)merged.minimal_calibration=copy(observation.calibration);
    if(decision.record)for(const key of fields)if(Object.hasOwn(decision.record,key))merged[key]=copy(decision.record[key]);
    return merged;
   },observation?[observation]:[]);
   if(game.minimal_initialized&&(!game.prior_history_unknown||game.minimal_player_inferred)&&!analysis.get(game,0))analysis.enqueue(game,0);
   if(decision.kind==='move'){
    if(followLatest)selectedTurn=game.moves.length;
    analysis.setGame(game);analysis.enqueue(game,game.moves.length);notice(null);
   }else if(decision.kind==='setup')notice('setup');
   else if(decision.kind==='pause'){
    notice(decision.reason==='missing-move'?'missing':decision.reason==='unclear-board'?'unclearPaused':'gap',true);active.stopped=true;
    if(decision.reason==='missing-move')active.finishStatus='ended';
    await persist(current=>({...current,gaps:[...current.gaps,{at:new Date().toISOString(),after_turn:current.moves.length,reason:decision.reason}]}));
   }else if(decision.reason==='unclear-board')notice('unclear');
   else notice(null);
   render();receivedPhoto=null;recognized=null;
   if(active.stopped)break;
   const delay=Math.max(0,700-(performance.now()-started));
   if(delay)await new Promise(resolve=>{const timer=setTimeout(()=>{active.wake=null;resolve();},delay);active.wake=()=>{clearTimeout(timer);active.wake=null;resolve();};});
  }
 }catch(error){
  console.error(error);
  if(receivedPhoto&&game?.id===active.gameId&&!repository.current.requires_reload)try{await retainStoppedPhoto(receivedPhoto,recognized);}catch{}
  if(!active.stopped){connectionFailed=!repository?.current?.requires_reload;notice(repository?.current?.requires_reload?'storage':'retry',true);}
  active.stopped=true;
 }finally{
  setAwake(false);active.stopped=true;
  if(game?.id===active.gameId&&!repository?.current?.requires_reload)try{await persist(current=>({...current,status:active.finishStatus}));}catch{notice('storage',true);}
  if(run===active)run=null;render();
 }
}
async function finish({ended=true}={}){
 if(ending)return;
 if(!run){
  if(ended&&game?.status==='paused'){
   ending=true;render();try{
    if(repository?.current?.requires_reload){const reopened=nativeGameRepository(window);await reopened.open(game.id);repository=reopened;game=repository.current.core;analysis.setGame(game);}
    await persist(current=>({...current,status:'ended'}));enqueueSavedMoves();connectionFailed=false;notice('ended');
   }catch{notice('storage',true);}finally{ending=false;render();}
  }
  return;
 }
 ending=true;const active=run;active.finishStatus=ended?'ended':'paused';active.stopped=true;active.wake?.();setAwake(false);render();
 try{await active.done;if(ended&&!noticeError)notice('ended');}finally{ending=false;render();}
}

$('mainAction').addEventListener('click',()=>{if(run)void finish();else void begin();});
$('finishPaused').addEventListener('click',()=>{void finish();});
$('previous').addEventListener('click',()=>{if(selectedTurn>0)selectTurn(selectedTurn-1);});
$('next').addEventListener('click',()=>{if(game&&selectedTurn<game.moves.length)selectTurn(selectedTurn+1);});
$('winrateChart').addEventListener('click',event=>{const r=$('winrateChart').getBoundingClientRect(),total=game?.moves.length??0,plot=trendGeometry(summaryHistory,total,selectedTurn),x=(event.clientX-r.left)/r.width*plot.width;selectTurn(Math.round((x-plot.left)/(plot.right-plot.left)*total));});
$('winrateChart').addEventListener('keydown',event=>{const map={ArrowLeft:selectedTurn-1,ArrowRight:selectedTurn+1,Home:0,End:game?.moves.length??0};if(Object.hasOwn(map,event.key)){event.preventDefault();selectTurn(map[event.key]);}});
$('exitVariation').addEventListener('click',leaveVariation);
$('board').addEventListener('click',event=>{
 if(showingVariation||!currentInsights?.candidates.length)return;
 const canvas=$('board'),r=canvas.getBoundingClientRect(),n=game?.board_size??19,step=(canvas.width-86)/(n-1),scale=canvas.width/r.width;
 const x=(event.clientX-r.left)*scale,y=(event.clientY-(r.top??0))*canvas.height/(r.height||r.width),radius=Math.max(step*.6,16*scale);
 let nearest=-1,distance=radius;
 for(const [i,candidate]of currentInsights.candidates.entries())try{const p=G.point(candidate.move,n);if(p===null)continue;const d=Math.hypot(x-(43+p%n*step),y-(43+Math.floor(p/n)*step));if(d<distance){distance=d;nearest=i;}}catch{}
 if(nearest>=0)chooseCandidate(nearest);
});
$('connectionCancel').addEventListener('click',()=>$('connection').close());
$('quickTheme').addEventListener('change',async()=>{
 const next=$('quickTheme').value;
 if(themeBusy||!validTheme(next)){ $('quickTheme').value=currentTheme;return; }
 themeBusy=true;themeFailed=false;staticText();
 try{await saveThemePreference(next,window.indexedDB);currentTheme=next;palette=applyTheme(next,document);lastBoardKey=null;}
 catch(error){themeFailed=true;console.error('Theme preference',error);}
 finally{themeBusy=false;render();}
});
$('quickLanguage').addEventListener('change',()=>{
 const next=$('quickLanguage').value;
 if(!messages[next])return;
 try{
  if(typeof window.GoNative?.setLanguage==='function'){
   if(window.GoNative.setLanguage(next)!==true)throw Error('Could not save language.');
   try{localStorage.setItem('go-record.ui-language.v1',next);}catch{}
  }else localStorage.setItem('go-record.ui-language.v1',next);
  language=next;$('language').value=next;render();
 }catch(error){$('quickLanguage').value=language;console.error(error);}
});
$('language').addEventListener('change',()=>{language=$('language').value;staticText();render();});
$('connectionForm').addEventListener('submit',async event=>{
 event.preventDefault();const previous=config;
 try{
  config={camera:$('cameraAddress').value.trim(),gateway:$('computerAddress').value.trim(),password:$('connectionPassword').value.trim()};config=readConfig();
  localStorage.setItem(CONNECTION_KEY,JSON.stringify(config));localStorage.setItem('go-photo-connections-v1',JSON.stringify({camera:config.camera,gateway:config.gateway}));
  const saved=window.GoNative?.setLanguage?.(language);if(saved===false)throw Error('Could not save language.');
  localStorage.setItem('go-record.ui-language.v1',language);connectionFailed=false;$('connection').close();await begin();
 }catch(error){config=previous;$('connectionError').textContent=tr('badConfig');$('connectionError').hidden=false;}
});
document.addEventListener('visibilitychange',()=>{if(document.hidden){setAwake(false);void finish({ended:false});}});
window.addEventListener('pagehide',()=>{setAwake(false);void finish({ended:false});});
window.goHandleBack=()=>{if($('connection').open){$('connection').close();return true;}if(showingVariation){leaveVariation();return true;}return false;};
window.goMinimalApp={getRecord:()=>game?copy(game):null,getState:()=>({ready,starting,ending,recording:!!run&&!run.stopped,selectedTurn,followLatest,saveCount,notice:noticeKey,language,theme:currentTheme,themeBusy,showingVariation,selectedCandidate,analysis:analysisState()}),getPreview:()=>showingVariation&&game?copy(buildVariationPreview(game,selectedTurn,currentInsights?.candidates[selectedCandidate]?.pv)):null,whenAnalysisIdle:()=>analysis.whenIdle()};

async function initialize(){
 render();
 if(typeof window.GoNative?.longRecordStore!=='function'){ready=true;openingFailed=true;notice('needNative',true);render();return;}
 try{
  const remembered=window.GoNative?.getLastGameId?.();
  const id=typeof remembered==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(remembered)?remembered:localStorage.getItem(LAST_KEY);
  if(id){
   repository=nativeGameRepository(window);await repository.open(id);game=repository.current.core;G.validateGame(game);
   if(game.status==='recording')await persist(current=>({...current,status:'paused',gaps:[...current.gaps,{at:new Date().toISOString(),after_turn:current.moves.length,reason:'app-reopened'}]}));
   selectedTurn=game.moves.length;analysis.setGame(game);analysis.hydrate(game,game.minimal_analysis??[]);
   try{readConfig();enqueueSavedMoves();}catch{}
  }
 }catch(error){console.error(error);openingFailed=true;notice('loadError',true);}
 ready=true;render();
}
void readThemePreference(window.indexedDB).then(id=>{currentTheme=id;palette=applyTheme(id,document);lastBoardKey=null;}).catch(error=>{console.error('Theme preference',error);}).finally(()=>{themeBusy=false;render();});
void initialize();
