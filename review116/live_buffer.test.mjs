// Check live buffer against the examples and assertions in this regression suite.
import test from 'node:test';
import assert from 'node:assert/strict';
import {captureBuffer} from '../app/src/main/assets/ui/capture-buffer.mjs';
import {BufferedRecorder} from '../app/src/main/assets/ui/buffered-recorder.mjs';
import {createGame,appendMove} from '../app/src/main/assets/ui/game.mjs';
// Calls from tick: setTimeout.
const tick=()=>new Promise(r=>setTimeout(r,5));
// Regression case: serial disk writes stay bounded and end drains in receipt order
test('serial disk writes stay bounded and end drains in receipt order',async()=>{
 const active={maxBytes:100,maxFrames:300,testLimit:9};
 let i=0,busy=0,max=0;
 const q=captureBuffer(active,async()=>{
  max=Math.max(max,++busy);await Promise.resolve();busy--;
  return {photo:{id:++i,bytes:1}};
 },4);
 assert.equal((await q.next()).photo.id,1);await tick();
 assert.equal(q.pending,4);assert.equal(i,5);
 for(let j=2;j<=6;j++)assert.equal((await q.next()).photo.id,j);
 await tick();active.stopped=true;
 assert.deepEqual((await q.close()).map(r=>r.photo.id),[7,8,9]);
 assert.equal(max,1);assert.equal(i,9);
});
// Regression case: capture error is delivered before a retry
test('capture error is delivered before a retry',async()=>{
 let i=0;
 const q=captureBuffer({maxFrames:3,maxBytes:50},async()=>++i===2?{error:'offline'}:{photo:{id:i,bytes:2}});
 assert.equal((await q.next()).photo.id,1);await tick();assert.equal(i,2);
 assert.equal((await q.next()).error,'offline');assert.equal((await q.next()).photo.id,3);
 await q.close();
});
const pose={width:320,height:240,corners:[[50,10],[250,10],[250,210],[50,210]]};
// Calls from texture: from.
const texture=states=>Int16Array.from(states,x=>x===1?80:x===2?-40:0);
// Calls from bridge: createGame, appendMove, read.
async function bridge(conflict=false,repeat=false,ghost=false){
 const g={...createGame({id:'short-gap'}),minimal_initialized:true};
 const r=new BufferedRecorder(g);
 let decision;
 for(const t of [-500,0,400,6000,6500,7000]){
  const hash=String(repeat&&t>=6000?6000:t);
  const states=t<0?g.current_states:appendMove(g,conflict&&t>=6000?'Q16':'D4').current_states;
  decision=await r.read(g,{id:hash},{states,contrast:texture(ghost?g.current_states:states)},{time:t,receivedAt:new Date(t).toISOString(),pose,photoId:hash,fingerprint:hash});
 }
 return decision;
}
// Regression case: same move with two independent images before and three after break
test('same move with two independent images before and three after break',async()=>{
 const d=await bridge();
 assert.equal(d.kind,'move');assert.equal(d.record.moves[0][1],'D4');
 assert.equal(d.gap.status,'confirmed');assert.equal(d.evidence.length,5);
});
// Regression case: changed board or repeated image cannot prove a missing move
test('changed board or repeated image cannot prove a missing move',async()=>{
 assert.ok(!(await bridge(false,false,true)).record);assert.ok(!(await bridge(true)).record);assert.ok(!(await bridge(false,true)).record);
});
// Calls from sequence: createGame, entries, read.
async function sequence(boards){
 const game={...createGame({id:'timeline'}),minimal_initialized:true};
 const rec=new BufferedRecorder(game);
 let d;
 for(const [i,board] of [game,...boards].entries()){
  const time=i*600,id='photo'+i;
  d=await rec.read(game,{id},{states:board.current_states,contrast:texture(board.current_states)},{time,pose,fingerprint:id,photoId:id,receivedAt:new Date(time).toISOString()});
 }
 return d;
}
// Regression case: recover a short sequence from original frames when the next stone arrived before the third sample
test('recover a short sequence from original frames when the next stone arrived before the third sample',async()=>{
 const base=createGame({id:'base'}),a=appendMove(base,'D4'),b=appendMove(a,'Q16'),c=appendMove(b,'D16');
 const d=await sequence([a,a,b,b,c,c,c]);
 assert.equal(d.reason,'cache-replay');assert.deepEqual(d.record.moves,c.moves);
 assert.equal(d.evidence.length,7);
 assert.ok(!(await sequence([a,a,c,c,c])).record);
 assert.ok(!(await sequence([a,b,b,c,c,c])).record);
 assert.ok(!(await sequence([b,b,a,a,c,c,c])).record);
});
import {guardLighting} from '../app/src/main/assets/ui/local-board.mjs';
// Regression case: a shadow boundary cannot corroborate a false black stone, real edge stones survive
test('a shadow boundary cannot corroborate a false black stone, real edge stones survive',()=>{
 const w=240,h=240,px=new Uint8ClampedArray(w*h*4);
 const corners=[[30,30],[210,30],[210,210],[30,210]],states=Array(361).fill(0);
 for(let i=0;i<19;i++)states[19*i+18]=1;
 states[180]=1;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const stone=Math.hypot(x-210,y-30-10*Math.round((y-30)/10))<=4;
  const val=stone?12:x<120?75:210;
  px.fill(val,(y*w+x)*4,(y*w+x)*4+4);
 }
 const safe=guardLighting(px,w,h,{states,corners});
 assert.equal(safe.states[180],-1);
 for(let i=0;i<19;i++)assert.equal(safe.states[19*i+18],1);
 assert.equal(states[180],1);
});

