// Coordinate the recording screen. Save each camera response before recognition and commit moves through a single consumer.
import {verifyUnchanged} from './verify-unchanged.mjs';
import {LastReview,reviewText} from './last-review.mjs'
import {idleReplay} from './idle-replay.mjs';
import {captureBuffer} from './capture-buffer.mjs';
import {cameraCode,cameraRetry} from './camera-error.mjs';
import {restoreArchive} from './archive-replay.mjs';
import {recover,showRecovery,forgetRecovery} from './recovery.mjs';
import {journal,dropJournal} from './capture-journal.mjs';
import * as V from './perspective.mjs';
import {localAnalysis} from "./local-katago.mjs";
import {finishedReviews,mergeReview,verifyReviewRecord} from './finished-review.mjs';
import {createFrameReader,recordingUrl} from './local-board.mjs';
import {installPreview} from './camera-preview.mjs';
import {GameStorage} from './game-storage.mjs';
import {installHistory} from './saved-games.mjs';
import * as G from './game.mjs';
import {checkCorners,validateHttpUrl} from './core.mjs';
import {nativeGameRepository} from './game-repository.mjs';
import {validateSavedPhoto} from './photo-observation.mjs';
import {cameraCapacity} from './camera-session.mjs';
import {nativeCall,setAwake} from './minimal-native.mjs';
import {BufferedRecorder,trackLocalChanges} from './buffered-recorder.mjs';
import {PositionTrail,saveGap} from './minimal-recorder.mjs';
import {MinimalAnalysisQueue} from './minimal-analysis.mjs';
import {positionInsights,buildVariationPreview,renderChoices} from './analysis-insights.mjs';
import {DEFAULT_THEME,THEMES,themeText,applyTheme,trendGeometry} from './themes.mjs';

// Calls from $: getElementById.
const $=id=>document.getElementById(id),copy=x=>JSON.parse(JSON.stringify(x));
const CONNECTION_KEY='go-minimal-connections-v1',LAST_KEY='go-minimal-last-game-v1';
const messages={
 ko:{
  title:'바둑 기보',ready:'준비 완료',recording:'기록 중',paused:'일시 정지',saved:'기보 저장 완료',saving:'저장 중',opening:'불러오는 중…',
  start:'대국 시작',resume:'대국 계속하기',end:'대국 종료',ending:'종료 중…',reconnect:'다시 연결',initial:'대국 시작',position:'시작 국면',
  turn:n=>`${n}수`,total:(n,p)=>`총 ${n}수${p?' · '+(p==='B'?'흑':'백')+' 착수':''}`,previous:'이전 수',next:'다음 수',
  analysis:'국면',waiting:'첫 수를 기다리는 중',analysing:'분석 중…',analysisError:'분석이 아직 끝나지 않았습니다.',equal:'호각',
  lead:(p,n)=>`${p==='B'?'흑':'백'} ${n}집 우세`,detail:(win,move)=>`흑 승률 ${win}%${move?' · 다음 수 '+(move==='pass'?'한 수 쉼':move):''}`,
  connection:'기기 연결',camera:'카메라 주소',computer:'컴퓨터 주소(선택)',password:'컴퓨터 연결 비밀번호',language:'언어',
  defaults:'19줄 · 일본 규칙 · 덤 6집 반',cancel:'취소',connect:'연결 후 시작',locating:'바둑판 인식 중…',
  unclear:'바둑판이 잘 보이지 않아 다시 인식하고 있습니다.',unclearPaused:'바둑판이 계속 보이지 않아 기록을 일시 정지했습니다.',
  gap:'영상이 끊겨 기록을 일시 정지했습니다.',missing:'기록이 중간에 끊겼습니다. 지금까지의 기보를 저장했습니다.',
  retry:'카메라 연결을 확인한 뒤 ‘다시 연결’을 누르세요.',storage:'저장을 확인할 수 없습니다. 저장 공간을 확인한 뒤 다시 시도하세요.',
  loadError:'이전 기보를 불러올 수 없습니다.',setup:'현재 국면을 인식했습니다. 다음 수를 기다립니다.',ended:'기보를 저장했습니다.',
  needNative:'휴대폰에 설치한 앱에서 열어 주세요.',badConfig:'카메라 주소를 확인하고 설정을 다시 저장하세요.',
  toPlay:p=>p==='B'?'흑 차례':'백 차례',trend:'흑 승률',chartAxis:'수순',trendEmpty:'분석이 끝나면 표시됩니다.',
  chartLabel:'수순별 승률 보기',suggestions:'다음 수 추천',variation:'변화도',noSuggestions:'분석이 끝나면 추천 수가 표시됩니다.',
  variationBoard:a=>`변화도 ${a}`,returnGame:'실전으로 돌아가기',sourcePosition:n=>`실전 ${n}수`,
  settings:'기기 설정',autoStart:'앱으로 돌아오면 일시 정지한 대국에 다시 연결 시도',handAlert:'손이 보입니다. 손을 치운 뒤 계속하세요.',
  cornerAlert:'바둑판의 네 모서리가 모두 보이도록 조정하세요.',uncertainAlert:'일부 교차점이 잘 보이지 않습니다. 가림, 빛 반사, 초점을 확인하세요.',
  cameraRetry:'영상을 받지 못했습니다. 카메라의 Wi-Fi 또는 블루투스 연결을 확인하고 다시 시도하세요.',
  history:'지난 대국',close:'닫기',back:'목록으로',emptyGames:'이 기기에 저장된 기보가 없습니다.',partialGames:'일부 기보를 불러올 수 없습니다.',
  noAnalysis:'아직 복기할 수 있는 국면이 없습니다.',archiveLocal:'이 기기에 저장 · 최근 수정순',saveOnly:'설정 저장',
  
  connecting:'카메라 연결 중',cancelConnect:'연결 취소',finishedLabel:'종료',liveLabel:'기록 중',trail:'복기',restart:'국면',
  alignBoard:'바둑판 인식 중입니다. 아직 돌을 놓지 마세요.',boardReady:'바둑판을 인식했습니다. 대국을 시작하세요.',
  syncCamera:'카메라의 Wi-Fi 또는 블루투스 연결을 확인하세요.',frameError:'바둑판 처리 중 오류가 발생해 기록을 일시 정지했습니다.'
 },
 zh:{title:'围棋记谱',ready:'准备开始',recording:'正在记录',paused:'已暂停',saved:'本局已保存',saving:'正在保存',opening:'正在打开…',start:'开始对局',resume:'继续对局',end:'结束对局',ending:'正在结束…',reconnect:'重新连接',initial:'开局',position:'起始局面',turn:n=>`第 ${n} 手`,total:(n,p)=>`共 ${n} 手${p?' · '+(p==='B'?'黑棋':'白棋')+'落子':''}`,previous:'上一手',next:'下一手',analysis:'局面',waiting:'等待第一手',analysing:'正在分析…',analysisError:'分析暂未完成',equal:'双方局势接近',lead:(p,n)=>`${p==='B'?'黑棋':'白棋'}领先 ${n} 目`,detail:(win,move)=>`黑胜率 ${win}%${move?' · 下一手 '+(move==='pass'?'停一手':move):''}`,connection:'连接设备',camera:'相机地址',computer:'电脑地址',password:'连接密码',language:'语言',defaults:'19路 · 日本规则 · 贴6.5目',cancel:'取消',connect:'连接并开始',locating:'正在识别棋盘…',unclear:'暂时没有看清棋盘，正在重试。',unclearPaused:'仍未看清棋盘，记录已暂停。',gap:'照片中断，记录已暂停。',missing:'未能连续记录，本局已保存。',retry:'连接失败。请检查相机连接，再点“重新连接”。',storage:'未能确认保存。请检查存储空间后重试。',loadError:'上次记录暂时无法打开。',setup:'已识别当前局面，等待下一手。',ended:'对局已保存。',needNative:'请在已安装的手机应用中打开。',badConfig:'请检查相机地址，再保存设置。'},
 ja:{title:'囲碁の記録',ready:'開始できます',recording:'記録中',paused:'一時停止中',saved:'保存済み',saving:'保存中',opening:'開いています…',start:'対局を開始',resume:'記録を再開',end:'対局を終了',ending:'終了しています…',reconnect:'再接続',initial:'開始局面',position:'開始局面',turn:n=>`${n}手目`,total:(n,p)=>`全${n}手${p?' · '+(p==='B'?'黒':'白')+'の着手':''}`,previous:'一手戻る',next:'一手進む',analysis:'形勢',waiting:'着手を待っています',analysing:'解析中…',analysisError:'解析がまだ完了していません',equal:'ほぼ互角',lead:(p,n)=>`${p==='B'?'黒':'白'}が${n}目リード`,detail:(win,move)=>`黒の勝率 ${win}%${move?' · 次の推奨手 '+(move==='pass'?'パス':move):''}`,connection:'機器に接続',camera:'カメラのアドレス',computer:'パソコンのアドレス',password:'接続用パスワード',language:'言語',defaults:'19路盤 · 日本ルール · コミ6.5目',cancel:'キャンセル',connect:'接続して開始',locating:'盤面を読み取っています…',unclear:'盤面が見えにくいため、再度読み取っています。',unclearPaused:'盤面を読み取れなかったため、一時停止しました。',gap:'写真の受信が途切れたため、一時停止しました。',missing:'盤面の変化を追えなかったため、ここまでの記録を保存しました。',retry:'接続できません。カメラの接続を確認し、再接続してください。',storage:'保存を確認できません。空き容量を確認してから、もう一度お試しください。',loadError:'前回の記録を開けませんでした。',setup:'現在の局面を読み取りました。次の着手を待っています。',ended:'対局を保存しました。',needNative:'インストールしたアプリで開いてください。',badConfig:'カメラのアドレスを確認し、設定を保存し直してください。'},
 en:{title:'Go record',ready:'Ready',recording:'Recording',paused:'Paused',saved:'Game saved',saving:'Saving',opening:'Opening…',start:'Start game',resume:'Resume recording',end:'End game',ending:'Finishing…',reconnect:'Reconnect',initial:'Start',position:'Starting position',turn:n=>`Move ${n}`,total:(n,p)=>`${n} ${n===1?'move':'moves'}${p?' · '+(p==='B'?'Black':'White')+' played':''}`,previous:'Previous move',next:'Next move',analysis:'Position',waiting:'Waiting for the first move',analysing:'Analysing…',analysisError:'Analysis is not ready yet',equal:'The position is even',lead:(p,n)=>`${p==='B'?'Black':'White'} leads by ${n} points`,detail:(win,move)=>`Black win rate ${win}%${move?' · Next '+(move==='pass'?'pass':move):''}`,connection:'Connect devices',camera:'Camera address',computer:'Computer address',password:'Connection password',language:'Language',defaults:'19 × 19 · Japanese rules · 6.5 komi',cancel:'Cancel',connect:'Connect and start',locating:'Reading the board…',unclear:'The board is unclear. Trying the next photo.',unclearPaused:'The board is still unclear. Recording is paused.',gap:'Photos stopped arriving. Recording is paused.',missing:'Some changes could not be followed. This record has been saved.',retry:'Check the camera connection, then tap Reconnect.',storage:'Save not confirmed. Check available storage and try again.',loadError:'The previous game could not be opened.',setup:'Starting position read. Waiting for the next move.',ended:'Game saved.',needNative:'Open the installed mobile app.',badConfig:'Check the camera address and save the settings again.'}
};
let language='zh';
let currentTheme=DEFAULT_THEME,palette=THEMES[currentTheme],themeBusy=false,lastTrendPosition=null;
applyTheme(currentTheme,document);palette={...palette,grid:"#59412E",chart:"#8B402C",accent:"#8B402C",candidate:"#40596B"};
Object.assign(messages.zh,{toPlay:p=>p==='B'?'黑棋下一手':'白棋下一手',trend:'黑方胜率',chartAxis:'手数',trendEmpty:'分析完成后显示',chartLabel:'按手数回看胜率',suggestions:'下一手建议',variation:'后续变化',noSuggestions:'分析完成后显示建议',variationBoard:a=>`变化 ${a}`,returnGame:'返回实战',sourcePosition:n=>`实战第 ${n} 手`});
Object.assign(messages.ja,{toPlay:p=>p==='B'?'黒の次の一手':'白の次の一手',trend:'黒の勝率',chartAxis:'手数',trendEmpty:'解析が終わると表示します',chartLabel:'手数ごとの勝率を表示',suggestions:'次の推奨手',variation:'想定手順',noSuggestions:'解析が終わると候補を表示します',variationBoard:a=>`参考図 ${a}`,returnGame:'実戦に戻る',sourcePosition:n=>`実戦 ${n} 手目`});
Object.assign(messages.en,{toPlay:p=>p==='B'?'Black to play':'White to play',trend:'Black win rate',chartAxis:'Move',trendEmpty:'Waiting for analysis',chartLabel:'Review win rate by move',suggestions:'Suggested next moves',variation:'Continuation',noSuggestions:'Suggestions appear after analysis',variationBoard:a=>`Variation ${a}`,returnGame:'Back to game',sourcePosition:n=>`Game · move ${n}`});
Object.assign(messages.zh,{settings:'设备设置',autoStart:'返回应用时尝试继续已暂停的对局',password:'电脑服务密码'});
Object.assign(messages.ja,{settings:'機器の設定',autoStart:'アプリに戻ったときに中断した対局の再接続を試す',password:'パソコン接続用パスワード'});
Object.assign(messages.en,{settings:'Device settings',autoStart:'Try to resume a paused game when I return',password:'Computer connection password'});
// Calls from ruleChoice: getItem, includes.
function ruleChoice(){
 let value
 try{value=localStorage.getItem('go-record.lab.rule.v2')}catch{}
 const rules=['chinese','korean'].includes(value)?value:'japanese'
 return {rules,komi:rules==='chinese'?7.5:6.5}
}
const LANGUAGE_KEY='go-record.lab.language.v2';
// Calls from preferredLanguage: getItem, getLanguage, read.
function preferredLanguage(){
 for(const read of [()=>localStorage.getItem(LANGUAGE_KEY),()=>window.GoNative?.getLanguage?.(),()=>localStorage.getItem('go-record.ui-language.v1')]){
  try{const code=read();if(typeof code==='string'&&Object.hasOwn(messages,code))return code;}catch{}
 }
 return 'zh';
}
// Calls from mirrorLanguage: getLanguage, catch, resolve.
function mirrorLanguage(code,explicit=false){
 try{
  const native=window.GoNative;
  if(!native?.setLanguage||(!explicit&&native.getLanguage?.()===code))return;
  Promise.resolve(native.setLanguage(code)).catch(()=>{});
 }catch{}
}
language=preferredLanguage();
try{if(localStorage.getItem(LANGUAGE_KEY)===language)mirrorLanguage(language)}catch{}
// Save language. Uses hasOwn, setItem, mirrorLanguage.
function saveLanguage(code){
 if(!Object.hasOwn(messages,code))throw Error('Unsupported language.');
 localStorage.setItem(LANGUAGE_KEY,code);mirrorLanguage(code,true);
}
Object.assign(messages.zh,{computer:'电脑地址（可选）',handAlert:'检测到手部，请移开手再继续。',cornerAlert:'未找到完整棋盘，请让四角都入镜。',uncertainAlert:'部分交点看不清，请检查遮挡、反光和对焦。',cameraRetry:'未收到画面。请检查相机的 Wi-Fi 或蓝牙连接后重试。'});
Object.assign(messages.ja,{computer:'パソコンのアドレス（任意）',handAlert:'手が映っています。手をどけてください。',cornerAlert:'碁盤の四隅がすべて映るようにしてください。',uncertainAlert:'交点を読み取れません。遮りや反射、ピントを確認してください。',cameraRetry:'写真を取得できません。カメラのWi-FiまたはBluetooth接続を確認してください。'});
Object.assign(messages.en,{computer:'Computer address (optional)',handAlert:'Hand detected. Move your hand away from the board.',cornerAlert:'Board not located. Keep all four corners in view.',uncertainAlert:'Some intersections are unclear. Check for obstructions, glare or blur.',cameraRetry:'Capture failed. Check camera Wi-Fi or Bluetooth and retry.'});
Object.assign(messages.zh,{history:'历史对局',close:'关闭',back:'返回列表',emptyGames:'这台手机还没有保存的对局。',partialGames:'部分记录暂时无法读取。',noAnalysis:'尚无可复盘的确定局面。',archiveLocal:'保存在本机 · 按最近更新时间排序',saveOnly:'保存设置',connecting:'正在连接相机',cancelConnect:'取消连接',finishedLabel:'已结束',liveLabel:'记录中'});
Object.assign(messages.ja,{history:'対局履歴',close:'閉じる',back:'一覧に戻る',emptyGames:'この端末に保存された対局はありません。',partialGames:'一部の記録を読み込めませんでした。',noAnalysis:'確定した局面がありません。',archiveLocal:'この端末に保存・更新日時の新しい順',saveOnly:'設定を保存',connecting:'カメラに接続中',cancelConnect:'接続を中止',finishedLabel:'終了',liveLabel:'記録中'});
Object.assign(messages.en,{history:'Game history',close:'Close',back:'Back to list',emptyGames:'No games saved on this phone yet.',partialGames:'Some games could not be loaded.',noAnalysis:'No confirmed position.',archiveLocal:'On this phone · Most recently updated first',saveOnly:'Save settings',connecting:'Connecting to camera',cancelConnect:'Cancel connection',finishedLabel:'Finished',liveLabel:'Recording'});
Object.assign(messages.zh,{trail:'复盘',restart:'复盘'});
Object.assign(messages.en,{trail:'Board history',restart:'Board position'});
Object.assign(messages.ja,{trail:'盤面の記録',restart:'局面'});
// Resolve text or a language choice for the active interface.
const tr=(key,...args)=>typeof messages[language][key]==='function'?messages[language][key](...args):messages[language][key];
let nextConfig=null;
let config={camera:'http://192.168.4.1/capture',gateway:'',password:'',autoStart:false};
try{const old=JSON.parse(localStorage.getItem('go-photo-connections-v1')||'{}');config={...config,camera:old.camera||config.camera,gateway:old.gateway||'',...JSON.parse(localStorage.getItem(CONNECTION_KEY)||'{}')};config.autoStart=config.autoStart===true;config.gateway='';config.password='';}catch{}
let repository=null,game=null,selectedTurn=0,followLatest=true,ready=false,starting=false,ending=false,run=null,saveCount=0,connectionFailed=false;
let noticeKey=null,noticeError=false,lastBoardKey=null,openingFailed=false;
let failedReview=null;
const summaryHistory=new Map();let historyScope=null,selectedCandidate=0,candidateTurn=null,currentInsights=null,showingVariation=false;
// Calls from syncHistory: clear.
function syncHistory(){const scope=game?JSON.stringify([game.id,game.initial_states,game.initial_player,game.rules,game.komi]):null;if(historyScope!==scope){summaryHistory.clear();historyScope=scope;selectedCandidate=0;candidateTurn=null;showingVariation=false;}}

