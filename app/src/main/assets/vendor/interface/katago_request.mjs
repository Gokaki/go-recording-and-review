/** Convert a reviewed H5 board observation to KataGo's analysis request. */
const COLS='ABCDEFGHJKLMNOPQRST';
const RULES=new Set(['chinese','japanese','korean','chinese-kgs','chinese-ogs','aga']);

export function snapshotRequest(o,id='position') {
  if (!o || typeof o!=='object' || Array.isArray(o)) throw new Error('Observation must be an object');
  const n=o.board_size;
  if (!Number.isInteger(n) || ![9,13,19].includes(n)) throw new Error('Choose 9, 13 or 19 lines');
  if (o.coordinate_system!=='top-left-row-major') throw new Error('Confirm the logical orientation');
  if (!Array.isArray(o.states) || o.states.length!==n*n || Array.from(o.states).some(x=>!Number.isInteger(x)||![0,1,2].includes(x))) throw new Error('Review unresolved intersections');
  if (o.known!==undefined && (!Array.isArray(o.known)||o.known.length!==n*n||Array.from(o.known).some(x=>x!==true))) throw new Error('Confirm all intersections');
  if (o.reviewed!==true) throw new Error('Review the position before analysis');
  if (typeof id!=='string'||id.length===0) throw new Error('Provide a query ID');
  if (!RULES.has(o.rules)) throw new Error('Choose the rule set');
  if (typeof o.komi!=='number'||!Number.isFinite(o.komi)||o.komi < -400||o.komi > 400||!Number.isInteger(2*o.komi)) throw new Error('Confirm integer or half-integer komi');
  if (!['B','W'].includes(o.player_to_move)) throw new Error('Confirm the next player');
  const neighbours=i=>{
    const row=Math.floor(i/n),col=i%n,r=[];
    if(row>0)r.push(i-n);if(row+1<n)r.push(i+n);
    if(col>0)r.push(i-1);if(col+1<n)r.push(i+1);return r;
  };
  const checked=new Set();
  for(let i=0;i<n*n;i++) {
    if(!o.states[i]||checked.has(i))continue;
    const todo=[i],group=new Set();let liberty=false;
    while(todo.length) {
      const p=todo.pop();if(group.has(p))continue;group.add(p);
      for(const q of neighbours(p)) {
        if(o.states[q]===0)liberty=true;
        else if(o.states[q]===o.states[i]&&!group.has(q))todo.push(q);
      }
    }
    if(!liberty)throw new Error('Initial setup contains a group without liberties');
    for(const p of group)checked.add(p);
  }
  const stones=[];
  o.states.forEach((s,i)=>{if(s)stones.push([s===1?'B':'W',COLS[i%n]+String(n-Math.floor(i/n))]);});
  return {id,boardXSize:n,boardYSize:n,rules:o.rules,komi:o.komi,
          initialPlayer:o.player_to_move,initialStones:stones,moves:[]};
}

export function analysisJSONLine(request) {
  return JSON.stringify(request)+'\n';
}
