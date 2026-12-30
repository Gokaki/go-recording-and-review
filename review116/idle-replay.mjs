// Revisit saved images when live processing has room. Only extend the record from the last confirmed anchor.
import {cachedSequence} from './sequence-cache.mjs';
import {BufferedRecorder} from './buffered-recorder.mjs';
import {recognizeSaved,sameGrid} from './local-board.mjs';
import {appendMove,singleMoveCandidates} from './game.mjs';

// A clear position that existed briefly can be backed by another frame
// with occlusions elsewhere, and a later independent view of the same stone.
export function supportedPrefix(g,before,rows){
 // Require an exact match to the recorded board, a known side to move, and at least three later
 // observations.
 if(!before?.centers||!before.frame.pose?.corners||!before.v.every((v,k)=>v===g.current_states[k])||
   g.prior_history_unknown&&!g.minimal_player_inferred||rows.length<3)return;
 const pose=before.frame.pose;
 // Compare positions only at the same raster size and grid alignment, with a photo ID and a
 // fingerprint matching the stored digest.
 const compatible=r=>r.frame.pose?.corners&&r.frame.pose.width===pose.width&&r.frame.pose.height===pose.height&&
   sameGrid(pose.corners,r.frame.pose.corners)&&r.photo.id&&r.frame.fingerprint&&r.frame.fingerprint===r.photo.sha256;
 // The earliest fully classified frame fixes the candidate. If it fails the grid check or arrives
 // over five seconds late, stop here.
 const first=rows.find(r=>!r.v.includes(-1));
 if(!first||!compatible(first)||first.t-before.t>5000)return;
 const target=Array.from(first.v),opts=singleMoveCandidates(g,target);
 if(opts.length!==1)return;
 // Even a unique legal move falls outside this shortcut if it also removes stones and changes
 // multiple intersections.
 const diff=target.flatMap((v,k)=>v===before.v[k]?[]:[k]);
 if(diff.length!==1)return;
 // Black must darken the center by at least 24 units and white must brighten it by at least 24.
 // The signed contrast must reach 5.
 const k=diff[0],color=target[k],sign=color===1?1:-1;
 const visible=r=>r.v[k]===color&&sign*(before.centers[k]-r.centers?.[k])>=24&&sign*r.contrast?.[k]>=5;
 if(!visible(first))return;
 let partial;
 for(const r of rows){
  if(r.t<=first.t)continue;
  // Measure the eight-second deadline from the first complete view. An intervening partial view
  // never extends it.
  if(r.t-first.t>8000)return;
  if(!compatible(r))continue;
  if(r.v.includes(-1)){
   // Keep the latest partial view at least 100 ms after the first sighting, with at most four
   // unknowns, agreement elsewhere, and center drift at most 18.
   if(r.v.filter(x=>x<0).length<=4&&r.v.every((v,i)=>v<0||v===target[i])&&visible(r)&&r.t-first.t>=100&&
    Math.abs(r.centers[k]-first.centers[k])<=18)partial=r;
   continue;
  }
  // A later complete view can include further moves, but losing the candidate stone or exceeding
  // the brightness tolerance ends this attempt.
  if(!visible(r)||Math.abs(r.centers[k]-first.centers[k])>18)return;
  if(!partial||r.t-partial.t<100)continue;
  // The baseline and all three sightings must have four distinct photo IDs and four distinct
  // fingerprints.
  const proof=[before,first,partial,r];
  if(new Set(proof.map(x=>x.frame.fingerprint)).size!==4||new Set(proof.map(x=>x.photo.id)).size!==4)return;
  // Date the move to its first complete view and retain the three later-than-baseline photo IDs as
  // evidence.
  return {kind:'move',record:appendMove(g,opts[0]),reason:'cache-replay',move:opts[0],evidence:proof.slice(1).map(x=>x.photo.id),at:first.t};
 }
}

