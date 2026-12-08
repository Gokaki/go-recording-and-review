import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createGame,appendMove,replay,coordinate} from '../app/src/main/assets/ui/game.mjs';
import {MinimalAnalysisQueue,formatMinimalAnalysis,minimalAnalysisPrefix} from '../app/src/main/assets/ui/minimal-analysis.mjs';
import {HISTORY_ENGINE} from '../app/src/main/assets/ui/history-analysis.mjs';

const receipt=JSON.parse(readFileSync(new URL('./history_native_receipt_20261201.json',import.meta.url)));
const fixture=receipt.original_game_request.record;
const flush=()=>new Promise(resolve=>setImmediate(resolve));
function deferred(){let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};}
function game(id='d523a5df-02d6-48e6-a460-2299ae8e1345'){
 let g=createGame({id,board_size:9,rules:'japanese',komi:6.5});
 for(const move of ['D4','F6','D6'])g=appendMove(g,move);
 return {...g,revision:7};
}
let nextId=0;
const ids=()=>`minimal-test-${++nextId}`;
// Controlled envelope; search statistics derive from the retained real reply.
function response(body,alter=()=>{}){
 const r=body.record,a=structuredClone(receipt.after_cancellation_response.analyses[0]);
 const requestId='wire-'+body.query_id;
 a.id=requestId;a.turnNumber=body.selected_turn;
 a.rootInfo.currentPlayer=replay(r.initial_states,r.moves,r.board_size,r.initial_player,r.rules).player_to_move;
 a.moveInfos=[{move:'A1',order:0,winrate:.6,scoreLead:1.5,visits:12,pv:['A1','B1']}];
 const result={record_id:r.id,record_revision:r.revision,selected_turn:body.selected_turn,query_id:body.query_id,
  request_id:requestId,engine_model:HISTORY_ENGINE.model,engine_model_sha256:HISTORY_ENGINE.sha256,
  value_perspective:'BLACK',input_mode:body.analysis_origin?'automatic-game-history':'reviewed-game-history',
  ...(body.analysis_origin?{analysis_origin:body.analysis_origin}:{}),
  input_request:{id:requestId,boardXSize:r.board_size,boardYSize:r.board_size,rules:r.rules,komi:r.komi,
   initialPlayer:r.initial_player,initialStones:r.initial_states.flatMap((c,i)=>c?[[c===1?'B':'W',coordinate(i,r.board_size)]]:[]),
   moves:structuredClone(r.moves),analyzeTurns:[body.selected_turn],maxVisits:32,overrideSettings:{reportAnalysisWinratesAs:'BLACK'}},analyses:[a]};
 alter(result);return result;
}

test('unchanged retained real b18 replies keep Black values with either next player',()=>{
 for(const name of ['selected_pass_response','after_cancellation_response']){
  const body=receipt[name],before=JSON.stringify(body);
  const ticket={record:fixture,record_revision:fixture.revision,selected_turn:body.selected_turn,query_id:body.query_id};
  const summary=formatMinimalAnalysis(ticket,body),root=body.analyses[0].rootInfo;
  assert.equal(summary.blackScoreLead,root.scoreLead);assert.equal(summary.blackWinrate,root.winrate);
  assert.equal(summary.nextPlayer,root.currentPlayer);assert.equal(summary.whiteWinrate,1-root.winrate);
  assert.equal(summary.recommendedMove,body.analyses[0].moveInfos.find(m=>m.order===0).move);
  assert.equal(summary.moveLoss,null);assert.equal(summary.visits,root.visits);
  assert.equal(JSON.stringify(body),before);
 }
});

test('format rejects altered envelope, model, perspective, history and final statistics',()=>{
 const original=receipt.after_cancellation_response,ticket={record:fixture,record_revision:7,selected_turn:3,query_id:original.query_id};
 for(const corrupt of [b=>b.record_id='other',b=>b.record_revision++,b=>b.selected_turn--,b=>b.query_id='other',
  b=>b.engine_model_sha256='other',b=>b.value_perspective='WHITE',b=>b.input_request.moves.pop(),
  b=>b.analyses[0].rootInfo.currentPlayer='B',b=>b.analyses[0].rootInfo.winrate=NaN,
  b=>b.analyses[0].rootInfo.visits=0,b=>b.analyses[0].isDuringSearch=true,
  b=>b.analyses[0].moveInfos[0].pv=['A1']]){
  const bad=structuredClone(original);corrupt(bad);assert.throws(()=>formatMinimalAnalysis(ticket,bad));
 }
});

