// Reopen stored observations to look for evidence missing from a finished record.
import {idleReplay} from './idle-replay.mjs';
import {BufferedRecorder} from './buffered-recorder.mjs';
import {singleMoveCandidates,appendMove} from './game.mjs';
import {recognizeSaved,sameGrid} from './local-board.mjs';
import {validateSavedPhoto} from './photo-observation.mjs';

const running=new Map();
// Handle signature in archive-replay.
const signature=g=>JSON.stringify([g.id,g.initial_states,g.initial_player,g.moves,g.rules,g.komi,g.corrections,g.status]);
// Restore archive. Uses recognizeSaved, includes, has.
export function restoreArchive(g,repo,stop,decode=(p,c)=>recognizeSaved(p,c,"replay")){
 if(!repo?.loadPage||!repo.update||!['ended','paused'].includes(g.status)||g.board_size!==19||!g.minimal_initialized||
  g.reviewed||g.corrections?.length||!g.minimal_last_photo||g.archiveReplay?.version===41&&g.archiveReplay.last===g.minimal_last_photo.id)return;
 if(running.has(g.id))return running.get(g.id);
 const work=scan(g,repo,stop,decode).finally(()=>running.delete(g.id));
 running.set(g.id,work);return work;
}
// Failure case in scan: Game changed during replay
async function scan(g,repo,stop,decode){
 const key=signature(g),tail=repo.current.last_sequence;
 let cursor=0,anchor=0;
 const prefix=JSON.stringify(g.moves);
 while(!stop()){
  const page=await repo.loadPage({afterSequence:cursor,confirmedTurn:g.moves.length});
  if(!page)return;
  for(const {sequence,observation:o} of page.items){
   if(!anchor&&JSON.stringify(o.confirmed_moves)===prefix&&o.states?.length===361&&o.states.every((v,i)=>v===g.current_states[i]))anchor=sequence;
  }
  if(anchor||!page.has_more)break;
  if(page.next_after_sequence<=cursor)return;
  cursor=page.next_after_sequence;
 }
 const priorProof=g.archiveReplay?.proof?.at(-1);
 if(!anchor&&priorProof?.to===g.moves.length&&Number.isInteger(priorProof.sequence)&&priorProof.sequence>0)
  anchor=priorProof.sequence;
 if(!anchor&&g.idleProof?.to===g.moves.length&&g.idleProof.anchor){
  cursor=0;
  while(cursor<tail&&!stop()){
   const page=await repo.loadPage({afterSequence:cursor});
   anchor=page?.items.find(x=>x.observation.photo.id===g.idleProof.anchor)?.sequence;
   if(anchor||!page?.has_more||page.next_after_sequence<=cursor)break;
   cursor=page.next_after_sequence;
  }
 }
 // A move can be confirmed from multiple photos while its final frame
 // is partially obscured. Recover the reference from the same evidence,
 // after a verified prefix, without changing any committed move.
 if(!anchor&&g.moves.length>0){
  const previous=JSON.stringify(g.moves.slice(0,-1));
  let prefixSeen=false,window=[];
  cursor=0;
  while(cursor<tail&&!stop()&&!anchor){
   const page=await repo.loadPage({afterSequence:cursor});
   if(!page?.items?.length)break;
   for(const {sequence,observation:o} of page.items){
    if(sequence<=cursor||sequence>tail)return;
    cursor=sequence;
    if(o.confirmed_moves){
     prefixSeen=JSON.stringify(o.confirmed_moves)===previous;
     window=[];
    }
    if(!prefixSeen||!o.photo?.id||!o.photo.sha256)continue;
    const t=Date.parse(o.at);
    if(!Number.isFinite(t)||o.at!==o.photo.received_at)continue;
    if(o.states?.length===361&&o.states.every((v,i)=>v===g.current_states[i])){
     window.push({sequence,t,photo:o.photo});
     if(window.length>12)window.shift();
    }
    const e=o.capture_timing?.evidence;
    if(o.capture_timing?.reason!=='move'||!Array.isArray(e)||!e.includes(o.photo.id))continue;
    const matches=window.filter(r=>e.includes(r.photo.id)&&t>=r.t&&t-r.t<=10000);
    const last=matches.at(-1);
    if(last&&matches.some(r=>r.t<last.t&&r.photo.id!==last.photo.id&&r.photo.sha256!==last.photo.sha256)){
     anchor=last.sequence;break;
    }
    prefixSeen=false;
   }
   if(!page.has_more)break;
  }
 }
 if(!anchor||anchor>=tail||stop())return;
 let base={...g,status:'paused',positionTrail:[]},rec=new BufferedRecorder(base),lastTime=-Infinity;
 let provisional=null;
 let matchedAt=0;const proof=[];
 const decoded=new Map();
 // Calls from replayPhoto: decode.
 function replayPhoto(photo,ref){
  const item=decoded.get(photo.id);
  if(item&&JSON.stringify(item.corners)===JSON.stringify(ref?.corners))return item;
  return decode(photo,ref);
 }
 cursor=anchor-1;
 while(cursor<tail&&!stop()){
  const page=await repo.loadPage({afterSequence:cursor});
  if(!page?.items?.length)return;
  for(const {sequence,observation:o} of page.items){
   if(stop()||sequence<=cursor||sequence>tail)return;
   cursor=sequence;
   const p=o.photo,t=Date.parse(o.at);
   validateSavedPhoto(p,g.id);
   if(!Number.isFinite(t)||t<=lastTime||p.received_at!==o.at)return;
   lastTime=t;
   const v=await decode(p,o.calibration);
   if(v?.photo_id!==p.id||v.sha256!==p.sha256||v.states?.length!==361)return;
   if(sequence===anchor&&!v.states.every((x,i)=>x===base.current_states[i]))return;
   const f={receivedAt:o.at,time:t,photoId:p.id,fingerprint:p.sha256,pose:{width:p.width,height:p.height,corners:v.corners}};
   decoded.set(p.id,v);
   if(decoded.size>24)decoded.delete(decoded.keys().next().value);
   // Only reconsider a new, uncommitted move in this replay. The
   // board must visibly return to the previous position, then show a
   // different legal move of that colour in independent photographs.
   if(provisional&&t-provisional.time>30000)provisional=null;
   if(provisional&&v.corners&&sameGrid(provisional.corners,v.corners)&&!v.states.includes(-1)){
    const q=provisional;
    if(v.states.every((x,i)=>x===q.base.current_states[i])){
     if(!q.back.some(b=>b.id===p.id||b.sha256===p.sha256))q.back.push(p);
     q.next=[];
    }else if(q.back.length>=2){
     const opts=singleMoveCandidates(q.base,v.states);
     if(opts.length===1&&opts[0]!==base.moves.at(-1)[1]&&!singleMoveCandidates(base,v.states).length){
      if(q.next[0]?.move!==opts[0])q.next=[];
      if(!q.next.some(b=>b.id===p.id||b.sha256===p.sha256))q.next.push({...p,move:opts[0],time:t});
      if(q.next.length>=3&&t-q.next[0].time>=200){
       base=appendMove(q.base,opts[0]);
       const earlier=proof.pop();
       proof.push({sequence,at:t,from:q.base.moves.length,to:base.moves.length,photos:q.next.map(z=>z.id),
        withdrawn:{move:q.move,photos:earlier.photos,returned:q.back.map(z=>z.id)}});
       rec=new BufferedRecorder(base);provisional=null;
      }
     }else{q.next=[];q.back=[];}
    }
   }
   let d=await rec.read(base,p,rec.checkNeighbour(base,v,f),f,decode);
   if(!rec.gap&&d.kind==='waiting'&&rec.afterConfirmed>0&&rec.recent.length-rec.afterConfirmed>=3){
    const hit=await idleReplay(base,rec,stop,replayPhoto);
    if(hit){
     d=hit.decision;
     rec.afterConfirmed=rec.start=hit.index+1;
     rec.lastUsable=rec.recent[hit.index].t;rec.resetCandidates();rec.idle=null;
    }
   }
   if(d.kind==='move'){
    provisional=v.corners&&d.record.moves.length===base.moves.length+1&&
     base.current_states.every((x,i)=>!x||x===d.record.current_states[i])?
     {base,time:t,corners:v.corners,move:d.record.moves.at(-1),back:[],next:[]}:null;
    proof.push({sequence,at:t,from:base.moves.length,to:d.record.moves.length,photos:d.evidence??[p.id]});
    base=d.record;
   }
   if(!rec.gap&&v.states.every((x,i)=>x===base.current_states[i]))matchedAt=t;
  }
  if(!page.has_more)break;
 }
 if(stop()||cursor!==tail||repo.current.last_sequence!==tail)return;
 const revisited=!proof.length&&priorProof?.to===g.moves.length&&matchedAt>=priorProof.at&&
  g.gaps.some(x=>!x.status&&x.after_turn<g.moves.length&&Date.parse(x.at)<=matchedAt&&['missing-move','unclear-board','changing-board','network','photo-gap'].includes(x.reason));
 if(!proof.length&&!revisited)return;
 await repo.update(current=>{
  if(stop()||signature(current)!==key)throw Error('Game changed during replay');
  const gaps=current.gaps.map(x=>{
   if(x.after_turn>g.moves.length||x.status||!Number.isFinite(Date.parse(x.at)))return x;
   const time=Date.parse(x.at);
   if(['missing-move','unclear-board','changing-board','network','photo-gap'].includes(x.reason)&&time<=matchedAt)
    return {...x,status:'confirmed',confirmedAt:new Date(matchedAt).toISOString()};
   // A later interruption does not invalidate moves already visible before it.
   const previous=proof.findLast(p=>p.at<=time);
   return previous?{...x,after_turn:previous.to}:x;
  });
  return {...current,...(current.prior_history_unknown&&current.minimal_player_inferred===false&&base.minimal_player_inferred===true?{initial_player:base.initial_player,minimal_player_inferred:true}:{}),moves:base.moves,current_states:base.current_states,player_to_move:base.player_to_move,
   gaps,positionTrail:(current.positionTrail??[]).filter(x=>x.after!==g.moves.length||Date.parse(x.at)>matchedAt),
   archiveReplay:{version:41,anchor,last:g.minimal_last_photo.id,proof:[...(g.archiveReplay?.proof??[]),...proof]},updated_at:new Date().toISOString()};
 });
 return repo.current.core;
}