// A complete one-move view distinguishes the two same-colour stones.
// Use the original cache, so a failed re-decode cannot hide a grid change.
export function cachedTriple(g,before,rows){
 if(!g.minimal_initialized||g.status==='ended'||g.board_size!==19||
    (g.prior_history_unknown&&!g.minimal_player_inferred)||rows.length<4)return;
 const last=rows.at(-1),stable=rows.slice(-3),base=g.current_states;
 const same=(r,v)=>r.v?.length===361&&r.v.every((x,i)=>x===v[i]);
 // The last three boards must agree at all 361 points and the final view must fall within 20
 // seconds of the matching baseline.
 if(!same(before,base)||!(last.t-before.t<=20000)||last.v?.length!==361||
    !stable.every(r=>same(r,last.v)))return;
 const changed=[];
 for(let i=0;i<361;i++){
  if(last.v[i]===base[i])continue;
  // Every changed point must go from empty to a known stone. A removal, recoloring, or unknown
  // final value rules out this path.
  if(base[i]!==0||![1,2].includes(last.v[i]))return;
  changed.push(i);
 }
 const turn=g.player_to_move==='B'?1:2;
 const replies=changed.filter(i=>last.v[i]!==turn);
 // Three alternating placements require two stones of the starting color and exactly one opposing
 // reply.
 if(changed.length!==3||replies.length!==1)return;
 const pose=before.frame.pose,ids=new Set(),hashes=new Set();
 let prev,first,start;
 for(const r of [before,...rows]){
  const p=r.frame.pose,h=r.frame.fingerprint,id=r.photo.id;
  // Reject the whole window on a grid mismatch, repeated ID or digest, nonincreasing timestamp, or
  // adjacent gap over five seconds.
  if(!p?.corners||p.corners.length!==4||p.width!==pose.width||p.height!==pose.height||
     !sameGrid(pose.corners,p.corners)||!id||!h||h!==r.photo.sha256||
     (r.frame.photoId&&r.frame.photoId!==id)||ids.has(id)||hashes.has(h)||
     (prev&&(!(r.t>prev.t)||r.t-prev.t>5000))||r.v?.length!==361)return;
  ids.add(id);hashes.add(h);prev=r;
  if(r===before)continue;
  let count=0,k,complete=true;
  for(let i=0;i<361;i++){
   const x=r.v[i];
   if(x===-1){complete=false;continue;}
   if(x===base[i])continue;
   if(base[i]!==0||(x!==1&&x!==2))return;
   count++;k=i;
  }
  // Only a complete frame with one addition can identify the opening stone. All such frames must
  // agree on its location and color.
  if(complete&&count===1){
   if(r.weakRim||last.v[k]!==turn||r.v[k]!==turn||(first&&start!==k))return;
   if(!first){first=r;start=k;}
  }
 }
 // Require at least 100 ms from the single addition to the first stable frame and between each
 // successive pair of stable frames.
 if(!first||stable[0].t-first.t<100||stable[1].t-stable[0].t<100||last.t-stable[1].t<100)return;
 // The lone opposing stone occupies the middle turn, leaving the other stone of the starting
 // color for the last turn.
 const order=[start,replies[0],changed.find(i=>i!==start&&i!==replies[0])];
 // Unknown points cannot establish order. Known points must fit a
 // nondecreasing prefix, including frames before the clear single.
 let n=0;
 for(const r of rows){
  for(const [j,k] of order.entries()){
   if(r.v[k]===-1||r.v[k]===0)continue;
   if(r.v[k]!==last.v[k])return;
   // Seeing move j establishes that at least j plus one moves have occurred, even if an earlier
   // point is obscured.
   n=Math.max(n,j+1);
  }
  // An explicit empty intersection anywhere in the established prefix contradicts this order. An
  // unknown value leaves it possible.
  for(let j=0;j<n;j++)if(r.v[order[j]]===0)return;
 }
 let record=g;
 const target=Array.from(base);
 for(const k of order){
  target[k]=last.v[k];
  // Exact equality after each legal move excludes captures and suicide.
  const opts=singleMoveCandidates(record,target);
  if(opts.length!==1)return;
  record=appendMove(record,opts[0]);
 }
 return {kind:'move',reason:'cache-replay',record,move:record.moves.at(-1)[1],
  evidence:[first,...stable].map(r=>r.photo.id),at:last.t};
}

