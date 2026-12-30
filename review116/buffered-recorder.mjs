// Retain recent frames and try alternate evidence when the next observation cannot be explained by one legal move.
import {stableRun,chronologicalRun,localSequence,sustainedPlacement} from './sequence-proof.mjs';
import {AutomaticRecorder} from './minimal-recorder.mjs';
import {appendMove,singleMoveCandidates} from './game.mjs';
import {sameGrid,recognizeSaved} from './local-board.mjs';

// Work backwards from a stable image. Only chronological, fully observed
// intermediate boards can support a move. Never sort stones by colour.
function changedDisc(before,after,target){
 // Compare contrast only when both rasters have identical dimensions and their board grids align.
 if(!before?.contrast||!after?.contrast||!before.frame.pose?.corners||!after.frame.pose?.corners||
    before.frame.pose.width!==after.frame.pose.width||before.frame.pose.height!==after.frame.pose.height||
    !sameGrid(before.frame.pose.corners,after.frame.pose.corners))return false;
 let additions=0;
 for(let i=0;i<target.length;i++){
  if(before.v[i]===target[i])continue;
  if(before.v[i]<0||after.v[i]!==target[i])return false;
  // A black placement or white removal must raise contrast by at least 16. The opposite changes
  // must lower it by at least 16.
  const sign=target[i]===1||before.v[i]===2?1:-1;
  if(!(sign*(after.contrast[i]-before.contrast[i])>=16))return false;
  if(target[i])additions++;
 }
 // Count only changed points that end occupied so a single placement can remove multiple captured
 // stones.
 return additions===1;
}
function replayRun(game,rows,gap,before){
 const last=rows.at(-1),pose=last?.frame.pose;
 if(!pose?.corners||last.v.includes(-1)||game.prior_history_unknown&&!game.minimal_player_inferred)return;
 const groups=[],seen=new Set();
 let next=last;
 for(let i=rows.length-1;i>=0;i--){
  const r=rows[i],p=r.frame.pose;
  // Stop the backward scan at a gap over 10 seconds or a total lookback over 60 seconds.
  if(next.t-r.t>10000||last.t-r.t>60000||!r.frame.fingerprint||!r.photo.id||
     !p?.corners||p.width!==pose.width||p.height!==pose.height||!sameGrid(pose.corners,p.corners))break;
  next=r;
  // A partial view can connect agreeing observations but cannot start a group or add a confirming
  // sample.
  if(r.v.includes(-1)){
   if(!groups.length||!r.v.every((v,k)=>v<0||v===groups.at(-1).states[k]))break;
   continue;
  }
  if(r.v.every((v,k)=>v===game.current_states[k]))break;
  let g=groups.at(-1);
  if(!g||!r.v.every((v,k)=>v===g.states[k])){
   // Before crossing into an older position, require 100 ms of evidence and three samples for the
   // newest group or two for an earlier group.
   if(g&&(g.ids.length<(groups.length===1?3:2)||g.end-g.start<100))return;
   groups.push(g={states:Array.from(r.v),end:r.t,start:r.t,ids:[],samples:[]});
  }
  // Count a fingerprint only once across all groups, even if the same image appears under another
  // photo ID.
  if(!seen.has(r.frame.fingerprint)){g.ids.unshift(r.photo.id);g.samples.unshift(r);g.start=r.t;seen.add(r.frame.fingerprint);}
 }
 if(groups.length<2||groups.at(-1).ids.length<2||groups.at(-1).end-groups.at(-1).start<100)return;
 let base=game;
 const proof=[];
 // Restore time order so each accepted move supplies the board for the next legality check.
 groups.reverse();
 for(const [index,g] of groups.entries()){
  if(!before||!before.v.every((v,i)=>v===base.current_states[i])||
     !g.samples.every(r=>changedDisc(before,r,g.states)))return;
  const hold=groups[index+1]?.samples[0];
  if(hold){
   // Third independent view of the actual changes, even after the reply.
   // Reject a transition if the reply changes a newly affected point or shifts its contrast by more
   // than 32.
   if(g.states.some((v,i)=>v!==before.v[i]&&(v!==hold.v[i]||
      !hold.contrast||Math.abs(hold.contrast[i]-g.samples.at(-1).contrast[i])>32)))return;
  }
  before=g.samples.at(-1);
  const choices=singleMoveCandidates(base,g.states);
  // Each position must admit exactly one move. The first must also match any pending gap
  // prediction.
  if(choices.length!==1||(!proof.length&&gap&&choices[0]!==gap.move))return;
  base=appendMove(base,choices[0]);proof.push(...g.ids);
 }
 return {kind:'move',reason:'cache-replay',move:base.moves.at(-1)[1],record:{...base,minimal_initialized:true,minimal_player_inferred:true},
  ...(gap?{gap:{...gap,status:'confirmed',confirmedAt:last.frame.receivedAt}}:{}),evidence:proof};
}