// Regression case: early display is tentative until a second independent, high contrast frame
test('early display is tentative until a second independent, high contrast frame',async()=>{
 const game={...createGame({id:'quick'}),minimal_initialized:true};
 const rec=new BufferedRecorder(game),target=appendMove(game,'D4').current_states;
 // Calls from feed: read, texture, from.
 const feed=(states,n,hash)=>rec.read(game,{id:String(n)},{states,contrast:texture(states),
  centers:Uint8Array.from(states,v=>v?40:190)},{time:n,receivedAt:new Date(n).toISOString(),fingerprint:hash,photoId:String(n),pose});
 await feed(game.current_states,0,'base');
 const a=await feed(target,500,'one');
 assert.equal(a.previewPoint,target.indexOf(1));assert.equal(a.record,undefined);
 assert.equal((await feed(target,700,'one')).record,undefined);
 const b=await feed(game.current_states,900,'back');
 assert.equal(b.previewPoint,undefined);assert.equal(b.record.moves.length,0);
 await feed(target,1300,'two');
 const c=await feed(target,1800,'three');
 assert.equal(c.reason,'confirmed-pair');assert.deepEqual(c.record.moves,[['B','D4']]);
});
// Regression case: a true adjacent white stone remains visible, only unchanged wood is filtered
test('a true adjacent white stone remains visible, only unchanged wood is filtered',async()=>{
 const game={...createGame({id:'neighbour'}),minimal_initialized:true};
 const r=new BufferedRecorder(game),centers=new Uint8Array(361).fill(190);
 const frame={time:0,receivedAt:new Date(0).toISOString(),pose,fingerprint:'0',photoId:'0'};
 await r.read(game,{id:'0'},{states:game.current_states,centers,contrast:texture(game.current_states)},frame);
 const v=game.current_states.slice();v[180]=1;v[181]=2;
 const next={states:v,centers:centers.slice(),contrast:texture(v)};
 next.centers[180]=40;next.centers[181]=236;
 const f={...frame,receivedAt:new Date(1100).toISOString()};
 assert.equal(r.checkNeighbour(game,next,f).states[181],2);
 next.centers[181]=191;next.contrast[181]=-3;
 assert.equal(r.checkNeighbour(game,next,f).states[181],0);
 assert.equal(next.states[181],2);
});

import {idleReplay} from '../app/src/main/assets/ui/idle-replay.mjs';
// Regression case: a missed move is reconstructed from stored photos after the live queue clears
test('a missed move is reconstructed from stored photos after the live queue clears',async()=>{
 const g={...createGame({id:'idle-queue'}),minimal_initialized:true};
 const r=new BufferedRecorder(g),goal=appendMove(g,'D4');
 for(let i=0;i<5;i++){
  const t=500*i,id='photo'+i;
  await r.read(g,{id,sha256:id},{states:i?Array(361).fill(-1):g.current_states},{time:t,receivedAt:new Date(t).toISOString(),pose,photoId:id,fingerprint:id});
 }
 const fetched=[];
 // Handle decode in live_buffer.test.
 const decode=async p=>{
  fetched.push(p.id);
  return {states:p.id==='photo0'?g.current_states:goal.current_states,photo_id:p.id,sha256:p.id,corners:pose.corners};
 };
 assert.equal(await idleReplay(g,r,()=>true,decode),undefined);
 assert.equal(fetched.length,0);
 await idleReplay(g,r,()=>fetched.length===2,decode);
 const hit=await idleReplay(g,r,()=>false,decode);
 assert.deepEqual(hit.decision.record.moves,goal.moves);
 assert.deepEqual(fetched,['photo0','photo1','photo2','photo3']);
 assert.equal(g.moves.length,0);
});
// Regression case: 600 queued photo references survive a delayed consumer in capture order
test('600 queued photo references survive a delayed consumer in capture order',async()=>{
 let i=0;
 const q=captureBuffer({maxFrames:700,maxBytes:700},async()=>({photo:{id:++i,bytes:1}}),600);
 assert.equal((await q.next()).photo.id,1);await tick();assert.equal(q.pending,600);
 for(let j=2;j<=700;j++)assert.equal((await q.next()).photo.id,j);
 assert.deepEqual(await q.close(),[]);
});

// Regression case: an unreadable photo does not disable later cached photos
test('an unreadable photo does not disable later cached photos',async()=>{
 const g={...createGame({id:'idle-queue'}),minimal_initialized:true};
 const r=new BufferedRecorder(g),goal=appendMove(g,'D4');
 for(let i=0;i<5;i++){
  const t=500*i,id='photo'+i;
  await r.read(g,{id,sha256:id},{states:i?Array(361).fill(-1):g.current_states},{time:t,receivedAt:new Date(t).toISOString(),pose,photoId:id,fingerprint:id});
 }
 const fetched=[];
 // Failure case in decode: unreadable
 const decode=async p=>{
  fetched.push(p.id);
  if(p.id==='photo1')throw new Error('unreadable');
  return {states:p.id==='photo0'?g.current_states:goal.current_states,photo_id:p.id,sha256:p.id,corners:pose.corners};
 };
 assert.equal(await idleReplay(g,r,()=>true,decode),undefined);
 assert.equal(fetched.length,0);
 await idleReplay(g,r,()=>fetched.length===2,decode);
 const hit=await idleReplay(g,r,()=>false,decode);
 assert.deepEqual(hit.decision.record.moves,goal.moves);
 assert.deepEqual(fetched,['photo0','photo1','photo2','photo3','photo4']);
 assert.equal(g.moves.length,0);
});
