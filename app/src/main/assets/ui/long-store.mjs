import * as Game from './game.mjs';
import {checkCorners} from './core.mjs';
import {validateSavedPhoto} from './photo-observation.mjs';

export const LIMITS=Object.freeze({coreBytes:4*1024*1024,observationBytes:64*1024,commandBytes:12*1024*1024,upserts:100,page:100,moves:4096,revision:2147483647});
const utf8=new TextEncoder();
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const need=(ok,message)=>{if(!ok)throw Error(message);};
const integer=(n,min=0,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
const uuid=s=>typeof s==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
const sameId=(a,b)=>uuid(a)&&uuid(b)&&a.toLowerCase()===b.toLowerCase();
export const jsonBytes=o=>utf8.encode(JSON.stringify(o)).byteLength;

function detached(value){
 const seen=new Set();
 function visit(v,depth){
  need(depth<=48,'JSON nesting exceeds the storage limit.');
  if(v===null||typeof v==='string'||typeof v==='boolean')return;
  if(typeof v==='number'){need(Number.isFinite(v),'Non-finite JSON number.');return;}
  need(typeof v==='object'&&(Array.isArray(v)||[Object.prototype,null].includes(Object.getPrototypeOf(v))),'Storage values must be plain JSON.');
  need(!seen.has(v),'Cyclic storage value.');seen.add(v);
  if(Array.isArray(v)){for(let i=0;i<v.length;i++){need(own(v,i),'Sparse JSON array.');visit(v[i],depth+1);}}
  else for(const key of Object.keys(v))visit(v[key],depth+1);
  seen.delete(v);
 }
 visit(value,0);return JSON.parse(JSON.stringify(value));
}
function normalized(v){
 if(Array.isArray(v))return v.map(normalized);
 if(v&&typeof v==='object')return Object.fromEntries(Object.keys(v).sort().map(k=>[k,normalized(v[k])]));
 return v;
}
export const equalJSON=(a,b)=>JSON.stringify(normalized(a))===JSON.stringify(normalized(b));
function timestamp(value){
 if(typeof value!=='string')return false;
 const m=/^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d):(\d\d)(?:\.\d{1,9})?(?:Z|[+-]\d\d:\d\d)$/.exec(value);
 if(!m||!Number.isFinite(Date.parse(value)))return false;
 const [y,mo,d,h,mi,s]=m.slice(1).map(Number);
 const leap=y%4===0&&(y%100!==0||y%400===0),days=[31,leap?29:28,31,30,31,30,31,31,30,31,30,31];
 return mo>=1&&mo<=12&&d>=1&&d<=days[mo-1]&&h<24&&mi<60&&s<60;
}
function content(core){const c={...core};delete c.revision;delete c.updated_at;return c;}
export function checkedCore(input){
 need(Array.isArray(input?.observations)&&input.observations.length===0,'Core observations must be empty; send explicit observation upserts.');
 need(Array.isArray(input?.moves)&&input.moves.length<=LIMITS.moves,'History exceeds 4096 moves.');
 const core=detached(input);
 need(uuid(core?.id),'A game UUID is required.');
 need(integer(core.revision,0,LIMITS.revision),'Invalid record revision.');
 need(Array.isArray(core.observations)&&core.observations.length===0,'Core observations must be empty; send explicit observation upserts.');
 need(timestamp(core.created_at)&&timestamp(core.updated_at),'Invalid game timestamp.');
 need(jsonBytes(core)<=LIMITS.coreBytes,'Game core exceeds 4 MiB.');
 need(Array.isArray(core.moves)&&core.moves.length<=LIMITS.moves,'History exceeds 4096 moves.');
 Game.validateGame(core);
 return core;
}
export function checkedObservation(input,core){
 const o=detached(input);
 need(jsonBytes(o)<=LIMITS.observationBytes,'Observation exceeds 64 KiB.');
 need(o&&uuid(o.id)&&sameId(o.id,o.photo?.id),'Observation and photo identity differ.');
 need(!own(o.photo,'data_url'),'Original image bytes cannot be embedded in an observation.');
 validateSavedPhoto(o.photo,core.id);
 need(o.photo.width<=16384&&o.photo.height<=16384&&o.photo.width*o.photo.height<=100000000,'Original image dimensions exceed the storage limit.');
 need(timestamp(o.at)&&timestamp(o.photo.received_at),'Invalid observation time.');
 const c=o.calibration;
 need(c&&integer(c.raster_width,2,16384)&&integer(c.raster_height,2,16384),'Invalid observation calibration.');
 checkCorners(c.corners,c.raster_width,c.raster_height);
 if(own(o,'board_size'))need(o.board_size===core.board_size,'Observation board size differs from the game.');
 if(own(o,'states'))need(Array.isArray(o.states)&&o.states.length===core.board_size**2&&o.states.every(v=>Number.isInteger(v)&&[-1,0,1,2].includes(v)),'Invalid observation states.');
 if(own(o,'confirmed_turn')){
  need(integer(o.confirmed_turn,0,LIMITS.moves)&&Array.isArray(o.confirmed_moves)&&o.confirmed_moves.length===o.confirmed_turn,'Invalid confirmed history association.');
  Game.replay(core.initial_states,o.confirmed_moves,core.board_size,core.initial_player,core.rules);
 }else need(!own(o,'confirmed_moves'),'Confirmed moves require a turn.');
 return o;
}
export function commitCommand(record,observations=[]){
 need(Array.isArray(observations)&&observations.length<=LIMITS.upserts,'Commit accepts at most 100 observation upserts.');
 const snapshot=detached(record),inputs=detached(observations);
 for(const o of inputs)need(jsonBytes(o)<=LIMITS.observationBytes,'Observation exceeds 64 KiB.');
 need(jsonBytes({op:'commit',record:snapshot,expectedRevision:snapshot?.revision,observations:inputs})<=LIMITS.commandBytes,'Storage command exceeds 12 MiB.');
 const core=checkedCore(snapshot);
 need(core.revision<LIMITS.revision,'Record revision cannot be incremented.');
 const checked=inputs.map(o=>checkedObservation(o,core)),ids=checked.map(o=>o.id.toLowerCase());
 need(new Set(ids).size===ids.length,'Duplicate observation identity in one commit.');
 const command={op:'commit',record:core,expectedRevision:core.revision,observations:checked};
 need(jsonBytes(command)<=LIMITS.commandBytes,'Storage command exceeds 12 MiB.');return command;
}
export function checkedCoreReply(input,{recordId,command=null,previousCount=null}={}){
 const r=detached(input);need(jsonBytes(r)<=LIMITS.commandBytes,'Storage reply exceeds 12 MiB.');
 const core=checkedCore(r.record);
 need(sameId(core.id,recordId),'Storage replied for another game.');
 need(integer(r.observation_count)&&integer(r.last_sequence)&&r.last_sequence===r.observation_count,'Invalid observation totals.');
 if(command){
  need(core.revision===command.expectedRevision+1&&equalJSON(content(core),content(command.record)),'Commit reply does not match the submitted core.');
  if(previousCount!==null)need(r.observation_count>=previousCount&&r.observation_count<=previousCount+command.observations.length,'Commit reply has inconsistent observation totals.');
  if(command.expectedRevision===0)need(r.observation_count===command.observations.length,'New game reply omitted initial observations.');
 }
 return {...r,record:core};
}
export function pageCommand(core,{afterSequence=0,limit=50,confirmedTurn=null}={}){
 checkedCore(core);
 need(integer(afterSequence)&&integer(limit,1,LIMITS.page),'Invalid observation page cursor or size.');
 need(confirmedTurn===null||integer(confirmedTurn),'Invalid observation turn filter.');
 return {op:'page',recordId:core.id,expectedRevision:core.revision,afterSequence,limit,confirmedTurn};
}
export function checkedPageReply(input,request,core,total){
 const r=detached(input);need(jsonBytes(r)<=LIMITS.commandBytes,'Storage page exceeds 12 MiB.');
 need(sameId(r.record_id,request.recordId)&&r.record_revision===request.expectedRevision,'Observation page belongs to another revision.');
 need(integer(r.observation_count)&&r.observation_count===total,'Observation count changed during paging.');
 need(Array.isArray(r.items)&&r.items.length<=request.limit&&typeof r.has_more==='boolean','Invalid observation page.');
 let previous=request.afterSequence;const ids=new Set();
 for(const row of r.items){
  need(integer(row.sequence,1,total)&&row.sequence>previous,'Observation sequence is not increasing.');
  row.observation=checkedObservation(row.observation,core);const id=row.observation.id.toLowerCase();
  need(!ids.has(id),'Repeated observation in a page.');ids.add(id);previous=row.sequence;
  if(request.confirmedTurn!==null)need(row.observation.confirmed_turn===request.confirmedTurn,'Observation does not match the turn filter.');
 }
 need(r.next_after_sequence===previous,'Observation page cursor does not match its rows.');
 if(request.confirmedTurn===null){
  const expected=Math.min(request.limit,Math.max(0,total-request.afterSequence));
  need(r.items.length===expected,'Observation page omitted stored rows.');
  need(r.items.every((row,i)=>row.sequence===request.afterSequence+i+1),'Observation page skipped a stored sequence.');
  need(r.has_more===(previous<total),'Observation page end does not match the stored total.');
 }else{
  need(!r.has_more||r.items.length===request.limit,'Incomplete page claims to have more rows.');
  need(!r.has_more||previous<total,'Filtered page claims rows beyond the stored total.');
 }
 return r;
}
export function linkedObservation(observation,core){
 const t=observation.confirmed_turn;
 return integer(t,0,core.moves.length)&&equalJSON(observation.confirmed_moves,core.moves.slice(0,t));
}