// Recover in chronological order. Every transition must have a complete
// observed board. A partial view can corroborate but never supply a move.
async function bridgeSequence(game,rows,before,retry){
 const last=rows.at(-1),pose=last.frame.pose;
 const same=(r,s)=>r.v.every((v,i)=>v===s[i]);
 // Anchor the sequence to the recorded board and require the last two readings to agree within a
 // one-minute reconstruction window.
 if(!before?.centers||!pose?.corners||!same(before,game.current_states)||
   !same(rows.at(-2),last.v)||last.t-before.t>60000)return;
 const groups=[];
 let prev=before;
 for(const row of rows){
  if(row.t-prev.t>10000)return;
  prev=row;
  // Partial rows contribute to timing only in this pass. A complete return to the starting board
  // invalidates the bridge.
  if(row.v.includes(-1))continue;
  if(same(row,before.v))return;
  if(!groups.length||!same(row,groups.at(-1)[0].v))groups.push([]);
  groups.at(-1).push(row);
 }
 if(groups.length<2||groups.at(-1).length<2)return;
 const hashes=new Set(),ids=new Set(),evidence=[];
 function independent(r){
  const p=r.frame.pose,h=r.frame.fingerprint;
  // Require a matching photo digest and reject reuse of either the photo ID or the image content.
  if(!p?.corners||p.width!==pose.width||p.height!==pose.height||!sameGrid(pose.corners,p.corners)||
    !h||h!==r.photo.sha256||!r.photo.id||ids.has(r.photo.id)||hashes.has(h))return false;
  ids.add(r.photo.id);hashes.add(h);return true;
 }
 if(!independent(before))return;
 let base=game;
 const reread=[];
 for(const [j,group] of groups.entries()){
  const first=group[0],target=Array.from(first.v);
  const moves=singleMoveCandidates(base,target);
  if(moves.length!==1)return;
  const changed=target.flatMap((x,i)=>before.v[i]!==x?[i]:[]);
  const k=changed.find(i=>target[i]!==0),sign=target[k]===1?1:-1;
  const ref=before;
  // Only a single changed point can use the fallback of a 24-level center shift with contrast of
  // the expected polarity.
  const clear=r=>changedDisc(ref,r,target)||(changed.length===1&&
    sign*(ref.centers?.[k]-r.centers?.[k])>=24&&sign*r.contrast?.[k]>=0);
  if(!independent(first)||!clear(first))return;
  const reply=groups[j+1]?.[0];
  // Prefer a second clear view at least 100 ms later before considering partial evidence.
  let support=group.slice(1).find(r=>r.t-first.t>=100&&clear(r)&&independent(r));
  if(!support&&reply){
   // The partial view must resolve points affected by either move, including sites that the reply
   // will change.
   const changes=changed.concat(target.flatMap((x,i)=>reply.v[i]!==x?[i]:[]));
   support=rows.find(r=>r.t>ref.t&&r.t<reply.t&&Math.abs(r.t-first.t)>=100&&
    r.v.includes(-1)&&r.v.filter(x=>x<0).length<=2&&!['known-conflict','grid-conflict'].includes(r.outcome)&&
    changes.every(i=>r.v[i]===target[i])&&r.v.every((x,i)=>x<0||x===target[i])&&independent(r));
   // The reply must retain the stone with center intensity within 18 levels of its first reading.
   if(!support||first.failed||reply.v[k]!==target[k]||
     !(Math.abs(reply.centers?.[k]-first.centers?.[k])<=18))return;
   reread.push({first,clear});
  }
  if(!support)return;
  evidence.push(first,support);
  base=appendMove(base,moves[0]);before=group.at(-1);
 }
 // Recheck each first image that relied on partial support against its original grid before
 // returning the reconstructed moves.
 for(const {first,clear} of reread){
  const p=first.frame.pose;
  let alt;
  try{alt=await retry(first.photo,{corners:p.corners,raster_width:p.width,raster_height:p.height});}catch{return;}
  if(alt?.photo_id!==first.photo.id||alt.sha256!==first.photo.sha256||!alt.corners||!sameGrid(p.corners,alt.corners)||
   !same(first,alt.states)||!clear({...alt,v:alt.states,frame:first.frame})){first.failed=true;return;}
 }
 return {kind:'move',reason:'cache-replay',move:base.moves.at(-1)[1],record:{...base,minimal_initialized:true,minimal_player_inferred:true},
  evidence:evidence.sort((a,b)=>a.t-b.t).map(r=>r.photo.id)};
}
// Originals remain on disk. Only compact observations and photo references enter RAM.
export class BufferedRecorder extends AutomaticRecorder {
 constructor(game,opts){super(game,opts);this.requireEmpty=true;this.recent=[];this.start=0;this.afterConfirmed=0;}
 interrupt(record,at,reason='network'){
  if(reason==='network'){
   this.recent=[];this.afterConfirmed=0;this.idle=null;
  }
  this.start=this.recent.length;
  return super.interrupt(record,at,reason);
 }
 // Compare the centre of a stone with the same intersection on the last
 // confirmed board. A nearby black stone can darken the background samples.
 baseline(game,frame){
  const r=this.recent[this.afterConfirmed-1],p=frame.pose;
  if(!r?.centers||!r.contrast||!p?.corners||!r.frame.pose?.corners||this.gap||
     r.frame.pose.width!==p.width||r.frame.pose.height!==p.height||
     !sameGrid(r.frame.pose.corners,p.corners)||!r.v.every((v,i)=>v===game.current_states[i]))return;
  // Use receipt times for freshness and exclude simultaneous or earlier observations.
  const dt=Date.parse(frame.receivedAt)-r.t;
  if(dt>0&&dt<=this.maxGapMs)return r;
 }
 checkNeighbour(game,result,frame){
  // Recheck an established edge stone against its centre in the last
  // accepted photo. Leave actual captures and colour changes untouched.
  const old=this.recent[this.afterConfirmed-1],pose=frame.pose;
  if(result.centers&&result.contrast&&old?.centers&&old.frame.pose?.corners&&pose?.corners&&
     !this.gap&&!result.hand_check?.visible_hand_candidate&&sameGrid(old.frame.pose.corners,pose.corners)){
   let patched;
   for(let k=0;k<361;k++){
    // Skip interior intersections by excluding both outer rows and both outer columns from the skip
    // condition.
    if(k>18&&k<342&&k%19!==0&&k%19!==18)continue;
    if(result.states[k]!==0||old.v[k]!==1||game.current_states[k]!==1||
       result.centers[k]>75||Math.abs(result.centers[k]-old.centers[k])>20||result.contrast[k]<32)continue;
    // Preserve the original reading if it already admits a move, even when a dark edge point looks
    // misclassified.
    if(!patched&&singleMoveCandidates(game,result.states).length)break;
    (patched??=result.states.slice())[k]=1;
   }
   // One bright disc can spill into a neighbouring empty cell. Use
   // the pre-move centre to distinguish that spill from two placements.
   if(game.player_to_move==='W'&&old.v.every((x,k)=>x===game.current_states[k])){
    const added=[];
    for(let k=0;k<361;k++)if(!old.v[k]&&result.states[k]===2)added.push(k);
    if(added.length===2){
     const [a,b]=added.sort((i,j)=>result.centers[j]-result.centers[i]);
     // Manhattan distance one selects only horizontal or vertical neighbors without wrapping across
     // row boundaries.
     const dist=Math.abs(a%19-b%19)+Math.abs(Math.floor(a/19)-Math.floor(b/19));
     if(dist===1&&result.centers[a]>=230&&result.centers[a]-old.centers[a]>=24&&
        result.centers[a]-result.centers[b]>=26&&Math.abs(result.centers[b]-old.centers[b])<=10&&
        result.contrast[a]<=-18&&result.contrast[a]<result.contrast[b]-24){
      const candidate=(patched??result.states).slice();candidate[b]=0;
      if(singleMoveCandidates(game,candidate).length===1)patched=candidate;
     }
    }
   }
   if(patched)result={...result,states:patched};
  }
  if(!result.centers||!result.contrast||result.states.includes(-1)||result.hand_check?.visible_hand_candidate)return result;
  const ref=this.baseline(game,frame);
  if(!ref&&old&&Date.parse(frame.receivedAt)-old.t>this.maxGapMs&&game.minimal_initialized&&!this.gap&&pose?.corners){
   const changed=result.states.flatMap((v,i)=>v!==game.current_states[i]?[i]:[]);
   const i=changed[0];
   if(changed.length===1&&game.current_states[i]===0&&result.states[i]===2&&
      (i<19||i>=342||i%19===0||i%19===18)&&Math.abs(result.contrast[i])<10){
    // Search at most eight recent rows for a fresh view of the unchanged board when the confirmed
    // reference has expired.
    const fresh=this.recent.slice(this.start).slice(-8).reverse().find(t=>
     t.centers&&t.contrast&&t.frame.pose?.corners&&t.frame.pose.width===pose.width&&t.frame.pose.height===pose.height&&
     Date.parse(frame.receivedAt)>t.t&&Date.parse(frame.receivedAt)-t.t<=this.maxGapMs&&
     t.v.every((v,j)=>v===game.current_states[j])&&sameGrid(t.frame.pose.corners,pose.corners));
    if(fresh&&Math.abs(result.centers[i]-fresh.centers[i])<10&&Math.abs(result.contrast[i]-fresh.contrast[i])<8){
     return {...result,weakRim:true};
    }
   }
  }
  if(!ref||game.player_to_move!=='B')return result;
  const diff=result.states.flatMap((v,i)=>v!==ref.v[i]?[i]:[]);
  if(diff.length!==2||diff.some(i=>ref.v[i]!==0))return result;
  const b=diff.find(i=>result.states[i]===1),w=diff.find(i=>result.states[i]===2);
  // Suppress the apparent white neighbor only if black darkened by at least 40 and the white
  // center and contrast stayed near baseline.
  if(b==null||w==null||Math.abs(w%19-b%19)+Math.abs(Math.floor(w/19)-Math.floor(b/19))!==1||
     ref.centers[b]-result.centers[b]<40||result.contrast[b]<32||
     Math.abs(result.centers[w]-ref.centers[w])>10||Math.abs(result.contrast[w])>10||
     Math.abs(result.contrast[w]-ref.contrast[w])>8)return result;
  const states=result.states.slice();states[w]=0;
  return {...result,states,weakNeighbour:w};
 }
 async read(game,photo,result,frame,retry=recognizeSaved){
  this.retry={outcome:"not-attempted"};
  const t=Date.parse(frame.receivedAt),last=this.recent.at(-1);
  // Reject duplicate or decreasing receipt times before they can extend a run of observations.
  if(last&&t<=last.t)return {kind:'waiting',reason:'out-of-order'};
  if(last&&t-last.t>this.maxGapMs){
   // Keep earlier observations on disk. No cached run may cross the break.
   this.recent=[];this.start=this.afterConfirmed=0;this.idle=null;
  }
  // Mask all 361 points as unknown when a hand is suspected so visible fragments cannot vote for a
  // move.
  const states=result.hand_check?.visible_hand_candidate?Array(361).fill(-1):result.states;
  const item={photo,t,frame,centers:result.centers,contrast:result.contrast,v:Int8Array.from(states),checked:false};
  this.recent.push(item);
  if(this.recent.length>600){this.recent.shift();this.afterConfirmed=Math.max(0,this.afterConfirmed-1);this.start=Math.max(0,this.start-1);}
  item.weakRim=!!result.weakRim;
  const n=this.samples;
  if(!this.gap&&game.minimal_initialized&&this.recent.length-this.start>=2*n&&frame.pose?.corners){
   const seq=this.recent.slice(-2*n),a=seq[0],b=seq[n];
   // Require two consecutive blocks of distinct photos, each showing one complete position for at
   // least 100 ms.
   if(a.weakRim&&states.every(v=>v>=0)&&
      seq.every((q,j)=>q.frame.pose?.corners&&sameGrid(q.frame.pose.corners,frame.pose.corners)&&
       q.frame.pose.width===frame.pose.width&&q.frame.pose.height===frame.pose.height&&
       q.photo.id&&q.frame.fingerprint&&q.frame.fingerprint===q.photo.sha256&&
       (!j||q.t-seq[j-1].t<=this.maxGapMs)&&
       q.v.every((v,k)=>v>=0&&v===(j<n?a.v[k]:states[k])))&&
      new Set(seq.map(q=>q.frame.fingerprint)).size===seq.length&&new Set(seq.map(q=>q.photo.id)).size===seq.length&&
      seq[n-1].t-a.t>=100&&t-b.t>=100&&
      a.v.every((v,k)=>game.current_states[k]!==0||v===0||states[k]===v)){
    const base=game.prior_history_unknown&&!game.minimal_player_inferred&&!game.moves.length?
      {...game,initial_player:'W',player_to_move:'W'}:game;
    const first=singleMoveCandidates(base,Array.from(a.v));
    if(first.length===1&&base.player_to_move==='W'){
     const mid=appendMove(base,first[0]),second=singleMoveCandidates(mid,states);
     if(second.length===1){
      const record={...appendMove(mid,second[0]),minimal_initialized:true,minimal_player_inferred:true};
      this.resetCandidates();this.afterConfirmed=this.start=this.recent.length;this.lastUsable=frame.time;this.lastReceipt=t;
      return {kind:'move',record,move:second[0],reason:'cache-replay',evidence:seq.map(q=>q.photo.id)};
     }
    }
   }
  }
  let decision;
  const samples=this.samples;
  try{
   // Temporarily require one extra sample for a weak edge reading. Restore the normal threshold
   // even if processing throws.
   if(result.weakRim)this.samples=samples+1;
   decision=this.follow(game,states,frame);
  }finally{this.samples=samples;}if(result.weakRim&&decision.reason==="stabilizing"){if(this.pending)this.pending.rimWait=true;return decision;}
  // Only bridge a short break with the same unique legal position seen
  // on both sides. Never guess an order from an end position.
  const gap=decision.gap;
  if(decision.reason==='stabilizing'&&this.pending&&game.minimal_initialized&&item.centers&&item.contrast){
   const ref=this.baseline(game,frame),p=this.pending;
   const diff=states.flatMap((v,i)=>game.current_states[i]!==v?[i]:[]);
   const k=diff[0],sign=states[k]===1?1:-1;
   // Keep independent sightings when an unrelated corner flickers.
   const anchor=this.recent[this.afterConfirmed-1];
   if(!this.gap&&this.start===this.afterConfirmed&&anchor?.centers&&anchor.frame.pose?.corners&&
      diff.length===1&&states[k]&&game.minimal_initialized&&p.color===game.player_to_move&&
      t-anchor.t<=10000&&sign*(anchor.centers[k]-item.centers[k])>=24&&
      anchor.v.every((x,i)=>x===game.current_states[i])){
    // Search at most 16 post-confirmation rows for the same board and a center intensity within 18
    // levels of the latest reading.
    const group=this.recent.slice(Math.max(this.afterConfirmed,this.recent.length-16));
    const matching=group.filter(q=>q.frame.pose?.corners&&sameGrid(anchor.frame.pose.corners,q.frame.pose.corners)&&
     q.frame.pose.width===anchor.frame.pose.width&&q.frame.pose.height===anchor.frame.pose.height&&
     q.photo.id&&q.frame.fingerprint&&q.frame.fingerprint===q.photo.sha256&&
     q.v.every((x,i)=>x===states[i])&&Math.abs(q.centers?.[k]-item.centers[k])<=18&&
     (sign*q.contrast?.[k]>=16||sign*(anchor.centers[k]-q.centers[k])>=80));
    const proof=matching.slice(-3);
    // The three distinct views must span 200 to 6000 ms and end at the current frame. A conflicting
    // visible stone breaks the proof.
    if(proof.length===3&&proof.at(-1)===item&&t-proof[0].t>=200&&t-proof[0].t<=6000&&
       new Set(proof.map(q=>q.photo.id)).size===3&&new Set(proof.map(q=>q.frame.fingerprint)).size===3&&
       group.every(q=>q.t<=proof[0].t||((q.v[k]<0||q.v[k]===states[k])&&
        q.v.every((x,i)=>x<=0||x===states[i])))){
     const record={...appendMove(game,p.move),minimal_initialized:true,minimal_player_inferred:true};
     this.resetCandidates();this.afterConfirmed=this.start=this.recent.length;
     return {kind:'move',record,move:p.move,reason:'cache-replay',evidence:proof.map(q=>q.photo.id)};
    }
   }
   // A signed center shift of 24 and contrast of 5 allow a preview before the stronger confirmation
   // checks.
   if(ref&&diff.length===1&&states[k]&&frame.fingerprint&&photo.id&&
      sign*(ref.centers[k]-item.centers[k])>=24&&sign*item.contrast[k]>=5){
    decision.previewPoint=k;decision.previewStone=states[k];
   }
   if(ref&&diff.length===1&&states[k]&&frame.fingerprint&&photo.id&&
      sign*(ref.centers[k]-item.centers[k])>=24&&sign*item.contrast[k]>=14&&
      sign*(item.contrast[k]-ref.contrast[k])>=12){
    item.strong=k;
    const prev=this.recent.at(-2);
    // Accept a strong pair only 100 to 2500 ms apart with distinct IDs and fingerprints and at most
    // 18 levels of center drift.
    if(p.count===2&&prev?.strong===k&&p.frames.length===2&&prev.photo.id!==photo.id&&
       prev.frame.fingerprint!==frame.fingerprint&&t-prev.t>=100&&t-prev.t<=2500&&
       Math.abs(item.centers[k]-prev.centers[k])<=18){
     const base={...game,initial_player:p.initialPlayer,player_to_move:p.color};
     const record={...appendMove(base,p.move),minimal_initialized:true,minimal_player_inferred:true};
     this.resetCandidates();this.afterConfirmed=this.start=this.recent.length;
     return {kind:'move',record,move:p.move,reason:'confirmed-pair',evidence:[prev.photo.id,photo.id]};
    }
    return {...decision,previewPoint:k,previewStone:states[k]};
   }
  }
  // Limit gap confirmation to an unbroken 20-second window with at least two initial and three
  // follow-up frames.
  if(gap?.status==='ready'&&frame.pose?.corners&&gap.frames.length>=2&&gap.post.length>=3&&
     !gap.lastBreak&&t-Date.parse(gap.frames[0].at)<=20000){
   const proof=[...gap.frames,...gap.post];
   const independent=new Set(proof.map(r=>r.fingerprint));
   const window=this.recent.filter(r=>r.t>=Date.parse(proof[0].at));
   const intact=window.length===proof.length&&window.every((r,i)=>r.frame.fingerprint===proof[i].fingerprint&&
     r.frame.pose?.corners&&sameGrid(gap.pose.corners,r.frame.pose.corners)&&r.v.every((x,k)=>x===gap.target[k]));
   const prior=this.recent[this.afterConfirmed-1];
   if(intact&&prior&&prior.v.every((x,i)=>x===game.current_states[i])&&
      window.every(r=>changedDisc(prior,r,gap.target))&&independent.size===proof.length&&proof.every((r,i)=>r.fingerprint&&r.photoId&&
      (!i||Date.parse(r.at)>Date.parse(proof[i-1].at)))){
    const record=this.confirm(game,frame.receivedAt);
    if(record){
     this.resetCandidates();this.afterConfirmed=this.start=this.recent.length;this.lastUsable=frame.time??this.clock();
     return {kind:'move',reason:'confirmed-across-gap',record,move:gap.move,
      gap:record.gaps.find(r=>r.at===gap.at&&r.gameId===gap.gameId&&r.after_turn===gap.after_turn),
      evidence:proof.map(r=>r.photoId)};
    }
   }
  }
  // One false empty intersection must not discard a brief move.
  if(decision.kind==='unchanged'&&this.afterConfirmed>0&&this.afterConfirmed<this.recent.length-1){
   const prev=this.recent.at(-2);
   if(!prev.v.every((x,k)=>x===game.current_states[k])||prev.frame.fingerprint===frame.fingerprint)return decision;
  }
  if(['move','setup','unchanged'].includes(decision.kind)){
   this.afterConfirmed=this.start=this.recent.length;return decision;
  }
  if(game.minimal_initialized&&game.prior_history_unknown&&game.minimal_player_inferred===false&&
     !game.moves.length&&!this.gap&&this.afterConfirmed>0&&this.start===this.afterConfirmed&&
     this.recent.length-this.afterConfirmed>=4&&!states.includes(-1)&&decision.reason==='changing-board'){
    const prior=this.recent[this.afterConfirmed-1],history=this.recent.slice(this.afterConfirmed)
    const added=states.filter((v,i)=>v>0&&!game.current_states[i])
    if(added.length===2&&added.includes(1)&&added.includes(2)&&game.current_states.every((v,i)=>!v||v===states[i])){
      const options=[]
      for(const side of ['B','W']){
        const g={...game,initial_player:side,player_to_move:side,minimal_player_inferred:true}
        const first=states.findIndex((v,i)=>v===(side==='B'?1:2)&&!game.current_states[i])
        const second=states.findIndex((v,i)=>v===(side==='B'?2:1)&&!game.current_states[i])
        const sign=side==='B'?1:-1
        const refs=this.recent.slice(Math.max(0,this.afterConfirmed-5),this.afterConfirmed).filter(r=>
          r.v[second]===0&&r.centers&&r.contrast&&r.frame.pose?.corners&&prior.frame.pose?.corners&&
          prior.t-r.t<3000&&sameGrid(prior.frame.pose.corners,r.frame.pose.corners))
        // Use the upper middle sorted value for an even sample count. With fewer than three references,
        // use the prior reading.
        const baseline=key=>{
          if(refs.length<3)return prior[key]?.[second]
          const v=refs.map(r=>r[key][second]).sort((a,b)=>a-b)
          return v[Math.floor(v.length/2)]
        }
        const emptyCenter=baseline('centers'),emptyContrast=baseline('contrast')
        const onset=history.find(r=>r.v[first]===states[first]&&r.v[second]===0&&
          r.photo.id&&r.photo.id!==prior.photo.id&&r.frame.fingerprint!==prior.frame.fingerprint&&
          r.frame.fingerprint===r.photo.sha256&&r.frame.pose?.corners&&prior.frame.pose?.corners&&
          sameGrid(prior.frame.pose.corners,r.frame.pose.corners)&&
          Math.abs(emptyCenter-r.centers?.[second])<18&&
          Math.abs(emptyContrast-r.contrast?.[second])<16&&
          sign*(prior.centers?.[first]-r.centers?.[first])>=18&&
          (sign*r.contrast?.[first]>=5||(side==='W'&&r.centers?.[first]>230)))
        if(!onset)continue
        const d=replayRun(g,history,null,prior)??chronologicalRun(g,prior,history)??localSequence(g,prior,history)??stableRun(g,prior,history)
        if(d?.record?.moves.length===2&&d.record.current_states.every((v,i)=>v===states[i]))options.push(d)
      }
      // If both starting colors explain the final board, leave move order unresolved.
      if(options.length===1){
        this.recovery=null;this.resetCandidates()
        this.afterConfirmed=this.start=this.recent.length;this.lastUsable=frame.time??this.clock()
        return options[0]
      }
    }
  }
  if(game.minimal_initialized&&!states.includes(-1)&&this.recent.length-this.afterConfirmed>=4&&
     ['changing-board','missing-move','different-board'].includes(decision.reason)){
   const history=this.recent.slice(this.afterConfirmed),prior=this.recent[this.afterConfirmed-1];
   const replay=replayRun(game,history,this.gap,prior)??(!this.gap&&this.start===this.afterConfirmed&&
     (!game.prior_history_unknown||game.minimal_player_inferred)&&(chronologicalRun(game,prior,history)??await bridgeSequence(game,history,prior,retry)));
   if(replay){
    this.gap=null;this.recovery=null;this.resetCandidates();
    this.afterConfirmed=this.start=this.recent.length;this.lastUsable=frame.time??this.clock();
    return replay;
   }
  }
  if(game.minimal_initialized&&this.afterConfirmed>0&&this.recent.length-this.afterConfirmed>=3&&
     (!game.prior_history_unknown||game.minimal_player_inferred)&&
     states.some((v,k)=>v>0&&game.current_states[k]===0)){
   const prior=this.recent[this.afterConfirmed-1];
   const history=this.recent.slice(this.afterConfirmed);
   const recovered=localSequence(game,prior,history)??sustainedPlacement(game,prior,history)??stableRun(game,prior,history);
   if(recovered&&(!this.gap?.move||this.gap.move===recovered.record.moves[game.moves.length][1])){
    this.gap=null;this.recovery=null;this.resetCandidates();
    this.afterConfirmed=this.start=this.recent.length;this.lastUsable=frame.time??this.clock();
    // A local proof can end on an occluded frame. Carry forward only
    // verified points for the next baseline, keeping the raw photo intact.
    if(!item.v.every((x,k)=>x===recovered.record.current_states[k])){
     const v=item.v.slice(),centers=item.centers.slice(),contrast=item.contrast.slice();
     const views=this.recent.slice(-5).reverse().filter(r=>recovered.evidence.includes(r.photo.id));
     for(let k=0;k<v.length;k++)if(v[k]!==recovered.record.current_states[k]){
      const value=recovered.record.current_states[k];
      // Prefer measurements from a matching evidence view on the same grid and fall back to the prior
      // frame when none qualifies.
      const source=views.find(r=>r.v[k]===value&&r.centers&&r.contrast&&
       r.frame.pose?.corners&&sameGrid(item.frame.pose.corners,r.frame.pose.corners))??prior;
      v[k]=value;centers[k]=source.centers[k];contrast[k]=source.contrast?.[k]??0;
     }
     this.recent[this.recent.length-1]={...item,v,centers,contrast,observed:item.v};
    }
    return recovered;
   }
  }
  if(this.gap||!game.minimal_initialized||
    (game.prior_history_unknown&&!game.minimal_player_inferred)||decision.discontinuity||
    !frame.pose?.corners||states.filter(x=>x<0).length>2)return decision;
  // Restrict the retry window to the last 12 rows since the current segment began and discard
  // readings older than eight seconds.
  const rows=this.recent.slice(Math.max(this.start,this.recent.length-12)).filter(r=>t-r.t<=8000);
  if(rows.length<3)return decision;
  // A fresh decode of a partially obscured frame may corroborate a legal change.
  // Refuse a different grid, different known colour or a guessed missing stone.
  for(const r of rows.slice().reverse()){
   if(r.checked||!r.frame.pose?.corners||!r.v.includes(-1)||r.v.filter(x=>x<0).length>2)continue;
   r.checked=true;
   try{
    const alt=await retry(r.photo,null);
    if(alt?.photo_id!==r.photo.id||alt?.sha256!==r.photo.sha256)r.outcome='decode-failed';
    else if(!alt.corners)r.outcome='unresolved';
    else if(!sameGrid(r.frame.pose.corners,alt.corners))r.outcome='grid-conflict';
    else if(r.v.some((x,i)=>x>=0&&alt.states[i]>=0&&x!==alt.states[i]))r.outcome='known-conflict';
    else if(alt.states.includes(-1))r.outcome='unresolved';
    else{r.outcome='consistent';r.alt=alt.states;}
   }catch{r.outcome='decode-failed';}
   this.retry={outcome:r.outcome,photoId:r.photo.id};
   break;
  }
  const full=rows.findLast(r=>!r.v.includes(-1));
  if(!full)return decision;
  const target=Array.from(full.v),moves=singleMoveCandidates(game,target);
  if(moves.length!==1)return decision;
  const changed=target.flatMap((v,i)=>v!==game.current_states[i]?[i]:[]);
  const seen=new Set(),support=[];
  for(const r of rows.slice().reverse()){
   // Stop at the first incompatible row. A second decode cannot substitute for direct visibility at
   // a changed point.
   if(['known-conflict','grid-conflict'].includes(r.outcome)||!r.frame.pose?.corners||r.frame.pose.width!==full.frame.pose.width||r.frame.pose.height!==full.frame.pose.height||
      !sameGrid(full.frame.pose.corners,r.frame.pose.corners)||!r.frame.fingerprint||
      r.v.filter(x=>x<0).length>2||changed.some(i=>r.v[i]!==target[i])||
      !r.v.every((v,i)=>v<0||v===target[i])||r.alt?.some((v,i)=>v!==target[i]))break;
   if(!seen.has(r.frame.fingerprint)){seen.add(r.frame.fingerprint);support.unshift(r);}
  }
  if(support.length<3||t-support[0].t<100||!support.includes(full))return decision;
  // At least two complete independent observations, and every change explicitly visible.
  // Require at least two complete readings, counting a consistent full re-decode as complete.
  if(support.filter(r=>!r.v.includes(-1)||r.alt).length<2)return decision;
  const record={...appendMove(game,moves[0]),minimal_initialized:true,minimal_player_inferred:true};
  this.resetCandidates();this.afterConfirmed=this.start=this.recent.length;this.lastUsable=frame.time??this.clock();
  return {kind:'move',record,move:moves[0],evidence:support.map(r=>r.photo.id)};
 }
}

