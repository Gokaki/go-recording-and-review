import {validateGame, replay, point} from './game.mjs';
import {HISTORY_ENGINE, historyAnalysisBody, validateHistoryReply} from './history-analysis.mjs';

const copy=value=>JSON.parse(JSON.stringify(value));
const need=(condition,message)=>{if(!condition)throw Error(message);};
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const finite=value=>typeof value==='number'&&Number.isFinite(value);
const winrate=value=>finite(value)&&value>=0&&value<=1;
const visits=value=>Number.isSafeInteger(value)&&value>=0;

// Copy analysis inputs only. Photos, notes and observations never enter this queue.
function analysisRecord(record){
 need(record&&uuid.test(record.id),'Analysis needs a saved game UUID.');
 need(Number.isSafeInteger(record.revision)&&record.revision>=0,'Invalid analysis record revision.');
 need([9,13,19].includes(record.board_size),'Unsupported analysis board size.');
 need(Array.isArray(record.moves)&&record.moves.length<=4096,'Analysis history exceeds 4096 moves.');
 need(record.moves.every(m=>Array.isArray(m)&&m.length===2&&['B','W'].includes(m[0])&&typeof m[1]==='string'&&m[1].length<=4),'Invalid analysis move history.');
 const n=record.board_size;
 for(const field of ['initial_states','current_states'])need(Array.isArray(record[field])&&record[field].length===n*n&&record[field].every(v=>[0,1,2].includes(v)),'Analysis requires complete board states.');
 const result={};
 for(const field of ['schema_version','kind','id','revision','coordinate_system','board_size','initial_player','rules','komi','player_to_move','reviewed','status'])result[field]=record[field];
 result.initial_states=[...record.initial_states];result.current_states=[...record.current_states];result.moves=record.moves.map(m=>[...m]);
 Object.assign(result,{observations:[],bookmarks:[],corrections:[],gaps:[]});
 validateGame(result);return result;
}

function prefix(record,turn){
 need(Number.isInteger(turn)&&turn>=0&&turn<=record.moves.length,'Select an existing recorded turn.');
 return JSON.stringify([record.id,record.board_size,record.initial_states,record.initial_player,record.rules,record.komi,record.moves.slice(0,turn)]);
}

export function minimalAnalysisPrefix(record,turn){return prefix(analysisRecord(record),turn);}

export function formatMinimalAnalysis(ticket,body){
 need(body?.record_id===ticket.record.id&&body.record_revision===ticket.record_revision&&body.selected_turn===ticket.selected_turn&&body.query_id===ticket.query_id,'Analysis response belongs to a different game, revision, turn or query.');
 if(ticket.analysis_origin==='automatic-recording')need(body.analysis_origin==='automatic-recording'&&body.input_mode==='automatic-game-history','Analysis response has a different authorization mode.');
 if(ticket.analysis_origin==='reviewed-game-history')need(body.input_mode==='reviewed-game-history'&&!body.analysis_origin,'Analysis response has a different authorization mode.');
 validateHistoryReply(ticket,body);
 const analysis=body.analyses[0],root=analysis.rootInfo;
 need(root.visits>0,'Analysis returned no completed search visits.');
 const ordered=analysis.moveInfos.map((move,index)=>({...move,index}));
 const allOrdered=ordered.every(m=>Number.isSafeInteger(m.order)&&m.order>=0);
 ordered.sort((a,b)=>(allOrdered?a.order-b.order:b.visits-a.visits)||a.index-b.index);
 const candidates=ordered.slice(0,10).map(m=>{
  need(!m.pv.length||m.pv[0]===m.move,'Analysis variation starts with a different move.');
  return {move:m.move,blackWinrate:m.winrate,whiteWinrate:1-m.winrate,blackScoreLead:m.scoreLead,visits:m.visits,pv:[...m.pv]};
 });
 return {gameId:ticket.record.id,turn:ticket.selected_turn,recordRevision:ticket.record_revision,
  valuePerspective:'BLACK',nextPlayer:root.currentPlayer,
  blackScoreLead:root.scoreLead,whiteScoreLead:-root.scoreLead,
  leadingPlayer:root.scoreLead===0?null:root.scoreLead>0?'B':'W',leadPoints:Math.abs(root.scoreLead),
  blackWinrate:root.winrate,whiteWinrate:1-root.winrate,visits:root.visits,
  recommendedMove:candidates[0]?.move??null,pv:[...(candidates[0]?.pv??[])],candidates,
  model:body.engine_model,modelSha256:body.engine_model_sha256,
  queryId:ticket.query_id,requestId:body.request_id,inputMode:body.input_mode??null,analysisOrigin:body.analysis_origin??null,moveLoss:null};
}

