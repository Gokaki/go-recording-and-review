// Test whether changes at individual intersections support an ordered sequence of legal moves.
import {coordinate,appendMove,singleMoveCandidates} from './game.mjs';
import {sameGrid} from './local-board.mjs';

// For a run without captures the final board constrains every intermediate
// position. A stone's colour alone never establishes move order.
export function chronologicalRun(game,before,rows){
 const last=rows.at(-1),pose=before?.frame.pose;
 // Anchor the replay to the saved position and reject an ending with any unreadable intersection.
 if(!pose?.corners||!last||last.v.includes(-1)||!before.v.every((x,i)=>x===game.current_states[i]))return;
 const same=(a,b)=>a.every((x,i)=>x===b[i]);
 if(rows.length<3||!same(rows.at(-2).v,last.v))return;
 // Empty points may acquire stones, but every occupied point must keep its color.
 const subset=(a,b)=>a.every((x,i)=>x===0||x===b[i]);
 if(!subset(before.v,last.v))return;
 const size=v=>v.reduce((s,x)=>s+(x>0),0);
 const start=size(before.v),end=size(last.v);
 // Reserve one row for repeat confirmation of the final position and require at least two
 // additions.
 if(end-start<2||end-start>rows.length-1)return;
 return fullRun(game,before,rows,last,pose,same,subset,size,start,end)??partialRun(game,before,rows,last,pose,start,end);
}
function fullRun(game,before,rows,last,pose,same,subset,size,start,end){
 const stages=new Map(),hashes=new Set([before.frame.fingerprint]),ids=new Set([before.photo.id]);
 let level=start,previous=before.t,discarded=null;
 for(const [idx,raw] of rows.entries()){
  let r=raw;
  // Check time before filtering frames so even a discarded row must advance the clock by at most
  // ten seconds.
  if(!(r.t>previous)||r.t-previous>10000)return;
  previous=r.t;
  // A shadow can suppress the label while the same disc is still visible.
  // Only repair one old stone bracketed by independent matching views.
  if(!r.v.includes(-1)&&!subset(before.v,r.v)){
   const k=before.v.findIndex((x,i)=>x&&r.v[i]===0);
   const prev=rows[idx-1]??before,next=rows[idx+1],stone=before.v[k];
   // Both neighbors must agree within 18 intensity units of the suspect center. The suspect frame
   // must retain at least 16 units of contrast in the expected direction.
   if(k>=0&&next&&[prev,next].every(q=>q.v[k]===stone&&q.frame.fingerprint&&
      q.frame.fingerprint!==r.frame.fingerprint&&q.photo.id!==r.photo.id&&
      Math.abs(q.centers?.[k]-r.centers?.[k])<=18)&&
      prev.frame.fingerprint!==next.frame.fingerprint&&
      (stone===1?1:-1)*r.contrast?.[k]>=16){
    const v=r.v.slice();v[k]=stone;
    if(subset(before.v,v))r={...r,v};
   }
  }
  if(r.v.includes(-1)){
   // Only bridge a temporarily obscured, previously occupied point.
   // Both later complete boards must still contain that exact stone.
   const unknown=[];
   r.v.forEach((v,k)=>{if(v<0)unknown.push(k);});
   // Skip the row unless its sole unknown covers an original stone that survives at the same point.
   if(unknown.length!==1||!before.v[unknown[0]]||last.v[unknown[0]]!==before.v[unknown[0]])continue;
   const v=r.v.slice();v[unknown[0]]=before.v[unknown[0]];
   r={...r,v};
  }
  const p=r.frame.pose,h=r.frame.fingerprint;
  if(!p?.corners||p.width!==pose.width||p.height!==pose.height||!sameGrid(pose.corners,p.corners))return;
  // Count each photo ID and fingerprint at most once, including the baseline image.
  if(!h||!r.photo.id||h!==r.photo.sha256||hashes.has(h)||ids.has(r.photo.id))continue;
  hashes.add(h);ids.add(r.photo.id);
  if(!subset(before.v,r.v)||!subset(r.v,last.v)){
   // A one-frame shadow can disappear. Reject sustained contradictions.
   // Ignore a frame missing four or more original stones before comparing individual
   // contradictions.
   if(before.v.filter((x,k)=>x&&!r.v[k]).length>=4)continue;
   if(discarded&&discarded.v.some((x,i)=>x===r.v[i]&&
     ((before.v[i]&&x!==before.v[i])||(x&&x!==last.v[i]))))return;
   discarded=r;continue;
  }
  discarded=null;
  const n=size(r.v);
  // After two views at this count, tolerate one subset missing exactly one stone without lowering
  // the accepted count.
  if(n===level-1&&stages.get(level)?.length>=2&&subset(r.v,stages.get(level)[0].v)){
   if(stages.get(level).rollback)return;
   stages.get(level).rollback=true;continue;
  }
  if(n<level||n>level+1)return;
  if(n===start)continue;
  if(n>level){level=n;stages.set(n,[]);}
  const group=stages.get(n);
  // Equal stone counts must describe identical positions. A shifted stone invalidates the stage.
  if(group.length&&!same(group[0].v,r.v))return;
  group.push(r);
 }
 const final=stages.get(end);
 // The final stage needs two accepted observations spanning at least 100 ms.
 if(!final||final.length<2||final.at(-1).t-final[0].t<100)return;
 let base=game;
 const evidence=[];
 for(let i=start+1;i<=end;i++){
  const group=stages.get(i),r=group[0],v=Array.from(r.v);
  const moves=singleMoveCandidates(base,v);
  if(moves.length!==1)return;
  const k=v.findIndex((x,j)=>x!==base.current_states[j]),sign=v[k]===1?1:-1;
  const support=[...group,...(stages.get(i+1)??[]),...(stages.get(i+2)??[])];
  // Compare several earlier views of empty wood with the new disc.
  // This also handles star points and a hand crossing the first observation.
  const refs=[before,...(stages.get(i-1)??[]),...(stages.get(i-2)??[])];
  // Normalize darkening for black and brightening for white. Accept 16 units of local contrast or
  // a 24-unit change from any reference.
  const seen=support.filter(x=>x.v[k]===v[k]&&x.centers&&x.contrast&&
   (sign*x.contrast[k]>=16||refs.some(u=>sign*(u.centers?.[k]-x.centers[k])>=24)));
  // A stable pair must be at least 100 ms apart and differ by at most 18 center intensity units.
  const stable=seen.some(x=>seen.some(y=>y.t-x.t>=100&&Math.abs(y.centers[k]-x.centers[k])<=18));
  if(!stable){
   // Without a stable pair, require four sightings over at least one second, each at least 10 units
   // beyond every reference in the expected direction.
   const persistent=support.filter(x=>x.t>=r.t&&x.v[k]===v[k]&&sign*x.contrast?.[k]>0&&
     refs.every(u=>sign*(u.centers?.[k]-x.centers?.[k])>=10));
   if(persistent.length<4||persistent.at(-1).t-persistent[0].t<1000)return;
  }
  base=appendMove(base,moves[0]);
  evidence.push(r.photo.id);
 }
 evidence.push(final.at(-1).photo.id);
 return {kind:'move',reason:'cache-replay',move:base.moves.at(-1)[1],record:{...base,minimal_initialized:true,minimal_player_inferred:true},evidence};
}

