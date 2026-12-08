import {replay,point} from './game.mjs';

const finite=x=>typeof x==='number'&&Number.isFinite(x);
const signed=x=>{const v=Math.abs(x)<.05?0:x;return `${v>0?'+':''}${v.toFixed(1)}`;};
const words={
 en:{before:'Change from the previous move',black:'Black',white:'White',win:'win rate',points:'points',pp:'percentage points',await:'Waiting for the previous analysis',first:'Starting position',next:'Suggested next moves',line:'Possible continuation',rank:n=>n===0?'KataGo’s first choice':`KataGo choice ${n+1}`,capture:n=>`Captures ${n} opposing ${n===1?'stone':'stones'}`,connect:n=>`Connects ${n} adjacent friendly groups`,save:'Gives more liberties to a friendly group in atari',atari:'Puts an adjacent opposing group in atari',estimate:(p,w,s)=>`Expected ${p} win rate ${w}%; ${s}`,lead:(p,n)=>`${p} leads by ${n} points`,even:'The position is even',star:q=>`Occupies the ${{NW:'upper-left',NE:'upper-right',SW:'lower-left',SE:'lower-right'}[q]} star point`,contact:'Makes contact with an opposing stone',pass:'pass',after:'After this move',change:(p,a,b,d,s)=>`vs prior · ${p} win ${a}% → ${b}% · score ${s} pts`}
};
function adjacent(i,n){const x=i%n,y=Math.floor(i/n);return [x?i-1:null,x<n-1?i+1:null,y?i-n:null,y<n-1?i+n:null].filter(v=>v!==null);}
function group(board,i,n){const stones=new Set(),liberties=new Set(),todo=[i],colour=board[i];while(todo.length){const x=todo.pop();if(stones.has(x))continue;stones.add(x);for(const q of adjacent(x,n)){if(!board[q])liberties.add(q);else if(board[q]===colour&&!stones.has(q))todo.push(q);}}return {stones,liberties,key:Math.min(...stones)};}
export function tacticalFacts(record,turn,move){
 const n=record.board_size,history=record.moves.slice(0,turn),before=replay(record.initial_states,history,n,record.initial_player,record.rules),p=point(move,n);
 if(p===null)return [];
 const player=before.player_to_move,colour=player==='B'?1:2;
 const after=replay(record.initial_states,[...history,[player,move]],n,record.initial_player,record.rules),own=new Map(),enemy=new Map();
 for(const q of adjacent(p,n))if(before.states[q]){const g=group(before.states,q,n);(before.states[q]===colour?own:enemy).set(g.key,g);}
 const facts=[],captured=after.captures.at(-1).length;
 if(captured)facts.push({kind:'capture',count:captured});
 if(own.size>1)facts.push({kind:'connect',count:own.size});
 if([...own.values()].some(g=>g.liberties.size===1)&&group(after.states,p,n).liberties.size>1)facts.push({kind:'save'});
 if([...enemy.values()].some(g=>{const q=[...g.stones].find(i=>after.states[i]===3-colour);return q!==undefined&&group(after.states,q,n).liberties.size===1;}))facts.push({kind:'atari'});
 if(n===19&&[3,15].includes(p%n)&&[3,15].includes(Math.floor(p/n)))facts.push({kind:'star',count:(Math.floor(p/n)<9?'N':'S')+(p%n<9?'W':'E')});
 if(!facts.length&&enemy.size)facts.push({kind:'contact'});
 return facts;
}
export function buildVariationPreview(record,turn,pv){
 const history=record.moves.slice(0,turn),sequence=(Array.isArray(pv)?pv:[]).slice(0,12),labels=new Map();
 let count=sequence.length,position;
 // The usual valid PV needs one replay, including the real history for ko checks.
 for(;;){try{position=replay(record.initial_states,[...history,...sequence.slice(0,count)],record.board_size,record.initial_player,record.rules);break;}catch(error){if(!count)throw error;count--;}}
 const moves=sequence.slice(0,count).map(move=>[...move]);
 for(const [i,move]of moves.entries()){
  for(const removed of position.captures[history.length+i]??[])labels.delete(removed);
  const p=point(move[1],record.board_size);if(p!==null)labels.set(p,{point:p,player:move[0],number:i+1});
 }
 return {states:[...position.states],moves,numbers:[...labels.values()]};
}
export function positionInsights(record,turn,current,previous,language='en'){
 const t=words.en;
 const valid=s=>s&&s.gameId===record.id&&s.turn>=0&&finite(s.blackScoreLead)&&finite(s.blackWinrate)&&s.blackWinrate>=0&&s.blackWinrate<=1&&s.valuePerspective==='BLACK';
 const result={change:null,changeText:turn===0?t.first:t.await,candidates:[],heading:t.next,lineLabel:t.line};
 if(!valid(current)||current.turn!==turn)return result;
 if(turn>0&&valid(previous)&&previous.turn===turn-1&&current.modelSha256===previous.modelSha256){
  const mover=record.moves[turn-1][0],sign=mover==='B'?1:-1;
  const a=mover==='B'?previous.blackWinrate:1-previous.blackWinrate,b=mover==='B'?current.blackWinrate:1-current.blackWinrate;
  result.change={player:mover,winrateBefore:a,winrateAfter:b,winratePoints:(b-a)*100,scoreChange:(current.blackScoreLead-previous.blackScoreLead)*sign};
  result.changeText=t.change(mover==='B'?t.black:t.white,(a*100).toFixed(1),(b*100).toFixed(1),signed(result.change.winratePoints),signed(result.change.scoreChange));
 }
 const player=replay(record.initial_states,record.moves.slice(0,turn),record.board_size,record.initial_player,record.rules).player_to_move;
 const name=player==='B'?t.black:t.white,seen=new Set();
 for(const c of current.candidates??[]){
  if(result.candidates.length===3)break;
  if((c.pv?.length&&c.pv[0]!==c.move)||seen.has(c.move)||!finite(c.blackWinrate)||!finite(c.blackScoreLead)||c.blackWinrate<0||c.blackWinrate>1||!Array.isArray(c.pv))continue;
  try{
   const facts=tacticalFacts(record,turn,c.move),rank=result.candidates.length;
   const w=player==='B'?c.blackWinrate:1-c.blackWinrate,score=c.blackScoreLead;
   const lead=Math.abs(score)<.05?t.even:t.lead(score>0?t.black:t.white,Math.abs(score).toFixed(1));
   const pv=c.pv.slice(0,12).map((move,i)=>[i%2?(player==='B'?'W':'B'):player,move]);
   const verified=buildVariationPreview(record,turn,pv).moves;
   seen.add(c.move);
   result.candidates.push({move:c.move,player,winrate:w,blackWinrate:c.blackWinrate,blackScoreLead:score,visits:c.visits,facts,label:`${String.fromCharCode(65+rank)} · ${c.move==='pass'?t.pass:c.move}`,
    reason:[...facts.slice(0,2).map(f=>typeof t[f.kind]==='function'?t[f.kind](f.count):t[f.kind]),lead].join('. '),pv:verified,pvText:verified.map(([p,m])=>`${m==='pass'?t.pass:m}`).join(' → ')});
  }catch{/* Skip illegal or malformed cached candidates. */}
 }
 return result;
}