function validCachedSummary(summary,record,turn){
 need(JSON.stringify(summary).length<=128*1024,'Cached analysis exceeds its limit.');
 need(summary&&summary.gameId===record.id&&summary.turn===turn,'Cached analysis has a different game or turn.');
 need(summary.model===HISTORY_ENGINE.model&&summary.modelSha256===HISTORY_ENGINE.sha256&&summary.valuePerspective==='BLACK','Cached analysis has a different model or perspective.');
 need((summary.inputMode==='automatic-game-history'&&summary.analysisOrigin==='automatic-recording')||(summary.inputMode==='reviewed-game-history'&&summary.analysisOrigin===null),'Invalid cached analysis mode.');
 need(Number.isSafeInteger(summary.recordRevision)&&summary.recordRevision>=0,'Invalid cached revision.');
 const next=replay(record.initial_states,record.moves.slice(0,turn),record.board_size,record.initial_player,record.rules).player_to_move;
 need(summary.nextPlayer===next,'Cached analysis has a different next player.');
 need(finite(summary.blackScoreLead)&&summary.whiteScoreLead===-summary.blackScoreLead&&summary.leadPoints===Math.abs(summary.blackScoreLead),'Invalid cached score.');
 need(summary.leadingPlayer===(summary.blackScoreLead===0?null:summary.blackScoreLead>0?'B':'W'),'Invalid cached leading player.');
 need(winrate(summary.blackWinrate)&&winrate(summary.whiteWinrate)&&Math.abs(summary.whiteWinrate-(1-summary.blackWinrate))<1e-12,'Invalid cached win rate.');
 need(visits(summary.visits)&&summary.visits>0&&summary.moveLoss===null,'Invalid cached search result.');
 need(typeof summary.queryId==='string'&&/^[!-~]{1,128}$/.test(summary.queryId)&&typeof summary.requestId==='string'&&summary.requestId.length>0&&summary.requestId.length<=200,'Invalid cached request identity.');
 need(Array.isArray(summary.candidates)&&summary.candidates.length<=10,'Invalid cached candidates.');
 const seen=new Set();
 for(const c of summary.candidates){
  point(c.move,record.board_size);need(!seen.has(c.move),'Duplicate cached candidate.');seen.add(c.move);
  need(winrate(c.blackWinrate)&&winrate(c.whiteWinrate)&&Math.abs(c.whiteWinrate-(1-c.blackWinrate))<1e-12&&finite(c.blackScoreLead)&&visits(c.visits),'Invalid cached candidate.');
  need(Array.isArray(c.pv)&&c.pv.length<=4096,'Invalid cached variation.');
  for(const move of c.pv)point(move,record.board_size);
  need(!c.pv.length||c.pv[0]===c.move,'Invalid cached variation start.');
 }
 need(summary.recommendedMove===(summary.candidates[0]?.move??null)&&JSON.stringify(summary.pv)===JSON.stringify(summary.candidates[0]?.pv??[]),'Cached recommendation disagrees with its candidates.');
 return copy(summary);
}