// Independent of the legal-move cursor. Save stable local observations
// even while a previous move is being checked against the photo archive.
export function trackLocalChanges(game,rows){
 const last=rows.at(-1),p=last?.frame.pose;
 if(!p?.corners||!last.centers||!last.contrast||rows.length<3)return [];
 const views=[],ids=new Set(),hashes=new Set();
 for(let j=rows.length-1;j>=0&&j>=rows.length-6;j--){
  const r=rows[j],q=r.frame.pose,h=r.frame.fingerprint;
  if(last.t-r.t>5000)break;
  if(!r.centers||!r.contrast||!q?.corners||p.width!==q.width||p.height!==q.height||
     !h||h!==r.photo.sha256||!r.photo.id||ids.has(r.photo.id)||hashes.has(h)||!sameGrid(p.corners,q.corners))continue;
  ids.add(r.photo.id);hashes.add(h);views.push(r);
 }
 const out=[];
 if(views[0]!==last||views.length<3)return out;
 for(let k=0;k<last.v.length;k++){
  const stone=last.v[k];
  if(stone<=0||game.current_states[k]!==0)continue;
  const sign=stone===1?1:-1;
  // Require signed contrast of at least 20, a center below 100 for black or above 220 for white,
  // and drift no greater than 20.
  const support=views.filter(r=>r.v[k]===stone&&sign*r.contrast[k]>=20&&
   (stone===1?r.centers[k]<100:r.centers[k]>220)&&Math.abs(last.centers[k]-r.centers[k])<=20);
  if(support[0]===last&&support.length>=3&&last.t-support.at(-1).t>=200)
   out.push({point:k,stone,first:support.at(-1).t,photos:support.map(r=>r.photo.id)});
 }
 return out;
}