// Calls from enqueueSavedMoves: catch, then, reviewGame.
function enqueueSavedMoves(){
 if(game?.status!=='ended')return;
 const source=repository,id=game.id;
 failedReview=null;
 reviewGame(game,{repository:source}).then(()=>{if(game?.id===id)render();}).catch(error=>{
  console.error('Local review',error);
  if(game?.id===id){failedReview=id;render();}
 });
}

// Calls from notice: renderNotice.
function notice(key,error=false){noticeKey=key;noticeError=error;renderNotice();}
// A repeated render must not re-announce an unchanged live region.
// Resolve text or a language choice for the active interface.
function say(el,text){if(el.textContent!==text)el.textContent=text}
// Render notice. Uses paintReview, say, toggle.
function renderNotice(){
 paintReview()
 const element=$('notice')
 // The header reports confirmed saves. Do not repeat them or a previous failure during retry.
 const show=noticeKey&&noticeKey!=='ended'&&!(noticeKey==='storage'&&ending&&!run)
 element.hidden=!show
 const retryEnd=show&&noticeKey==='storage'&&!run&&game?.status==='paused'
 const instruction=retryEnd?({
  zh:'要重新保存，请点“结束对局”，再点“保存并分析”。',
  ja:'保存をやり直すには「対局を終了」から「保存して解析」を選んでください。',
  en:'To retry, choose End game, then Save and analyze.',
  ko:'다시 저장하려면 ‘대국 종료’를 누른 뒤 ‘저장 후 분석’을 선택하세요.'
 })[language]:null
 say(element,instruction||(show?tr(noticeKey):''))
 element.classList.toggle('error',noticeError)
}
// Calls from transportUrl: test.
function transportUrl(url){
 return $('cameraTransport')?.value==='ble' && /^http:\/\/192\.168\.4\.1\/(preview|capture)(\?gray=0)?$/.test(url)?url.split('?')[0]+'?ble=1':url;
}
const livePreview=installPreview({$,locale:()=>language,camera:()=>validateHttpUrl(config.camera),recording:()=>!!run&&!run.stopped,capture:url=>nativeCall('capture',[transportUrl(url)],5000)});
// Calls from staticText: label, say, resetEngineChoice.
function staticText(){
 livePreview?.label();
 if(language==='ko'&&$('previewLabel'))$('previewLabel').textContent='카메라 미리보기';
 const modeText=({ko:['저장 후 분석','대국 중 분석','수순과 시간만 기록하고 저장 후 자동으로 분석합니다.','대국 중에는 승률만 표시합니다. 기록이 느려질 수 있습니다. 저장 후 전체 기보를 분석합니다.'],zh:['存档后分析','对局中分析','只记录手顺和时间，存档后自动分析。','局中仅显示胜率，可能拖慢记谱。存档后补全分析。'],ja:['保存後に解析','対局中に解析','手順と時刻を記録し、保存後に自動で解析します。','対局中は勝率のみ表示します。記録が遅くなる場合があります。'],en:['After saving','During play','Record moves and times. Analyze automatically after saving.','Live win rate only. Recording may slow down. Full review follows saving.']})[language]||[];
 say($('afterRateLabel'),modeText[0]);say($('liveRateLabel'),modeText[1]);

 if($('cameraTransport'))$('cameraTransport').disabled=!!run||starting||ending;
 resetEngineChoice()
 $('liveRate').disabled=$('afterRate').disabled=true
 $('liveRate').closest('label').hidden=true
 $('liveRate').closest('label').style.display='none'
 $('engineHint').hidden=false
 say($('engineHint'),({zh:'本局只记谱。确认结束并保存后才分析。',ja:'対局中は記録のみです。終局を確認し、保存した後に解析します。',en:'Recording only. Analysis starts after you confirm the end and the game is saved.',ko:'대국 중에는 기록만 합니다. 종료를 확인하고 저장한 뒤 분석합니다.'})[language])
 document.documentElement.lang=language==='zh'?'zh-Hans':language;document.title=tr('title');
 $('trendScrollHint').textContent=language==='ko'?'옆으로 밀어 수순 보기':themeText(language).scroll;
 $('quickLanguage').value=language;$('quickLanguage').setAttribute('aria-label',tr('language'));$('board').setAttribute('aria-label',tr('turn',selectedTurn));
 $('trendTitle').textContent=tr('trend');$('winrateChart').setAttribute('aria-label',tr('chartLabel'));$('trendEmpty').textContent=tr('trendEmpty');$('recommendationTitle').textContent=tr('suggestions');$('variationLabel').textContent=tr('variation');$('exitVariation').textContent=tr('returnGame');
 for(const [id,key] of [['appTitle','title'],['analysisTitle','analysis'],['connectionTitle','connection'],['cameraLabel','camera'],['computerLabel','computer'],['passwordLabel','password'],['languageLabel','language'],['connectionCancel','cancel'],['connectionSave','connect']])$(id).textContent=tr(key);
 if(!$('connection').open)$('gameDefaults').value=ruleChoice().rules
 const names={zh:['中国规则','日本规则','韩国规则'],ja:['中国ルール','日本ルール','韓国ルール'],ko:['중국식','일본식','한국식'],en:['Chinese','Japanese','Korean']}
 Array.from($('gameDefaults').options).forEach((x,j)=>x.textContent=names[language][j])
 $('gameDefaults').disabled=!!run||starting||ending
 $('linkModeTitle').textContent={zh:'连接方式',ja:'接続方法',en:'Connection',ko:'연결 방식'}[language]
 if(!$('connectionError').hidden)say($('connectionError'),tr('badConfig'))
 paintFrameAlert()
 $('rulesLabel').textContent={zh:'围棋规则',ja:'ルール',en:'Rules',ko:'바둑 규칙'}[language]

 $('pastGames').textContent=tr('history');$('saveOnly').textContent=tr('saveOnly');
 $('connectionSave').hidden=!!run||starting||ending;
 $('connectionSettings').textContent=tr('settings');$('autoStartLabel').textContent=tr('autoStart');
 $('previous').setAttribute('aria-label',tr('previous'));$('next').setAttribute('aria-label',tr('next'));renderNotice();
}
// Calls from rateLabel: label.
function rateLabel(side){
 return language==='ko'?(side==='W'?'백 승률':'흑 승률'):V.label(language,side);
}
// Handle analysis state in minimal-app.
function analysisState(){return game?analysis.get(game,selectedTurn):null;}
// Render analysis. Uses syncHistory, analysisState, closest.
function renderAnalysis(){
 syncHistory();
 const result=analysisState();
 const ended=game?.status==='ended'&&!starting&&!run;
 $('recommendations').hidden=!ended;
 $('trendTitle').closest('section').hidden=!ended;
 const live=false;
 $('analysisTitle').closest('section').hidden=!ended&&!live;
 if(!ended){
  showingVariation=false;currentInsights=null;
  const side=V.side(game?.id);
  const value=result?.summary?.blackWinrate;
  say($('evaluation'),live&&Number.isFinite(value)?rateLabel(side)+' '+((side==='W'?1-value:value)*100).toFixed(1)+'%':live&&result?.status==='error'?tr('analysisError'):tr('waiting'));
  $('analysisDetail').textContent='';
  renderInsights(null);return;
 }
 if(result?.status==='complete'&&result.summary){
  const summary=result.summary,score=summary.blackScoreLead;
  say($('evaluation'),Math.abs(score)<.05?tr('equal'):tr('lead',score>0?'B':'W',Math.abs(score).toFixed(1)));
  const detail=V.detail(game.id,language,summary,true);
  $('analysisDetail').textContent=language==='ko'?detail.replace('Black win rate','흑 승률').replace('White win rate','백 승률').replace('Black to play','흑 추천 수').replace('White to play','백 추천 수').replace('Next move','다음 수').replace('pass','한 수 쉼'):detail;
 }else{
  say($('evaluation'),result?.status==='error'||(game&&failedReview===game.id)?tr('analysisError'):game&&reviews.busy(game.id)?tr('analysing'):selectedTurn>0?tr('noAnalysis'):tr('waiting'));
  $('analysisDetail').textContent='';
 }
 renderInsights(result?.status==='complete'?result.summary:null);renderTrend();
}
// Render insights. Uses positionInsights, renderChoices.
function renderInsights(summary){
 if(candidateTurn!==selectedTurn){selectedCandidate=0;candidateTurn=selectedTurn;showingVariation=false;}
 const insights=game&&summary?positionInsights(game,selectedTurn,summary,summaryHistory.get(selectedTurn-1),language):null;
 const candidates=insights?.candidates??[];
 if(!candidates[selectedCandidate]?.pv.length)showingVariation=false;
 // Only an explicitly opened variation is available to the board and its click handler.
 currentInsights=showingVariation?insights:null;
 if(!showingVariation)selectedCandidate=0;
 $('moveChange').textContent=insights?.changeText??'';
 renderChoices($('candidateList'),game?.id,candidates,showingVariation?selectedCandidate:null,chooseCandidate);
 const pick=candidates[selectedCandidate];
 $('candidateReason').textContent=pick?.reason??tr('noSuggestions');
 $('recommendationTitle').textContent=pick?tr('toPlay',pick.player):tr('suggestions');
 $('variationPanel').hidden=!showingVariation;
 $('candidateVariation').textContent=showingVariation?pick.pvText:'';
 $('variationToolbar').hidden=!showingVariation;
 $('variationCaption').textContent=tr('variationBoard',selectedCandidate+1);
 $('analysisTitle').textContent=showingVariation?tr('sourcePosition',selectedTurn):tr('analysis');
}
// Render trend. Uses drawTrend.
function renderTrend(){
 drawTrend($,game,summaryHistory,selectedTurn);
}
// Draw trend. Uses side, rateLabel, setAttribute.
function drawTrend($,game,summaryHistory,selectedTurn){
 const color=V.side(game?.id),title=rateLabel(color);
 $('trendTitle').textContent=title;
 $('winrateChart').setAttribute('aria-label',title);
 if(color==='W')summaryHistory=new Map([...summaryHistory].map(([t,v])=>[t,{blackWinrate:1-v.blackWinrate}]));

 const svg=$('winrateChart'),group=$('trendDrawing'),viewport=$('trendViewport'),total=game?.moves.length??0;
 // Return the value of bottom-(bottom-top)*w.
 const plot=trendGeometry(summaryHistory,total,selectedTurn),{left,right,top,bottom}=plot,y=w=>bottom-(bottom-top)*w;
 svg.setAttribute('viewBox',`0 0 ${plot.width} 105`);svg.style.width=plot.dense?plot.width+'px':'100%';svg.style.height=plot.dense?'105px':'auto';
 svg.setAttribute('aria-valuemax',String(total));svg.setAttribute('aria-valuenow',String(selectedTurn));
 svg.setAttribute('aria-valuetext',tr('turn',selectedTurn)+(plot.selected?' · '+(plot.selected.value*100).toFixed(1)+'%':''));
 $('trendSelection').textContent=plot.selected?(plot.selected.value*100).toFixed(1)+'%':'—';$('trendScrollHint').hidden=!plot.dense;
 // Calls from make: createElementNS, entries, setAttribute.
 const ns='http://www.w3.org/2000/svg',make=(tag,attrs,text)=>{const e=document.createElementNS(ns,tag);for(const[k,v]of Object.entries(attrs))e.setAttribute(k,String(v));if(text!==undefined)e.textContent=text;return e;};group.replaceChildren();
 for(const value of [0,50,100]){const py=y(value/100);group.append(make('line',{x1:left,y1:py,x2:right,y2:py,class:value===50?'guide midline':'guide'}),make('text',{x:35,y:py+4,'text-anchor':'end'},value+'%'));}
 group.append(make('text',{x:left,y:100,'text-anchor':'middle'},'0'),make('text',{x:(left+right)/2,y:100,'text-anchor':'middle'},tr('chartAxis')),make('text',{x:right,y:100,'text-anchor':'end'},String(total)));
 for(const segment of plot.segments){
  if(segment.length>1)group.append(make('path',{d:segment.map((p,i)=>`${i?'L':'M'}${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' '),class:'curve'}));
  for(const point of segment)group.append(make('circle',{cx:point.x,cy:point.y,r:3.4,class:'data-point','data-turn':point.turn}));
 }
 group.append(make('line',{x1:plot.selectionX,y1:top,x2:plot.selectionX,y2:bottom,class:'selection'}));
 if(plot.selected){group.append(make('circle',{cx:plot.selected.x,cy:plot.selected.y,r:6.3,class:'selected-point'}),make('circle',{cx:plot.selected.x,cy:plot.selected.y,r:2.7,class:'selected-center'}));}
 $('trendEmpty').hidden=plot.segments.length>0;
 const position=JSON.stringify([svg.id,game?.id,total,selectedTurn]);
 if(position!==lastTrendPosition){lastTrendPosition=position;if(plot.dense){const width=viewport.clientWidth||340;if(plot.selectionX<viewport.scrollLeft+20||plot.selectionX>viewport.scrollLeft+width-20)viewport.scrollLeft=Math.max(0,plot.selectionX-width/2);}else viewport.scrollLeft=0;}
}

// Select turn. Uses render.
function selectTurn(turn){if(!game)return;showingVariation=false;selectedTurn=Math.max(0,Math.min(game.moves.length,turn));followLatest=selectedTurn===game.moves.length;render();}
// Calls from chooseCandidate: renderInsights, analysisState, drawBoard.
function chooseCandidate(index){
 selectedCandidate=index;showingVariation=true;followLatest=false;
 renderInsights(analysisState()?.summary);drawBoard();
 if(showingVariation)$('variationToolbar').scrollIntoView?.({block:'start',behavior:'smooth'});
}
// Calls from leaveVariation: render.
function leaveVariation(){showingVariation=false;followLatest=selectedTurn===(game?.moves.length??0);render();}
// Calls from paintWood: createLinearGradient, addColorStop, fillRect.
function paintWood(ctx,width,height){
 const wood=ctx.createLinearGradient(0,0,width,height);wood.addColorStop(0,"#F4DFBD");wood.addColorStop(1,"#DDBA91");ctx.fillStyle=wood;ctx.fillRect(0,0,width,height);
 // Fine stationary grain is drawn with the board; no texture bitmap or animation.
 let seed=1731;const random=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
 for(let i=0;i<112;i++){
  const x=random()*width,phase=random()*6.283,amplitude=1.5+random()*4;
  const rgb=[1,3,5].map(i=>parseInt(palette.grid.slice(i,i+2),16));ctx.strokeStyle=`rgba(${rgb.join(',')},${(.025+random()*.04).toFixed(3)})`;ctx.lineWidth=.45+random()*1.15;ctx.beginPath();
  for(let y=0;y<=height;y+=24){const px=x+Math.sin(y/145+phase)*amplitude+Math.sin(y/53+phase)*.65;y===0?ctx.moveTo(px,y):ctx.lineTo(px,y);}ctx.stroke();
 }
 ctx.fillStyle='rgba(252,249,246,.12)';ctx.fillRect(width*.28,0,width*.25,height);
}
// Draw board. Uses analysisState, paintPosition, getContext.
function drawBoard(){
 const summary=analysisState()?.summary;
 const suggested=currentInsights?.candidates??[];
 const hints=run&&!run.stopped&&followLatest&&selectedTurn===game?.moves.length&&!showingVariation
  ?(run.hint?[run.hint,...(run.pendingPoints??[]).filter(p=>p.point!==run.hint.point)]:run.pendingPoints??[]):[];
 const key=JSON.stringify([hints.map(p=>[p.point,p.stone]),game?.id,game?.initial_states,game?.initial_player,game?.moves.slice(0,selectedTurn),suggested.map(c=>[c.move,c.pv]),selectedCandidate,showingVariation,language,currentTheme,summary?.recommendedMove]);
 if(key===lastBoardKey)return;lastBoardKey=key;
 paintPosition($('board'),game,selectedTurn,showingVariation,suggested,selectedCandidate);
 for(const hint of hints){
  const canvas=$('board'),ctx=canvas.getContext('2d'),n=game.board_size,step=(canvas.width-86)/(n-1);
  ctx.save();ctx.beginPath();ctx.arc(43+hint.point%n*step,43+Math.floor(hint.point/n)*step,step*.43,0,Math.PI*2);
  ctx.globalAlpha=.78;ctx.fillStyle=hint.stone===1?palette.black:palette.white;ctx.fill();
  ctx.globalAlpha=1;ctx.setLineDash([5,4]);ctx.strokeStyle='#1766b0';ctx.lineWidth=3;ctx.stroke();ctx.restore();
 }
}
// Calls from paintPosition: getContext, buildVariationPreview, replay.
function paintPosition(canvas,game,selectedTurn,showingVariation=false,suggested=[],selectedCandidate=0){
 const n=game?.board_size??19,ctx=canvas.getContext('2d'),margin=43,step=(canvas.width-2*margin)/(n-1);
 const preview=showingVariation&&game?buildVariationPreview(game,selectedTurn,suggested[selectedCandidate]?.pv):null;
 const board=preview?.states??(game?G.replay(game.initial_states,game.moves.slice(0,selectedTurn),n,game.initial_player,game.rules).states:Array(n*n).fill(0));
 const numbers=new Map((preview?.numbers??[]).map(label=>[label.point,label.number]));
 paintWood(ctx,canvas.width,canvas.height);ctx.strokeStyle=palette.grid;ctx.lineWidth=1.2;
 for(let i=0;i<n;i++){const p=margin+i*step;ctx.beginPath();ctx.moveTo(margin,p);ctx.lineTo(canvas.width-margin,p);ctx.moveTo(p,margin);ctx.lineTo(p,canvas.height-margin);ctx.stroke();}
 ctx.fillStyle=palette.grid;const stars=n===19?[3,9,15]:n===13?[3,6,9]:[2,4,6];
 for(const x of stars)for(const y of stars){ctx.beginPath();ctx.arc(margin+x*step,margin+y*step,3.8,0,Math.PI*2);ctx.fill();}
 ctx.font='22px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
 for(let i=0;i<n;i++){ctx.fillText(G.coordinate(i,n)[0],margin+i*step,18);ctx.fillText(String(n-i),17,margin+i*step);}
 for(let i=0;i<board.length;i++)if(board[i]){
  ctx.beginPath();ctx.arc(margin+i%n*step,margin+Math.floor(i/n)*step,step*.44,0,Math.PI*2);ctx.fillStyle=board[i]===1?palette.black:palette.white;ctx.fill();ctx.strokeStyle=board[i]===1?palette.blackBorder:palette.whiteBorder;ctx.lineWidth=1.4;ctx.stroke();
  if(numbers.has(i)){const number=numbers.get(i);ctx.fillStyle=board[i]===1?palette.white:palette.black;ctx.font=`700 ${number>9?22:30}px system-ui`;ctx.fillText(String(number),margin+i%n*step,margin+Math.floor(i/n)*step+1);}
 }
 if(!showingVariation&&game&&selectedTurn){const move=game.moves[selectedTurn-1],point=G.point(move[1],n);if(point!==null){ctx.beginPath();ctx.arc(margin+point%n*step,margin+Math.floor(point/n)*step,step*.1,0,Math.PI*2);ctx.fillStyle=move[0]==='B'?palette.white:palette.black;ctx.fill();}}
 canvas.setAttribute('aria-label',showingVariation?tr('variationBoard',selectedCandidate+1):tr('turn',selectedTurn));
}
let trailGame,trailIndex;
// Show trail. Uses toLocaleTimeString, paintPosition, showModal.
function showTrail(record,index){
 trailGame=record;const list=record.positionTrail;
 trailIndex=Math.max(0,Math.min(list.length-1,index));
 const item=list[trailIndex];
 $('trailTitle').textContent=tr('trail')+' '+(trailIndex+1)+' / '+list.length+' · '+(item.move?.join(' ')??tr('restart'))+' · '+new Date(item.at).toLocaleTimeString();
 paintPosition($('trailBoard'),{...record,initial_states:item.states,moves:[]},0);
 $('trailPrev').disabled=!trailIndex;$('trailNext').disabled=trailIndex===list.length-1;
 $('trailClose').textContent=tr('close');
 if(!$('trailDialog').open)$('trailDialog').showModal();
}
$('trailOpen').onclick=()=>showTrail(game,Infinity);
$('trailPrev').onclick=()=>showTrail(trailGame,trailIndex-1);
$('trailNext').onclick=()=>showTrail(trailGame,trailIndex+1);
$('trailClose').onclick=()=>$('trailDialog').close();
$('trailDialog').onclose=()=>{trailGame=null;};
Object.assign(messages.zh,{alignBoard:'正在识别棋盘，请先别落子',boardReady:'棋盘识别完成，可以开始对局'});
Object.assign(messages.ja,{alignBoard:'盤面を認識しています。まだ打たずにお待ちください',boardReady:'盤面を認識しました。対局を始めてください'});
Object.assign(messages.en,{alignBoard:'Finding the board. Please wait before playing.',boardReady:'Board detected. You can start playing.'});
const looseWords={
 zh:['查看未关联照片','照片未对应到具体手数。顺序按文件编号排列。','关闭','上一张','下一张','照片无法打开'],
 ja:['未関連の写真を見る','手数に紐づいていない写真です。ファイル番号順に表示します。','閉じる','前の写真','次の写真','写真を開けません'],
 en:['View unlinked photos','These photos have no move number. Sorted by file ID.','Close','Previous photo','Next photo','Cannot open photo'],
 ko:['연결되지 않은 사진 보기','수순에 연결되지 않은 사진입니다. 파일 번호 순으로 표시합니다.','닫기','이전 사진','다음 사진','사진을 열 수 없습니다']
}
let looseKey='',looseList=[],looseAt=0
// Show loose. Uses setAttribute, toLowerCase, showModal.
function showLoose(index){
 const t=looseWords[language]||looseWords.en
 if(!game||!looseList[index]||run||starting)return
 looseAt=index
 $('looseTitle').textContent=t[0]+' · '+(index+1)+' / '+looseList.length
 $('looseNote').textContent=t[1]
 $('looseClose').textContent=t[2]
 $('loosePrev').setAttribute('aria-label',t[3]);$('looseNext').setAttribute('aria-label',t[4])
 $('loosePrev').disabled=index===0;$('looseNext').disabled=index===looseList.length-1
 $('looseImage').alt=t[0]+' '+(index+1)
 $('looseImage').onerror=()=>{$('looseNote').textContent=t[5]}
 $('looseImage').src='/photos/'+game.id.toLowerCase()+'/'+looseList[index]
 if(!$('looseBox').open)$('looseBox').showModal()
}
$('loosePrev').onclick=()=>showLoose(looseAt-1)
$('looseNext').onclick=()=>showLoose(looseAt+1)
$('looseClose').onclick=()=>$('looseBox').close()
$('looseBox').onclose=()=>{if($('looseBox').open)return;$('looseImage').onerror=null;$('looseImage').removeAttribute('src')}
let looseEpoch=0,looseFailed=false
const looseRetry={zh:'照片列表读取失败，点此重试',ja:'写真一覧を読み込めません。再試行',en:'Couldn’t load photos. Tap to retry',ko:'사진 목록을 불러오지 못했습니다. 다시 시도'}
$('unlinked').onclick=()=>{
 if(!looseFailed)return showLoose(0)
 looseKey='';checkLoose()
}
// Check loose. Uses close, toLowerCase, catch.
function checkLoose(){
 const key=ready&&game?.status==='paused'&&!run&&!starting&&!ending?game.id+'-'+game.revision:''
 const btn=$('unlinked')
 if(key===looseKey){if(looseFailed)btn.textContent=looseRetry[language]||looseRetry.en;else if(looseList.length)btn.textContent=(looseWords[language]||looseWords.en)[0]+' · '+looseList.length;return}
 const epoch=++looseEpoch;looseFailed=false;looseKey=key;looseList=[];btn.hidden=true
 if($('looseBox').open)$('looseBox').close()
 if(!key)return
 const id=game.id.toLowerCase()
 nativeCall('longRecordStore',[JSON.stringify({op:'unlinkedOriginals',recordId:id})]).then(({storageResult:r})=>{
  if(epoch!==looseEpoch||key!==looseKey)return
  if(r?.game!==id||!Array.isArray(r.names))throw Error('Invalid photo list')
  looseList=r.names.filter(x=>/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}[.](jpg|png|webp)$/.test(x))
  btn.textContent=(looseWords[language]||looseWords.en)[0]+' · '+looseList.length
  btn.hidden=!looseList.length
 }).catch(()=>{if(epoch===looseEpoch&&key===looseKey){looseFailed=true;btn.textContent=looseRetry[language]||looseRetry.en;btn.hidden=false}})
}

// Calls from render: paintReview, checkLoose, showRecovery.
function render(){paintReview();checkLoose();
 showRecovery($('analysisTitle'),game,language);
 V.picker($('rateSide'),game?.id,language,render);
 if(language==='ko'&&$('rateSide')){
  for(const option of $('rateSide').options)option.textContent=rateLabel(option.value);
  $('rateSide').setAttribute('aria-label','승률 표시 기준');
 }
 $('trailOpen').hidden=true;
 $('trailOpen').textContent=tr('trail')+' · '+(game?.positionTrail?.length??0);
 staticText();const recording=!!run&&!run.stopped,connecting=recording&&run.frames===0;
 const banner=$('boardReady');
 const interrupted=recording&&(run.offline||run.decodePending);
 const opening=!interrupted&&(starting||recording)&&!ending&&!run?.resuming&&!run?.offline;
 const aligned=!!run?.anchor;
 banner.hidden=!opening||!!(run&&game?.moves.length);
 if(!banner.hidden){
  banner.classList.toggle('aligned',aligned);
  const line=tr(aligned?'boardReady':'alignBoard');
  if(banner.textContent!==line)banner.textContent=line;
 }
 const unavailable=noticeError&&noticeKey==='storage'&&!ending
 const status=!ready?tr('opening'):openingFailed?({zh:'无法打开',ja:'開けません',ko:'열기 실패',en:'Unavailable'})[language]:interrupted?
  (run.offline?{zh:'正在重连',ja:'再接続中',ko:'다시 연결 중',en:'Reconnecting'}:{zh:'图像读取失败',ja:'画像を読み込めません',ko:'이미지 읽기 실패',en:'Image unavailable'})[language]:
  connecting?tr('connecting'):recording?tr('recording'):saveCount?tr('saving'):
  unavailable?({zh:'保存未确认',ja:'保存未確認',ko:'저장 미확인',en:'Save unconfirmed'})[language]:
  ending&&game?.status!=='ended'?tr('ending'):game?(game.status==='ended'?tr('saved'):tr('paused')):tr('ready');
 say($('recordingStatus'),status)
 $('recordingStatus').classList.toggle('live',recording&&!connecting&&!interrupted);
 say($('turn'),selectedTurn?tr('turn',selectedTurn):game?.prior_history_unknown?tr('position'):tr('initial'));

 const latest=$('latest'),canFollow=recording&&!ending&&!showingVariation&&game&&selectedTurn<game.moves.length;
 latest.disabled=!canFollow;
 if(canFollow){
  const n=game.moves.length;
  say($('total'),({zh:'回到最新 · 第 '+n+' 手',en:'Go to move '+n,ja:'最新の'+n+'手目へ',ko:'최신 수로 이동 · '+n+'수'})[language]);
 }else say($('total'),tr('total',game?.moves.length??0,selectedTurn?game.moves[selectedTurn-1][0]:null));
 $('previous').disabled=selectedTurn===0;$('next').disabled=!game||selectedTurn>=game.moves.length;
 const retryOpen=openingFailed&&noticeKey==='loadError';
 $('mainAction').disabled=!ready||starting||ending||(openingFailed&&!retryOpen);
 $('previewOpen').disabled=!ready||starting||ending;
 $('connectionSettings').disabled=!ready||starting||ending;
 $('pastGames').disabled=openingFailed||!ready||starting||ending||!!run||['recording','paused'].includes(game?.status);
 $('mainAction').textContent=retryOpen?({zh:'重新读取对局',ja:'対局を再読み込み',ko:'대국 다시 불러오기',en:'Reload game'}[language]||'Reload game'):ending?tr('ending'):starting?tr('locating'):!ready?tr('opening'):connecting?tr('cancelConnect'):recording?tr('end'):connectionFailed?tr('reconnect'):game?.status==='paused'?tr('resume'):tr('start');
 $('finishPaused').hidden=!ready||starting||!!run||game?.status!=='paused';$('finishPaused').disabled=ending||openingFailed;$('finishPaused').textContent=tr('end');
 renderAnalysis();drawBoard();

}
// Failure case in persist: No open game.
async function persist(change,observations=[]){
 const id=game?.id;if(!id||!repository)throw Error('No open game.');saveCount++;render();
 try{
  await repository.update(current=>{if(current.id!==id)throw Error('Game changed before saving.');return {...change(current),updated_at:new Date().toISOString()};},observations);
  if(game?.id===id){game=repository.current.core;analysis.setGame(game);}
  return game;
 }finally{saveCount--;render();}
}
const analysis=new MinimalAnalysisQueue({
 request:localAnalysis,maxCache:4097,timeoutMs:120000,
 onUpdate:event=>{
  if(event.gameId!==game?.id||!event.summary)return;
  syncHistory();summaryHistory.set(event.turn,event.summary);
  if(run&&selectedTurn===event.turn)renderAnalysis();
 }
});
const reviews=finishedReviews({request:localAnalysis,blocked:()=>!!run||starting||document.hidden,onSaved:entry=>{
 if(run||game?.id!==entry.summary.gameId)return;
 game=repository.current.core;
 analysis.setGame(game);analysis.hydrate(game,[entry]);render();
}});

// Read config. Uses validateHttpUrl, test.
function readConfig(strict=false){
 const camera=validateHttpUrl(config.camera||'http://192.168.4.1/capture');
 if(!config.gateway&&!config.password)return {...config,camera,gateway:'',password:''};
 if(!strict&&(!config.gateway||!config.password))return {...config,camera,gateway:'',password:''};
 const gateway=validateHttpUrl(config.gateway,{base:true});
 if(typeof config.password!=='string'||config.password.length<12||config.password.length>256||/[\r\n]/.test(config.password))throw Error('Connection password is missing.');
 return {...config,camera,gateway};
}
// Calls from rememberGame: setLastGameId, setItem.
function rememberGame(id){
 const bridge=window.GoNative;
 if(typeof bridge?.setLastGameId==='function'){
  if(bridge.setLastGameId(id)!==true){const error=Error('The latest game could not be saved.');error.storageFailure=true;throw error;}
  try{localStorage.setItem(LAST_KEY,id);}catch{/* Native preference has already committed. */}
 }else localStorage.setItem(LAST_KEY,id);
}
// Handle mode field in minimal-app.
function modeField(){
 const ble=$('linkMode').value==='ble'
 $('wifiLine').style.display=ble?'none':''
 $('cameraAddress').disabled=ble
}
try{if(localStorage.getItem('go-record.lab.camera.v2')==='ble')$('cameraTransport').value='ble'}catch{}
// Save mode. Uses setItem, dispatchEvent.
function saveMode(){
 try{localStorage.setItem('go-record.lab.camera.v2',$('cameraTransport').value)}catch{}
 $('cameraTransport').dispatchEvent(new Event('change',{bubbles:true}))
}
$('cameraTransport').addEventListener('change',()=>{try{localStorage.setItem('go-record.lab.camera.v2',$('cameraTransport').value)}catch{}})
$('linkMode').onchange=modeField
let savedConnectionLanguage
// Cancel connection. Uses preferredLanguage, close, modeField.
function cancelConnection(){
 if(!$('connection').open)return
 language=savedConnectionLanguage||preferredLanguage()
 $('connection').close()
 $('language').value=language
 $('linkMode').value=$('cameraTransport').value
 modeField()
 render()
}
$('connection').addEventListener('cancel',e=>{e.preventDefault();cancelConnection()})
// Open connection. Uses modeField, ruleChoice, showModal.
function openConnection(){
 savedConnectionLanguage=language
 $('linkMode').value=$('cameraTransport').value
 $('linkMode').disabled=$('cameraTransport').disabled
 modeField()

 const fields=nextConfig??config;
 $('cameraAddress').value=fields.camera;$('computerAddress').value=fields.gateway;$('connectionPassword').value=fields.password;$('language').value=language;$('autoStart').checked=fields.autoStart;$('connectionError').hidden=true;
 $('gameDefaults').value=ruleChoice().rules;
 $('connection').showModal();
}
// Calls from makeObservation: copy.
function makeObservation(photo,recognition,status,record){
 const calibration=recognition?.corners?{corners:copy(recognition.corners),raster_width:photo.width,raster_height:photo.height,encoded_width:photo.width,encoded_height:photo.height,source:'automatic-corners',photo_id:photo.id}:record.minimal_calibration?{...copy(record.minimal_calibration),source:'previous-photo-grid',for_photo_id:photo.id}:null;

 const observation={id:photo.id,at:photo.received_at,board_size:record.board_size,photo:copy(photo),calibration,status,source:{kind:'camera-snapshot',url:run?.camera??config.camera},source_timestamp:photo.source_timestamp??null};
 if(!calibration){observation.status='original-saved';observation.gridPending=true;return observation;}
 if(recognition){observation.states=[...recognition.states];observation.recognition={model:recognition.recognizer??recognition.model??null,model_sha256:recognition.model_sha256??null,corner_source:recognition.corner_source??null,source:'automatic',photo_id:photo.id,sha256:photo.sha256};}
 return observation;
}
// Calls from retainStoppedPhoto: makeObservation, persist, copy.
async function retainStoppedPhoto(photo,recognition=null){
 const observation=makeObservation(photo,recognition,'original-saved',game);
 await persist(current=>({...current,minimal_last_photo:copy(photo)}),observation?[observation]:[]);
}
for(const [lang,text] of Object.entries({zh:'请在系统设置中允许蓝牙访问，或改用 Wi-Fi。',ja:'設定で Bluetooth のアクセスを許可するか、Wi-Fi に切り替えてください。',en:'Allow Bluetooth access in Settings or switch to Wi-Fi.',ko:'설정에서 블루투스 접근을 허용하거나 Wi-Fi로 전환하세요.'}))messages[lang].bleAccess=text;
// Calls from needsBLE: canUseBoardBLE.
function needsBLE(){
 return $('cameraTransport').value==='ble'&&typeof window.GoNative?.canUseBoardBLE==='function'&&!window.GoNative.canUseBoardBLE();
}
// Calls from allowBLE: nativeCall, notice.
async function allowBLE(){
 try{if((await nativeCall('askBoardBLE',[],60000)).allowed)return true}catch{}
 notice('bleAccess',true);return false;
}
const previousPreview=$('previewOpen').onclick;
$('previewOpen').onclick=async event=>{
 if(needsBLE()&&(!await allowBLE()||document.hidden||$('connection').open||starting))return;
 previousPreview.call($('previewOpen'),event);
};
// Calls from begin: readConfig, openConnection, notice.
async function begin(automatic=false){
 if(starting||ending||run||!ready||$('cameraPreview').open)return;
 try{config=readConfig();}catch{openConnection();return;}
 connectionFailed=false;
 starting=true;notice(null);render();
 const oldGame=game,oldRepository=repository;
 try{
  if(needsBLE()){
   if(automatic){notice('bleAccess',true);return;}
   if(!await allowBLE()||document.hidden||$('cameraPreview').open||$('connection').open)return;
  }
  if(repository?.current?.requires_reload&&game){
   const reopened=nativeGameRepository(window);await reopened.open(game.id);repository=reopened;game=repository.current.core;
   selectedTurn=Math.min(selectedTurn,game.moves.length);analysis.setGame(game);analysis.hydrate(game,game.minimal_analysis??[]);
  }
  if(!game||game.status==='ended'){
   const allocated=await nativeCall('recordStore',[JSON.stringify({op:'allocateId'})]);
   V.choose(allocated.uuid,V.side(game?.id));
   const fresh={...G.createGame({id:allocated.uuid,board_size:19,...ruleChoice()}),status:'recording',minimal_version:1,minimal_analysis:[],minimal_initialized:false,minimal_source_url:config.camera};
   const nextRepository=nativeGameRepository(window);await nextRepository.create(fresh);
   repository=nextRepository;game=repository.current.core;selectedTurn=0;followLatest=true;lastBoardKey=null;
   rememberGame(game.id);failedReview=null;analysis.setGame(game);
  }else{
   await persist(current=>({...current,status:'recording',minimal_source_url:config.camera}));
   rememberGame(game.id);analysis.setGame(game);enqueueSavedMoves();
  }
  const info=(await nativeCall('longGameStorageInfo',[game.id])).storage;
  const capacity=cameraCapacity(info,game.id,{sessionFrames:info.max_session_frames??65536,sessionBytes:info.max_session_bytes??4*1024**3});
  // Only test launchers set this bound. Ordinary recording keeps its storage limits.
  let testLimit=0;
  try{testLimit=Number(localStorage.getItem('go-record-test-frame-cap'));}catch{/* Optional test setting. */}
  const active={resuming:!!game.minimal_initialized,liveAnalysis:false,testLimit:Number.isSafeInteger(testLimit)&&testLimit>0?testLimit:0,gameId:game.id,camera:config.camera,gateway:config.gateway,password:config.password,stopped:false,finishStatus:'paused',frames:0,bytes:0,...capacity,trail:new PositionTrail(),review:new LastReview(),reader:createFrameReader(),recorder:new BufferedRecorder(game)};
  run=active;setAwake(true);notice(null);render();active.done=captureLoop(active);
 }catch(error){
  console.error(error);
  if(!game||game.id===oldGame?.id){game=oldGame;repository=oldRepository;}
  const storageFailure=error.storageFailure||repository?.current?.requires_reload;
  connectionFailed=!storageFailure;notice(storageFailure?'storage':'retry',true);
  if(game?.status==='recording')try{await persist(current=>({...current,status:'paused'}));}catch{}
 }finally{starting=false;render();}
}
// Calls from waitForNextFrame: fillGap, now, setTimeout.
async function waitForNextFrame(active,started){
 if(active.stopped||(active.testLimit&&active.frames>=active.testLimit))return;
 if($('cameraPreview').open)await livePreview?.fillGap(started+700,()=>active.stopped);
 if(active.stopped)return;
 const delay=Math.max(0,700-(performance.now()-started));
 if(delay)await new Promise(resolve=>{const timer=setTimeout(()=>{active.wake=null;resolve();},delay);active.wake=()=>{clearTimeout(timer);active.wake=null;resolve();};});
}
Object.assign(messages.zh,{syncCamera:'请检查相机的 Wi-Fi 或蓝牙连接。'});
Object.assign(messages.ja,{syncCamera:'カメラのWi-FiまたはBluetooth接続を確認してください。'});
Object.assign(messages.en,{syncCamera:'Check the camera’s Wi-Fi or Bluetooth connection.'});
// Calls from paintReview: reviewText.
function paintReview(){
 const el=$('lastReview')
 const move=run&&!run.stopped&&!run.offline&&!run.decodePending&&game?.id===run.gameId&&selectedTurn===game.moves.length&&!showingVariation&&run.reviewMove
 const text=move?reviewText(language,move):''
 if(el.textContent!==text)el.textContent=text
 el.hidden=!run||!!run.stopped
}
let alertKey=null,alertCode=''
// Calls from frameAlert: paintFrameAlert.
function frameAlert(key,code=''){
 alertKey=key;alertCode=code;paintFrameAlert()
}
// Calls from paintFrameAlert: say.
function paintFrameAlert(){
 const el=$('frameAlert')
 el.hidden=!alertKey
 say(el,alertKey?tr(alertKey)+(alertCode?' ('+alertCode+')':''):'')
}
Object.assign(messages.zh,{frameError:'处理棋盘时出错，记录已暂停。'});
Object.assign(messages.ja,{frameError:'盤面の処理中にエラーが発生し、記録を一時停止しました。'});
Object.assign(messages.en,{frameError:'Board processing failed. Recording is paused.'});
// One outstanding native request. Native capture saves the original before returning.
async function reservePhoto(active){
 // The request key exists before a photo ID does. Keep the same key through retries of the
 // journal write so an unfinished request remains distinguishable from a saved image.
 const requested=Date.now(),row={game:active.gameId,key:globalThis.crypto?.randomUUID?.()??(requested+'-'+Math.random()),requested,status:'requested'};
 const write=async patch=>{
  // Journal failures set a diagnostic flag. They do not undo a successful native save, so a
  // missing journal row alone cannot prove the camera missed a frame.
  Object.assign(row,patch);
  try{await journal(row);}catch(e){active.journalError=true;console.warn('Local capture journal unavailable',e);}
 };
 // Record intent before crossing the native bridge. Check visibility again after awaiting storage
 // because the user could have left the app in the meantime.
 await write({});
 if(active.stopped||document.hidden){await write({status:'cancelled',returned:Date.now()});return {error:Error('cancelled')};}
 try{
  // The native handler stores the original before returning its metadata. The 8,000 ms timeout
  // bounds the bridge call, not how long the shutter was open.
  const {photo}=await nativeCall('captureLongSaved',[transportUrl(recordingUrl(active.camera)),active.gameId],8000);
  // returned minus requested includes journal and native work. The received timestamp comes from
  // native storage. Neither value identifies the instant of exposure.
  const returned=Date.now();
  await write({status:'saved',returned,photoId:photo.id,sha256:photo.sha256,received:photo.received_at,bytes:photo.bytes});
  return {photo,requested,returned,write};
 }catch(error){
  // Preserve the difference between a failed capture and an intentional stop. The consumer decides
  // whether to retry a camera error.
  await write({status:active.stopped?'cancelled':'failed',returned:Date.now(),kind:cameraCode(error)||error.name});
  return {error};
 }
}
// The capture producer keeps saving photos. Only the consumer changes the
// recorder and commits moves, so even a final-frame hit has a single writer.
async function recoverCachedMoves(active,buffer,fields){
 const rec=active.recorder,source=repository;
 // Decoding can outlive a game or repository change. Reject the result if it would update a
 // different game or a store that now requires a reload.
 const stale=()=>run!==active||repository!==source||game?.id!==active.gameId||
  game.status!=='recording'||source.current.requires_reload;
 let decoded=0;
 while(!stale()&&!document.hidden&&(!active.stopped||active.drain)){
  // afterConfirmed points one past the reference frame. Without that frame and three later
  // observations there is no starting position for this replay pass.
  const base=game,origin=rec.recent[rec.afterConfirmed-1];
  if(!origin||rec.recent.length-rec.afterConfirmed<3)return;
  // Under sustained backlog give the replay cursor one decode per frame.
  // If live work is waiting, allow one decode before yielding. With an empty queue the same pass
  // may examine more images. This is a workload check, not a timer measuring how long the player
  // has thought.
  const busy=()=>stale()||document.hidden||(active.stopped&&!active.drain)||
   (decoded>0&&buffer.pending>0);
  let hit;
  try{
   // The callback receives the old corners as c but passes undefined. Replay therefore attempts a
   // fresh grid fit. idleReplay still checks that the result aligns with the earlier grid.
   hit=await idleReplay(base,rec,busy,(p,c)=>{decoded++;return active.reader.read(p,undefined,'replay');});
  }catch(error){console.warn('Cached photo retry',error);return;}
  // Check object identity again after the asynchronous read. A valid sequence for the previous
  // reference frame may already be obsolete.
  if(!hit||stale()||game!==base||rec.recent[rec.afterConfirmed-1]!==origin)return;
  const anchor=rec.recent[hit.index],next=hit.decision?.record,from=base.moves.length;
  const prefix=JSON.stringify(base.moves),at=Date.parse(hit.at);
  // Require an exact extension of the recorded move prefix, with the same starting stones, rules
  // and player. An equal final board alone cannot justify rewriting earlier moves.
  if(!anchor?.photo?.id||hit.index<rec.afterConfirmed||!Number.isFinite(at)||
   next?.id!==base.id||next.moves.length<=from||JSON.stringify(next.moves.slice(0,from))!==prefix||
   next.initial_player!==base.initial_player||JSON.stringify(next.initial_states)!==JSON.stringify(base.initial_states)||
   next.rules!==base.rules||next.board_size!==base.board_size)return;
  // Replay the proposed moves under the game rules. If an interruption already names a move, the
  // first new move must agree in both color and coordinate.
  G.validateGame(next);
  const [color,move]=next.moves[from];
  if(rec.gap?.move&&(rec.gap.move!==move||rec.gap.color!==color))return;
  await persist(current=>{
   // Validate the stored revision inside the write. A correction entered after the decoder finished
   // must win over this older proposal.
   if(current.revision!==base.revision||current.status!=='recording'||JSON.stringify(current.moves)!==prefix)
    throw Error('Position changed during replay');
   // Save the range of recovered turns and the supporting photo IDs so a reviewer can trace the
   // decision back to images.
   const merged={...current,idleProof:{from,to:next.moves.length,at:hit.at,photos:hit.photos,anchor:anchor.photo.id}};
   for(const k of fields)if(Object.hasOwn(next,k))merged[k]=copy(next[k]);
   // Resolve only gaps at the old move boundary that are covered by the evidence time. A named gap
   // must also match the exact move history.
   merged.gaps=current.gaps.map(x=>x.after_turn===from&&Date.parse(x.at)<=at&&
    ['missing-move','unclear-board','changing-board','photo-gap','network'].includes(x.reason)&&
    (!x.move||(x.gameId===base.id&&x.history===prefix&&x.move===move&&x.color===color))?
    {...x,status:'confirmed',confirmedAt:hit.at}:x);
   if(current.positionTrail)merged.positionTrail=current.positionTrail.filter(x=>x.after!==from||Date.parse(x.at)>anchor.t);
   return merged;
  });
  // Advance only after the write succeeds. The last supporting image becomes the next reference,
  // so earlier observations cannot be counted as another new move.
  rec.afterConfirmed=rec.start=hit.index+1;rec.resetCandidates();rec.idle=null;
  rec.lastUsable=anchor.t;rec.gap=null;rec.recovery=null;
  active.trail.reset();active.review.reset();active.reviewMove=null;
  active.pendingPoints=[];active.hint=null;active.gapOpen=false;
  if(followLatest)selectedTurn=game.moves.length;
  render();
  // Return control to live recognition when another saved image is ready. Otherwise the loop can
  // try extending the newly confirmed prefix again.
  if(buffer.pending)return;
 }
}
async function captureLoop(active){
 // The live caller overrides the default limit of 16 with 600 queued photo references. This queue
 // is distinct from the recorder's 600 observations and the reader's two decoded images.
 const buffer=captureBuffer(active,reservePhoto,600);
 let timing=null;
 frameAlert(null);
 let receivedPhoto=null,recognized=null,stage='storage';
 try{
  // Stop accepting work after a session change. A requested drain lets the consumer finish pending
  // references for this game.
  while((!active.stopped||active.drain)&&game?.id===active.gameId){
   if(active.testLimit&&active.frames>=active.testLimit){
    active.finishStatus='paused';break;
   }
   stage='storage';
   // Storage budgets apply across the game. Freeing a queue slot does not reclaim bytes occupied by
   // a saved JPEG.
   if(active.frames>=active.maxFrames||active.bytes>=active.maxBytes)throw Error('Photo storage limit reached.');
   receivedPhoto=null;recognized=null;
   try{
    stage='cameraRetry';
    // Consume the oldest saved reference. A camera failure occupies its own place in this order, so
    // the recorder sees the break before the next successful image.
    timing=await buffer.next();
    if(!timing)break;
    if(timing.error)throw timing.error;
    receivedPhoto=timing.photo;
   }catch(err){
    if(active.stopped||document.hidden)break;
    if(!cameraRetry(err))throw err;
    if(active.stopped)break;
    const at=new Date().toISOString();
    stage='storage';
    active.pendingPoints=[];active.hint=null;drawBoard();
    // Invalidate recent live evidence on a retryable transport error. A pending candidate can
    // survive separately in held.gap even when the replay reference has been cleared.
    const held=active.recorder.interrupt(game,at);
    const newLoss=!active.gapOpen||!active.offline;
    active.offline=true;frameAlert('syncCamera',cameraCode(err));render();
    // Record the first error of an outage. Repeated failures during that outage should not create
    // one gap per retry.
    if(newLoss){
     await persist(current=>({...current,gaps:held.gap?saveGap(current,held.gap):[...current.gaps,{at,after_turn:current.moves.length,reason:'network'}]}));
    }
    active.trail?.reset();active.gapOpen=true;
    await waitForNextFrame(active,performance.now());continue;
   }
   stage='frameError';
   validateSavedPhoto(receivedPhoto,active.gameId);if(!active.stopped)livePreview?.frame(receivedPhoto.url);active.frames++;active.bytes+=receivedPhoto.bytes;
   if((active.stopped&&!active.drain)||document.hidden){await retainStoppedPhoto(receivedPhoto);break;}
   const recognitionStart=Date.now();
   try{
    // Use the last accepted calibration for the first pass. During opening retries the reader may
    // fit the same board again without the old corners.
    recognized=await active.reader.read(receivedPhoto,active.anchor);
    active.openingMisses=recognized.status==='unresolved'?(active.openingMisses??0)+1:0;
    if(active.anchor&&active.openingMisses>=3&&!game.moves.length&&game.current_states.every(x=>x===0)){
     const fresh=await active.reader.read(receivedPhoto,undefined,'replay').catch(()=>null);
     if(fresh?.status==='recognized'&&fresh.photo_id===receivedPhoto.id&&fresh.sha256===receivedPhoto.sha256&&
        fresh.board_size===game.board_size&&fresh.states?.length===361&&fresh.states.every(x=>x===0)&&
        fresh.corners?.length===4&&!document.hidden&&run===active&&!active.stopped){
      recognized=fresh;active.openingMisses=0;
     }
    }
    // A board identical to the current score can hide a missed stone. The second reading must
    // identify the same image and exactly one legal move.
    recognized=await verifyUnchanged(game,active.recorder,receivedPhoto,active.anchor,recognized,active.reader.read);
   }
   catch(error){
    // A decoding failure occurs after acquisition. Keep the saved photo for inspection, record the
    // failed stage and skip the move decision for this frame.
    active.pendingPoints=[];active.hint=null;drawBoard();
    active.offline=false;active.decodePending=true;frameAlert(null);render();
    await timing.write({status:'decode-failed',recognitionStart,finished:Date.now()});
    await retainStoppedPhoto(receivedPhoto);receivedPhoto=null;active.trail.reset();continue;
   }
   // Before using any stones, match the image ID, content digest and board size. A failed grid fit
   // must explicitly mark every intersection unknown.
   if(recognized?.photo_id!==receivedPhoto.id||recognized.sha256!==receivedPhoto.sha256||recognized.board_size!==game.board_size)throw Error('Recognition differs from the saved photo.');
   if(recognized.status==='unresolved'&&recognized.corners===null){
    if(!Array.isArray(recognized.states)||recognized.states.length!==361||!recognized.states.every(value=>value===-1))throw Error('Invalid unresolved recognition.');
   }else checkCorners(recognized.corners,receivedPhoto.width,receivedPhoto.height);
   if((active.stopped&&!active.drain)||document.hidden){await retainStoppedPhoto(receivedPhoto,recognized);break;}

   const hand=recognized.hand_check?.visible_hand_candidate===true;
   const warning=hand?'handAlert':recognized.status==='unresolved'?'cornerAlert':recognized.states.includes(-1)?'uncertainAlert':null;
   const recovering=active.offline||active.decodePending;
   active.offline=false;active.decodePending=false;
   frameAlert(active.anchor||active.resuming?warning:null);
   if(recovering)render();
   // Use native receipt time for ordering. The trail gets unknown points on a warning, while the
   // recorder receives the recognition object and applies its own checks.
   const frame={time:Date.parse(receivedPhoto.received_at),receivedAt:receivedPhoto.received_at,fingerprint:receivedPhoto.sha256,photoId:receivedPhoto.id,pose:{corners:recognized.corners,width:receivedPhoto.width,height:receivedPhoto.height}};
   const states=warning?Array(361).fill(-1):recognized.states;
   recognized=active.recorder.checkNeighbour(game,recognized,frame);
   const decision=await active.recorder.read(game,receivedPhoto,recognized,frame,active.reader.read);
   // Pending changes are display hints. Drawing them on the screen leaves the official move list
   // untouched.
   active.hint=decision.previewPoint==null?null:{point:decision.previewPoint,stone:decision.previewStone};
   active.pendingPoints=decision.kind==='waiting'&&game.minimal_initialized
    ?trackLocalChanges(game,active.recorder.recent):[];
   if(active.hint||active.pendingPoints.length)drawBoard();
   const trail=active.trail.read(game,states,frame,decision);
   // Store what this frame showed separately from the game after the decision. A new photo can be
   // useful even when the move count stays fixed.
   const observation=makeObservation(receivedPhoto,recognized,decision.kind==='move'?'confirmed':'recognized',game);
   const next=decision.record??game;
   if(run===active&&!active.stopped){
    if(recovering)active.review.reset()
    const note=active.review.read(next,recognized.states,frame,!!warning||!!decision.record||recognized.status!=='recognized')
    active.reviewMove=!warning&&!decision.record&&recognized.status==='recognized'?note?.move:null
    paintReview()
   }
   // Separate request latency, recognition delay and queue depth. A long gap between photos alone
   // cannot distinguish a blocked request from a slow consumer.
   if(observation)observation.capture_timing={thread:recognized.thread,requested:timing.requested,returned:timing.returned,recognitionStart,queueDepth:buffer.pending,weakNeighbour:recognized.weakNeighbour??null,decisionAt:Date.now(),reason:decision.reason??decision.kind,evidence:decision.evidence??[],retry:active.recorder.retry};
   if(observation&&recognized.gridFailure)observation.capture_timing.gridFailure=recognized.gridFailure;
   if(observation&&active.pendingPoints.length)observation.capture_timing.localChanges=active.pendingPoints;
   // Attach a confirmed move prefix only at a trusted boundary. An observation without
   // confirmed_turn may still contribute evidence during a later pass.
   if(!active.recorder.gap&&!warning&&(decision.kind==='move'||active.recorder.afterConfirmed===active.recorder.recent.length&&recognized.states.every((value,i)=>value===next.current_states[i]))){
    if(observation){observation.confirmed_turn=next.moves.length;observation.confirmed_moves=copy(next.moves);}
   }
   const fields=['initial_states','initial_player','moves','current_states','player_to_move','minimal_initialized','prior_history_unknown','minimal_player_inferred'];
   stage='storage';
   await persist(current=>{
    const merged={...current,minimal_last_photo:copy(receivedPhoto),
     minimal_local:{ms:recognized.elapsed_ms,status:recognized.status,unknown:recognized.states.filter(v=>v===-1).length,decision:decision.kind,warning}};
    // Only an observation tied to a confirmed turn updates the saved calibration. A temporary grid
    // shift must not silently replace that reference.
    if(observation?.confirmed_turn!=null)merged.minimal_calibration=copy(observation.calibration);
    if(trail){
     merged.positionTrail=trail;
     if(!current.positionTrail?.length)merged.gaps=[...current.gaps.map(g=>['ready','suspended'].includes(g.status)?{...g,status:'segmented'}:g),{at:frame.receivedAt,after_turn:current.moves.length,reason:'missing-move'}];
    }
    if(!trail&&decision.gap)merged.gaps=saveGap(current,decision.gap);
    else if(decision.discontinuity&&!active.gapOpen)merged.gaps=[...current.gaps,{at:receivedPhoto.received_at,after_turn:current.moves.length,reason:decision.reason}];
    // A successful live replay can settle earlier warnings at this turn. Preserve later trail
    // entries because they may describe further play.
    if(decision.reason==='cache-replay'){
     merged.gaps=merged.gaps.map(x=>!x.status&&x.after_turn===current.moves.length&&['unclear-board','changing-board','missing-move'].includes(x.reason)?{...x,status:'confirmed',confirmedAt:frame.receivedAt}:x);
     if(merged.positionTrail)merged.positionTrail=merged.positionTrail.filter(x=>x.after!==current.moves.length);
    }
    if(decision.record)for(const key of fields)if(Object.hasOwn(decision.record,key))merged[key]=copy(decision.record[key]);
    // Match the suspended candidate against the previous history and board before marking it
    // confirmed. Equal coordinates in a different variation are insufficient.
    if(decision.record&&decision.reason==='cache-replay'&&merged.moves.length>current.moves.length){
     const [color,move]=merged.moves[current.moves.length];
     merged.gaps=merged.gaps.map(g=>g.gameId===current.id&&g.after_turn===current.moves.length&&
      ['suspended','ready'].includes(g.status)&&g.color===color&&g.move===move&&
      g.history===JSON.stringify(current.moves)&&Array.isArray(g.base)&&g.base.length===current.current_states.length&&
      g.base.every((v,i)=>v===current.current_states[i])?{...g,status:'confirmed',confirmedAt:frame.receivedAt}:g);
    }
    return merged;
   },observation?[observation]:[]);
   stage='frameError';
   // Update the capture journal after persistence. The image can exist on disk even when no usable
   // grid was stored.
   await timing.write({status:observation?'observed':'no-grid',recognitionStart,finished:Date.now(),retry:active.recorder.retry,decision:decision.kind});
   if(observation?.confirmed_turn!=null){active.anchor=observation.calibration;active.gapOpen=false;}

   if(decision.discontinuity)active.gapOpen=true;
   if(decision.kind==='move'){
    if(followLatest)selectedTurn=game.moves.length;
    analysis.setGame(game);notice(null);
   }else if(decision.kind==='setup')notice('setup');
   else notice(null);
   render();receivedPhoto=null;recognized=null;
   // Waiting, unchanged and interrupted decisions may leave recoverable evidence. The consumer
   // tries replay here, so a completely stalled camera supplies no new loop iterations.
   if(!decision.record&&(['waiting','unchanged','pause'].includes(decision.kind)||decision.reason==='missing-move')){
    stage='storage';
    await recoverCachedMoves(active,buffer,fields);
   }
   // Never delay recording to wait for an engine result. At most one job.
   if(active.stopped&&!active.drain)break;
  }
 }catch(error){
  console.error(error);
  if(receivedPhoto&&game?.id===active.gameId&&!repository.current.requires_reload)try{await retainStoppedPhoto(receivedPhoto,recognized);}catch{}
  if(!active.stopped){
   const reason=repository?.current?.requires_reload||error.storageFailure?'storage':stage;
   connectionFailed=reason==='cameraRetry';frameAlert(null);notice(reason,true);
  }
  active.stopped=true;
 }finally{
  for(const pending of await buffer.close()){
   if(pending.photo&&game?.id===active.gameId&&!repository.current.requires_reload){
    try{validateSavedPhoto(pending.photo,active.gameId);await retainStoppedPhoto(pending.photo);await pending.write({status:'drained',finished:Date.now()});}
    catch{active.tailFailed=true;notice('storage',true);}
   }
  }
  if(active.tailFailed||repository?.current?.requires_reload){
   active.finishStatus='paused';notice('storage',true);
   if(repository?.current?.requires_reload&&game?.id===active.gameId){
    try{
     const reopened=nativeGameRepository(window);await reopened.open(active.gameId);
     const saved=reopened.current.core;G.validateGame(saved);
     if(run===active&&game?.id===active.gameId&&saved.status==='recording'){
      repository=reopened;game=saved;analysis.setGame(game);
     }
    }catch{notice('storage',true);}
   }
  }
  active.reader.close();setAwake(false);active.stopped=true;
  if(game?.id===active.gameId&&!repository?.current?.requires_reload){
   const prior=game,source=repository;
   try{await persist(current=>({...current,status:active.finishStatus,...(active.tailFailed?{gaps:[...current.gaps,{at:new Date().toISOString(),after_turn:current.moves.length,reason:'photo-storage'}]}:{})}));}
   catch{
    notice('storage',true);
    try{
     const reopened=nativeGameRepository(window);await reopened.open(active.gameId);
     const saved=reopened.current.core;G.validateGame(saved);
     if(run===active&&repository===source&&game===prior){
      repository=reopened;game=saved;analysis.setGame(game);
      if(saved.status==='recording'&&saved.revision===prior.revision)
       await persist(current=>({...current,status:'paused'}));
      else if(saved.status===active.finishStatus)notice(null);
     }
    }catch{notice('storage',true);}
   }
  }
  if(run===active){run=null;paintReview();livePreview?.recordingStopped();if(nextConfig){config=nextConfig;nextConfig=null;}}if(active.finishStatus==='ended'&&game?.id===active.gameId&&game.status==='ended'&&!repository?.current?.requires_reload){resetEngineChoice();frameAlert(null);enqueueSavedMoves();}render();
 }
}
// Failure case in finish: Game is no longer paused
async function finish({ended=false}={}){
 if(ending)return;
 if(!run){
  if(ended&&game?.status==='paused'){
   ending=true;render();try{
    if(repository?.current?.requires_reload){const reopened=nativeGameRepository(window);await reopened.open(game.id);repository=reopened;game=repository.current.core;analysis.setGame(game);}
    if(game.status!=='ended'){
     if(game.status!=='paused')throw Error('Game is no longer paused');
     await persist(current=>({...current,status:'ended'}));
    }
    resetEngineChoice();enqueueSavedMoves();connectionFailed=false;frameAlert(null);notice('ended');
   }catch{notice('storage',true);}finally{ending=false;render();}
  }
  return;
 }
 ending=true;const active=run;active.finishStatus=ended?'ended':'paused';active.drain=ended;active.stopped=true;if(!ended)active.reader.close();active.wake?.();render();
 try{await active.done;if(ended&&!noticeError&&game?.status==='ended')notice('ended');if(ended&&game?.status==='ended')setTimeout(reviewArchive,500);}finally{ending=false;render();}
}

// Reset engine choice.
function resetEngineChoice(){ $('liveRate').checked=false;$('afterRate').checked=true; }
resetEngineChoice();
for(const id of ['afterRate','liveRate'])$(id).addEventListener('change',()=>{staticText();renderAnalysis();});
// Calls from askFinish: close, finish, showModal.
function askFinish(){
 if(starting||ending||(!run&&game?.status!=='paused')||$('confirmFinish').open)return
 const [question,keep,end]=({zh:['结束这局并保存？','先不结束','保存并分析'],en:['End and save this game?','Not yet','Save and analyze'],ja:['終局して保存しますか？','まだ終わらない','保存して解析'],ko:['대국을 끝내고 저장할까요?','아직 끝내지 않기','저장 후 분석']})[language]
 const id=game.id,session=run,dialog=$('confirmFinish')
 $('finishTitle').textContent=question;$('keepGame').textContent=keep;$('endGame').textContent=end
 $('keepGame').onclick=()=>dialog.close()
 $('endGame').onclick=()=>{if(!dialog.open)return;dialog.close();if(!document.hidden&&game?.id===id&&session===run&&!session?.stopped)void finish({ended:true})}
 dialog.showModal()
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)$('confirmFinish').close()})
window.addEventListener('pagehide',()=>$('confirmFinish').close())
$('mainAction').addEventListener('click',()=>{if(openingFailed){if(ready&&noticeKey==='loadError'){ready=false;render();location.reload()}return}if(run&&run.frames===0)void finish({ended:false});else if(run)askFinish();else void begin();});
$('connectionSettings').addEventListener('click',()=>{if(!starting&&!ending)openConnection();});
$('finishPaused').addEventListener('click',askFinish);
$('latest').addEventListener('click',()=>{
 if(run&&!run.stopped&&!ending&&!showingVariation&&game&&selectedTurn<game.moves.length)selectTurn(game.moves.length);
});
$('previous').addEventListener('click',()=>{if(selectedTurn>0)selectTurn(selectedTurn-1);});
$('next').addEventListener('click',()=>{if(game&&selectedTurn<game.moves.length)selectTurn(selectedTurn+1);});
$('winrateChart').addEventListener('click',event=>{const r=$('winrateChart').getBoundingClientRect(),total=game?.moves.length??0,plot=trendGeometry(summaryHistory,total,selectedTurn),x=(event.clientX-r.left)/r.width*plot.width;selectTurn(Math.round((x-plot.left)/(plot.right-plot.left)*total));});
$('winrateChart').addEventListener('keydown',event=>{const map={ArrowLeft:selectedTurn-1,ArrowRight:selectedTurn+1,Home:0,End:game?.moves.length??0};if(Object.hasOwn(map,event.key)){event.preventDefault();selectTurn(map[event.key]);}});
$('exitVariation').addEventListener('click',leaveVariation);
$('board').addEventListener('click',event=>{
 if(showingVariation||!currentInsights?.candidates.length)return;
 const canvas=$('board'),r=canvas.getBoundingClientRect(),n=game?.board_size??19,step=(canvas.width-86)/(n-1),scale=canvas.width/r.width;
 const x=(event.clientX-r.left)*scale,y=(event.clientY-(r.top??0))*canvas.height/(r.height||r.width),radius=Math.max(step*.6,16*scale);
 let nearest=-1,distance=radius;
 for(const [i,candidate]of currentInsights.candidates.entries())try{const p=G.point(candidate.move,n);if(p===null)continue;const d=Math.hypot(x-(43+p%n*step),y-(43+Math.floor(p/n)*step));if(d<distance){distance=d;nearest=i;}}catch{}
 if(nearest>=0)chooseCandidate(nearest);
});
$('connectionCancel').addEventListener('click',cancelConnection);
$('quickLanguage').addEventListener('change',async()=>{
 const next=$('quickLanguage').value;
 if(!messages[next])return;
 try{
  saveLanguage(next);
  language=next;$('language').value=next;render();
 }catch(error){$('quickLanguage').value=language;console.error(error);}
});
$('language').addEventListener('change',()=>{language=$('language').value;staticText();render();});
$('connectionForm').addEventListener('submit',async event=>{
 event.preventDefault();const previous=config,shouldStart=event.submitter===$('connectionSave')&&!run;
 try{
  config={camera:$('linkMode').value==='ble'?'http://192.168.4.1/capture':$('cameraAddress').value.trim(),gateway:'',password:'',autoStart:$('autoStart').checked};config=readConfig(true);
  localStorage.setItem(CONNECTION_KEY,JSON.stringify(config));localStorage.setItem('go-photo-connections-v1',JSON.stringify({camera:config.camera,gateway:config.gateway}));
  if(run){nextConfig=config;config=previous;}
  if(!$('linkMode').disabled){$('cameraTransport').value=$('linkMode').value;saveMode()}
  if(!$('gameDefaults').disabled)localStorage.setItem('go-record.lab.rule.v2',$('gameDefaults').value);saveLanguage(language);connectionFailed=false;$('connection').close();if(shouldStart)await begin();else render();
 }catch(error){config=previous;$('connectionError').textContent=tr('badConfig');$('connectionError').hidden=false;}
});
document.addEventListener('visibilitychange',()=>{
 if(!document.hidden&&ready&&!openingFailed&&failedReview===game?.id)enqueueSavedMoves();
});
document.addEventListener('visibilitychange',()=>{if(document.hidden){setAwake(false);void finish({ended:false}).then(()=>{if(!document.hidden)autoBegin(true);});}else autoBegin(true);});
window.addEventListener('pagehide',()=>{setAwake(false);void finish({ended:false});});
window.goHandleBack=()=>{if($('looseBox').open){$('looseBox').close();return true;}if($('confirmFinish').open){$('confirmFinish').close();return true;}if($('grChoices')?.open){$('grChoices').close();return true;}if($('deleteConfirm').open){if(!$('deleteCancel').disabled)$('deleteCancel').click();return true;}if($('archive').open){if(!$('archiveDone').disabled)$('archive').close();return true;}if($('cameraPreview').open){livePreview.stop();return true;}if($('connection').open){cancelConnection();return true;}if(showingVariation){leaveVariation();return true;}return false;};
window.goMinimalApp={getRecord:()=>game?copy(game):null,getState:()=>({ready,starting,ending,recording:!!run&&!run.stopped,selectedTurn,followLatest,saveCount,notice:noticeKey,language,theme:currentTheme,themeBusy,showingVariation,selectedCandidate,analysis:analysisState(),autoStart:config.autoStart}),getPreview:()=>showingVariation&&game?copy(buildVariationPreview(game,selectedTurn,currentInsights?.candidates[selectedCandidate]?.pv)):null,whenAnalysisIdle:()=>reviews.idle()};

// Calls from reviewGame: restoreArchive, setGame, render.
async function reviewGame(record,store,show){
  const source=game?.id===record.id?repository:store.repository;
  try{
   const restored=await restoreArchive(record,source,()=>document.hidden||!!run||!!starting||source?.current?.core?.id!==record.id);
   if(restored){
    record=restored;
    if(game?.id===record.id){
     if(followLatest)selectedTurn=record.moves.length;
     game=record;analysis.setGame(game);render();
    }
    if(show)show({restored});
   }
   await recover(record,source,()=>document.hidden||!!run||!!starting||source?.current?.core?.id!==record.id);
   if(game?.id===record.id)showRecovery($('analysisTitle'),game,language);
   document.dispatchEvent(new Event('archive-recovered'));
  }catch(error){console.warn('Recovery',error);}
  let legacy=record;
  let checked=source?.current?.core??record;
  if(!reviews.busy(record.id)){
   try{checked=await verifyReviewRecord(checked,source);}catch(error){console.warn('Archive evidence unavailable',error);}
  }
  return reviews.start(checked,async entry=>{
   if(source)await source.update(core=>mergeReview(checked.reviewEvidence?{...core,reviewEvidence:checked.reviewEvidence}:core,entry));
   else legacy=await store.save(mergeReview(legacy,entry));
  },show,record.moves.length);
 }

// Catch up ended games only, with at most one archive open in the sweep.
// The visible game can join its existing search without a second writer.
let sweep=null;
// Calls from reviewArchive: blocked, finally, catch.
function reviewArchive(){
 // Return the value of openingFailed||document.hidden||run||starting||ending||(game&&game.status!=='ended').
 const blocked=()=>openingFailed||document.hidden||run||starting||ending||(game&&game.status!=='ended');if(blocked())return;
 if(window.savedProbe||sweep||document.hidden||!ready||run||starting||ending)return;
 sweep=(async()=>{
  const store=new GameStorage();
  for(const row of await store.list()){
   if(blocked())break;
   if(row.kind!=='go-game'||row.status!=='ended'||reviews.busy(row.id))continue;
   try{
    const loaded=await store.open(row.id);
    if(!blocked()&&loaded.status==='ended'&&!reviews.busy(row.id))await reviewGame(loaded,store);
   }catch(error){console.warn('Local archive review',error);}
  }
 })().catch(error=>console.warn('Archive unavailable',error)).finally(()=>{sweep=null;});
 return sweep;
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)void reviewArchive();});
$('pastGames').addEventListener('click',()=>void reviewArchive());
// Calls from autoBegin: readConfig, begin.
function autoBegin(resumeOnly=false){
 if(document.hidden||!ready||starting||ending||run||openingFailed||!config.autoStart||$('connection').open||$('archive').open)return;
 if(resumeOnly&&game?.status!=='paused')return;
 try{config=readConfig();}catch{return;}
 connectionFailed=false;
 void begin(true);
}

$('archive').addEventListener('close',()=>render());
installHistory({showTrail,$,tr,paintPosition,drawTrend,locale:()=>language,
 canDelete:id=>!reviews.busy(id)&&(game?.id!==id||!(run||starting||ending||saveCount)),
 reviewGame,focusReview:reviews.focus,
 // Calls from onDeleted: forgetRecovery, catch, dropJournal.
 onDeleted(id){
  forgetRecovery(id);
  void dropJournal(id).catch(e=>console.warn(e));
  try{if(localStorage.getItem(LAST_KEY)===id)localStorage.removeItem(LAST_KEY);}catch{}
  if(game?.id!==id)return;
  failedReview=null;game=null;repository=null;selectedTurn=0;lastBoardKey=null;
  analysis.setGame(null);connectionFailed=false;openingFailed=false;notice(null);frameAlert(null);render();
 }
});

const transferKey='gr.review.once45'
$('desk').addEventListener('click',event=>{
 if(event.defaultPrevented||!$('desk').hasAttribute('href')||game?.status!=='ended'||run)return
 try{
  const token=Array.from(crypto.getRandomValues(new Uint32Array(4))).join("-");sessionStorage.removeItem(transferKey)
  const {initial_states,initial_player,moves,rules,komi,board_size,prior_history_unknown}=game
  const sessionId=game.id.replaceAll('-','').toLowerCase()
  if(board_size!==19||!/^[a-f0-9]{32}$/.test(sessionId))throw Error()
  sessionStorage.setItem(transferKey,JSON.stringify({token,sessionId,initial_states,initial_player,moves,rules,komi,board_size,prior_history_unknown:!!prior_history_unknown,turn:selectedTurn}));$("desk").hash="record45-"+token
 }catch{event.preventDefault();$('recordingStatus').textContent=({zh:'无法打开复盘',ja:'検討を開けません',en:'Could not open review',ko:'복기를 열 수 없습니다'})[language]}
})
const positionKey='gr.returnTurn.v1'
$('desk').addEventListener('click',event=>{
 if(event.defaultPrevented||!$('desk').hasAttribute('href')||game?.status!=='ended'||run)return
 try{sessionStorage.setItem(positionKey,JSON.stringify([game.id,game.revision,selectedTurn]))}catch{}
})
// Calls from takeReturnTurn: getItem, removeItem, isInteger.
function takeReturnTurn(g){
 try{
  const raw=sessionStorage.getItem(positionKey)
  sessionStorage.removeItem(positionKey)
  if(!raw||g.status!=='ended')return g.moves.length
  const [id,rev,t]=JSON.parse(raw)
  if(g.id===id&&g.revision===rev&&Number.isInteger(t)&&t>=0&&t<=g.moves.length)return t
 }catch{}
 return g.moves.length
}
// Calls from initialize: render, notice, getLastGameId.
async function initialize(){
 render();
 if(typeof window.GoNative?.longRecordStore!=='function'){ready=true;openingFailed=true;notice('needNative',true);render();return;}
 try{
  const remembered=window.GoNative?.getLastGameId?.();
  const id=typeof remembered==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(remembered)?remembered:localStorage.getItem(LAST_KEY);
  if(id){
   repository=nativeGameRepository(window);await repository.open(id);game=repository.current.core;G.validateGame(game);
   if(game.status==='recording')await persist(current=>({...current,status:'paused',gaps:[...current.gaps,{at:new Date().toISOString(),after_turn:current.moves.length,reason:'app-reopened'}]}));
   selectedTurn=takeReturnTurn(game);followLatest=selectedTurn===game.moves.length;analysis.setGame(game);analysis.hydrate(game,game.minimal_analysis??[]);
   if(game.status==='paused'&&!window.savedProbe){
    // Return the value of starting||!!run||ending||repository!==src||game?.status!=='paused'.
    const src=repository,stop=()=>starting||!!run||ending||repository!==src||game?.status!=='paused';
    Promise.resolve(restoreArchive(game,src,stop)).then(fixed=>{
     if(fixed&&!stop()){
      game=fixed;if(followLatest)selectedTurn=game.moves.length;analysis.setGame(game);render();
     }
    }).catch(error=>{window.grRecoveryError=String(error);console.warn('Cached game',error);});
   }
   enqueueSavedMoves();
  }
 }catch(error){console.error(error);openingFailed=true;notice('loadError',true);}
 ready=true;render();
 if(!openingFailed)setTimeout(reviewArchive,500);
 if(window.__goPreviewTrial===true){$('previewOpen').click();return;}
 // Recording starts only after the player chooses Start.
}
void initialize();