/** Serialized client. A lost commit reply requires reload; it is never blindly retried. */
export class LongGameClient {
 constructor(send){need(typeof send==='function','A storage transport is required.');this.send=send;this.state=null;this.uncertain=false;this.tail=Promise.resolve();}
 get current(){return this.state?detached(this.state):null;}
 enqueue(work){const p=this.tail.then(work);this.tail=p.catch(()=>{});return p;}
 open(recordId){return this.enqueue(async()=>{
  need(uuid(recordId),'Invalid game UUID.');
  const r=checkedCoreReply(await this.send({op:'load',recordId}),{recordId});
  this.state=r;this.uncertain=false;return detached(r);
 });}
 create(record,observations=[]){const command=commitCommand(record,observations);return this.enqueue(async()=>{
  need(!this.uncertain,'Reload after a failed create before another write.');
  need(command.expectedRevision===0,'A new game starts at revision zero.');
  return this.submit(command,0);
 });}
 update(change,observations=[]){
  const upserts=detached(observations);
  return this.enqueue(async()=>{
   need(this.state&&!this.uncertain,'Reload the game before another write.');
   need(typeof change==='function','A synchronous core change is required.');
   const previous=this.state,record=change(detached(previous.record));
   need(record&&typeof record.then!=='function','Core changes must be synchronous.');
   need(sameId(record.id,previous.record.id)&&record.revision===previous.record.revision,'Core change replaced the game or its revision.');
   return this.submit(commitCommand(record,upserts),previous.observation_count);
  });
 }
 async submit(command,previousCount){
  let reply;
  try{reply=await this.send(command);reply=checkedCoreReply(reply,{recordId:command.record.id,command,previousCount});}
  catch(error){this.uncertain=true;throw error;}
  this.state=reply;this.uncertain=false;return detached(reply);
 }
 page(options={}){const requested=detached(options);return this.enqueue(async()=>{
  need(this.state&&!this.uncertain,'Reload the game before reading observation pages.');
  const snapshot=detached(this.state),request=pageCommand(snapshot.record,requested);
  return checkedPageReply(await this.send(request),request,snapshot.record,snapshot.observation_count);
 });}
}
