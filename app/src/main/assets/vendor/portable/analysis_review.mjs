/** Display and export the reviewed position and its actual engine reply. */
import {snapshotRequest} from '../interface/katago_request.mjs';

function finite(value, name) {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw Error(`Invalid engine ${name}.`);
  return value;
}
function winrate(value) {
  finite(value,'winrate');
  if (value<0 || value>1) throw Error('Invalid engine winrate.');
  return value;
}
function point(move,n) {
  if(move==='pass')return move;
  if(typeof move!=='string'||! /^[A-HJ-T][1-9][0-9]?$/.test(move))throw Error('Invalid engine move.');
  const col='ABCDEFGHJKLMNOPQRST'.indexOf(move[0]);
  const row=Number(move.slice(1));
  if(col<0||col>=n||row>n)throw Error('Engine move outside board.');
  return move;
}
function same(a,b) {return JSON.stringify(a)===JSON.stringify(b);}
export function buildReviewContext(observation,result,{photo=null,note=''}={}) {
  const expected=snapshotRequest(observation,'review-context');
  const actual=result.input_request;
  if(!actual)throw Error('The engine reply needs its input request. Run local analysis again.');
  for(const key of ['initialStones','moves','initialPlayer','rules','komi','boardXSize','boardYSize'])
    if(!same(actual[key],expected[key]))throw Error(`Engine input differs from the displayed position (${key}).`);
  if(!Array.isArray(result.analyses)||!result.analyses.length)throw Error('No completed engine analysis.');
  const last=result.analyses[result.analyses.length-1],root=last.rootInfo;
  if(last.isDuringSearch===true||!root||root.currentPlayer!==observation.player_to_move||last.turnNumber!==0)
    throw Error('Engine reply does not identify this completed static position.');
  if(last.id!==result.request_id||actual.id!==result.request_id)throw Error('Engine request identifiers differ.');
  const perspective=result.value_perspective;
  if(!['BLACK','WHITE','SIDETOMOVE'].includes(perspective))throw Error('Choose an explicit winrate perspective in the engine configuration.');
  const colour=perspective==='SIDETOMOVE'?root.currentPlayer:perspective==='BLACK'?'B':'W';
  if(typeof result.engine_model_sha256!=='string'||! /^[0-9a-f]{64}$/i.test(result.engine_model_sha256))
    throw Error('The engine reply needs the model SHA-256. Run local analysis again.');
  const n=observation.board_size;
  const candidates=(last.moveInfos??[]).map(m=>({move:point(m.move,n),order:finite(m.order,'move order'),visits:finite(m.visits,'move visits'),winrate:winrate(m.winrate),score_lead:finite(m.scoreLead,'move score lead'),variation:(m.pv??[]).map(p=>point(p,n))})).sort((a,b)=>a.order-b.order).slice(0,5);
  const extras={};
  if(actual.includeOwnership===true){
    if(!Array.isArray(last.ownership)||last.ownership.length!==n*n||Array.from(last.ownership).some(v=>typeof v!=='number'||!Number.isFinite(v)||v < -1||v > 1))
      throw Error('Engine ownership estimate has invalid dimensions or values.');
    extras.ownership=[...last.ownership];
    extras.ownership_coordinate_system='top-left-row-major';
  }
  return {schema_version:1,kind:'reviewed-static-go-position',
    board:{size:n,coordinate_system:observation.coordinate_system,states:[...observation.states],player_to_move:observation.player_to_move,rules:observation.rules,komi:observation.komi},
    source:{photo_sha256:photo?.sha256??null,engine_model:String(result.engine_model??''),engine_request_id:result.request_id,engine_model_sha256:result.engine_model_sha256},
    analysis:{perspective:colour,visits:finite(root.visits,'visits'),winrate:winrate(root.winrate),score_lead:finite(root.scoreLead,'score lead'),candidates,...extras},
    move_history:[],note:String(note).slice(0,2000),
    interpretation:{position_type:'Photograph setup; move order and ko history were not recorded.',variation_type:'Candidate variations predicted by KataGo.',model_purpose:result.model_purpose??'See the engine model source and search settings.'}};
}
export function formatReview(context) {
  const a=context.analysis,side=a.perspective==='B'?'Black':'White';
  const score=a.score_lead>=0?`${side} +${a.score_lead.toFixed(1)}`:`${side==='Black'?'White':'Black'} +${(-a.score_lead).toFixed(1)}`;
  const lines=[`Model: ${context.source.engine_model}`,`Request: ${context.source.engine_request_id}`,`Next player: ${context.board.player_to_move}`,`Visits: ${a.visits}`,`${side} win probability: ${(100*a.winrate).toFixed(1)}%`,`Estimated score lead: ${score}`,context.interpretation.model_purpose,'Candidate moves (engine order):'];
  for(const m of a.candidates)lines.push(`${m.move} · ${m.visits} visits · ${side} ${(100*m.winrate).toFixed(1)}% · variation ${m.variation.join(' → ')||'(none reported)'}`);
  lines.push(context.interpretation.position_type,context.interpretation.variation_type);
  return lines.join('\n');
}
export function reviewPrompt(context) {
  return 'Help me study this Go position. Explain the listed candidate moves and answer my question using the recorded position and KataGo results. State which side the win probability and score describe. Use coordinates from this board. Keep predicted variations separate from recorded moves. When a tactical explanation needs another engine search, name the position or variation to test.\n\n'+JSON.stringify(context,null,2)+'\n';
}