test('queue is immediate, serialized, deduplicated and snapshots a real move prefix',async()=>{
 const requests=[],updates=[],g=game(),before=structuredClone(g);
 const q=new MinimalAnalysisQueue({allocateId:ids,request:body=>{const d=deferred();requests.push({body,...d});return d.promise;},onUpdate:u=>updates.push(u)});
 const initial=q.enqueue(g,1);assert.equal(initial.status,'queued');assert.equal(requests.length,0);
 q.enqueue(g,1);q.enqueue(g,2);await flush();assert.equal(requests.length,1);
 assert.equal(requests[0].body.record.moves.length,1);assert.equal(requests[0].body.selected_turn,1);
 assert.equal(requests[0].body.record.reviewed,false);assert.equal(requests[0].body.analysis_origin,'automatic-recording');
 assert.equal('observations' in requests[0].body.record,false);
 assert.deepEqual(g,before);
 requests[0].resolve(response(requests[0].body));await flush();assert.equal(requests.length,2);
 requests[1].resolve(response(requests[1].body));await q.whenIdle();
 assert.equal(q.get(g,1).status,'complete');assert.equal(q.get(g,2).status,'complete');
 const later={...appendMove(g,'F4'),revision:8};q.enqueue(later,1);await q.whenIdle();assert.equal(requests.length,2);
 assert.equal(q.get(later,1).prefix,minimalAnalysisPrefix(g,1));
 const s=q.get(later,1);s.summary.pv.push('pass');assert.notDeepEqual(s.summary.pv,q.get(g,1).summary.pv);
 assert.equal(updates.filter(u=>u.status==='complete'&&u.turn===1).length,1);
});

test('switching games cancels old work and old completion never updates the new game',async()=>{
 const requests=[],updates=[],cancelled=[];
 const q=new MinimalAnalysisQueue({allocateId:ids,request:body=>{const d=deferred();requests.push({body,...d});return d.promise;},cancel:id=>cancelled.push(id),onUpdate:u=>updates.push(u)});
 const a=game(),b=game('00000000-0000-4000-8000-000000000002');
 q.enqueue(a,1);q.enqueue(a,2);await flush();q.setGame(b);q.enqueue(b,1);const mark=updates.length;
 assert.equal(cancelled.length,1);requests[0].resolve(response(requests[0].body));await flush();
 assert.equal(requests.length,2);assert.equal(requests[1].body.record.id,b.id);
 requests[1].resolve(response(requests[1].body));await q.whenIdle();
 assert(updates.slice(mark).every(u=>u.gameId===b.id));assert.equal(q.get(a,1).status,'cancelled');
 q.setGame(null);assert.equal(q.enqueue(a,1).status,'ignored');assert.equal(requests.length,2);
});

test('a history correction rejects an old same-game reply; valid earlier prefix stays reusable',async()=>{
 const requests=[],updates=[],g=game();
 const q=new MinimalAnalysisQueue({allocateId:ids,request:body=>{const d=deferred();requests.push({body,...d});return d.promise;},onUpdate:u=>updates.push(u)});
 q.enqueue(g,2);await flush();
 const corrected=game(),moves=[['B','D4'],['W','A9']];
 const state=replay(corrected.initial_states,moves,9,'B','japanese');
 Object.assign(corrected,{moves,current_states:state.states,player_to_move:state.player_to_move,revision:8});
 q.setGame(corrected);q.enqueue(corrected,2);requests[0].resolve(response(requests[0].body));await flush();
 assert.equal(updates.filter(u=>u.status==='complete').length,0);
 requests[1].resolve(response(requests[1].body));await q.whenIdle();assert.equal(q.get(corrected,2).status,'complete');
});

test('errors do not mutate a game, retry uses a new query, and callback failures do not block the queue',async()=>{
 const g=game(),before=structuredClone(g),calls=[];
 const q=new MinimalAnalysisQueue({allocateId:ids,onUpdate(){throw Error('View callback failed');},request:async body=>{calls.push(body);if(calls.length===1)throw Error('Network unavailable');return response(body);}});
 q.enqueue(g,1);await q.whenIdle();assert.equal(q.get(g,1).status,'error');assert.deepEqual(g,before);
 q.retry(g,1);await q.whenIdle();assert.equal(q.get(g,1).status,'complete');assert.notEqual(calls[0].query_id,calls[1].query_id);
});