// Compare each new intersection independently when a shadow affects
// unrelated stones. Require an observation of every intermediate step.
function partialRun(game,before,rows,last,pose,start,end){
 // Limit pointwise recovery to 24 additions and 600 input rows.
 if(end-start>24||rows.length>600)return;
 const keys=[];
 last.v.forEach((x,k)=>{if(x&&!before.v[k])keys.push(k);});
 const ids=new Set([before.photo.id]),hashes=new Set([before.frame.fingerprint]);
 const valid=[];let time=before.t;
 for(const r of rows){
  if(!(r.t>time)||r.t-time>10000)return;
  time=r.t;
  const p=r.frame.pose,h=r.frame.fingerprint;
  if(!r.centers||!r.contrast||!p?.corners||!h||h!==r.photo.sha256||!r.photo.id||
    ids.has(r.photo.id)||hashes.has(h)||pose.width!==p.width||pose.height!==p.height||!sameGrid(pose.corners,p.corners))continue;
  ids.add(r.photo.id);hashes.add(h);
  let errors=0;
  // Count each unreadable or contradictory intersection once. The fourth error disqualifies the
  // frame.
  for(let k=0;k<361&&errors<4;k++){
   if(r.v[k]<0||(before.v[k]&&before.v[k]!==r.v[k])||(r.v[k]&&last.v[k]!==r.v[k]))errors++;
  }
  if(errors<=3)valid.push(r);
 }
 // Both original closing frames must survive filtering and be at least 100 ms apart.
 if(valid.length<keys.length+1||valid.at(-1)!==last||valid.at(-2)!==rows.at(-2)||last.t-valid.at(-2).t<100)return;
 const penultimate=valid.at(-2);
 if(keys.some(k=>penultimate.v[k]!==last.v[k])||
    penultimate.v.some((x,k)=>before.v[k]&&x>=0&&x!==before.v[k]))return;
 const ordered=[];
 for(const k of keys){
  const sign=last.v[k]===1?1:-1;
  const views=valid.filter(r=>r.v[k]===last.v[k]&&(sign*r.contrast[k]>=5||sign===-1&&r.centers[k]>=230&&r.centers[k]-before.centers?.[k]>=18)&&sign*(before.centers?.[k]-r.centers[k])>=12);
  // Look ahead up to four qualifying sightings for a center value within 24 units after 100 to
  // 4000 ms.
  const first=views.find((r,i)=>views.slice(i+1,i+5).some(q=>q.t-r.t>=100&&q.t-r.t<=4000&&Math.abs(r.centers[k]-q.centers[k])<=24));
  // An unknown on previously empty wood needs a clear empty reading within 2.5 seconds while all
  // candidate points retain their labels.
  if(!first||first.v.some((x,j)=>x<0&&!before.v[j]&&!valid.some(q=>q.t>first.t&&q.t-first.t<=2500&&q.v[j]===0&&q.v[k]===last.v[k]&&keys.every(i=>q.v[i]===first.v[i]))))return;
  ordered.push({k,first});
 }
 ordered.sort((a,b)=>a.first.t-b.first.t);
 let base=game;
 const evidence=[];
 for(const {k,first} of ordered){
  // Reject a proposed step if any other candidate point disagrees with the position reached so
  // far.
  if(keys.some(j=>j!==k&&first.v[j]!==base.current_states[j]))return;
  const v=Array.from(base.current_states);v[k]=last.v[k];
  const opts=singleMoveCandidates(base,v);
  if(opts.length!==1)return;
  base=appendMove(base,opts[0]);evidence.push(first.photo.id);
 }
 evidence.push(last.photo.id);
 return {kind:'move',reason:'cache-replay',move:base.moves.at(-1)[1],record:{...base,minimal_initialized:true,minimal_player_inferred:true},evidence};
}

