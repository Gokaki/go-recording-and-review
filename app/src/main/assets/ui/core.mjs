/** Pure position operations. State codes: -1 unknown, 0 empty, 1 black, 2 white. */
import {snapshotRequest} from '../vendor/interface/katago_request.mjs';
import {buildReviewContext} from '../vendor/portable/analysis_review.mjs';

export const STORAGE_VERSION = 1;
export const RULES = ['chinese', 'japanese', 'korean', 'chinese-kgs', 'chinese-ogs', 'aga'];
export const MAX_PHOTO_BYTES = 8 * 1024 * 1024;
const fail = message => { throw new Error(message); };
const clone = value => JSON.parse(JSON.stringify(value));
const finite = Number.isFinite;
export function newId() { return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`; }
function sizeOK(n) { if (![9, 13, 19].includes(n)) fail('Choose 9, 13 or 19 lines.'); }
function statesOK(states, n) {
  if (!Array.isArray(states) || states.length !== n*n || Array.from(states).some(s => ![-1,0,1,2].includes(s))) fail('Invalid position states.');
}
export function createPosition(boardSize = 19, id = newId()) {
  sizeOK(boardSize);
  return {schema_version:1, kind:'photo-position', id, revision:0, board_size:boardSize,
    coordinate_system:'top-left-row-major', states:Array(boardSize*boardSize).fill(-1),
    known:Array(boardSize*boardSize).fill(false), reviewed:false, rules:null, komi:null,
    player_to_move:null, photo:null, corners:null, recognition:null, corrections:[],
    title:'', note:'', favourite:false, created_at:new Date().toISOString(), analysis:null};
}
function change(p, values) { return {...p, ...values, revision:p.revision+1, reviewed:false, analysis:null}; }
export function validDataUrl(value) {
  return typeof value === 'string' && value.length <= Math.ceil(MAX_PHOTO_BYTES/3)*4+100 &&
    /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value);
}
function photoOK(photo) {
  if (!photo || typeof photo.id !== 'string' || !photo.id || !validDataUrl(photo.data_url) ||
      !Number.isInteger(photo.width) || !Number.isInteger(photo.height) || photo.width < 2 || photo.height < 2 ||
      photo.width > 4096 || photo.height > 4096) fail('Invalid saved photo. Use a JPEG, PNG or WebP image.');
  if (photo.sha256 != null && !/^[0-9a-f]{64}$/i.test(photo.sha256)) fail('Invalid photo hash.');
}
export function setPhoto(p, photo) {
  photoOK(photo);
  return change(p, {photo:clone(photo), corners:null, recognition:null, corrections:[],
    states:Array(p.board_size**2).fill(-1), known:Array(p.board_size**2).fill(false)});
}
export function checkCorners(corners, width, height) {
  if (!Array.isArray(corners) || corners.length !== 4) fail('Select four outer grid intersections: top left, top right, bottom right, bottom left.');
  for (const a of corners) if (!Array.isArray(a) || a.length!==2 || !a.every(finite) || a[0]<0 || a[1]<0 || a[0]>=width || a[1]>=height) fail('Corner outside the photo.');
  for (let i=0; i<4; i++) {
    const a=corners[i], b=corners[(i+1)%4], c=corners[(i+2)%4];
    if ((b[0]-a[0])*(c[1]-b[1])-(b[1]-a[1])*(c[0]-b[0]) <= 1e-8) fail('Corners must form a convex clockwise grid.');
  }
  return corners;
}
export function setCorners(p, corners) {
  if (!p.photo) fail('Import or capture a photo first.');
  checkCorners(corners,p.photo.width,p.photo.height);
  return change(p,{corners:clone(corners), recognition:null, corrections:[],
    states:Array(p.board_size**2).fill(-1), known:Array(p.board_size**2).fill(false)});
}
export function setBoardSize(p, n) {
  sizeOK(n);
  return change(p,{board_size:n,corners:null,recognition:null,corrections:[],states:Array(n*n).fill(-1),known:Array(n*n).fill(false)});
}
export function applyRecognition(p, result) {
  if (!p.photo || !p.corners) fail('Set the four grid corners first.');
  if (result.board_size !== p.board_size) fail('Recognition board size changed.');
  statesOK(result.states,p.board_size);
  const states=[...result.states];
  return change(p,{states,known:states.map(s=>s!==-1),corrections:[],recognition:{
    classifier_policy:result.classifier_policy ?? null, model_source_sha256:result.model_source_sha256 ?? null,
    photo_id:p.photo.id, corners:clone(p.corners), states:[...states]}});
}
export function correctPoint(p, index, state) {
  if (!Number.isInteger(index) || index<0 || index>=p.states.length || ![-1,0,1,2].includes(state)) fail('Choose an intersection and stone state.');
  if (p.states[index] === state) return p;
  const states=[...p.states]; states[index]=state;
  return change(p,{states,known:states.map(s=>s!==-1),corrections:[...p.corrections,{
    row:Math.floor(index/p.board_size),col:index%p.board_size,from:p.states[index],to:state,
    photo_id:p.photo?.id ?? null,at:new Date().toISOString(),revision:p.revision+1}]});
}
export function setSettings(p, {rules=p.rules, komi=p.komi, player_to_move=p.player_to_move}) {
  if (rules !== null && !RULES.includes(rules)) fail('Choose a supported rule set.');
  if (player_to_move !== null && !['B','W'].includes(player_to_move)) fail('Choose the next player.');
  if (komi !== null && (typeof komi!=='number' || !finite(komi) || Math.abs(komi)>400 || !Number.isInteger(komi*2))) fail('Enter integer or half-integer komi between -400 and 400.');
  return change(p,{rules,komi,player_to_move});
}
export function observation(p, reviewed=p.reviewed) {
  return {board_size:p.board_size,coordinate_system:p.coordinate_system,states:[...p.states],known:[...p.known],
    rules:p.rules,komi:p.komi,player_to_move:p.player_to_move,reviewed};
}
export function setReviewed(p, reviewed) {
  if (reviewed) snapshotRequest(observation(p,true),'review-validation');
  return {...p, reviewed:reviewed===true, revision:p.revision+1, analysis:null};
}
export function analysisTicket(p, id=newId()) {
  const o=observation(p);
  snapshotRequest(o,id);
  return {id, position_id:p.id,revision:p.revision,photo_id:p.photo?.id ?? null,observation:o};
}
export function ticketCurrent(p,ticket) {
  return p.id===ticket.position_id && p.revision===ticket.revision && (p.photo?.id ?? null)===ticket.photo_id &&
    JSON.stringify(observation(p))===JSON.stringify(ticket.observation);
}
export function attachAnalysis(p,ticket,body) {
  if (!ticketCurrent(p,ticket)) fail('Position changed. Discarded the previous analysis.');
  const context=buildReviewContext(ticket.observation,body,{photo:p.photo,note:p.note});
  return {...p,analysis:context};
}
export function gatewayBody(ticket) { return {observation:clone(ticket.observation), include_ownership:false}; }
export function validateHttpUrl(value,{base=false}={}) {
  let url; try { url=new URL(String(value).trim()); } catch { fail('Enter a complete http:// or https:// URL.'); }
  if (!['http:','https:'].includes(url.protocol) || url.username || url.password) fail('Use HTTP(S) without credentials in the URL.');
  if (base && (url.search || url.hash)) fail('Gateway base URL must not contain a query or fragment.');
  if (url.hash) fail('Remove the URL fragment.');
  return base ? url.href.replace(/\/+$/,'') : url.href;
}
export function coordinate(index,n) { return 'ABCDEFGHJKLMNOPQRST'[index%n]+(n-Math.floor(index/n)); }
const sgfEscape=value=>String(value).replace(/\\/g,'\\\\').replace(/\]/g,'\\]').replace(/\r\n?|\n/g,' ');
export function positionSGF(p) {
  snapshotRequest(observation(p),'sgf-position');
  const stones=state=>p.states.flatMap((v,i)=>v===state?['['+String.fromCharCode(97+i%p.board_size)+String.fromCharCode(97+Math.floor(i/p.board_size))+']']:[]).join('');
  const black=stones(1),white=stones(2);
  return `(;GM[1]FF[4]CA[UTF-8]AP[GoPhoto:0.1]SZ[${p.board_size}]KM[${p.komi}]RU[${sgfEscape(p.rules)}]PL[${p.player_to_move}]GN[${sgfEscape(p.title||'Current photo position')}]C[${sgfEscape('Current position from a photograph. Move order and ko history were not recorded. '+p.note)}]${black?'AB'+black:''}${white?'AW'+white:''})\n`;
}
export function positionRecord(p) {
  return clone({...p,kind:'photo-position',schema_version:1,saved_at:new Date().toISOString(),move_history:[],history_status:'not-recorded'});
}
export function restorePosition(record) {
  if (!record || record.schema_version!==1 || record.kind!=='photo-position' || typeof record.id!=='string' || !record.id || record.id.length>200) fail('Unsupported saved position.');
  sizeOK(record.board_size); statesOK(record.states,record.board_size);
  if (record.coordinate_system!=='top-left-row-major') fail('Saved coordinate system is unsupported.');
  if (!Array.isArray(record.known) || record.known.length!==record.states.length || record.known.some((v,i)=>v!==(record.states[i]!==-1))) fail('Saved known mask does not match states.');
  if (record.photo != null) photoOK(record.photo);
  if (record.corners != null) {
    if (!record.photo) fail('Saved corners have no photo.');
    checkCorners(record.corners,record.photo.width,record.photo.height);
  }
  if (!Array.isArray(record.corrections) || record.corrections.some(c=>!c || !Number.isInteger(c.row)||!Number.isInteger(c.col)||c.row<0||c.col<0||c.row>=record.board_size||c.col>=record.board_size||![-1,0,1,2].includes(c.from)||![-1,0,1,2].includes(c.to))) fail('Invalid saved corrections.');
  let p=createPosition(record.board_size,record.id);
  p=setSettings(p,{rules:record.rules,komi:record.komi,player_to_move:record.player_to_move});
  return {...p,revision:0,states:[...record.states],known:[...record.known],photo:clone(record.photo??null),
    corners:clone(record.corners??null),recognition:clone(record.recognition??null),corrections:clone(record.corrections),
    created_at:typeof record.created_at==='string'?record.created_at:p.created_at,
    title:String(record.title??'').slice(0,160),note:String(record.note??'').slice(0,2000),favourite:record.favourite===true,
    reviewed:false,analysis:null};
}
export function backupJSON(records) {
  return JSON.stringify({schema_version:1,kind:'go-photo-backup',exported_at:new Date().toISOString(),positions:records},null,2)+'\n';
}
export function parseBackup(text) {
  if (typeof text!=='string' || text.length>80*1024*1024) fail('Backup is too large (maximum 80 MB).');
  const b=JSON.parse(text);
  if (b?.schema_version!==1 || b.kind!=='go-photo-backup' || !Array.isArray(b.positions) || b.positions.length>500) fail('Unsupported backup.');
  const seen=new Set();
  return b.positions.map(record=>{
    const p=restorePosition(record);
    if (seen.has(p.id)) fail('Duplicate position IDs in backup.');
    seen.add(p.id); return positionRecord(p);
  });
}
