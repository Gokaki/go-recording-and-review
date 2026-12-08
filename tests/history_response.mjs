import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validateHistoryReply,historyAnalysisText} from '../app/src/main/assets/ui/history-analysis.mjs';
const receipt=JSON.parse(readFileSync(new URL('./history_native_receipt_20261201.json',import.meta.url)));
const record=receipt.original_game_request.record;
for(const key of ['selected_pass_response','after_cancellation_response']){
 const body=receipt[key],ticket={record,selected_turn:body.selected_turn};
 assert.equal(validateHistoryReply(ticket,body),body);
 const feedback=historyAnalysisText(ticket,body);
 assert.ok(feedback.includes('Black win rate: '+(body.analyses[0].rootInfo.winrate*100).toFixed(1)+'%'));
 assert.ok(feedback.includes('Next player: '+(body.analyses[0].rootInfo.currentPlayer==='B'?'Black':'White')));
 const corruptions=[
  b=>b.input_request.komi++,b=>b.input_request.moves.reverse(),
  b=>b.input_request.initialStones.pop(),b=>b.input_request.initialPlayer='W',
  b=>b.input_request.analyzeTurns=[0],b=>b.engine_model_sha256='wrong',
  b=>b.value_perspective='WHITE',b=>b.analyses[0].id='other',
  b=>b.analyses[0].isDuringSearch=true,b=>b.analyses[0].turnNumber++,
  b=>b.analyses[0].rootInfo.currentPlayer='wrong',
  b=>b.analyses[0].rootInfo.winrate=2,
  b=>b.analyses[0].moveInfos[0].scoreLead='bad',
  b=>b.analyses[0].moveInfos[0].pv=['Z99']
 ];
 for(const corrupt of corruptions){const bad=structuredClone(body);corrupt(bad);assert.throws(()=>validateHistoryReply(ticket,bad));}
}
console.log('PASS recorded native KataGo replies accepted; altered input, model, perspective and final statistics rejected');