// Verify each changed intersection on its own timeline. Other points can
// become visible later, including after the opponent has replied.
export function localSequence(game,before,rows){
 const last=rows.at(-1),pose=before?.frame.pose,base=game.current_states;
 if(!pose?.corners||!before.centers||rows.length<3||!last.centers||
    !before.v.every((x,k)=>x===base[k]))return;
 const recent=rows.slice(-5);
 const keys=[];
 for(let k=0;k<base.length;k++){
  const x=last.v[k];
  if(x>0&&x!==base[k]){
   if(base[k]||recent.filter(r=>r.v[k]===x).length<2)return;
   keys.push(k);
  }
 }
 if(!keys.length||keys.length>rows.length-1)return;
 // Let ordinary confirmation finish first. Use local recovery once the
 // new stones have persisted through a lull, not during a fast exchange.
 const stable=rows.slice(-8);
 // The last eight rows must include at least six observations spanning two seconds and five
 // matching labels per new stone.
 if(stable.length<6||last.t-stable[0].t<2000||
    keys.some(k=>stable.filter(r=>r.v[k]===last.v[k]).length<5))return;
 const valid=[],ids=new Set([before.photo.id]),hashes=new Set([before.frame.fingerprint]);
 let t=before.t;
 for(const r of rows){
  if(r.t<=t||r.t-t>10000)return;
  t=r.t;
  const p=r.frame.pose,h=r.frame.fingerprint;
  if(!r.centers||!r.contrast||!p?.corners||p.width!==pose.width||p.height!==pose.height||
     !h||h!==r.photo.sha256||!r.photo.id||ids.has(r.photo.id)||hashes.has(h)||!sameGrid(pose.corners,p.corners))continue;
  ids.add(r.photo.id);hashes.add(h);valid.push(r);
 }
 if(valid.at(-1)!==last||valid.length<3)return;
 const end=valid.slice(-5),order=[];
 for(const k of keys){
  const x=last.v[k],sign=x===1?1:-1;
  // Require an 18-unit center change even when a white center at or above 230 substitutes for
  // local contrast.
  const visible=r=>r.v[k]===x&&sign*(before.centers[k]-r.centers[k])>=18&&
   (sign*r.contrast[k]>=5||(x===2&&r.centers[k]>=230));
  const views=valid.filter(visible);
  // Each addition needs three qualifying sightings overall, including two in the last five valid
  // frames.
  if(views.length<3||end.filter(visible).length<2)return;
  const first=views.find((r,i)=>views.slice(i+1,i+5).some(q=>q.t-r.t>=100&&q.t-r.t<=5000&&Math.abs(q.centers[k]-r.centers[k])<=26));
  if(!first)return;
  order.push({k,first});
 }
 order.sort((a,b)=>a.first.t-b.first.t);
 let g=game;
 for(const {k,first} of order){
  if(keys.some(j=>j!==k&&first.v[j]!==g.current_states[j]))return;
  const move=coordinate(k,g.board_size);
  try{g=appendMove(g,move);}catch{return;}
  if(g.current_states[k]!==last.v[k])return;
 }
 // Check removals predicted by the rules and all visible unchanged points.
 for(let k=0;k<base.length;k++){
  const x=g.current_states[k];
  if(last.v[k]>=0&&last.v[k]!==x)return;
  let hits=0,conflicts=0;
  for(const r of end)if(r.v[k]===x)hits++;else if(r.v[k]>=0)conflicts++;
  // Re-associate a weak observation only to a stone already there
  // which survives the complete legal sequence. Never infer a capture.
  if(!hits&&!conflicts&&x&&x===base[k]){
   const ref=before.centers[k];
   if((x===1?ref<=85:ref>=206)&&end.filter(r=>Math.abs(r.centers[k]-ref)<=18).length>=3)continue;
  }
  // Changed points need two matches. Two or more conflicts defeat a tie or a minority of matches.
  if(!hits||conflicts>=2&&hits<=conflicts||base[k]!==x&&hits<2)return;
 }
 return {kind:'move',reason:'cache-replay',move:g.moves.at(-1)[1],record:{...g,minimal_initialized:true,minimal_player_inferred:true},
  evidence:[...new Set([...order.map(o=>o.first.photo.id),...end.map(r=>r.photo.id)])]};
}