/** Serialized analysis is independent of acquisition and never changes a game. */
export class MinimalAnalysisQueue {
 constructor({request,onUpdate=()=>{},cancel=null,allocateId=()=>globalThis.crypto.randomUUID(),timeoutMs=45000,maxPending=512,maxCache=1024,cached=[]}={}){
  need(typeof request==='function'&&typeof onUpdate==='function'&&typeof allocateId==='function','Supply analysis request, update and query ID functions.');
  need(cancel===null||typeof cancel==='function','Invalid analysis cancellation function.');
  need(Number.isFinite(timeoutMs)&&timeoutMs>0&&timeoutMs<=120000,'Invalid analysis timeout.');
  need(Number.isSafeInteger(maxPending)&&maxPending>0&&maxPending<=4097&&Number.isSafeInteger(maxCache)&&maxCache>0&&maxCache<=4097,'Invalid analysis queue limit.');
  this.request=request;this.onUpdate=onUpdate;this.cancel=cancel;this.allocateId=allocateId;
  this.timeoutMs=timeoutMs;this.maxPending=maxPending;this.maxCache=maxCache;
  this.entries=new Map();this.pending=[];this.current=null;this.hasSelection=false;this.generation=0;
  this.pumping=false;this.active=null;this.waiters=[];this.disposed=false;this.seed=Array.isArray(cached)?cached:[];
 }
 _valid(entry){return !this.disposed&&this.current?.id===entry.gameId&&entry.generation===this.generation&&entry.turn<=this.current.moves.length&&prefix(this.current,entry.turn)===entry.prefix;}
 _view(entry){return copy({gameId:entry.gameId,turn:entry.turn,prefix:entry.prefix,status:entry.status,summary:entry.summary??null,error:entry.error??null});}
 _emit(entry){if(this._valid(entry))try{Promise.resolve(this.onUpdate(this._view(entry))).catch(()=>{});}catch{/* A view callback cannot interrupt the queue. */}}
 _cancel(entry){
  entry.controller?.abort();
  if(entry.queryId&&this.cancel&&!entry.cancelSent){entry.cancelSent=true;try{Promise.resolve(this.cancel(entry.queryId)).catch(()=>{});}catch{}}
 }
 _trim(){for(const [key,e] of this.entries){if(this.entries.size<=this.maxCache)break;if(!['queued','running'].includes(e.status))this.entries.delete(key);}}
 setGame(record){
  need(!this.disposed,'Analysis queue is closed.');
  const next=record===null?null:analysisRecord(record);
  if(this.current?.id!==next?.id)this.generation++;
  this.current=next;this.hasSelection=true;
  for(const entry of this.entries.values())if(['queued','running'].includes(entry.status)&&!this._valid(entry)){entry.status='cancelled';entry.error=null;this._cancel(entry);if(entry!==this.active)entry.record=null;}
  this.pending=this.pending.filter(e=>e.status==='queued'&&this._valid(e));
  if(next&&this.seed.length){const seed=this.seed;this.seed=[];this.hydrate(next,seed);}
  return this;
 }
 enqueue(record,turn){
  need(!this.disposed,'Analysis queue is closed.');
  const current=analysisRecord(record),key=prefix(current,turn);
  if(!this.hasSelection)this.setGame(current);
  if(this.current?.id!==current.id)return {gameId:current.id,turn,prefix:key,status:'ignored',summary:null,error:null};
  this.setGame(current);
  const found=this.entries.get(key);
  if(found&&found.status!=='cancelled'){found.generation=this.generation;return this._view(found);}
  const entry={gameId:current.id,turn,prefix:key,generation:this.generation,status:'queued',summary:null,error:null};
  if(this.pending.length+(this.active?1:0)>=this.maxPending){entry.status='error';entry.error='Analysis queue is full; game recording can continue.';this.entries.set(key,entry);this._emit(entry);this._trim();return this._view(entry);}
  const selected=replay(current.initial_states,current.moves.slice(0,turn),current.board_size,current.initial_player,current.rules);
  entry.record={...current,moves:current.moves.slice(0,turn),current_states:selected.states,player_to_move:selected.player_to_move};
  this.entries.set(key,entry);this.pending.push(entry);this._emit(entry);this._trim();
  queueMicrotask(()=>this._drain());return this._view(entry);
 }
 get(record,turn){const current=analysisRecord(record),entry=this.entries.get(prefix(current,turn));return entry?this._view(entry):null;}
 retry(record,turn){const key=minimalAnalysisPrefix(record,turn),entry=this.entries.get(key);if(entry?.status==='error'||entry?.status==='cancelled')this.entries.delete(key);return this.enqueue(record,turn);}
 snapshot(record){const r=analysisRecord(record);return [...this.entries.values()].filter(e=>e.status==='complete'&&e.gameId===r.id&&e.turn<=r.moves.length&&prefix(r,e.turn)===e.prefix).map(e=>copy({turn:e.turn,prefix:e.prefix,summary:e.summary}));}
 hydrate(record,entries){
  need(!this.disposed,'Analysis queue is closed.');const r=analysisRecord(record);need(Array.isArray(entries)&&entries.length<=this.maxCache,'Cached analysis exceeds its limit.');
  let accepted=0,rejected=0;
  for(const saved of entries){try{
   need(saved&&typeof saved.prefix==='string'&&saved.prefix.length<=512*1024,'Invalid cached prefix.');
   const key=prefix(r,saved.turn);need(saved.prefix===key,'Cached analysis has a different history.');
   const summary=validCachedSummary(saved.summary,r,saved.turn),existing=this.entries.get(key);
   if(!existing||!['running','queued','complete'].includes(existing.status)){const e={gameId:r.id,turn:saved.turn,prefix:key,generation:this.generation,status:'complete',summary,error:null};this.entries.set(key,e);this._emit(e);}
   accepted++;
  }catch{rejected++;}}
  this._trim();return {accepted,rejected};
 }
 whenIdle(){return !this.pumping&&!this.pending.length?Promise.resolve():new Promise(resolve=>this.waiters.push(resolve));}
 dispose(){if(this.disposed)return;this.current=null;this.hasSelection=true;this.generation++;this.disposed=true;for(const e of this.entries.values())if(['queued','running'].includes(e.status)){e.status='cancelled';this._cancel(e);if(e!==this.active)e.record=null;}this.pending=[];if(!this.pumping)this._settled();}
 _settled(){if(!this.pumping&&!this.pending.length)for(const resolve of this.waiters.splice(0))resolve();}
 async _run(entry){
  let timer;
  entry.controller=new AbortController();entry.status='running';this.active=entry;this._emit(entry);
  try{
   const operation=(async()=>{
    const queryId=await this.allocateId();need(typeof queryId==='string'&&/^[!-~]{1,128}$/.test(queryId),'Invalid analysis query ID.');
    if(!this._valid(entry)||entry.status!=='running')return null;
    entry.queryId=queryId;
    const origin=entry.record.reviewed?'reviewed-game-history':'automatic-recording';
    const ticket={record:entry.record,record_revision:entry.record.revision,selected_turn:entry.turn,query_id:queryId,analysis_origin:origin};
    const requestBody=historyAnalysisBody(ticket);if(origin==='automatic-recording')requestBody.analysis_origin=origin;
    const body=await this.request(requestBody,{signal:entry.controller.signal});
    return {ticket,body};
   })();
   const result=await Promise.race([operation,new Promise((_,reject)=>{timer=setTimeout(()=>{this._cancel(entry);reject(Error('Analysis timed out; game recording can continue.'));},this.timeoutMs);})]);
   if(!result||!this._valid(entry)||entry.status==='cancelled')return;
   entry.summary=formatMinimalAnalysis(result.ticket,result.body);entry.status='complete';entry.error=null;this._emit(entry);
  }catch(error){if(this._valid(entry)&&entry.status!=='cancelled'){entry.status='error';entry.error=String(error?.message??error);this._emit(entry);}}
  finally{clearTimeout(timer);entry.record=null;entry.controller=null;this.active=null;this._trim();}
 }
 async _drain(){
  if(this.pumping)return;this.pumping=true;
  try{while(this.pending.length&&!this.disposed){const entry=this.pending.shift();if(entry.status==='queued'&&this._valid(entry))await this._run(entry);}}
  finally{this.pumping=false;this._settled();}
 }
}
