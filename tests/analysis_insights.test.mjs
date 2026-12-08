import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,appendMove,point} from '../app/src/main/assets/ui/game.mjs';
import {positionInsights,tacticalFacts,buildVariationPreview} from '../app/src/main/assets/ui/analysis-insights.mjs';
const id='40000000-0000-4000-8000-000000000001';
const initial=()=>createGame({id});
const summary=(turn,score,win,candidates=[])=>({gameId:id,turn,blackScoreLead:score,blackWinrate:win,valuePerspective:'BLACK',modelSha256:'same-model',candidates});
test('before/after comparisons keep the actual mover perspective and percent-point units',()=>{
 let r=appendMove(initial(),'D4');let x=positionInsights(r,1,summary(1,-1,.4),summary(0,0,.5),'en');
 assert.equal(x.change.player,'B');assert.ok(Math.abs(x.change.winratePoints+10)<1e-9);assert.equal(x.change.scoreChange,-1);
 r=appendMove(r,'Q16');x=positionInsights(r,2,summary(2,-2,.3),summary(1,-1,.4),'en');
 assert.equal(x.change.player,'W');assert.ok(Math.abs(x.change.winratePoints-10)<1e-9);assert.equal(x.change.scoreChange,1);
 assert.match(x.changeText,/White win 60.0% → 70.0%/);
});
test('no invented first-move baseline or comparison across games/models',()=>{
 const r=appendMove(initial(),'D4'),c=summary(1,1,.6);
 assert.equal(positionInsights(r,1,c,null).change,null);
 assert.equal(positionInsights(r,1,c,{...summary(0,0,.5),gameId:'other'}).change,null);
 assert.equal(positionInsights(r,1,c,{...summary(0,0,.5),modelSha256:'other'}).change,null);
});
test('candidates keep engine order, validate legality and translate actual PV',()=>{
 const r=appendMove(initial(),'D4');const cs=[{move:'Q16',blackScoreLead:-.4,blackWinrate:.47,visits:20,pv:['Q16','D16','Q4']},{move:'D4',blackScoreLead:9,blackWinrate:1,visits:1,pv:['D4']},{move:'Q4',blackScoreLead:0,blackWinrate:.5,visits:2,pv:['Q4','Q4','D16']}];
 for(const lang of ['en']){const x=positionInsights(r,1,summary(1,-.4,.47,cs),null,lang);assert.deepEqual(x.candidates.map(x=>x.move),['Q16','Q4']);assert.equal(x.candidates[0].winrate,.53);assert.equal(x.candidates[0].pv.length,3);assert.equal(x.candidates[1].pv.length,1);assert.ok(x.candidates[0].reason.includes("0.4"));}
});
test('capture and atari explanations come from the replayed board',()=>{
 const board=Array(361).fill(0);board[point('D4',19)]=1;for(const p of ['C4','E4','D3'])board[point(p,19)]=2;
 const r=createGame({id,initial_states:board,initial_player:'W'});assert.ok(tacticalFacts(r,0,'D5').some(x=>x.kind==='capture'&&x.count===1));
 const x=positionInsights(r,0,summary(0,0,.5,[{move:'D5',blackWinrate:.3,blackScoreLead:-2,visits:30,pv:['D5']}]),null,'en');assert.match(x.candidates[0].reason,/Captures 1 opposing stone/);
});
test('connecting and saving a group are checked rather than inferred from engine score',()=>{
 const b=Array(361).fill(0);for(const p of ['D4','F4'])b[point(p,19)]=1;
 let r=createGame({id,initial_states:b});assert.ok(tacticalFacts(r,0,'E4').some(x=>x.kind==='connect'&&x.count===2));
 b[point('C4',19)]=2;b[point('D3',19)]=2;b[point('D5',19)]=2;r=createGame({id,initial_states:b});assert.ok(tacticalFacts(r,0,'E4').some(x=>x.kind==='save'));
 const x=positionInsights(r,0,summary(0,0,.5,[{move:'E4',blackWinrate:.5,blackScoreLead:0,visits:20,pv:['E4']}]),null,'en');assert.match(x.candidates[0].reason,/liberties/);
});

test('numbered continuation preserves the actual game and matches legal replay',()=>{
 const r=appendMove(initial(),'D4'),before=structuredClone(r),pv=[['W','Q16'],['B','D16'],['W','Q4']];
 const x=buildVariationPreview(r,1,pv);assert.deepEqual(r,before);assert.deepEqual(x.moves,pv);assert.deepEqual(x.numbers.map(v=>v.number),[1,2,3]);assert.equal(x.states[point('D4',19)],1);assert.equal(x.states[point('Q16',19)],2);
});
test('continuation removes captured preview labels and keeps pass numbering',()=>{
 const b=Array(361).fill(0);for(const p of ['C4','E4','D3'])b[point(p,19)]=2;
 const r=createGame({id,initial_states:b}),x=buildVariationPreview(r,0,[['B','D4'],['W','D5']]);
 assert.equal(x.states[point('D4',19)],0);assert.deepEqual(x.numbers,[{point:point('D5',19),player:'W',number:2}]);
 const pass=buildVariationPreview(initial(),0,[['B','pass'],['W','Q16']]);assert.equal(pass.moves.length,2);assert.equal(pass.numbers.length,1);assert.equal(pass.numbers[0].number,2);
});
test('continuation stops at an illegal reply and uses the actual starting player',()=>{
 const r=createGame({id,initial_player:'W'}),x=buildVariationPreview(r,0,[['W','Q16'],['B','Q16'],['W','D16']]);
 assert.equal(x.moves.length,1);assert.equal(x.numbers[0].player,'W');assert.equal(x.states[point('D16',19)],0);
 assert.equal(buildVariationPreview(r,0,[['B','D4']]).moves.length,0);assert.deepEqual(buildVariationPreview(r,0,[]).states,r.initial_states);
});