// The hand can move across a different part of the board after a play.
// Look for a persistent, high contrast placement with at least one view
// showing its legal result. All removals must be independently visible.
export function sustainedPlacement(game,before,rows){
 const pose=before?.frame.pose,base=game.current_states;
 if(!pose?.corners||!before.centers||rows.length<5||!before.v.every((x,k)=>x===base[k]))return;
 const five=rows.slice(-5),first=five[0],last=five[4],color=game.player_to_move==='B'?1:2;
 // The five-frame window must span 350 to 6000 ms and start no more than 30 seconds after the
 // baseline.
 if(!first.centers||!last.centers||last.t-first.t<350||last.t-first.t>6000||first.t-before.t>30000)return;
 let k=-1;
 // Exactly one previously empty point may show the expected color at both ends of the window.
 for(let i=0;i<base.length;i++)if(!base[i]&&first.v[i]===color&&last.v[i]===color){
  if(k!==-1)return;
  k=i;
 }
 if(k<0)return;
 const sign=color===1?1:-1;
 // Every frame must show at least 24 units of signed contrast and a 28-unit center shift while
 // staying within 20 units of the first reading.
 if(!five.every(r=>r.v[k]===color&&r.centers&&r.contrast&&sign*r.contrast[k]>=24&&
    sign*(before.centers[k]-r.centers[k])>=28&&Math.abs(r.centers[k]-first.centers[k])<=20&&
    r.frame.pose?.corners&&r.frame.pose.width===pose.width&&r.frame.pose.height===pose.height&&
    sameGrid(pose.corners,r.frame.pose.corners)&&r.photo.id&&r.frame.fingerprint&&r.photo.sha256===r.frame.fingerprint))return;
 const sources=[before,...five];
 if(new Set(sources.map(r=>r.photo.id)).size!==6||new Set(sources.map(r=>r.frame.fingerprint)).size!==6)return;
 const move=coordinate(k,game.board_size);
 let next;
 try{next=appendMove(game,move);}catch{return;}
 const target=next.current_states;
 if(target[k]!==color)return;
 // A complete local witness before the occlusion must agree everywhere
 // except at previously occupied, unchanged, photometrically stable points.
 if(!first.v.every((x,i)=>x===target[i]||(x<0&&base[i]&&target[i]===base[i]&&
    (Math.abs(first.centers[i]-before.centers[i])<=16||
     ((base[i]===1?first.centers[i]<=80:first.centers[i]>=215)&&
      rows.slice(-12,-5).filter(r=>r.centers&&r.frame.pose?.corners&&sameGrid(pose.corners,r.frame.pose.corners)&&
       Math.abs(first.centers[i]-r.centers[i])<=12).length>=3)))))return;
 for(let i=0;i<base.length;i++){
  // Require three direct observations of each changed point, including every intersection emptied
  // by capture.
  if(base[i]!==target[i]&&five.filter(r=>r.v[i]===target[i]).length<3)return;
  if(!base[i]&&i!==k&&five.filter(r=>r.v[i]>0).length>=2)return;
  if(base[i]===target[i]&&base[i]&&five.every(r=>r.v[i]===0))return;
 }
 return {kind:'move',reason:'cache-replay',record:next,move,evidence:five.map(r=>r.photo.id)};
}

