import test from 'node:test';
import assert from 'node:assert/strict';
import {THEMES,themeText,trendGeometry,readThemePreference,saveThemePreference} from '../app/src/main/assets/ui/themes.mjs';

function luminance(hex){const channels=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return channels.reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);}
function contrast(a,b){const [lo,hi]=[luminance(a),luminance(b)].sort((x,y)=>x-y);return (hi+.05)/(lo+.05);}
test('all themes retain readable labels and identifiable board/chart marks',()=>{
 for(const p of Object.values(THEMES)){
  for(const key of ['ink','muted','accent','chart'])assert.ok(contrast(p[key],p.paper)>=4.5,key);
  assert.ok(contrast(p.candidate,p.board)>=3);
  assert.ok(contrast(p.secondary,p.board)>=3);
  for(const key of ['candidate','secondary'])assert.ok(contrast(p.white,p[key])>=4.5,key);
  assert.ok(contrast(p.grid,p.board)>=3);
 }
 for(const language of ['zh','ja','en'])for(const id of Object.keys(THEMES))assert.equal(typeof themeText(language)[id],'string');
});
test('missing and invalid analysis creates gaps without invented points',()=>{
 const history=new Map([[0,{blackWinrate:0}],[1,{blackWinrate:.5}],[3,{blackWinrate:1}],[4,{blackWinrate:NaN}],[5,{blackWinrate:2}]]);
 const p=trendGeometry(history,5,2);
 assert.deepEqual(p.segments.map(s=>s.map(x=>x.turn)),[[0,1],[3]]);assert.equal(p.selected,null);
 assert.equal(trendGeometry(history,5,0).selected.value,0);assert.equal(trendGeometry(history,5,3).selected.value,1);
});
test('long games retain every result with enough space between neighbouring moves',()=>{
 const history=new Map(Array.from({length:4097},(_,i)=>[i,{blackWinrate:(i%101)/100}]));
 const p=trendGeometry(history,4096,4096);
 assert.equal(p.dense,true);assert.equal(p.segments[0].length,4097);
 assert.equal(p.segments[0][1].x-p.segments[0][0].x,8);assert.equal(p.selected.turn,4096);
 assert.equal(trendGeometry(history,40,10).dense,false);assert.equal(trendGeometry(history,41,10).dense,true);
});

function preferenceFixture(initial){
 const state={value:initial,pending:[],closed:0};
 const factory={open(){const request={};queueMicrotask(()=>{request.result={close(){state.closed++;},transaction(store,mode){const tx={objectStore(){return {
  get(){const r={};queueMicrotask(()=>{r.result=state.value;r.onsuccess?.();tx.oncomplete?.();});return r;},
  put(value){state.pending.push({complete(){state.value=value;tx.oncomplete?.();},abort(){tx.onabort?.();}});}
 };}};return tx;}};request.onsuccess?.();});return request;}};
 return {state,factory};
}
test('saving is acknowledged only after transaction completion and can be read again',async()=>{
 const {state,factory}=preferenceFixture('wood');let acknowledged=false;
 const saved=saveThemePreference('blue',factory).then(()=>{acknowledged=true;});
 await new Promise(r=>setImmediate(r));assert.equal(acknowledged,false);assert.equal(state.value,'wood');
 state.pending[0].complete();await saved;assert.equal(await readThemePreference(factory),'blue');assert.equal(state.closed,2);
});
test('aborted preference write rejects and preserves previous selection',async()=>{
 const {state,factory}=preferenceFixture('plum'),saved=saveThemePreference('ivory',factory);
 const rejected=assert.rejects(saved,/saved/);await new Promise(r=>setImmediate(r));state.pending[0].abort();await rejected;
 assert.equal(state.value,'plum');assert.equal(state.closed,1);
 await assert.rejects(saveThemePreference('unknown',factory),/Unknown/);
});
test('unknown stored theme falls back to the original wood theme',async()=>{
 const {factory}=preferenceFixture('not-a-theme');assert.equal(await readThemePreference(factory),'wood');
 await assert.rejects(readThemePreference(null),/unavailable/);
});
