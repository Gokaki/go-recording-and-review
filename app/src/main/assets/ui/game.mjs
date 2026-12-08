/** Full chronological records. Observation states never substitute for moves. */
const COLS='ABCDEFGHJKLMNOPQRST';
const KO={chinese:'simple',japanese:'simple',korean:'simple','chinese-kgs':'positional','chinese-ogs':'positional',aga:'situational'};
const copy=x=>JSON.parse(JSON.stringify(x));
const need=(ok,message)=>{if(!ok)throw Error(message);};
function size(n){need(Number.isInteger(n)&&[9,13,19].includes(n),'Unsupported board size.');}
function states(a,n){need(Array.isArray(a)&&a.length===n*n&&a.every(v=>Number.isInteger(v)&&[0,1,2].includes(v)),'A complete initial position is required.');}
export function coordinate(i,n){return COLS[i%n]+(n-Math.floor(i/n));}
export function point(move,n){
  if(move==='pass')return null;
  need(typeof move==='string'&&/^[A-HJ-T][1-9][0-9]?$/.test(move),'Invalid move coordinate.');
  const c=COLS.indexOf(move[0]),r=n-Number(move.slice(1));
  need(c>=0&&c<n&&r>=0&&r<n,'Move outside the board.');return r*n+c;
}
function neighbours(i,n){const r=Math.floor(i/n),c=i%n;return [[r-1,c],[r+1,c],[r,c-1],[r,c+1]].filter(([y,x])=>y>=0&&y<n&&x>=0&&x<n).map(([y,x])=>y*n+x);}
function group(board,i,n){const stones=new Set(),liberties=new Set(),todo=[i],colour=board[i];while(todo.length){const p=todo.pop();if(stones.has(p))continue;stones.add(p);for(const q of neighbours(p,n)){if(board[q]===0)liberties.add(q);else if(board[q]===colour&&!stones.has(q))todo.push(q);}}return {stones,liberties};}
export function replay(initial,moves,n,initialPlayer,rules){
  size(n);states(initial,n);need(['B','W'].includes(initialPlayer),'Choose the initial player.');need(Object.hasOwnProperty.call(KO,rules),'Unsupported rules.');need(Array.isArray(moves),'Moves must be an ordered list.');
  let board=[...initial],next=initialPlayer,ko=null;const checked=new Set();
  for(let i=0;i<board.length;i++)if(board[i]&&!checked.has(i)){const g=group(board,i,n);need(g.liberties.size>0,'Initial stones have no liberties.');for(const s of g.stones)checked.add(s);}
  const key=b=>b.join(''),positions=new Set([key(board)]),situations=new Set([key(board)+next]),boards=[[...board]],captures=[];
  for(let turn=0;turn<moves.length;turn++){
    const m=moves[turn];need(Array.isArray(m)&&m.length===2&&m[0]===next,`Move ${turn+1}: wrong player or malformed move.`);
    const p=point(m[1],n),opponent=next==='B'?'W':'B',removed=[];
    if(p===null)ko=null;
    else{
      need(board[p]===0,`Move ${turn+1}: occupied intersection.`);need(KO[rules]!=='simple'||p!==ko,`Move ${turn+1}: immediate ko recapture.`);
      const b=[...board],colour=next==='B'?1:2;b[p]=colour;const taken=new Set();
      for(const q of neighbours(p,n))if(b[q]===3-colour){const g=group(b,q,n);if(!g.liberties.size)for(const s of g.stones)taken.add(s);}
      for(const q of taken){b[q]=0;removed.push(q);}
      const own=group(b,p,n);need(own.liberties.size>0,`Move ${turn+1}: suicide.`);
      need(KO[rules]!=='positional'||!positions.has(key(b)),`Move ${turn+1}: positional superko.`);
      need(KO[rules]!=='situational'||!situations.has(key(b)+opponent),`Move ${turn+1}: situational superko.`);
      ko=taken.size===1&&own.stones.size===1&&own.liberties.size===1?[...taken][0]:null;board=b;
    }
    next=opponent;positions.add(key(board));situations.add(key(board)+next);boards.push([...board]);captures.push(removed);
  }
  return {states:board,player_to_move:next,boards,captures};
}
export function createGame({id,board_size=19,initial_states=Array(board_size*board_size).fill(0),initial_player='B',rules='japanese',komi=6.5,title=''}={}){
  need(typeof id==='string'&&id.length>0&&id.length<=200,'A record ID is required.');need(typeof komi==='number'&&Number.isFinite(komi)&&Math.abs(komi)<=400&&Number.isInteger(komi*2),'Invalid komi.');
  const r=replay(initial_states,[],board_size,initial_player,rules),now=new Date().toISOString();
  return {schema_version:2,kind:'go-game',id,revision:0,board_size,coordinate_system:'top-left-row-major',initial_states:[...initial_states],initial_player,rules,komi,moves:[],current_states:r.states,player_to_move:r.player_to_move,reviewed:false,status:'paused',observations:[],bookmarks:[],corrections:[],gaps:[],title:String(title).slice(0,160),created_at:now,updated_at:now};
}
export function validateGame(g){
  need(g&&g.schema_version===2&&g.kind==='go-game'&&g.coordinate_system==='top-left-row-major','Unsupported game record.');
  need(Number.isInteger(g.revision)&&g.revision>=0,'Invalid saved revision.');
  createGame({...g,id:g.id});const r=replay(g.initial_states,g.moves,g.board_size,g.initial_player,g.rules);
  need(JSON.stringify(r.states)===JSON.stringify(g.current_states)&&r.player_to_move===g.player_to_move,'History does not reproduce the recorded position.');
  need(['recording','paused','ended'].includes(g.status)&&typeof g.reviewed==='boolean','Invalid game status.');
  for(const field of ['observations','bookmarks','corrections','gaps'])need(Array.isArray(g[field]),`Missing ${field}.`);return r;
}
function changed(g,values){return {...g,...values,reviewed:false,updated_at:new Date().toISOString()};}
export function appendMove(g,move){validateGame(g);need(g.status!=='ended','Reopen the game before adding moves.');const moves=[...g.moves,[g.player_to_move,move]],r=replay(g.initial_states,moves,g.board_size,g.initial_player,g.rules);return changed(g,{moves,current_states:r.states,player_to_move:r.player_to_move});}
export function replaceMoves(g,moves,reason){validateGame(g);need(typeof reason==='string'&&reason.trim(),'Describe this history correction.');const r=replay(g.initial_states,moves,g.board_size,g.initial_player,g.rules);return changed(g,{moves:copy(moves),current_states:r.states,player_to_move:r.player_to_move,status:'paused',bookmarks:g.bookmarks.map(b=>({...b,needs_relink:true})),corrections:[...g.corrections,{at:new Date().toISOString(),reason,previous_moves:copy(g.moves)}],analysis:null});}
export function setStatus(g,status){validateGame(g);need(['recording','paused','ended'].includes(status),'Invalid game status.');return changed(g,{status});}
export function addBookmark(g,{id,at=new Date().toISOString(),observation_id=null}={}){validateGame(g);need(typeof id==='string'&&id&&!g.bookmarks.some(b=>b.id===id),'Unique bookmark ID required.');return changed(g,{bookmarks:[...g.bookmarks,{id,at,observation_id,turn:null,needs_relink:true}]});}
export function linkBookmark(g,id,turn){validateGame(g);need(Number.isInteger(turn)&&turn>=0&&turn<=g.moves.length,'Select an existing turn.');need(g.bookmarks.some(b=>b.id===id),'Bookmark not found.');return changed(g,{bookmarks:g.bookmarks.map(b=>b.id===id?{...b,turn,needs_relink:false,linked_moves:copy(g.moves.slice(0,turn))}:b)});}
export function singleMoveCandidates(g,observed){
  validateGame(g);need(Array.isArray(observed)&&observed.length===g.board_size**2&&observed.every(v=>[-1,0,1,2].includes(v)),'Invalid observation.');
  // Partial observations remain review material; they cannot confirm a move here.
  if(observed.includes(-1))return [];
  const colour=g.player_to_move==='B'?1:2,candidates=[];
  for(let i=0;i<observed.length;i++)if(g.current_states[i]===0&&observed[i]===colour){try{const next=appendMove(g,coordinate(i,g.board_size));if(next.current_states.every((v,j)=>v===observed[j]))candidates.push(coordinate(i,g.board_size));}catch{}}
  return candidates;
}
const escape=s=>String(s).replace(/\\/g,'\\\\').replace(/\]/g,'\\]').replace(/\r\n?|\n/g,' ');
export function gameSGF(g){validateGame(g);let out=`(;GM[1]FF[4]CA[UTF-8]SZ[${g.board_size}]KM[${g.komi}]RU[${escape(g.rules)}]PL[${g.initial_player}]GN[${escape(g.title)}]`;
  if(g.prior_history_unknown)out+='C[Recorded from a checked setup position. Earlier moves, captures and ko history are unknown.]';
  for(const [colour,prop] of [[1,'AB'],[2,'AW']]){const pts=g.initial_states.flatMap((v,i)=>v===colour?[`[${String.fromCharCode(97+i%g.board_size)}${String.fromCharCode(97+Math.floor(i/g.board_size))}]`]:[]);if(pts.length)out+=prop+pts.join('');}
  if(g.bookmarks.some(b=>!b.needs_relink&&b.turn===0))out+='HO[1]';
  for(let t=0;t<g.moves.length;t++){const [colour,move]=g.moves[t],i=point(move,g.board_size);out+=`;${colour}[${i===null?'':String.fromCharCode(97+i%g.board_size)+String.fromCharCode(97+Math.floor(i/g.board_size))}]`;if(g.bookmarks.some(b=>!b.needs_relink&&b.turn===t+1))out+='HO[1]';}return out+')\n';}
