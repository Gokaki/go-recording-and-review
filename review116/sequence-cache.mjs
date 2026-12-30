// Match complete intermediate positions in a sequence of additions. Captures and passes need other evidence.
import {appendMove,coordinate} from './game.mjs';
import {sameGrid} from './local-board.mjs';

// Only additions, no passes or captures. Each complete observed subset
// fixes a prefix. A gap of two has one order by colour. A larger gap
// leaves at least two stones of the same colour: never pick a permutation.
export function cachedSequence(g,before,rows){
 const last=rows.at(-1),base=g.current_states,target=last?.v,pose=before?.frame?.pose;
 // Limit this search to 5 through 64 observations within 30 seconds of an unmodified baseline
 // that exactly matches the recorded position.
 if(!g.minimal_initialized||g.status==='ended'||g.board_size!==19||
    g.prior_history_unknown&&!g.minimal_player_inferred||!pose?.corners||
    rows.length<5||rows.length>64||last.t-before.t>30000||target?.length!==361||
    before.observed||before.v.length!==361||!before.v.every((x,i)=>x===base[i]))return;
 const keys=[];
 // Collect only empty points that became black or white. Any lost stone or unresolved final point
 // makes this reconstruction unsafe.
 for(let k=0;k<361;k++){
  if(base[k]===target[k])continue;
  if(base[k]||!(target[k]===1||target[k]===2))return;
  keys.push(k);
 }
 // The move count comes from the net additions and must lie between 4 and 16 inclusive.
 if(keys.length<4||keys.length>16)return;
 const tail=rows.slice(-3);
 // Require three identical final boards with no weak rim flags and at least 100 ms between
 // successive views.
 if(!tail.every((r,i)=>!r.weakRim&&r.v.every((x,k)=>x===target[k])&&(!i||r.t-tail[i-1].t>=100)))return;
 const ids=new Set(),hashes=new Set(),proof=[],outliers=new Set(),order=[],usable=[];
 let prev,level=0,record=g,previousBoard=base;
 for(const r of [before,...rows]){
  const f=r.frame,p=f?.pose,id=r.photo?.id,h=f?.fingerprint;
  // Check photo identity and timing across the baseline and every row, including rows later
  // discarded as noisy or incomplete.
  if(!h||h!==r.photo.sha256||!id||ids.has(id)||hashes.has(h)||f.photoId&&f.photoId!==id||
     r.v?.length!==361||!Number.isFinite(r.t)||prev&&(!(r.t>prev.t)||r.t-prev.t>5000)||
     f.receivedAt&&Date.parse(f.receivedAt)!==r.t||r.observed)return;
  ids.add(id);hashes.add(h);prev=r;
  // A frame without corners is allowed only if all 361 points are unknown. Any visible point
  // requires a matching grid.
  if(p?.corners){
   if(p.width!==pose.width||p.height!==pose.height||p.corners.length!==4||!sameGrid(pose.corners,p.corners))return;
  }else if(!r.v.every(x=>x===-1))return;
  if(r===before)continue;
  // A single transient outside the final position is not a witness.
  // A repeated contradiction or a conflicting order stops recovery.
  let noisy=false,partial=false;
  for(let i=0;i<361;i++){
   const x=r.v[i];
   if(x===-1){partial=true;continue;}
   if(x!==0&&x!==1&&x!==2)return;
   // Track contradictions by intersection across the entire window. A second contradiction at the
   // same point aborts recovery.
   if((base[i]&&x!==base[i])||(x&&x!==target[i])){
    if(outliers.has(i))return;
    outliers.add(i);noisy=true;
   }
  }
  // Discard the entire noisy row, including any otherwise useful timing evidence at unaffected
  // intersections.
  if(noisy)continue;
  usable.push(r);
  // A visible empty point can disprove an earlier addition even when the rest of this frame is
  // incomplete or the rim is unreliable.
  if(keys.some(k=>previousBoard[k]&&r.v[k]===0))return;
  if(partial||r.weakRim)continue;
  const added=keys.filter(k=>r.v[k]&&!previousBoard[k]);
  if(!added.length)continue;
  // Two new stones can be ordered by turn only when their colors differ. Three or more leave at
  // least one same-color pair unresolved.
  if(added.length>2||added.length===2&&target[added[0]]===target[added[1]])return;
  while(added.length){
   const color=record.player_to_move==='B'?1:2;
   const j=added.findIndex(k=>target[k]===color);
   if(j<0)return;
   const [k]=added.splice(j,1);
   try{record=appendMove(record,coordinate(k,19));}catch{return;}
   // After each legal placement, compare all points with the preceding board. A capture would
   // change another point and fail this check.
   if(!record.current_states.every((x,i)=>x===(i===k?color:previousBoard[i])))return;
   previousBoard=record.current_states;order.push(k);level++;
  }
  proof.push(r);
 }
 // Require both the expected number of placements and exact final board equality before checking
 // intermediate observations.
 if(level!==keys.length||!target.every((x,k)=>x===record.current_states[k]))return;
 // A partial observation never selects an order, but can refute it.
 let depth=0;
 for(const r of usable){
  // Carry the deepest visible move forward across frames. Every earlier point must remain occupied
  // or unknown once that depth is reached.
  for(let i=0;i<order.length;i++)if(r.v[order[i]]>0)depth=Math.max(depth,i+1);
  for(let i=0;i<depth;i++)if(r.v[order[i]]===0)return;
 }
 const evidence=[...new Set([...proof,...tail].map(r=>r.photo.id))];
 return {kind:'move',reason:'cache-replay',record,move:record.moves.at(-1)[1],evidence,at:last.t};
}
