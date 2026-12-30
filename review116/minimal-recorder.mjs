// Compare observations with the last accepted position. Keep a pending move separate from the confirmed record.
import {createGame,appendMove,singleMoveCandidates,validateGame} from './game.mjs';
const same=(a,b)=>a.length===b.length&&a.every((v,i)=>v===b[i]);

import {sameGrid} from './local-board.mjs';
const evidence=o=>({at:o.receivedAt,fingerprint:o.fingerprint??null,photoId:o.photoId??null});
function aligned(a,b){
 if(!a&&!b)return true; // Recorder-only fixtures without a camera.
 if(!a?.corners||!b?.corners||a.width!==b.width||a.height!==b.height)return false;
 try{return sameGrid(a.corners,b.corners);}catch{return false;}
}
function alreadyRecorded(record,g,boards){
 const n=g.after_turn;
 if(!Number.isInteger(n)||n<0||n>=record.moves.length||g.gameId!==record.id||
    g.initialPlayer!==record.initial_player||!Array.isArray(g.base)||!Array.isArray(g.target))return false;
 const [color,move]=record.moves[n];
 // Match the exact move prefix as well as the proposed move. A later correction can reach the
 // same board through a different history.
 if(color!==g.color||move!==g.move||g.history!==JSON.stringify(record.moves.slice(0,n)))return false;
 return same(boards[n],g.base)&&same(boards[n+1],g.target);
}
function matchesBase(record,gap){
 return gap.gameId===record.id&&gap.history===JSON.stringify(record.moves)&&same(record.current_states,gap.base);
}
export function saveGap(record,gap){
 // The game ID, interruption time and preceding turn identify the gap across changes in its
 // review status.
 const gaps=record.gaps.slice(),i=gaps.findIndex(g=>g.gameId===gap.gameId&&g.at===gap.at&&g.after_turn===gap.after_turn);
 if(i<0)gaps.push(gap);else gaps[i]=gap;
 return gaps;
}