// Keep a separate cursor. Yield between decodes when a new capture is ready.
export async function idleReplay(g,rec,busy,decode=recognizeSaved){
 // The confirmation index points just past the baseline, so the preceding row supplies the grid
 // for replay.
 const anchor=rec.recent[rec.afterConfirmed-1];
 if(!g.minimal_initialized||!anchor?.frame.pose?.corners||busy()||
  rec.recent.length-rec.afterConfirmed<3)return;
 const rows=rec.recent.slice(rec.afterConfirmed);
 // Check the first interval against the baseline and every later interval against its
 // predecessor. Exactly 5000 ms is allowed.
 if(rows.some((r,i)=>r.t-(i?rows[i-1]:anchor).t>5000))return;
 // Try the longer cached sequence first, then the three-move case. Neither requires decoding the
 // photos again.
 const hit=cachedSequence(g,anchor,rows)??cachedTriple(g,anchor,rows);
 // If an interruption names a pending move, compare it with the first newly recovered move, even
 // when the result spans several turns.
 if(hit&&(!rec.gap?.move||hit.record.moves[g.moves.length][1]===rec.gap.move)){
  return {decision:hit,index:rec.recent.length-1,at:rec.recent.at(-1).frame.receivedAt,photos:hit.evidence};
 }
 let job=rec.idle;
 // A different baseline object or move count invalidates the replay reader. Starting one
 // millisecond earlier includes the baseline itself.
 if(!job||job.anchor!==anchor||job.turn!==g.moves.length){
  job=rec.idle={anchor,turn:g.moves.length,cursor:anchor.t-1,reader:new BufferedRecorder({...g,gaps:[]})};
 }
 const p=anchor.frame.pose;
 const ref={corners:p.corners,raster_width:p.width,raster_height:p.height};
 for(const r of rec.recent.slice(rec.afterConfirmed-1)){
  if(r.t<=job.cursor)continue;
  if(busy())return;
  let v;
  // Advance past a failed decode so the next idle interval can continue with a later photo instead
  // of retrying the same failure.
  try{v=await decode(r.photo,ref);}catch{job.cursor=r.t;continue;}
  job.cursor=r.t;
  if(!v||v.photo_id!==r.photo.id||v.sha256!==r.frame.fingerprint||v.states?.length!==361||
    (v.corners&&!sameGrid(p.corners,v.corners)))continue;
  if(r===anchor&&!v.states.every((x,i)=>x===g.current_states[i]))continue;
  const f={...r.frame,pose:{...p,corners:v.corners}};
  const reader=job.reader;
  const d=await reader.read(g,r.photo,reader.checkNeighbour(g,v,f),f,async()=>null);
  // Prefer the replay reader's move. Otherwise look for a briefly visible single addition after
  // its most recent confirmation.
  const decision=d.kind==='move'?d:supportedPrefix(g,reader.recent[reader.afterConfirmed-1],reader.recent.slice(reader.afterConfirmed));
  if(!decision)continue;
  if(rec.gap&&decision.record.moves[g.moves.length]?.[1]!==rec.gap.move&&rec.gap.move)continue;
  // Locate the decision in the live buffer by timestamp. The first supporting view may precede the
  // frame that completed the proof.
  const i=rec.recent.findIndex(x=>x.t===(decision.at??r.t));
  if(i<0)return;
  return {decision,index:i,at:r.frame.receivedAt,photos:decision.evidence??[r.photo.id]};
 }
}
