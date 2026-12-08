import {validateGame,coordinate,replay,point} from './game.mjs';
const clone=x=>JSON.parse(JSON.stringify(x));
function sorted(x){if(Array.isArray(x))return x.map(sorted);if(x&&typeof x==='object')return Object.fromEntries(Object.keys(x).sort().map(k=>[k,sorted(x[k])]));return x;}
function content(record){const r=clone(record);delete r.revision;delete r.updated_at;return JSON.stringify(sorted(r));}
export async function prepareHistoryAnalysis({record,turn,selectionVersion,getCurrent,saveRecord,allocateId}){
 validateGame(record);if(!record.reviewed)throw Error('Check the complete history first.');
 if(!Number.isInteger(turn)||turn<0||turn>record.moves.length)throw Error('Select an existing turn.');
 const clicked=clone(record),expected=content(clicked);
 const check=()=>{const c=getCurrent();if(!c.record||c.record.id!==clicked.id||content(c.record)!==expected||c.turn!==turn||c.selectionVersion!==selectionVersion)throw Error('Selection changed; analysis was not submitted.');};
 const saved=await saveRecord();check();
 if(saved.id!==clicked.id||content(saved)!==expected)throw Error('Saved record differs from the selected history.');
 const id=await allocateId();check();
 return {record:clone(saved),selected_turn:turn,record_revision:saved.revision,query_id:id,selectionVersion};
}
export function historyReplyCurrent(ticket,body,current){
 if(!current.record||current.selectionVersion!==ticket.selectionVersion||current.turn!==ticket.selected_turn||current.record.id!==ticket.record.id||current.record.revision!==ticket.record_revision||content(current.record)!==content(ticket.record))return false;
 return body?.query_id===ticket.query_id&&body.record_id===ticket.record.id&&body.record_revision===ticket.record_revision&&body.selected_turn===ticket.selected_turn;
}
// This version uses the installed b18 network. Changing networks requires an
// explicit configuration update rather than accepting a response's own claim.
export const HISTORY_ENGINE={model:'kata1-b18c384nbt-s9996604416-d4316597426.bin.gz',sha256:'9d7a6afed8ff5b74894727e156f04f0cd36060a24824892008fbb6e0cba51f1d'};
export function validateHistoryReply(ticket,body,engine=HISTORY_ENGINE){
 const need=(ok,message)=>{if(!ok)throw Error('Invalid analysis response: '+message);};
 const same=(a,b)=>JSON.stringify(sorted(a))===JSON.stringify(sorted(b));
 const r=ticket.record,q=body?.input_request,n=r.board_size;
 need(q&&typeof q==='object','missing engine input');
 need(typeof body.request_id==='string'&&body.request_id.length>0&&q.id===body.request_id,'engine request identity');
 need(body.engine_model===engine.model&&body.engine_model_sha256===engine.sha256,'unexpected model');
 need(body.value_perspective==='BLACK'&&q.overrideSettings?.reportAnalysisWinratesAs==='BLACK','score perspective');
 need(q.boardXSize===n&&q.boardYSize===n&&q.rules===r.rules&&q.komi===r.komi&&q.initialPlayer===r.initial_player,'board, rules or initial player');
 const stones=r.initial_states.flatMap((v,i)=>v?[[v===1?'B':'W',coordinate(i,n)]]:[]);
 // Initial stones are a set; move history is ordered.
 const stoneSet=a=>Array.isArray(a)?a.map(x=>JSON.stringify(x)).sort():null;
 need(same(stoneSet(q.initialStones),stoneSet(stones))&&same(q.moves,r.moves),'initial stones or moves');
 need(same(q.analyzeTurns,[ticket.selected_turn])&&q.maxVisits===32,'selected turn or search setting');
 need(Array.isArray(body.analyses)&&body.analyses.length===1,'expected one final position');
 const a=body.analyses[0],next=replay(r.initial_states,r.moves.slice(0,ticket.selected_turn),n,r.initial_player,r.rules).player_to_move;
 need(a?.id===q.id&&a.turnNumber===ticket.selected_turn&&a.isDuringSearch===false&&!a.error&&!a.noResults,'final reply identity');
 const numeric=x=>typeof x==='number'&&Number.isFinite(x);
 const stats=x=>x&&numeric(x.winrate)&&x.winrate>=0&&x.winrate<=1&&numeric(x.scoreLead)&&Number.isInteger(x.visits)&&x.visits>=0;
 need(stats(a.rootInfo)&&a.rootInfo.currentPlayer===next,'root statistics or next player');
 need(Array.isArray(a.moveInfos),'move statistics');
 const seen=new Set();
 for(const m of a.moveInfos){need(stats(m)&&typeof m.move==='string'&&!seen.has(m.move),'invalid or duplicate move');point(m.move,n);seen.add(m.move);need(Array.isArray(m.pv),'principal variation');for(const move of m.pv)point(move,n);}
 return body;
}
export function historyAnalysisText(ticket,body){
 validateHistoryReply(ticket,body);
 const a=body.analyses[0],root=a.rootInfo;
 const lead=x=>(x>=0?'+':'')+x.toFixed(1);
 const candidates=[...a.moveInfos].sort((x,y)=>Number.isInteger(x.order)&&Number.isInteger(y.order)?x.order-y.order:y.visits-x.visits).slice(0,10);
 const lines=[`Position after turn ${ticket.selected_turn}`,`Next player: ${root.currentPlayer==='B'?'Black':'White'}`,`Black win rate: ${(root.winrate*100).toFixed(1)}%`,`Black score lead: ${lead(root.scoreLead)} points`,`Search visits: ${root.visits}`,'','Candidate moves (values from Black’s perspective):'];
 for(const m of candidates){lines.push(`${m.move}: Black ${(m.winrate*100).toFixed(1)}%, score ${lead(m.scoreLead)}, visits ${m.visits}`);if(m.pv.length)lines.push('  Predicted continuation: '+m.pv.join(' → '));}
 if(!candidates.length)lines.push('No candidate moves returned.');
 lines.push('',`Model: ${body.engine_model}`);
 return lines.join('\n');
}
export function historyAnalysisBody(ticket){
 const keys=['schema_version','kind','id','revision','board_size','coordinate_system','initial_states','initial_player','rules','komi','moves','current_states','player_to_move','reviewed'];
 const record={};for(const key of keys)record[key]=clone(ticket.record[key]);
 const body={record,selected_turn:ticket.selected_turn,record_revision:ticket.record_revision,query_id:ticket.query_id};
 if(new TextEncoder().encode(JSON.stringify(body)).byteLength>512*1024)throw Error('Analysis input exceeds the mobile request limit.');
 return body;
}