/** Stable observations become legal moves; a photograph is never a move by itself. */
export class AutomaticRecorder {
 constructor(record,{clock=()=>performance.now(),samples=3,maxGapMs=5000}={}){
  const {boards}=validateGame(record);this.id=record.id;this.clock=clock;this.samples=samples;this.maxGapMs=maxGapMs;
  // Reopen the latest unresolved gap only if replay has not already verified its move and both
  // surrounding positions.
  const open=record.gaps.findLast(g=>g.gameId===record.id&&['suspended','ready'].includes(g.status)&&!alreadyRecorded(record,g,boards));
  // Discard post-interruption samples on restart so a previously ready gap must earn fresh
  // support.
  this.gap=open?{...open,status:'suspended',post:[]}:null;
  this.recovery=null;
  this.initialized=Boolean(record.minimal_initialized||record.moves.length||record.initial_states.some(Boolean));
  this.pending=null;this.initialPending=null;this.mismatchSince=null;this.lastUsable=null;this.lastReceipt=null;this.firstSeenAt=null;
 }
 resetCandidates(){
  this.pending=null;this.initialPending=null;this.mismatchSince=null;
 }
 // Network errors and timestamp discontinuities share one durable record.
 interrupt(record,at,reason='network'){
  if(record.id!==this.id||!Number.isFinite(Date.parse(at)))throw Error('Invalid interruption.');
  const p=this.pending;
  this.resetCandidates();this.lastReceipt=null;this.recovery=null;
  // Preserve a pending move together with its starting board and history so recovery can detect
  // intervening edits.
  if(!this.gap&&p){
   this.gap={at,reason,after_turn:record.moves.length,gameId:this.id,
    move:p.move,color:p.color,initialPlayer:p.initialPlayer,
    base:[...record.current_states],target:[...p.states],history:JSON.stringify(record.moves),
    frames:p.frames,pose:p.pose,status:'suspended'};
  }else if(this.gap){
   this.gap={...this.gap,status:'suspended',post:[],lastBreak:at};
  }
  return {kind:'waiting',reason,discontinuity:true,gap:this.gap};
 }
 recover(record,states,options,firstAfterGap=false){
  const gap=this.gap,stamp=Date.parse(options.receivedAt);
  const last=this.lastReceipt??Date.parse(gap.lastBreak??gap.at);
  // The first frame after a known break may start a new run. Later receipts must advance strictly
  // and stay within the configured interval.
  if(!firstAfterGap&&(stamp<=last||stamp-last>this.maxGapMs)){
   this.interrupt(record,options.receivedAt,'photo-gap');
   if(stamp<=last){this.lastReceipt=last;return this.waitForGap('out-of-order');}
  }
  this.lastReceipt=stamp;
  if(!matchesBase(record,gap)||!aligned(gap.pose,options.pose)||states.includes(-1))
   return this.waitForGap('unverified');
  // Only the original board and the proposed result can resolve this gap. A third position breaks
  // the recovery run.
  const kind=same(states,gap.base)?'returned':same(states,gap.target)?'candidate':null;
  if(!kind)return this.waitForGap('different-board');
  const hash=options.fingerprint;
  // Reject missing fingerprints and photos already used before the interruption to prevent
  // recycled evidence.
  if(!hash||gap.frames.some(f=>f.fingerprint===hash))return this.waitForGap('old-photo');
  // Switching between the original and proposed boards restarts the sample count even when both
  // positions are familiar.
  if(this.recovery?.kind!==kind)this.recovery={kind,frames:[]};
  const frames=this.recovery.frames;
  // If the sample slots fill in under 100 ms, replace only the last sample with a newer distinct
  // photo to extend the time span.
  if(!frames.some(f=>f.fingerprint===hash)&&frames.length<this.samples)
   frames.push(evidence(options));
  else if(frames.length===this.samples&&!frames.some(f=>f.fingerprint===hash)&&Date.parse(frames.at(-1).at)-Date.parse(frames[0].at)<100)frames[frames.length-1]=evidence(options);
  const stable=frames.length>=this.samples&&Date.parse(frames.at(-1).at)-Date.parse(frames[0].at)>=100;
  // A stable return clears the gap. A stable candidate still needs explicit confirmation before it
  // enters the move list.
  const status=!stable?'suspended':kind==='returned'?'returned':'ready';
  this.gap={...this.gap,status,post:frames.slice()};
  const decision={kind:'waiting',reason:'review-gap',gap:this.gap};
  if(status==='returned'){
   this.gap=null;this.recovery=null;this.lastUsable=options.time??this.clock();
   decision.kind='unchanged';decision.reason='gap-cleared';
  }
  return decision;
 }
 waitForGap(reason){
  this.recovery=null;
  this.gap={...this.gap,status:'suspended',post:[]};
  return {kind:'waiting',reason,gap:this.gap};
 }
 confirm(record,at){
  const gap=this.gap;
  if(!gap||gap.status!=='ready'||!matchesBase(record,gap)||record.status==='ended')return null;
  const base={...record,initial_player:gap.initialPlayer,player_to_move:gap.color};
  // Recompute legality against the saved turn order and require the sole legal explanation to
  // match the suspended move.
  const moves=singleMoveCandidates(base,gap.target);
  if(moves.length!==1||moves[0]!==gap.move)return null;
  const next=appendMove(base,gap.move);
  this.gap=null;this.recovery=null;this.initialized=true;
  return {...next,minimal_initialized:true,minimal_player_inferred:true,
   gaps:saveGap(record,{...gap,status:'confirmed',confirmedAt:at})};
 }
 follow(record,states,options){
  if(this.gap){
   if(record.id!==this.id||!Array.isArray(states)||states.length!==record.board_size**2||!states.every(v=>[-1,0,1,2].includes(v))||!Number.isFinite(Date.parse(options.receivedAt)))throw Error('Invalid recovery frame.');
   return this.recover(record,states,options);
  }
  const decision=this.observe(record,states,options);
  if(decision.kind!=='pause')return decision;
  if(decision.reason==='photo-gap'){
   const last=this.lastReceipt;
   const held=this.interrupt(record,options.receivedAt,decision.reason);
   if(held.gap){
    this.lastReceipt=last;
    if(Date.parse(options.receivedAt)>last){
     return {...this.recover(record,states,options,true),discontinuity:true,reason:'photo-gap'};
    }
    return held;
   }
  }
  this.resetCandidates();
  this.lastReceipt=Date.parse(options.receivedAt);
  return {kind:'waiting',reason:decision.reason,discontinuity:true};
 }
 observe(record,states,{receivedAt,fingerprint=null,time=this.clock(),pose=null,photoId=null}={}){
  if(record.id!==this.id)throw Error('Recording belongs to another game.');
  if(!Array.isArray(states)||states.length!==record.board_size**2||!states.every(v=>[-1,0,1,2].includes(v)))throw Error('Invalid recognized board.');
  const receipt=Date.parse(receivedAt);
  if(!Number.isFinite(receipt)||!Number.isFinite(time))throw Error('Photo time is unavailable.');
  if(this.firstSeenAt===null)this.firstSeenAt=time;
  // Normal observation pauses on a backward receipt or a gap strictly longer than the limit. An
  // interval equal to the limit is allowed.
  if(this.lastReceipt!==null&&(receipt<this.lastReceipt||receipt-this.lastReceipt>this.maxGapMs))return {kind:'pause',reason:'photo-gap'};
  this.lastReceipt=receipt;
  // Any unknown point clears both pending runs. Measure the timeout from the last usable frame or,
  // at startup, the first frame seen.
  if(states.includes(-1)){
   this.pending=null;this.initialPending=null;
   if(time-(this.lastUsable??this.firstSeenAt)>this.maxGapMs)return {kind:'pause',reason:'unclear-board'};
   return {kind:'waiting',reason:'unclear-board'};
  }
  let base=record;
  if(!this.initialized){
   const fromEmpty=singleMoveCandidates(record,states);
   if(!same(states,record.current_states)&&(this.requireEmpty||fromEmpty.length!==1)){
    const key=JSON.stringify(states);
    if(this.initialPending?.key!==key)this.initialPending={key,first:time,count:0,lastReceipt:null};
    if(this.requireEmpty){
     const p=this.initialPending;
     if(!pose?.corners||!fingerprint){this.initialPending=null;return {kind:'waiting',reason:'no-grid'};}
     if(p.pose&&!aligned(p.pose,pose)){this.initialPending=null;return {kind:'waiting',reason:'grid-change'};}
     // Count distinct fingerprints for a consistent setup on aligned grids. The alternate path counts
     // changes in receipt time.
     p.pose=pose;p.seen??=new Set();p.seen.add(fingerprint);p.count=p.seen.size;
    }else if(this.initialPending.lastReceipt!==receipt){this.initialPending.count++;this.initialPending.lastReceipt=receipt;}
    if(this.initialPending.count<this.samples||time-this.initialPending.first<100)return {kind:'waiting',reason:'stabilizing'};
    let setup;
    try{setup=createGame({...record,initial_states:[...states],initial_player:'B'});}
    catch{
     if(this.mismatchSince===null)this.mismatchSince=time;
     return time-this.mismatchSince>=this.maxGapMs?{kind:'pause',reason:'unclear-board'}:{kind:'waiting',reason:'unclear-board'};
    }
    // A verified setup supplies the starting stones but leaves earlier play unknown. Black is
    // provisional until the first move identifies the player.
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
   // Try each possible starting color against the full observation. Change the provisional turn
   // only when exactly one color and move fit.
   const possible=['B','W'].flatMap(player=>{
    const candidate={...base,initial_player:player,player_to_move:player};
    return singleMoveCandidates(candidate,states).map(move=>({player,move}));
   });
   if(possible.length===1)base={...base,initial_player:possible[0].player,player_to_move:possible[0].player};
  }
  const candidates=singleMoveCandidates(base,states);
  if(candidates.length!==1){
   // Keep the first mismatch time across changing positions so repeated ambiguous frames cannot
   // postpone the missing-move pause indefinitely.
   this.pending=null;if(this.mismatchSince===null)this.mismatchSince=time;
   return time-this.mismatchSince>=this.maxGapMs?{kind:'pause',reason:'missing-move'}:{kind:'waiting',reason:'changing-board'};
  }
  this.mismatchSince=null;this.lastUsable=time;
  // Bind a pending run to the game, move history, next player and observed board. A change in grid
  // alignment also restarts the run.
  const key=JSON.stringify([base.id,base.moves,base.player_to_move,states]);
  if(this.pending?.key!==key||!aligned(this.pending.pose,pose))this.pending={key,first:time,fingerprints:new Set(),count:0,
    move:candidates[0],color:base.player_to_move,initialPlayer:base.initial_player,states:[...states],frames:[],pose};
  if(fingerprint!==null&&this.pending.fingerprints.has(fingerprint))return {kind:'waiting',reason:'same-photo'};
  if(fingerprint!==null)this.pending.fingerprints.add(fingerprint);
  if(this.pending.frames.length<this.samples)this.pending.frames.push(evidence({receivedAt,fingerprint,photoId}));
  this.pending.count++;
  // Require both the configured sample count and 100 ms of elapsed observation time before
  // committing the move.
  if(this.pending.count<this.samples||time-this.pending.first<100)return {kind:'waiting',reason:'stabilizing'};
  this.pending=null;
  return {kind:'move',move:candidates[0],record:{...appendMove(base,candidates[0]),minimal_initialized:true,minimal_player_inferred:true}};
 }
}

// Separate timeline for positions after a lost sequence. Never feed it to SGF or analysis.
export class PositionTrail {
 reset(){this.sample=null;}
 read(game,states,frame,decision){
  const trail=game.positionTrail??[],last=trail.at(-1);
  const t=Date.parse(frame.receivedAt);
  // Store consistent post-outage positions separately. Never require a player
  // to validate a pre-outage guess or append it to the confirmed game.
  const recovering=decision.reason==='review-gap'&&decision.gap?.post?.length>0;
  if(['move','unchanged','setup'].includes(decision.kind)||!frame.fingerprint||!Number.isFinite(t)||(decision.discontinuity&&!recovering&&decision.reason!=='missing-move')||states.includes(-1)||
     ['out-of-order','unverified','old-photo'].includes(decision.reason)||
     (!last&&!recovering&&!['changing-board','missing-move','different-board'].includes(decision.reason))||
     same(states,last?.states??game.current_states)){
   this.reset();return;
  }
  let p=this.sample;
  // Restart the trail sample when the position or grid changes, time fails to advance, or more
  // than five seconds pass between frames.
  if(!p||!same(states,p.states)||!aligned(frame.pose,p.pose)||t<=p.last||t-p.last>5000){
   this.sample=p={states:[...states],pose:frame.pose,first:t,seen:new Set()};
  }
  p.last=t;p.seen.add(frame.fingerprint);
  if(p.seen.size<3||t-p.first<100)return;
  this.reset();
  let segment,move=null;
  try{
   // Extend a segment only at the same confirmed turn on an aligned grid. An empty segment history
   // permits either starting color.
   if(last&&last.after===game.moves.length&&aligned(last.pose,frame.pose)){
    const base=last.segment;
    const options=base.moves.length?[base]:['B','W'].map(color=>({...base,initial_player:color,player_to_move:color}));
    const choices=options.flatMap(g=>singleMoveCandidates(g,states).map(m=>[g,m]));
    if(choices.length===1){
     segment=appendMove(...choices[0]);move=segment.moves.at(-1);
    }
   }
   // If no unique continuation was found, validate the observed board as a separate setup. Discard
   // it if the setup is illegal.
   segment??=createGame({...game,initial_states:states,initial_player:'B'});
  }catch{return;}
  const {id,board_size,initial_states,initial_player,rules,komi,moves,current_states,player_to_move}=segment;
  // Only the latest segment needs the full rule history.
  const prior=last?trail.slice(0,-1).concat({...last,segment:null}):[];
  return [...prior,{pose:frame.pose??null,states:[...states],at:frame.receivedAt,photoId:frame.photoId??null,after:game.moves.length,move,
   segment:{...createGame({id,board_size,initial_states,initial_player,rules,komi}),moves,current_states,player_to_move}}];
 }
}
