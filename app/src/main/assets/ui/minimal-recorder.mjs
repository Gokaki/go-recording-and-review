import {createGame,appendMove,singleMoveCandidates,validateGame} from './game.mjs';
const same=(a,b)=>a.length===b.length&&a.every((v,i)=>v===b[i]);

/** Stable observations become legal moves; a photograph is never a move by itself. */
export class AutomaticRecorder {
 constructor(record,{clock=()=>performance.now(),samples=3,maxGapMs=5000}={}){
  validateGame(record);this.id=record.id;this.clock=clock;this.samples=samples;this.maxGapMs=maxGapMs;
  this.initialized=Boolean(record.minimal_initialized||record.moves.length||record.initial_states.some(Boolean));
  this.pending=null;this.initialPending=null;this.mismatchSince=null;this.lastUsable=null;this.lastReceipt=null;this.firstSeenAt=null;
 }
 observe(record,states,{receivedAt,fingerprint=null,time=this.clock()}={}){
  if(record.id!==this.id)throw Error('Recording belongs to another game.');
  if(!Array.isArray(states)||states.length!==record.board_size**2||!states.every(v=>[-1,0,1,2].includes(v)))throw Error('Invalid recognized board.');
  const receipt=Date.parse(receivedAt);
  if(!Number.isFinite(receipt)||!Number.isFinite(time))throw Error('Photo time is unavailable.');
  if(this.firstSeenAt===null)this.firstSeenAt=time;
  if(this.lastReceipt!==null&&(receipt<this.lastReceipt||receipt-this.lastReceipt>this.maxGapMs))return {kind:'pause',reason:'photo-gap'};
  this.lastReceipt=receipt;
  if(states.includes(-1)){
   this.pending=null;this.initialPending=null;
   if(time-(this.lastUsable??this.firstSeenAt)>this.maxGapMs)return {kind:'pause',reason:'unclear-board'};
   return {kind:'waiting',reason:'unclear-board'};
  }
  let base=record;
  if(!this.initialized){
   const fromEmpty=singleMoveCandidates(record,states);
   if(!same(states,record.current_states)&&fromEmpty.length!==1){
    const key=JSON.stringify(states);
    if(this.initialPending?.key!==key)this.initialPending={key,first:time,count:0,lastReceipt:null};
    if(this.initialPending.lastReceipt!==receipt){this.initialPending.count++;this.initialPending.lastReceipt=receipt;}
    if(this.initialPending.count<this.samples||time-this.initialPending.first<100)return {kind:'waiting',reason:'stabilizing'};
    let setup;
    try{setup=createGame({...record,initial_states:[...states],initial_player:'B'});}
    catch{
     if(this.mismatchSince===null)this.mismatchSince=time;
     return time-this.mismatchSince>=this.maxGapMs?{kind:'pause',reason:'unclear-board'}:{kind:'waiting',reason:'unclear-board'};
    }
    base={...record,initial_states:setup.initial_states,current_states:setup.current_states,initial_player:'B',player_to_move:'B',prior_history_unknown:true,minimal_player_inferred:false,minimal_initialized:true};
    this.initialized=true;this.initialPending=null;this.lastUsable=time;
    return {kind:'setup',record:base};
   }
   this.initialized=true;base={...record,minimal_initialized:true};
  }
  if(same(states,base.current_states)){
   this.pending=null;this.mismatchSince=null;this.lastUsable=time;
   return {kind:'unchanged',record:base};
  }
  if(base.prior_history_unknown&&base.moves.length===0&&base.minimal_player_inferred===false){
   const possible=['B','W'].flatMap(player=>{
    const candidate={...base,initial_player:player,player_to_move:player};
    return singleMoveCandidates(candidate,states).map(move=>({player,move}));
   });
   if(possible.length===1)base={...base,initial_player:possible[0].player,player_to_move:possible[0].player};
  }
  const candidates=singleMoveCandidates(base,states);
  if(candidates.length!==1){
   this.pending=null;if(this.mismatchSince===null)this.mismatchSince=time;
   return time-this.mismatchSince>=this.maxGapMs?{kind:'pause',reason:'missing-move'}:{kind:'waiting',reason:'changing-board'};
  }
  this.mismatchSince=null;this.lastUsable=time;
  const key=JSON.stringify([base.id,base.moves,base.player_to_move,states]);
  if(this.pending?.key!==key)this.pending={key,first:time,fingerprints:new Set(),count:0};
  if(fingerprint!==null&&this.pending.fingerprints.has(fingerprint))return {kind:'waiting',reason:'same-photo'};
  if(fingerprint!==null)this.pending.fingerprints.add(fingerprint);
  this.pending.count++;
  if(this.pending.count<this.samples||time-this.pending.first<100)return {kind:'waiting',reason:'stabilizing'};
  this.pending=null;
  return {kind:'move',move:candidates[0],record:{...appendMove(base,candidates[0]),minimal_initialized:true,minimal_player_inferred:true}};
 }
}