test('a timed-out request cannot replace the next result, and allocation timeout sends no later request',async()=>{
 const late=deferred(),calls=[],cancelled=[];
 const q=new MinimalAnalysisQueue({allocateId:ids,timeoutMs:15,cancel:id=>cancelled.push(id),request:body=>{calls.push(body);return calls.length===1?late.promise:Promise.resolve(response(body));}});
 const g=game();q.enqueue(g,1);q.enqueue(g,2);await q.whenIdle();
 assert.equal(q.get(g,1).status,'error');assert.equal(q.get(g,2).status,'complete');assert.equal(cancelled.length,1);
 late.resolve(response(calls[0]));await flush();assert.equal(q.get(g,1).status,'error');
 const allocation=deferred();let sent=0;
 const held=new MinimalAnalysisQueue({allocateId:()=>allocation.promise,timeoutMs:10,request:async body=>{sent++;return response(body);}});
 held.enqueue(g,1);await held.whenIdle();allocation.resolve('allocated-too-late');await flush();assert.equal(sent,0);
});

test('automatic reply mode is checked; genuinely reviewed records retain their manual mode',async()=>{
 const g=game(),q=new MinimalAnalysisQueue({allocateId:ids,request:async body=>response(body,b=>b.input_mode='reviewed-game-history')});
 q.enqueue(g,1);await q.whenIdle();assert.equal(q.get(g,1).status,'error');
 let request;
 const manual=new MinimalAnalysisQueue({allocateId:ids,request:async body=>{request=body;return response(body);}});
 manual.enqueue({...g,reviewed:true},1);await manual.whenIdle();
 assert.equal(request.record.reviewed,true);assert.equal('analysis_origin' in request,false);assert.equal(manual.get(g,1).status,'complete');
});

test('bounded pending queue reports analysis-only failure, and dispose suppresses all late callbacks',async()=>{
 const held=deferred(),updates=[],q=new MinimalAnalysisQueue({allocateId:ids,maxPending:1,request:()=>held.promise,onUpdate:u=>updates.push(u)}),g=game();
 q.enqueue(g,1);const full=q.enqueue(g,2);assert.equal(full.status,'error');assert.match(full.error,/recording can continue/);
 await flush();q.dispose();const before=updates.length;held.resolve({});await q.whenIdle();assert.equal(updates.length,before);
});

test('cache snapshots restore only matching history and approved model statistics',async()=>{
 const g=game(),q=new MinimalAnalysisQueue({allocateId:ids,request:async body=>response(body)});
 q.enqueue(g,1);await q.whenIdle();const saved=q.snapshot(g);
 let calls=0;const restored=new MinimalAnalysisQueue({allocateId:ids,request:async body=>{calls++;return response(body);},cached:saved});
 restored.setGame(g);assert.equal(restored.get(g,1).status,'complete');restored.enqueue({...g,revision:8},1);await restored.whenIdle();assert.equal(calls,0);
 const corruptions=[x=>x.prefix+='x',x=>x.summary.modelSha256='bad',x=>x.summary.blackWinrate=2,x=>x.summary.pv=['Z99'],x=>x.summary.gameId='other',x=>x.summary.inputMode='reviewed-game-history'];
 for(const corrupt of corruptions){const item=structuredClone(saved[0]);corrupt(item);assert.deepEqual(restored.hydrate(g,[item]),{accepted:0,rejected:1});}
 const other=game('00000000-0000-4000-8000-000000000003');assert.deepEqual(restored.hydrate(other,saved),{accepted:0,rejected:1});
});

test('an update callback can re-enqueue the same turn without recursion or extra updates',async()=>{
 const g=game(),updates=[];let calls=0;
 const q=new MinimalAnalysisQueue({allocateId:ids,request:async body=>{calls++;return response(body);},onUpdate:u=>{updates.push(u.status);q.enqueue(g,1);}});
 q.enqueue(g,1);await q.whenIdle();assert.deepEqual(updates,['queued','running','complete']);assert.equal(calls,1);
});

test('a rejected asynchronous view callback does not become an unhandled queue failure',async()=>{
 const g=game(),q=new MinimalAnalysisQueue({allocateId:ids,request:async body=>response(body),onUpdate:async()=>{throw Error('View save failed');}});
 q.enqueue(g,1);await q.whenIdle();await flush();assert.equal(q.get(g,1).status,'complete');
});