// Reconstruct a stable position from independent observations. A single
// false empty between two sightings need not erase a stone's first sighting.
export function stableRun(game,before,rows){
 const base=game.current_states,p=before?.frame.pose,last=rows.at(-1);
 if(!p?.corners||!before.centers||!last?.centers||rows.length<5||
    !last.frame.pose?.corners||!sameGrid(p.corners,last.frame.pose.corners))return;
 const valid=[],ids=new Set([before.photo.id]),hashes=new Set([before.frame.fingerprint]);
 // Scan backward so the most recent usable copy of each photo gets the vote.
 for(let j=rows.length-1;j>=0;j--){
  const r=rows[j],q=r.frame.pose,h=r.frame.fingerprint;
  if(!r.centers||!r.contrast||!q?.corners||!r.photo.id||!h||h!==r.photo.sha256||
     q.width!==p.width||q.height!==p.height||!sameGrid(p.corners,q.corners)||
     ids.has(r.photo.id)||hashes.has(h))continue;
  ids.add(r.photo.id);hashes.add(h);valid.push(r);
  if(valid.length===5)break;
 }
 // The five selected views must include the latest row and span 400 to 8000 ms.
 if(valid.length<5||valid[0]!==last||last.t-valid[4].t>8000||last.t-valid[4].t<400)return;
 const changes=[],target=base.slice();
 for(let k=0;k<base.length;k++){
  const votes=[0,0,0];
  for(const r of valid)if(r.v[k]>=0)votes[r.v[k]]++;
  if(votes[base[k]]>=3){
   if(last.v[k]>0&&last.v[k]!==base[k])return;
   continue;
  }
  const x=votes.findIndex(n=>n>=3);
  if(x<0){
   // Without a majority, keep the original state only if at least one vote supports it and no vote
   // contradicts it.
   if(votes.every((n,i)=>i===base[k]||!n)&&votes[base[k]]>=1)continue;
   return;
  }
  // A changed majority must match the final label. Reject direct replacement of one stone color by
  // another.
  if(last.v[k]!==x||x&&base[k])return;
  target[k]=x;
  if(x)changes.push(k);
 }
 if(!changes.length||changes.length>rows.length)return;
 const order=[],evidence=new Set(valid.map(r=>r.photo.id));
 for(const k of changes){
  const x=target[k],sign=x===1?1:-1;
  const visible=r=>r.v[k]===x&&r.centers&&r.contrast&&sign*(before.centers[k]-r.centers[k])>=22&&
   (sign*r.contrast[k]>=5||(x===2?r.centers[k]>225:r.centers[k]<80));
  if(valid.filter(visible).length<3)return;
  let first,confirmed=false;
  for(const r of rows){
   // A shadow can mask the centre delta at onset. Require a strong
   // contrast change as well as the later independent centre votes.
   // A center shift of just 4 units can mark onset only with signed contrast of at least 45 and a
   // contrast increase of at least 35 in the expected direction.
   const onset=r.v[k]===x&&r.centers&&r.contrast&&before.contrast&&
    sign*(before.centers[k]-r.centers[k])>=4&&sign*r.contrast[k]>=45&&
    sign*(r.contrast[k]-before.contrast[k])>=35;
   if(!(visible(r)||onset)||!r.frame.pose?.corners||!sameGrid(p.corners,r.frame.pose.corners)||
      !r.photo.id||!r.frame.fingerprint||r.photo.sha256!==r.frame.fingerprint)continue;
   // Confirm the earlier candidate with a distinct photo and fingerprint 100 to 5000 ms later,
   // allowing 30 units of center drift.
   if(first&&first.photo.id!==r.photo.id&&first.frame.fingerprint!==r.frame.fingerprint&&
      r.t-first.t>=100&&r.t-first.t<=5000&&Math.abs(r.centers[k]-first.centers[k])<=30){
    confirmed=true;evidence.add(first.photo.id);evidence.add(r.photo.id);break;
   }
   first=r;
  }
  if(!confirmed)return;
  order.push({k,t:first.t});
 }
 order.sort((a,b)=>a.t-b.t);
 let record=game;
 for(let i=0;i<order.length;i++){
  if(order[i+1]?.t===order[i].t){
   // Only two opposite colors can share a timestamp. Three simultaneous candidates leave the order
   // unresolved.
   if(order[i+2]?.t===order[i].t||target[order[i].k]===target[order[i+1].k])return;
   // A preceding partial frame must distinguish the two placements.
   const a=order[i].k,b=order[i+1].k;
   const next=record.player_to_move==='B'?1:2;
   const [early,late]=target[a]===next?[a,b]:[b,a];
   // Within the preceding three seconds, find a separate image where the expected first point is
   // unreadable and the second is still empty.
   const partial=rows.find(r=>r.t<order[i].t&&order[i].t-r.t<3000&&r.v[early]===-1&&r.v[late]===0&&
    r.frame.pose?.corners&&sameGrid(p.corners,r.frame.pose.corners)&&r.photo.id&&
    r.frame.fingerprint&&r.photo.sha256===r.frame.fingerprint&&!hashes.has(r.frame.fingerprint));
   if(!partial)return;
   evidence.add(partial.photo.id);
   if(a!==early)[order[i],order[i+1]]=[order[i+1],order[i]];
  }
  const k=order[i].k;
  if(target[k]!== (record.player_to_move==='B'?1:2))return;
  try{record=appendMove(record,coordinate(k,game.board_size));}catch{return;}
 }
 // A neighbouring placement can change the classifier's label while
 // the original stone's centre and contrast remain unchanged.
 if(!record.current_states.every((x,k)=>{
  if(x===target[k])return true;
  // Allow a mismatch only when legal replay preserves an original stone that the vote marked
  // empty.
  if(!x||x!==base[k]||target[k]!==0)return false;
  const ref=before.centers[k],sign=x===1?1:-1;
  if(!(x===1?ref<=85:ref>=206))return false;
  const unchanged=r=>Math.abs(r.centers[k]-ref)<=18&&sign*r.contrast[k]>=24;
  // Require stable intensity and contrast in the latest view and at least three of five views,
  // with no opposing color label.
  return unchanged(last)&&valid.filter(unchanged).length>=3&&valid.every(r=>r.v[k]<=0||r.v[k]===x);
 }))return;
 return {kind:'move',reason:'cache-replay',move:record.moves.at(-1)[1],record:{...record,minimal_initialized:true,minimal_player_inferred:true},evidence:[...evidence]};
}
