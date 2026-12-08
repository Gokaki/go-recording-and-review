import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,appendMove} from '../app/src/main/assets/ui/game.mjs';
import {AutomaticRecorder} from '../app/src/main/assets/ui/minimal-recorder.mjs';
const id='4b35df06-d2e6-47ee-ab39-e84a418483ed';
const at=ms=>new Date(1796361000000+ms).toISOString();
const frame=(r,g,states,ms,hash)=>r.observe(g,states,{receivedAt:at(ms),time:ms,fingerprint:hash});

test('a legal move needs distinct stable observations; unchanged photographs never create more moves',()=>{
 let game=createGame({id}),recorder=new AutomaticRecorder(game);
 game=frame(recorder,game,game.current_states,0,'empty').record;
 const next=appendMove(game,'D4');
 assert.equal(frame(recorder,game,next.current_states,200,'new').kind,'waiting');
 assert.equal(frame(recorder,game,next.current_states,400,'new').kind,'waiting');
 assert.equal(frame(recorder,game,next.current_states,600,'new2').kind,'waiting');
 const accepted=frame(recorder,game,next.current_states,800,'new3');assert.equal(accepted.kind,'move');game=accepted.record;
 assert.deepEqual(game.moves,[['B','D4']]);
 assert.equal(frame(recorder,game,next.current_states,1000,'new3').kind,'unchanged');
 assert.equal(frame(recorder,game,next.current_states,1200,'new4').kind,'unchanged');
 assert.equal(game.moves.length,1);
});
test('short occlusion keeps the record; a long unclear interval pauses it',()=>{
 const game=createGame({id}),r=new AutomaticRecorder(game),hidden=Array(361).fill(-1);
 frame(r,game,game.current_states,0,'empty');
 assert.equal(frame(r,game,hidden,1000,'hidden').kind,'waiting');
 assert.equal(frame(r,game,game.current_states,1800,'empty2').kind,'unchanged');
 assert.equal(frame(r,game,hidden,5000,'hidden2').kind,'waiting');
 assert.deepEqual(frame(r,game,hidden,7100,'hidden3'),{kind:'pause',reason:'unclear-board'});
 assert.equal(game.moves.length,0);
});
test('a wall-clock gap or backwards receipt cannot silently extend the move history',()=>{
 const game=createGame({id});
 for(const time of [6000,-1]){const r=new AutomaticRecorder(game);frame(r,game,game.current_states,0,'empty');assert.deepEqual(frame(r,game,game.current_states,time,'after'),{kind:'pause',reason:'photo-gap'});}
});
test('a preexisting board is setup, and the first new stone determines the actual next player',()=>{
 let game=createGame({id}),r=new AutomaticRecorder(game);const setup=Array(361).fill(0);setup[60]=1;setup[300]=2;
 assert.equal(frame(r,game,setup,0,'setup').kind,'waiting');assert.equal(frame(r,game,setup,200,'setup').kind,'waiting');const first=frame(r,game,setup,400,'setup');assert.equal(first.kind,'setup');game=first.record;
 assert.equal(game.moves.length,0);assert.equal(game.prior_history_unknown,true);
 const white=appendMove({...game,initial_player:'W',player_to_move:'W'},'Q16');
 for(let i=1;i<3;i++)assert.equal(frame(r,game,white.current_states,400+i*300,'white'+i).kind,'waiting');
 const last=frame(r,game,white.current_states,1300,'white3');
 assert.equal(last.kind,'move');assert.equal(last.record.initial_player,'W');assert.deepEqual(last.record.moves,[['W','Q16']]);
});
test('several missed moves are not invented from one final board',()=>{
 let game=createGame({id}),r=new AutomaticRecorder(game);game=frame(r,game,game.current_states,0,'empty').record;
 const advanced=appendMove(appendMove(game,'D4'),'Q16');
 assert.equal(frame(r,game,advanced.current_states,1000,'both').kind,'waiting');
 assert.equal(frame(r,game,advanced.current_states,4000,'both2').kind,'waiting');
 assert.deepEqual(frame(r,game,advanced.current_states,6100,'both3'),{kind:'pause',reason:'missing-move'});
 assert.equal(game.moves.length,0);
});
test('capture cleanup is accepted only after the whole resulting legal position is visible',()=>{
 const n=9,setup=Array(n*n).fill(0);for(const [i,v] of [[10,2],[1,1],[9,1],[11,1]])setup[i]=v;
 let game=createGame({id,board_size:n,initial_states:setup}),r=new AutomaticRecorder(game);
 const captured=appendMove(game,'B7');
 const notRemoved=[...captured.current_states];notRemoved[10]=2;
 assert.equal(frame(r,game,notRemoved,1000,'not-removed').kind,'waiting');
 for(let i=1;i<3;i++)assert.equal(frame(r,game,captured.current_states,1000+i*300,'clean'+i).kind,'waiting');
 const result=frame(r,game,captured.current_states,1900,'clean3');assert.equal(result.kind,'move');assert.equal(result.record.current_states[10],0);assert.deepEqual(result.record.moves,[['B','B7']]);
});

test('a transient nonempty first frame does not replace a subsequent clear empty starting board',()=>{
 let game=createGame({id}),r=new AutomaticRecorder(game);const transient=Array(361).fill(0);transient[60]=1;transient[300]=2;
 assert.equal(frame(r,game,transient,0,'bad-first').kind,'waiting');
 const clear=frame(r,game,game.current_states,300,'clear');assert.equal(clear.kind,'unchanged');game=clear.record;
 assert.ok(game.initial_states.every(value=>value===0));assert.equal(game.moves.length,0);
});
