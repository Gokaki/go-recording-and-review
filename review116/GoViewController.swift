// Host the iOS web interface and route script messages to camera, storage and analysis services.
import UIKit
import WebKit
import UniformTypeIdentifiers
import CoreFoundation

// Handle gr analyze in GoViewController.
@_silgen_name("gr_analyze")
private func gr_analyze(_ model: UnsafePointer<CChar>, _ config: UnsafePointer<CChar>,
                        _ query: UnsafePointer<CChar>) -> UnsafePointer<CChar>

private let kataGoQueue = DispatchQueue(label: "org.gorecord.katago", qos: .utility)

// Group the state and operations of GoViewController.
final class GoViewController: UIViewController, WKScriptMessageHandler, WKNavigationDelegate, WKUIDelegate, UIDocumentPickerDelegate {
    private var web: WKWebView!
    private var assetServer: LocalAssetServer?
    private var recordStore: NativeRecordStore!
    private let fileIO=DispatchQueue(label:"org.gorecord.file-io",qos:.userInitiated)
    private var languagePreferences: NativeLanguagePreferences?
    private let languageQueue=DispatchQueue(label:"org.gorecord.language")
    private var nativeLanguage=""
    private var baseBridgeScript=""
    private var cameraAwakeRequested=false
    private var lifecycleObservers=[NSObjectProtocol]()
    private var imageRequest: String?
    private var backupExportRequest: String?
    private var backupExportInfo: [String: Any]?
    private var backupExportTemp: URL?
    private var backupExportKey="backup"
    private var backupImportRequest: String?
    private var backupImportPolicy: String?
    private var backupImportLong=false
    private var genericExportTemp:URL?
    private var pickerBusy:Bool {imageRequest != nil || backupExportRequest != nil || backupImportRequest != nil || genericExportTemp != nil}
    private let port = 17887
    // Calls from appError: NSError.
    private func appError(_ text: String) -> Error { NSError(domain:"GoRecord",code:1,userInfo:[NSLocalizedDescriptionKey:text]) }
    // Handle the viewDidLoad lifecycle callback in GoViewController.
    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground
        for name in [UIApplication.willResignActiveNotification,UIApplication.didEnterBackgroundNotification] {
            lifecycleObservers.append(NotificationCenter.default.addObserver(forName:name,object:nil,queue:.main){[weak self] _ in
                guard let self else{return}
                if name==UIApplication.didEnterBackgroundNotification {self.setCameraAwake(false)}
                else{UIApplication.shared.isIdleTimerDisabled=false}
            })
        }
        lifecycleObservers.append(NotificationCenter.default.addObserver(forName:UIApplication.didBecomeActiveNotification,object:nil,queue:.main){[weak self] _ in
            guard let self else{return};self.setCameraAwake(self.cameraAwakeRequested)
        })
        let content = WKUserContentController()
        do {let preferences=try NativeLanguagePreferences();languagePreferences=preferences;nativeLanguage=(try? preferences.getLanguage()) ?? ""}
        catch {nativeLanguage=""}
        let bridge = """
        window.GoNative = {
          capture:(url,id)=>window.webkit.messageHandlers.goNative.postMessage({method:'capture',url,id}),
          captureSaved:(url,sessionId,id)=>window.webkit.messageHandlers.goNative.postMessage({method:'captureSaved',url,sessionId,id}),
          recognizeLongPhoto:(url,token,gameId,photoId,id)=>window.webkit.messageHandlers.goNative.postMessage({method:'recognizeLongPhoto',url,token,gameId,photoId,id}),
          archivePhoto:(dataUrl,sessionId,id)=>window.webkit.messageHandlers.goNative.postMessage({method:'archivePhoto',dataUrl,sessionId,id}),
          exportGameBackup:(recordId,id)=>window.webkit.messageHandlers.goNative.postMessage({method:'exportGameBackup',recordId,id}),
          importGameBackup:(conflictPolicy,id)=>window.webkit.messageHandlers.goNative.postMessage({method:'importGameBackup',conflictPolicy,id}),
          setCameraAwake:active=>window.webkit.messageHandlers.goNative.postMessage({method:'setCameraAwake',active:active===true}),
          chooseImage:(id)=>window.webkit.messageHandlers.goNative.postMessage({method:'chooseImage',id}),
          analyseLocal:(body,id)=>window.webkit.messageHandlers.goNative.postMessage({method:'analyseLocal',body,id}),
          analyse:(url,token,body,id)=>window.webkit.messageHandlers.goNative.postMessage({method:'analyse',url,token,body,id}),
          recordStore:(commandJson,id)=>window.webkit.messageHandlers.goNative.postMessage({method:'recordStore',commandJson,id}),
          exportFile:(filename,mime,text)=>window.webkit.messageHandlers.goNative.postMessage({method:'exportFile',filename,mime,text})
        };
        """
        baseBridgeScript=bridge
        content.addUserScript(WKUserScript(source:bridge+"\n"+longCapabilityScript+"\n"+NativeLanguagePreferences.bridgeScript(initialLanguage:nativeLanguage),injectionTime:.atDocumentStart,forMainFrameOnly:true))
        content.add(WeakNativeMessageHandler(self),name:"goNative")
        #if DEBUG
        if ProcessInfo.processInfo.environment["GO_RECORD_PREVIEW_TEST"] == "1" {
            content.addUserScript(WKUserScript(source:"window.__goPreviewTrial=true",injectionTime:.atDocumentStart,forMainFrameOnly:true))
        }
        #endif
        #if DEBUG
        if ProcessInfo.processInfo.environment["GO_RECORD_SAVED_PROBE"] == "1",
           let data = try? Data(contentsOf:FileManager.default.temporaryDirectory.appendingPathComponent("SavedProbe.json")),data.count < 2000000 {
            content.addUserScript(WKUserScript(source:"window.savedProbe=JSON.parse(atob('"+data.base64EncodedString()+"'))",injectionTime:.atDocumentStart,forMainFrameOnly:true))
        }
        #endif
        let config = WKWebViewConfiguration();config.userContentController = content
        config.websiteDataStore = .default()
        var testRoot: URL?
        #if GR_LAB
        if ProcessInfo.processInfo.environment["GR_DEEP"] == "1" {
            config.websiteDataStore = .nonPersistent()
            testRoot = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
            try? Data().write(to:FileManager.default.temporaryDirectory.appendingPathComponent("grDeep.txt"))
            let deepScript = #"""
(async()=>{
const say=x=>webkit.messageHandlers.goNative.postMessage({method:'extraCheck',text:String(x)})
const sleep=n=>new Promise(r=>setTimeout(r,n)
)
const check=async f=>{try{await f(say)}catch(e){say('FAIL '+e.message)}}
try{
 if(location.origin!=='http://127.0.0.1:17887')return
 if(location.pathname==='/assets/desk/index.html'){
  for(let i=0;i<120&&!document.querySelector('#step')?.innerText.includes('48 / 56');i++)await sleep(60)
  await sleep(500)
async function growth76(){
const q=s=>document.querySelector(s),tap=s=>{const b=q(s);if(!b||b.disabled)throw Error(s);b.click()}
const out=[],check=(v,name)=>{if(!v)throw Error(name);out.push(name)}
const panel=()=>q('#content .studio')
tap('#growth'); check(panel()?.querySelector('.primary')&&!panel().querySelector('.summary'),'empty')
tap('#close')
for(let i=0;i<2;i++){
 const g=q('#games');g.value=String(i);g.dispatchEvent(new Event('change'))
 await new Promise(r=>setTimeout(r,500))
 tap('#bookmark');tap('#content button[data-color="'+(i?'W':'B')+'"]');tap('#content form .primary');tap('#close')
 tap('#growth');check(panel()?.querySelector('.primary')&&!panel().querySelector('.summary'),'personal separate')
 tap('#content .choose button:last-child')
 check(panel()?.querySelector('h3')?.textContent.startsWith(String(i+1)),'sample'+(i+1))
 check(panel()?.querySelector('.summary h2')?.textContent.includes('%'),'score')
 out.push(panel().querySelector('.summary h2').textContent)
 tap('#close')
}
tap('#growth');tap('#content .choose button:last-child')
check(panel().querySelectorAll('.historyChart circle').length===2,'two scores')
check(panel().scrollWidth<=panel().clientWidth+1,'width')
tap('#content .summary button');check(!q('#modal').open,'return')
return out.join(' ')
}
  await check(async()=>{say('Growth '+await growth76())})
async function personal76(){
const q=s=>document.querySelector(s),tap=s=>{if(!q(s)||q(s).disabled)throw Error(s);q(s).click()},wait=ms=>new Promise(r=>setTimeout(r,ms))
if(q('#modal').open)tap('#close')
await wait(450)
tap('#library');tap('.studio .import')
q('#content textarea').value='(;GM[1]SZ[19]RU[Japanese]KM[6.5];B[pd];W[dd];B[qp];W[dp];B[cn];W[cp];B[dn];W[fq])'
tap('#content .primary');await wait(600)
if(q('#slider').max!='8')throw Error('import')
tap('#all')
for(let j=0;j<600&&q('#one').disabled;j++)await wait(100)
if(!q('#progress').textContent.includes('9/9'))throw Error('analysis')
tap('#bookmark');tap('#content button[data-color=B]');tap('#content form .primary');tap('#close')
let a=[]
for(let n=0;n<2;n++){
 tap('#growth');a.push([q('.studio h3')?.textContent,q('.studio .summary h2')?.textContent||'no score',document.querySelectorAll('.studio .habit').length]);tap('#close')
}
if(a.some(r=>r[1]==='no score'))throw Error('score');return JSON.stringify(a)
}
  await check(async()=>{say('Personal '+await personal76())})
  document.querySelector('#modal').close()
  const gs=document.querySelector('#games');gs.value='0';gs.dispatchEvent(new Event('change'));await sleep(500)
  const sl=document.querySelector('#slider');sl.value=48;sl.dispatchEvent(new Event('input'))
  await check((()=>{// Run inside the already loaded Chinese sample. No network or native APIs.
async function run(say) {
  const q=s=>document.querySelector(s), all=s=>Array.from(document.querySelectorAll(s))
  const check=(ok,msg)=>{if(!ok) throw Error('复盘 '+msg)}
  const click=s=>{const b=q(s);check(b&&!b.disabled&&!b.closest('[hidden]'),s);b.click()}
  const step=()=>Number(q('#step').textContent.split('/')[0].trim())
  const slider=q('#slider'), start=step(), end=Number(slider.max)
  const jump=n=>{
    slider.value=String(n)
    slider.dispatchEvent(new Event('input',{bubbles:true}))
    check(step()===n&&+slider.value===n,'跳转 '+n)
  }
  const mode=m=>{
    const sel='#modes [data-mode="'+m+'"]'
    click(sel)
    check(q(sel).getAttribute('aria-pressed')==='true'&&document.body.dataset.mode===m,m)
  }
  const tap=(node,x,y)=>node.dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:x,clientY:y}))
  const close=root=>{
    for(const el of root.querySelectorAll('*'))if(el.shadowRoot)close(el.shadowRoot)
    for(const dlg of root.querySelectorAll('dialog[open]'))dlg.close()
  }
  const t=performance.now()
  try {
    close(document)
    check(start===48&&end>start&&!q('#stats').hidden,'起点 '+start+'/'+end)
    jump(0);check(q('#back').disabled,'开局')
    jump(end);check(q('#next').disabled,'末手')
    const trend=q('#trend'),box=trend.getBoundingClientRect()
    check(!trend.hidden&&box.width>0,'胜率曲线不可用')
    tap(trend,box.left+box.width/2,box.top+box.height/2)
    const mid=step()
    check(mid===Math.round(end/2),'胜率曲线跳转 '+mid)
    jump(start);click('#back');check(step()===start-1,'上手')
    click('#next');check(step()===start,'下手')
    say('手动 0→'+end+'→曲线'+mid+'→'+step()+' 逐手往返通过')
    mode('actual')
    const actual=q('#detail .captionText').textContent
    check(actual.includes('实战下一手'),'实战提示')
    click('#detail .accent')
    const buttons=()=>all('#detail .candidates button')
    check(buttons().length===5,'候选数 '+buttons().length)
    const moves=new Set(),captions=new Set()
    for(let j=0;j<5;j++){
      const b=buttons()[j],label=b.textContent.trim()
      b.click()
      const selected=buttons().filter(x=>x.getAttribute('aria-pressed')==='true')
      check(selected.length===1&&selected[0].textContent.trim()===label&&step()===start,'变化 '+label)
      const move=label.split('·').pop().trim(),caption=q('#detail .captionText').textContent
      check(move&&caption.includes('%')&&q('#detail .choice').textContent.trim(),'解说 '+label)
      moves.add(move);captions.add(caption)
    }
    check(moves.size===5&&captions.size>1,'候选或解说未切换')
    mode('actual');check(q('#detail .captionText').textContent===actual,'返回实战')
    mode('pv');check(buttons().length===moves.size,'变化按钮')
    mode('actual');jump(11);mode('pv')
    const pos=()=>q('#lineDock .lineStatus span').textContent.replace(/\s/g,'')
    check(pos().endsWith('1/10'),'start '+pos())
    click('.nextStep');check(pos().endsWith('2/10'),'next '+pos())
    click('.lineJumps button:last-child');check(pos().endsWith('10/10'),'full '+pos())
    click('.lineJumps button:first-child');check(pos().endsWith('1/10'),'first '+pos())
    mode('actual');jump(start);mode('pv')
    say('变化 1→2→10→1 通过')
    say('实战↔变化 '+[...moves].join(' '))
    mode('ownership')
    const board=q('#board'),r=board.getBoundingClientRect(),note=q('#ribbon')
    check(r.width>0&&r.height>0,'棋盘尺寸')
    let margin=51
    try{if(localStorage.getItem('go-record.lab.coords.v2')==='on')margin=88}catch{}
    const cols='ABCDEFGHJKLMNOPQRST',n=cols.length
    const axis=i=>(margin+i*(board.width-2*margin)/(n-1))/board.width
    const seen=new Set(),counts={'偏黑':0,'未定':0,'偏白':0}
    for(let y=0;y<n;y++)for(let x=0;x<n;x++){
      tap(board,r.left+axis(x)*r.width,r.top+axis(y)*r.height)
      const tag=cols[x]+(n-y),m=note.textContent.trim().match(/^([A-T]\d+)\s*·\s*(偏黑|未定|偏白)\s*([+-]?\d+\.\d{2})$/)
      check(!note.hidden&&m&&m[1]===tag,tag+' 回显 '+note.textContent)
      const v=Number(m[3])
      check(Math.abs(v)<=1&&(m[2]==='偏黑'?v>=.35:m[2]==='偏白'?v<=-.35:Math.abs(v)<=.35),tag+' 倾向')
      seen.add(m[1]);counts[m[2]]++
    }
    check(seen.size===n*n&&step()===start,'归属覆盖')
    const totals=all('#more .rail + .row small').map(e=>Number(e.textContent.match(/\d+/)?.[0]))
    check(totals.length===Object.keys(counts).length&&Object.values(counts).every((v,i)=>v===totals[i]),'归属与图表不符')
    say('归属 '+seen.size+' 黑/待定/白 '+Object.values(counts).join('/'))
    mode('actual')
    const key=q('#key'),more=q('#more').closest('details')
    if(!key.open)click('#key summary')
    const turns=all('#list button.keyJump').map(b=>Number(b.textContent.match(/第\s*(\d+)\s*手/)?.[1]))
    check(key.open&&turns.length,'关键手为空')
    for(const [j,k] of turns.entries()){
      all('#list button.keyJump')[j].click()
      check(step()===k&&document.body.dataset.mode==='pv'&&buttons().length,'关键手 '+k+' step '+step())
    }
    say('关键手 '+turns.join('/')+' 已跳到落子前')
    jump(start);mode('actual')
    if(!more.open)more.querySelector('summary').click()
    const charts=()=>all('#more svg'),bars=all('#more .bar')
    check(more.open&&charts().length===2&&bars.length===moves.size,'更多分析')
    for(const b of bars){
      const p=parseFloat(b.querySelector('small').textContent)
      check(moves.has(b.querySelector('b').textContent)&&p>=0&&p<=100&&Math.abs(parseFloat(b.querySelector('i').style.width)-p)<.051,'搜索占比')
    }
    const hits=[]
    for(const [i,ratio] of [0.25,0.75].entries()){
      const svg=charts()[i],box=svg.getBoundingClientRect()
      check(svg.clientWidth>0&&box.height>0,'图表尺寸')
      tap(svg,box.left+(10+300*ratio)*svg.clientWidth/320,box.top+box.height/2)
      check(step()===Math.round(end*ratio),'图表跳转 '+step())
      hits.push(step())
    }
    say('更多分析 图表跳转 '+hits.join('/')+' 占比 '+bars.length+' 项')
  } finally {
    try {
      if(start===48){jump(start);mode('actual')}
      for(const d of all('details[open]'))if(d.id==='key'||d.contains(q('#more')))d.open=false
    } finally {close(document)}
  }
  check(!q('dialog[open]')&&step()===start,'清理')
  say('复盘完成 '+Math.round(performance.now()-t)+' ms')
}

  return run})())
  await check((()=>{// Chinese review DOM only. Use a separate run-specific line; leave all records intact.
async function run(say) {
  const q = s => document.querySelector(s)
  const check = (ok, message) => { if (!ok) throw new Error('extra-store: ' + message) }
  const click = el => {
    if (typeof el === 'string') el = q(el)
    check(el && !el.disabled, '操作入口不可用')
    el.click()
  }
  const wait = async (test, message) => {
    for (let i = 0; i < 120; i++) {
      if (test()) return
      await new Promise(resolve => setTimeout(resolve, 25))
    }
    check(false, message)
  }
  const modal = () => q('#modal')?.open
  const close = () => {
    if (modal()) {
      try { click('#close') } finally { if (modal()) q('#modal').close() }
    }
  }
  const norm = s => s.replace(/\s+/g, '')
  const text = s => norm(q(s)?.textContent || '')
  const records = () => [...document.querySelectorAll('#content .saved button.record')]
  const count = () => q('#games').options.length
  const selected = () => q('#games').value
  const openArchive = () => {
    click('#library')
    check(modal() && q('#content .import'), '未打开棋谱库')
  }
  const inputSGF = sgf => {
    openArchive()
    click('#content .import')
    const input = q('#content textarea')
    check(input && !input.readOnly, '未打开导入框')
    input.value = sgf
    input.dispatchEvent(new Event('input', {bubbles:true}))
    click('#content .primary')
  }

  // All intersections are separated by at least one line, including the edges.
  const grid = []
  for (const x of 'bdfhjlnpr') for (const y of 'bdfhjlnpr') grid.push(x+y)
  const coords = Array.from({length:8}, () => grid.splice(Math.floor(Math.random()*grid.length),1)[0])
  const moves = coords.map((p,i) => ';'+(i%2?'W':'B')+'['+p+']').join('')
  const labels = coords.map((p,i) => (i%2?'白':'黑')+'ABCDEFGHJKLMNOPQRST'[p.charCodeAt(0)-97]+(116-p.charCodeAt(1)))
  const cases = [
    {ru:'Japanese',label:'日本规则',km:6.5,turn:2,color:'B'},
    {ru:'Chinese',label:'中国规则',km:6.5,turn:5,color:'W'},
    {ru:'Japanese',label:'日本规则',km:7.5,turn:7,color:'B'}
  ]
  const sgf = x => '(;GM[1]FF[4]SZ[19]RU['+x.ru+']KM['+x.km+']'+moves+')'
  const visible = (x,t) => !modal() && selected()===x.id &&
    text('#step')===t+'/8' && text('#turn')==='第'+t+'手·'+labels[t-1] &&
    text('#rule')===x.label && text('#msg').includes('贴'+x.km+'目')
  const findRow = x => {
    const found=records().filter(b=>b.querySelector('small')?.textContent.startsWith(x.date+' '))
    check(found.length===1,'自造存档缺失或重复')
    const row=found[0]
    const expected=x.date+'·'+x.label+x.km+'执'+(x.color==='B'?'黑':'白')+'继续看第'+x.turn+'/8手›'
    check(norm(row.querySelector('small').textContent)===expected,'规则、贴目、颜色或恢复手数串档')
    return row
  }

  check(!document.querySelector('dialog[open]'),'请在无弹窗的复盘页启动')
  check(q('#games') && q('#library') && q('#bookmark'),'复盘页未就绪')
  try {
    openArchive()
    const initial=records().length
    // Only choose unused synthetic dates. Never open a pre-existing archive row.
    const occupied = new Set(records().map(b=>b.querySelector('small')?.textContent.slice(0,10)))
    for(const x of cases){
      for(let d=0;d<3660;d++){
        const date=new Date(Date.UTC(2000,0,1+d)).toISOString().slice(0,10)
        if(!occupied.has(date)){x.date=date;occupied.add(date);break}
      }
      check(x.date,'无可用演练日期')
    }
    close()
    const base=count()
    for(const [i,x] of cases.entries()){
      inputSGF(sgf(x))
      await wait(()=>!modal() && count()===base+i+1,'导入后没有独立棋局')
      x.id=q('#games').options[base+i].value
      await wait(()=>visible(x,8),'导入规则、贴目或末手不符')
      const slider=q('#slider')
      slider.value=String(x.turn)
      slider.dispatchEvent(new Event('input',{bubbles:true}))
      await wait(()=>visible(x,x.turn),'无法定位演练手数')
      click('#bookmark')
      const form=q('#content form')
      const submit=form?.querySelector('button.primary')
      check(submit && norm(submit.textContent)==='保存到本机' && submit.disabled,'拒绝更新已有存档')
      const date=form.querySelector('#playedOn')
      date.value=x.date
      date.dispatchEvent(new Event('change',{bubbles:true}))
      click(form.querySelector('[data-color="'+x.color+'"]'))
      click(submit)
      await wait(()=>q('#content .import') && records().length===initial+i+1,'存档数量未按预期增加')
      cases.slice(0,i+1).forEach(findRow)
      close()
    }
    say('存档隔离通过 · 同 8 手，单独改规则或贴目均独立保存')
    for(const x of cases){
      openArchive()
      click(findRow(x))
      await wait(()=>visible(x,x.turn),'存档恢复后棋局、规则、贴目或手数不符')
      click('#bookmark')
      check(q('#playedOn')?.value===x.date &&
        q('#content [data-color="'+x.color+'"]')?.getAttribute('aria-pressed')==='true' &&
        text('#content form .primary')==='更新记录','存档日期或执子方回读失败')
      close()
      // Only the in-app text view is safe. Other routes trigger a file download.
      if(location.pathname.startsWith('/assets/')){
        click('#save')
        const data=q('#content textarea[readonly]')?.value || ''
        check(data.includes('RU['+x.ru.toLowerCase()+']') && data.includes('KM['+x.km+']') &&
          data.trim().endsWith(moves+')'),'回读 SGF 规则、贴目或手顺不符')
        close()
      }
    }
    say('恢复回读通过 · 3 份日期、执子、进度、规则与贴目'+(location.pathname.startsWith('/assets/')?'，含完整 SGF':'，非文本导出页跳过文件下载'))
    const bad=[
      ['(;GM[1]SZ[19]RU[Unknown]'+moves+')',/RU/],
      ['(;GM[1]SZ[19]KM[6.25]'+moves+')',/KM/],
      ['(;GM[1]SZ[19];B[dd];W[dd])',/已有棋子/],
      ['(;GM[1]SZ[19];B[dd];B[pp])',/顺序/],
      ['(;GM[1]SZ[19])',/没有着手/]
    ]
    for(const [input,reason] of bad){
      inputSGF(input)
      await wait(()=>!modal() || reason.test(text('#content .studio p')),'未提示对应 SGF 错误')
      check(modal() && q('#content textarea')?.value===input && count()===base+3,'无效 SGF 未被拒绝')
      close()
      check(visible(cases[2],7),'无效输入改变了当前棋谱')
    }
    openArchive()
    check(records().length===initial+3,'无效输入改变了存档数量')
    cases.forEach(findRow)
    close()
    say('无效 SGF 拒绝通过 · 5 类，已保留 3 份演练存档')
  } finally { close() }
}

  return run})())
  document.querySelector('a[href$="ui/index.html"]').click()
 }else if(location.pathname==='/assets/ui/index.html'){
  await sleep(850)
  await check((()=>{async function run(say){
 const q=s=>document.querySelector(s),click=s=>{const n=q(s);if(!n||n.disabled)throw Error(s+' unavailable');n.click()},sleep=t=>new Promise(r=>setTimeout(r,t))
 const check=(v,s)=>{if(!v)throw Error(s)}
 const choose=async(id,v)=>{await sleep(25);const element=q('#'+id),i=[...element.options].findIndex(o=>o.value===v);check(i>=0,id+' option');click('.grTrigger[data-for='+id+']');const row=q('#grChoices[open] .grList')?.children[i];check(row,id+' custom picker');row.click();await sleep(30);check(q('#'+id).value===v,id+' value')}
 for(let i=0;i<260&&!window.goMinimalApp?.getState().ready;i++)await sleep(40)
 check(window.goMinimalApp.getState().ready&&!window.goMinimalApp.getState().recording,'not idle')
 if(!q('#options').open)click('#options summary')
 for(const l of ['ja','ko','en','zh']){
  await choose('quickLanguage',l)
  check(document.documentElement.lang.startsWith(l),'lang')
  click('#connectionSettings');const saved=q('#gameDefaults').value
  const draft=saved==='korean'?'japanese':'korean'
  await choose('gameDefaults',draft)
  await choose('language',l==='ko'?'ja':'ko')
  check(q('#gameDefaults').value===draft,'language lost rule')
  click('#connectionCancel');await sleep(45)
  if(!document.documentElement.lang.startsWith(l))say('BUG Cancel retains preview '+l)
  click('#connectionSettings');check(q('#gameDefaults').value===saved,'cancel lost rule');click('#connectionCancel')
 }
 say('4 languages / draft rules OK')
 for(const v of ['live','after']){click('#'+v+'Rate');check(q('#engineHint').hidden===(v==='after'),'analysis hint')}
 for(const v of ['W','B'])await choose('rateSide',v)
 say('Analysis timing and side OK')
 for(const [r,mode] of [['chinese','wifi'],['korean','ble'],['japanese','wifi']]){
  click('#connectionSettings');await choose('gameDefaults',r);await choose('language','zh');await choose('linkMode',mode)
  check(q('#cameraAddress').disabled===(mode==='ble'),'address availability')
  q('#autoStart').checked=false;click('#saveOnly');await sleep(130)
  check(!q('#connection').open&&!window.goMinimalApp.getState().recording,'save started recording')
  check(localStorage.getItem('go-record.lab.rule.v2')===r&&localStorage.getItem('go-record.lab.camera.v2')===mode,'saved preferences')
  click('#connectionSettings');check(q('#gameDefaults').value===r&&q('#linkMode').value===mode,'reopen failed');click('#connectionCancel')
 }
 say('3 rules / Wi-Fi & BLE / real settings save and reopen OK')
}

  return run})())
  say('DONE')
 }
}catch(e){say('FAIL '+e.message)}
})()
"""#
            content.addUserScript(WKUserScript(source:deepScript,injectionTime:.atDocumentEnd,forMainFrameOnly:true))
        }
        if ProcessInfo.processInfo.environment["GR_START_WIFI"] == "1" {
            let script = #"""
if(location.origin==='http://127.0.0.1:17887'){
 const timer=setInterval(()=>{
 if(location.pathname==='/assets/desk/index.html'){
 const link=document.querySelector('a[href$="ui/index.html"]');if(link){clearInterval(timer);link.click()}
 }else if(location.pathname==='/assets/ui/index.html'&&window.goMinimalApp?.getState().ready){
 clearInterval(timer)
 const b=document.querySelector('#mainAction'),wifi=document.querySelector('#cameraTransport')
 if(!window.goMinimalApp.getState().recording&&wifi?.value!=='ble'&&b&&!b.disabled&&['开始对局','重新连接','继续对局'].includes(b.innerText.trim()))b.click()
 }
 },400);setTimeout(()=>clearInterval(timer),20000)
}
"""#
            content.addUserScript(WKUserScript(source:script,injectionTime:.atDocumentEnd,forMainFrameOnly:true))
        }
        if ProcessInfo.processInfo.environment["GR_FINISH_PAUSED"] == "1" {
            let script = #"""
if(location.origin==='http://127.0.0.1:17887'){
 const timer=setInterval(()=>{
 if(location.pathname==='/assets/desk/index.html'){
 const link=document.querySelector('a[href$="ui/index.html"]');if(link){clearInterval(timer);link.click()}
 }else if(location.pathname==='/assets/ui/index.html'&&window.goMinimalApp?.getState().ready){
 clearInterval(timer)
 const g=window.goMinimalApp.getRecord(),b=document.querySelector('#finishPaused')
 if(g?.status==='paused'&&g.id===window.finishTarget&&b&&!b.hidden&&!b.disabled){b.click();if(document.querySelector('#confirmFinish').open)document.querySelector('#endGame').click()}
 }
 },400);setTimeout(()=>clearInterval(timer),20000)
}
"""#
            if let target=ProcessInfo.processInfo.environment["GR_FINISH_ID"],UUID(uuidString:target) != nil {
                content.addUserScript(WKUserScript(source:"window.finishTarget='"+target+"';"+script,injectionTime:.atDocumentEnd,forMainFrameOnly:true))
            }
        }
        if ProcessInfo.processInfo.environment["GR_BATCH"] == "1" {
            config.websiteDataStore = .nonPersistent()
            testRoot = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
            let result=FileManager.default.temporaryDirectory.appendingPathComponent("grresult41.jsonl")
            try? Data().write(to:result,options:.atomic)
            let batchScript = #"""
if(location.origin==='http://127.0.0.1:17887' && location.pathname==='/assets/desk/index.html'){
 window.saveMetrics=r=>webkit.messageHandlers.goNative.postMessage({method:'batchRow',r})
 window.takeJob=key=>new Promise((ok,fail)=>{window.batchReceive=o=>o?ok(o):fail(Error('No JPEG batch '+key));webkit.messageHandlers.goNative.postMessage({method:'batchJob',key})})
async function probe(game,analyze,stopped,emit,G,lineCoach){
 const boards=G.replay(game.initial_states,game.moves,19,game.initial_player,game.rules).boards
 const total=game.moves.length+1
 let completed=0
 for(let turn=0;turn<total&&!stopped();turn++){
  const start=performance.now()
  const a=await analyze(game,turn,32)
  if(stopped())break
  const initial=a.policy.indexOf(Math.max(...a.policy))
  const top=a.moveInfos.find(m=>m.order===0)??a.moveInfos[0]
  const langStats=['zh','en','ja','ko'].map(lang=>{
   let present=0,replies=0,named=0
   for(const info of a.moveInfos){
    const text=lineCoach({lang,player:a.rootInfo.currentPlayer,board:boards[turn],size:19,rules:game.rules,info})
    if(text)present++
    if(info.pv.length>1&&info.pv[1]!=='pass'){
     replies++
     if((text||'').match(/[A-HJ-T](?:1[0-9]|[1-9])/g)?.includes(info.pv[1]))named++
    }
   }
   return {lang,present,replies,named}
  })
  emit({turn,coach:langStats[0].present,langStats,initialIndex:initial,top:top.move,reply:top.pv[1]??null,candidates:a.moveInfos.length,policy:a.policy.length,ownership:a.ownership.length,visits:a.rootInfo.visits,ms:Math.round(performance.now()-start)})
  completed++
 }
 return {completed,total,complete:completed===total}
}
async function localReplay(){
 let analyzed=0,expected=0,failures=0,frameErrors=0,unresolved=0
 const base=new URL('../ui/',location.href),mod=s=>import(new URL(s+'.mjs',base).href)
 const [G,{recognizeSaved},{BufferedRecorder}]=await Promise.all([mod('game'),mod('local-board'),mod('buffered-recorder')])
 const root=document.createElement('div')
 root.setAttribute('data-direct','');root.style='position:fixed;z-index:5000;inset:0;background:#f6f3ee;color:#282522;padding:7vh 7vw;font:16px/1.6 system-ui;overflow:auto'
 const title=document.createElement('h2'),status=document.createElement('p'),progress=document.createElement('progress'),details=document.createElement('p'),end=document.createElement('button')
 title.textContent='Go Record  ·  本机实拍回放';progress.style='width:100%;accent-color:#8b402c';end.textContent='停止测试';end.style='border-radius:14px;padding:12px 18px;background:#8b402c;color:#fff'
 let stop=false;end.onclick=()=>stop=true
 root.append(title,status,progress,details,end);document.body.append(root)
 const now=()=>performance.now(),start=now()
 window.GoNative?.setCameraAwake?.(true)
 try{
 const jobs=await window.takeJob('jobs')
 progress.max=jobs.reduce((s,r)=>s+r[1],0);let processed=0
 for(const [key,count] of jobs){
  if(stop)break
  const rows=await window.takeJob(key)
  if(rows.length!==count)throw Error('count mismatch')
  let game={...G.createGame({id:key,board_size:19,rules:'japanese',komi:6.5}),minimal_initialized:false,status:'recording'}
  const rec=new BufferedRecorder(game),records=[],image=new Image()

  let misses=0,anchor=null,t0=now(),batch=[],hidden=0,first=null
  const speed=Number(window.grSpeed||0);let worst=0,late=0
  for(let i=0;i<count&&!stop;i++){
   if(speed>0){
    const due=t0+(rows[i][0]-rows[0][0])/speed
    while(!stop&&due>now()+1)await new Promise(resolve=>setTimeout(resolve,Math.min(200,due-now())))
    if(stop)break
    const lag=now()-due;worst=Math.max(worst,lag)
    if(i+1<count&&lag>(rows[i+1][0]-rows[i][0])/speed)late++
   }
   const [ms,hash,jpg]=rows[i],time=1700000000000+Math.round(ms),at=new Date(time).toISOString()
   const t=now();if(document.hidden)hidden++
   try{
    image.src='data:image/jpeg;base64,'+jpg;await image.decode()
    const width=image.naturalWidth,height=image.naturalHeight
    if(anchor&&(width!==anchor.raster_width||height!==anchor.raster_height))anchor=null
    const photo={id:hash,sha256:hash,width,height,url:'data:image/jpeg;base64,'+jpg,received_at:at}
    let r=await recognizeSaved(photo,anchor)
    misses=r.status==='unresolved'?misses+1:0
    if(anchor&&misses>=3&&!game.moves.length&&game.current_states.every(x=>x===0)){
      const u=await recognizeSaved(photo,undefined,'replay')
      if(u.status==='recognized'&&u.states.every(x=>x===0)){r=u;misses=0}
    }
    r=await (await mod('verify-unchanged')).verifyUnchanged(game,rec,photo,anchor,r,recognizeSaved)
    const frame={time,receivedAt:at,fingerprint:hash,photoId:hash,pose:{corners:r.corners,width,height}}
    const unknown=r.states.filter(x=>x<0).length
    const warning=r.status==='unresolved'||unknown>0||r.hand_check?.visible_hand_candidate
    r=rec.checkNeighbour(game,r,frame)
    let d=await rec.read(game,photo,r,frame)
    if(!d.record&&['waiting','unchanged','pause'].includes(d.kind)&&rec.afterConfirmed>0&&rec.recent.length-rec.afterConfirmed>=3){
      const hit=await (await mod('idle-replay')).idleReplay(game,rec,()=>false,p=>recognizeSaved(p,undefined,"replay"))
      if(hit){
       d=hit.decision;rec.afterConfirmed=rec.start=hit.index+1;rec.resetCandidates();rec.idle=null
       rec.lastUsable=rec.recent[hit.index].t;rec.gap=null;rec.recovery=null
      }
    }
    game=d.record??game
    if(!rec.gap&&!warning&&(d.kind==='move'||rec.afterConfirmed===rec.recent.length&&r.states.every((v,k)=>v===game.current_states[k]))){
      anchor={corners:r.corners,raster_width:width,raster_height:height}
      if(first===null)first=i+1
    }
    if(r.status==='unresolved')unresolved++
    batch.push([i+1,Math.round(now()-t),r.status,unknown,d.kind,d.reason||'',game.moves.length,r.thread, r.states[177],Math.round(ms),game.moves.at(-1)||null])
   }catch(e){frameErrors++;anchor=null;batch.push([i+1,Math.round(now()-t),'error',361,'error',String(e).slice(0,110),game.moves.length])}
   processed++;progress.value=processed
   if(i%10===0||i+1===count||stop){
    status.textContent=key+'　'+(i+1)+' / '+count+' 帧　·　'+game.moves.length+' 手'
    details.textContent=processed+' / '+progress.max+' 帧　·　'+Math.round((now()-start)/1000)+' 秒'
    window.saveMetrics({key,count,processed,batch,first,hidden,speed,worst,late,ms:Math.round(now()-t0),elapsed:Math.round(now()-start),...(i+1===count?{moves:game.moves,initial:game.initial_states.filter(Boolean).length}:{} )});batch=[]
   }
  }
  if(batch.length)window.saveMetrics({key,count,batch,processed,hidden})
  if(false){
   expected+=game.moves.length+1
   try{
    const {analyzeOnDevice}=await mod('../desk/ondevice')
    const {lineCoach}=await mod('../desk/lineCoach')
    status.textContent=key+' · 本机分析'
    await probe(G.setStatus(game,'ended'),analyzeOnDevice,()=>stop,row=>{
     const initial=row.initialIndex===361?'pass':G.coordinate(row.initialIndex,19)
     window.saveMetrics({key,analysis:[{...row,initial,n:row.candidates}]})
     analyzed++;details.textContent=analyzed+' / '+expected+' 局面'
    },G,lineCoach)
   }catch{
    failures++;window.saveMetrics({key,analysisFailed:true})
   }
  }
 }
 window.saveMetrics({finished:!stop&&processed===progress.max&&frameErrors===0,completedLoop:!stop,frameErrors,unresolved,analyzed,expected,failures,analysisComplete:!stop&&frameErrors===0&&expected>0&&analyzed===expected&&failures===0,processed,elapsed:Math.round(now()-start)})
 status.textContent=stop?'回放已停止':frameErrors?'回放有异常 · '+frameErrors+' 帧失败':failures?'回放完成，分析未完成':expected?'回放与分析完成':'回放完成，无着手';details.textContent=processed+' 帧 · '+unresolved+' 帧未确定 · '+frameErrors+' 帧失败';end.hidden=true
 }finally{window.GoNative?.setCameraAwake?.(false)}
}

 localReplay().catch(e=>saveMetrics({failure:String(e)}))
}
"""#
            content.addUserScript(WKUserScript(source:"window.grSpeed=" + (["1","1.5"].contains(ProcessInfo.processInfo.environment["GR_SPEED"] ?? "") ? ProcessInfo.processInfo.environment["GR_SPEED"]! : "0") + ";\n" + batchScript,injectionTime:.atDocumentEnd,forMainFrameOnly:true))
        }
        if ProcessInfo.processInfo.environment["GO_RECORD_LAB_CHECK"] == "1" {
            config.websiteDataStore = .nonPersistent()
            testRoot = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
            let trigger = "if(location.origin==='http://127.0.0.1:17887' && location.pathname==='/assets/desk/index.html'){const t=document.createElement('script');t.src='./accept.mjs';t.type='module';document.body.append(t)}"
            content.addUserScript(WKUserScript(source:trigger,injectionTime:.atDocumentEnd,forMainFrameOnly:true))
            let result=FileManager.default.temporaryDirectory.appendingPathComponent("GoLabResult.txt")
            try? Data("START".utf8).write(to:result, options:.atomic)
            // Calls from collect: asyncAfter, now, evaluateJavaScript.
            func collect(_ left:Int) {
                guard left > 0 else {return}
                DispatchQueue.main.asyncAfter(deadline:.now()+1) { [weak self] in
                    self?.web.evaluateJavaScript("document.querySelector('#grLabResult')?.textContent || ''") { value, _ in
                        let line=(value as? String) ?? ""
                        if !line.isEmpty { try? Data(line.prefix(2000).utf8).write(to:result, options:.atomic) }
                        if !line.contains("PASS") && !line.contains("FAIL") { collect(left-1) }
                    }
                }
            }
            collect(240)
        }
        #endif
        #if DEBUG
        if ProcessInfo.processInfo.environment["GO_RECORD_USB_REPLAY"] == "1" {
            config.websiteDataStore = .nonPersistent()
            testRoot = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
            do {try Replay().start(content)} catch { showError("USB replay unavailable");return }
        }
        #endif
        web = WKWebView(frame:.zero,configuration:config);web.navigationDelegate = self;web.uiDelegate=self
        web.translatesAutoresizingMaskIntoConstraints = false;view.addSubview(web)
        NSLayoutConstraint.activate([
            web.leadingAnchor.constraint(equalTo:view.safeAreaLayoutGuide.leadingAnchor),
            web.trailingAnchor.constraint(equalTo:view.safeAreaLayoutGuide.trailingAnchor),
            web.topAnchor.constraint(equalTo:view.safeAreaLayoutGuide.topAnchor),
            web.bottomAnchor.constraint(equalTo:view.safeAreaLayoutGuide.bottomAnchor)
        ])
        guard let root = Bundle.main.url(forResource:"assets",withExtension:nil) else { showError("Bundled interface is missing");return }
        do { recordStore = try NativeRecordStore(rootDirectory:testRoot) }
        catch { showError("Private game storage could not be opened: \(error.localizedDescription)"); return }
        // Every long wrapper is present at documentStart. NativeRecordStore queues its
        // initialization/recovery before any command; shared list decides readiness/fallback.
        // Starting the page and its independent language bridge does not wait for recovery.
        assetServer=LocalAssetServer(root:root,photos:recordStore.photos)
        assetServer?.start { [weak self] error in
            if let error {self?.showError(error.localizedDescription);return}
            self?.web.load(URLRequest(url:URL(string:"http://127.0.0.1:17887/assets/desk/index.html")!))
            #if GR_LAB
            if ProcessInfo.processInfo.environment["GO_RECORD_UI_TEST"] == "1" {
                try? FileManager.default.removeItem(at:FileManager.default.temporaryDirectory.appendingPathComponent("GoRecordScreen.jsonl"))
                self?.sampleTestUI(0)
                if ProcessInfo.processInfo.environment["GO_RECORD_CAMERA_CHECK"] == "1" {
                    self?.checkCameraEndpoints()
                }
            }
            #endif
        }
    }
    #if GR_LAB
    // Development-only UI probe. Read only the app's own non-personal state.
    // Check camera endpoints. Uses appendingPathComponent, write, Data.
    private func checkCameraEndpoints() {
        let log=FileManager.default.temporaryDirectory.appendingPathComponent("GoCameraCheck.txt")
        try? Data().write(to:log)
        // Calls from probe: URL, BoundedRequest, URLRequest.
        func probe(_ paths:[String]) {
            guard let path=paths.first,let url=URL(string:"http://192.168.4.1/"+path) else{return}
            _ = BoundedRequest(URLRequest(url:url),limit:8*1024*1024,resourceTimeout:4) { result in
                let line:String
                switch result {
                case .success(let (data,r)):
                    line="\(path) HTTP \(r.statusCode) bytes \(data.count) JPEG \(data.starts(with:[255,216]))"
                case .failure(let error):
                    let e=error as NSError
                    line="\(path) \(e.domain) \(e.code) \(e.localizedDescription)"
                }
                if let f=try? FileHandle(forWritingTo:log) {
                    _ = try? f.seekToEnd()
                    try? f.write(contentsOf:Data((line+"\n").utf8))
                    try? f.close()
                }
                probe(Array(paths.dropFirst()))
            }
        }
        probe(["preview","capture","capture"])
    }
    // Calls from sampleTestUI: environment, asyncAfter, now.
    private func sampleTestUI(_ count: Int) {
        guard count < 60, ProcessInfo.processInfo.environment["GO_RECORD_UI_TEST"] == "1" else { return }
        DispatchQueue.main.asyncAfter(deadline: .now()+0.5) { [weak self] in
            guard let self else { return }
            let engineProbe = ProcessInfo.processInfo.environment["GO_RECORD_ENGINE_CHECK"] == "1"
            let js = """
            (() => {
              const a=window.goMinimalApp;if(!a)return null;
              const s=a.getState(),g=a.getRecord(),p=g?.minimal_last_photo;
              const q=id=>document.getElementById(id);
              const img=q('cameraView');
              if(\(engineProbe ? "true" : "false")&&s.ready&&!s.recording&&!window.grProbe){
                window.grProbe={state:'running'};
                (async()=>{
                 const G=await import('./game.mjs'),M=await import('./minimal-analysis.mjs'),K=await import('./local-katago.mjs');
                 const game=G.appendMove(G.createGame({id:crypto.randomUUID()}),'D4');
                 game.status='recording';
                 const start=performance.now(),queue=new M.MinimalAnalysisQueue({request:K.localAnalysis,timeoutMs:120000});
                 queue.enqueue(game,1);await queue.whenIdle();
                 const x=queue.get(game,1);
                 window.grProbe={state:x.status,error:x.error,ms:performance.now()-start,rate:x.summary?.blackWinrate,candidates:x.summary?.candidates?.length};
                })().catch(e=>{window.grProbe={error:String(e)}});
              }
              if(window.savedProbe&&s.ready&&!window.grProbe){
                window.grProbe={running:true};
                import('./worker-probe.mjs').then(m=>m.probe(window.savedProbe)).catch(e=>{window.grProbe={error:String(e),where:String(e.stack).slice(0,300)}});
              }
              const report={hidden:document.hidden,recovery:window.grRecoveryError,engine:window.grProbe,liveToggle:q('liveRate')?.checked,diagnostic:window.goCameraDiagnostic,detail:q('previewStatus').textContent,preview:q('cameraPreview').open,previewWidth:img.naturalWidth,previewHeight:img.naturalHeight,live:q('previewStatus').classList.contains('on'),retry:!q('previewRetry').hidden,ready:s.ready,recording:s.recording,connection:q('connection').open,
                button:q('mainAction').textContent,notice:s.notice,turn:s.selectedTurn,
                photo:p?[p.width,p.height,p.bytes]:null,points:document.querySelectorAll('#trendDrawing .data-point').length,
                alertVisible:q('frameAlert')?.hidden===false,board:q('board').getBoundingClientRect().width};

              return JSON.stringify(report);
            })()
            """
            self.web.evaluateJavaScript(js) { value, _ in
                if let text=value as? String, let data=(text+"\n").data(using:.utf8) {
                    let file=FileManager.default.temporaryDirectory.appendingPathComponent("GoRecordScreen.jsonl")
                    if let handle=try? FileHandle(forWritingTo:file) {
                        defer {try? handle.close()}
                        _ = try? handle.seekToEnd()
                        try? handle.write(contentsOf:data)
                    } else {try? data.write(to:file,options:.atomic)}
                }
                self.sampleTestUI(count+1)
            }
        }
    }
    #endif
    private var longCapabilityScript:String {
        return """
            Object.assign(window.GoNative, {
              longRecordStore:(commandJson,id)=>window.webkit.messageHandlers.goNative.postMessage({method:'longRecordStore',commandJson,id}),
              captureLongSaved:(url,gameId,id)=>window.webkit.messageHandlers.goNative.postMessage({method:'captureLongSaved',url,gameId,id}),
              archiveLongPhoto:(dataUrl,gameId,id)=>window.webkit.messageHandlers.goNative.postMessage({method:'archiveLongPhoto',dataUrl,gameId,id}),
              longGameStorageInfo:(gameId,id)=>window.webkit.messageHandlers.goNative.postMessage({method:'longGameStorageInfo',gameId,id}),
              exportLongGameBackup:(recordId,id)=>window.webkit.messageHandlers.goNative.postMessage({method:'exportLongGameBackup',recordId,id}),
              importLongGameBackup:(conflictPolicy,id)=>window.webkit.messageHandlers.goNative.postMessage({method:'importLongGameBackup',conflictPolicy,id}),
              exportLongGameJSON:(recordId,id)=>window.webkit.messageHandlers.goNative.postMessage({method:'exportLongGameJSON',recordId,id})
            });
            """
    }
    // Update bridge scripts. Uses bridgeScript, removeAllUserScripts, addUserScript.
    private func updateBridgeScripts() {
        let script=baseBridgeScript+"\n"+longCapabilityScript+"\n"+NativeLanguagePreferences.bridgeScript(initialLanguage:nativeLanguage)
        let content=web.configuration.userContentController
        content.removeAllUserScripts();content.addUserScript(WKUserScript(source:script,injectionTime:.atDocumentStart,forMainFrameOnly:true))
    }
    // Show error. Uses UIAlertController, addAction, UIAlertAction.
    private func showError(_ text:String) {
        let alert=UIAlertController(title:"Go Record",message:text,preferredStyle:.alert)
        alert.addAction(UIAlertAction(title:"OK",style:.default));present(alert,animated:true)
    }
    // Set camera awake. Uses async.
    private func setCameraAwake(_ active:Bool) {
        if !Thread.isMainThread {DispatchQueue.main.async{[weak self] in self?.setCameraAwake(active)};return}
        // Background entry resets the request. A temporary system permission alert only
        // suspends the idle override; a still-active foreground session can resume it.
        cameraAwakeRequested=active && UIApplication.shared.applicationState == .active
        UIApplication.shared.isIdleTimerDisabled=cameraAwakeRequested
    }
    // Calls from viewDidDisappear: setCameraAwake.
    override func viewDidDisappear(_ animated:Bool) {
        super.viewDidDisappear(animated);setCameraAwake(false)
    }
    deinit {
        for observer in lifecycleObservers{NotificationCenter.default.removeObserver(observer)}
        if Thread.isMainThread {UIApplication.shared.isIdleTimerDisabled=false}
        else{DispatchQueue.main.async{UIApplication.shared.isIdleTimerDisabled=false}}
    }
    // Calls from webView: hasPrefix, decisionHandler.
    func webView(_ webView:WKWebView,decidePolicyFor action:WKNavigationAction,decisionHandler:@escaping(WKNavigationActionPolicy)->Void) {
        let url=action.request.url
        let allowed=url?.scheme=="http" && url?.host=="127.0.0.1" && url?.port==port && (url?.path.hasPrefix("/assets/") ?? false)
        decisionHandler(allowed ? .allow : .cancel)
    }
    // Calls from reply: data, async, evaluateJavaScript.
    private func reply(_ id:String,ok:Bool,key:String,value:Any) {
        let object:[String:Any] = ["id":id,"ok":ok,key:value]
        guard let data=try? JSONSerialization.data(withJSONObject:object),let json=String(data:data,encoding:.utf8) else { return }
        DispatchQueue.main.async { [weak self] in self?.web.evaluateJavaScript("window.NativeResult && window.NativeResult(\(json));",completionHandler:nil) }
    }
    // Calls from languageResult: result, data, async.
    private func languageResult(_ id:String,value:String?,error:String?=nil) {
        var result:[String:Any]=["id":id,"ok":value != nil]
        if let value{result["value"]=value};if let error{result["error"]=error}
        guard let data=try? JSONSerialization.data(withJSONObject:result),let json=String(data:data,encoding:.utf8) else{return}
        DispatchQueue.main.async { [weak self] in
            guard let self else{return}
            if let value {
                self.nativeLanguage=value
                // Refresh the boot value for a future page reload, without executing or resetting this page.
                self.updateBridgeScripts()
            }
            self.web.evaluateJavaScript("window.GoLanguageResult && window.GoLanguageResult(\(json));",completionHandler:nil)
        }
    }
    // Calls from cameraFailure: reply.
    private func cameraFailure(_ id:String,_ error:Error) {
        let e=error as NSError
        let code=e.domain == NSURLErrorDomain ? "url/\(e.code)" : "response/\(e.code)"
        reply(id,ok:false,key:"error",value:"camera/\(code)")
    }
    // Failure case in localURL: Use an HTTP or HTTPS local-network address
    private func localURL(_ address:String) throws -> URL {
        guard let u=URLComponents(string:address),["http","https"].contains(u.scheme ?? ""),u.user==nil,u.password==nil,u.fragment==nil,let host=u.host else { throw appError("Use an HTTP or HTTPS local-network address") }
        let parts=host.split(separator:".",omittingEmptySubsequences:false),octets=parts.compactMap { Int($0) }
        let isV4=parts.count==4 && octets.count==4 && octets.allSatisfy { (0...255).contains($0) }
        let local=isV4 && (octets[0]==10 || octets[0]==127 || (octets[0]==192 && octets[1]==168) || (octets[0]==172 && (16...31).contains(octets[1])) || (octets[0]==169 && octets[1]==254))
        guard host=="localhost" || local,let url=u.url else { throw appError("Use the camera or computer's local IPv4 address") }
        return url
    }
    // Failure case in checkedRecognition: Invalid recognition reply
    private func checkedRecognition(_ bytes:Data,response:HTTPURLResponse,game:String,photo:String,
                                    original:(data:Data,info:NativeRecordStore.ImageInfo,sha:String)) throws -> [String:Any] {
        guard var reply=try JSONSerialization.jsonObject(with:bytes) as? [String:Any] else{throw appError("Invalid recognition reply")}
        guard (200...299).contains(response.statusCode) else{throw appError(reply["error"] as? String ?? "Recognition HTTP \(response.statusCode)")}
        guard reply["photo_id"] as? String == photo,reply["game_id"] as? String == game,
              reply["sha256"] as? String == original.sha,
              let size=reply["board_size"] as? NSNumber,CFGetTypeID(size) != CFBooleanGetTypeID(),size.intValue==19 else {
            throw appError("Recognition belongs to another original photo")
        }
        guard let states=reply["states"] as? [Any],states.count==361 else{throw appError("Recognition must contain 361 intersections")}
        for value in states {
            guard let number=value as? NSNumber,CFGetTypeID(number) != CFBooleanGetTypeID(),
                  number.doubleValue==Double(number.intValue),(-1...2).contains(number.intValue) else {
                throw appError("Recognition contains invalid intersection states")
            }
        }
        if reply["status"] as? String == "unresolved" {
            guard reply["corners"] is NSNull,states.allSatisfy({($0 as? NSNumber)?.intValue == -1}) else {
                throw appError("Unresolved recognition must retain unknown intersections")
            }
        } else {
            guard let corners=reply["corners"] as? [[Any]],corners.count==4 else{throw appError("Automatic board corners were not found")}
            for corner in corners {
                guard corner.count==2 else{throw appError("Invalid automatic corners")}
                for (axis,value) in corner.enumerated() {
                    guard let number=value as? NSNumber,CFGetTypeID(number) != CFBooleanGetTypeID(),
                          number.doubleValue.isFinite,number.doubleValue>=0,
                          number.doubleValue<=Double(axis==0 ? original.info.width-1 : original.info.height-1) else {
                        throw appError("Automatic corners lie outside the original image")
                    }
                }
            }
        }
        reply["width"]=original.info.width;reply["height"]=original.info.height
        return reply
    }
    // Start long recognition. Uses localURL, uuid, contains.
    private func startLongRecognition(address:String,token:String,gameID:String,photoID:String,id:String) throws {
        let url=try localURL(address),game=try LongRecordStore.uuid(gameID),photo=try LongRecordStore.uuid(photoID)
        guard !id.isEmpty,id.utf8.count<=128,token.utf8.count<=256,!token.contains("\r"),!token.contains("\n") else {
            throw appError("Invalid recognition request")
        }
        recordStore.perform { [weak self] in
            guard let self else{return}
            do {
                let original=try self.recordStore.readLongJPEG(recordId:game,photoId:photo)
                var request=URLRequest(url:url);request.httpMethod="POST";request.httpBody=original.data
                request.setValue("image/jpeg",forHTTPHeaderField:"Content-Type")
                request.setValue("Bearer "+token,forHTTPHeaderField:"Authorization")
                request.setValue(photo,forHTTPHeaderField:"X-Go-Photo-Id")
                request.setValue(game,forHTTPHeaderField:"X-Go-Game-Id")
                request.setValue(original.sha,forHTTPHeaderField:"X-Go-Photo-SHA256")
                _ = BoundedRequest(request,limit:256*1024,resourceTimeout:30) { [weak self] result in
                    guard let self else{return}
                    do {
                        let (bytes,response)=try result.get()
                        let reply=try self.checkedRecognition(bytes,response:response,game:game,photo:photo,original:original)
                        self.reply(id,ok:true,key:"recognition",value:reply)
                    }catch{self.reply(id,ok:false,key:"error",value:error.localizedDescription)}
                }
            }catch{self.reply(id,ok:false,key:"error",value:error.localizedDescription)}
        }
    }
    // Calls from beginExport: perform, appendingPathComponent, UUID.
    private func beginExport(method:String,recordID:String,id:String) {
        backupExportRequest=id;backupExportKey=method=="exportLongGameJSON" ? "export":"backup"
        recordStore.perform { [weak self] in
            guard let self else{return}
            let folder=FileManager.default.temporaryDirectory.appendingPathComponent("GoRecordExport-"+UUID().uuidString,isDirectory:true)
            do {
                try FileManager.default.createDirectory(at:folder,withIntermediateDirectories:true)
                let suffix=method=="exportLongGameJSON" ? ".json":method=="exportLongGameBackup" ? ".gorecord.tar":".gorecord.zip"
                let file=folder.appendingPathComponent("go-game-"+String(recordID.prefix(8))+suffix)
                let origin="http://127.0.0.1:\(self.port)",info:[String:Any]
                if method=="exportLongGameJSON"{info=try self.recordStore.exportLongGameJSON(recordId:recordID,to:file)}
                else if method=="exportLongGameBackup"{info=try self.recordStore.exportLongGameBackup(recordId:recordID,to:file,origin:origin)}
                else{info=try self.recordStore.exportBackup(recordId:recordID,to:file,origin:origin)}
                DispatchQueue.main.async { [weak self] in
                    guard let self,self.backupExportRequest==id else{try? FileManager.default.removeItem(at:folder);return}
                    self.backupExportInfo=info;self.backupExportTemp=file
                    let picker=UIDocumentPickerViewController(forExporting:[file],asCopy:true);picker.delegate=self
                    self.present(picker,animated:true)
                }
            }catch{
                try? FileManager.default.removeItem(at:folder)
                DispatchQueue.main.async { [weak self] in
                    guard let self else{return};self.backupExportRequest=nil;self.backupExportInfo=nil;self.backupExportTemp=nil
                    self.reply(id,ok:false,key:"error",value:error.localizedDescription)
                }
            }
        }
    }
    // Verify provider export. Uses info, appError, startAccessingSecurityScopedResource.
    private func verifyProviderExport(_ destination:URL,info:[String:Any],key:String)throws {
        let expectedBytes=(info[key=="export" ? "bytes":"archive_bytes"] as? NSNumber)?.int64Value
        let expectedSHA=info[key=="export" ? "sha256":"archive_sha256"] as? String
        guard let expectedBytes,expectedBytes>0,let expectedSHA else{throw appError("Missing native export completion")}
        let access=destination.startAccessingSecurityScopedResource();defer{if access{destination.stopAccessingSecurityScopedResource()}}
        let actual=try LongGameBackup.fileDigest(destination)
        guard actual.bytes==expectedBytes,actual.sha==expectedSHA else{throw appError("Exported file differs from the completed private file")}
    }
    // Failure case in userContentController: Local analysis only
    func userContentController(_ controller:WKUserContentController,didReceive message:WKScriptMessage) {
        guard message.frameInfo.isMainFrame,let source=message.frameInfo.request.url,source.host=="127.0.0.1",source.port==port,let m=message.body as? [String:Any],let method=m["method"] as? String else { return }
        #if GR_LAB
        if method=="extraCheck",ProcessInfo.processInfo.environment["GR_DEEP"] == "1",let line=m["text"] as? String,line.utf8.count<1000 {
            let folder=FileManager.default.temporaryDirectory
            if let file=try? FileHandle(forWritingTo:folder.appendingPathComponent("grDeep.txt")) {
                defer {try? file.close()}
                _ = try? file.seekToEnd()
                try? file.write(contentsOf:Data((line+"\n").utf8))
            }
            if line.hasPrefix("复盘完成") || line=="DONE" {
                let filename=line=="DONE" ? "recordCheck.png":"deskCheck.png"
                web.takeSnapshot(with:nil){ image,_ in
                    try? image?.pngData()?.write(to:folder.appendingPathComponent(filename))
                }
            }
            return
        }
        if ProcessInfo.processInfo.environment["GR_BATCH"] == "1" && source.path == "/assets/desk/index.html" {
            let dir=FileManager.default.temporaryDirectory
            if method=="batchJob", let key=m["key"] as? String, key=="jobs" || (key.count==6 && key.allSatisfy({$0.isHexDigit})) {
                let file=dir.appendingPathComponent("grbatch41").appendingPathComponent(key+".json")
                if let bytes=try? Data(contentsOf:file),bytes.count<40000000,let rows=try? JSONSerialization.jsonObject(with:bytes) as? [Any] {
                    web.callAsyncJavaScript("window.batchReceive(rows)",arguments:["rows":rows],in:nil,in:.page,completionHandler:nil)
                } else {web.evaluateJavaScript("window.batchReceive(null)",completionHandler:nil)}
                return
            }
            if method=="batchRow",let row=m["r"] as? [String:Any],var data=try? JSONSerialization.data(withJSONObject:row),data.count<65536 {
                data.append(10)
                if let file=try? FileHandle(forWritingTo:dir.appendingPathComponent("grresult41.jsonl")){
                    defer {try? file.close()}
                    _ = try? file.seekToEnd()
                    try? file.write(contentsOf:data)
                }
                return
            }
        }
        #endif
        let id=m["id"] as? String ?? ""
        do {
            if method == "analyse" || method == "recognizeLongPhoto" {throw appError("Local analysis only")}
            switch method {
            case "setCameraAwake":
                setCameraAwake(m["active"] as? Bool == true)
            case "setLanguage":
                guard let languageID=m["languageId"] as? String,!languageID.isEmpty,languageID.utf8.count<=200 else{return}
                guard let value=m["language"] as? String,NativeLanguagePreferences.allowed.contains(value) else {
                    languageResult(languageID,value:nil,error:"Language must be ja, zh, en or ko");return
                }
                languageQueue.async { [weak self] in
                    guard let self else{return}
                    do {
                        guard let preferences=self.languagePreferences else{throw self.appError("Native language storage unavailable")}
                        guard try preferences.setLanguage(value) else{throw self.appError("Language was not saved")}
                        self.languageResult(languageID,value:value)
                    } catch {self.languageResult(languageID,value:nil,error:error.localizedDescription)}
                }
            case "longRecordStore":
                guard let text=m["commandJson"] as? String,
                      text.lengthOfBytes(using:.utf8)<=12*1024*1024,
                      let data=text.data(using:.utf8) else { throw appError("Invalid incremental storage command or size above 12 MiB") }
                recordStore.perform { [weak self] in
                    guard let self=self else { return }
                    do {
                        self.reply(id,ok:true,key:"storageResult",value:try self.recordStore.processLong(data))
                    } catch { self.reply(id,ok:false,key:"error",value:error.localizedDescription) }
                }
            case "recordStore":
                guard let text=m["commandJson"] as? String, let data=text.data(using:.utf8),
                      let command=try JSONSerialization.jsonObject(with:data) as? [String:Any] else { throw appError("Invalid record storage request") }
                recordStore.perform { [weak self] in
                    do {
                        guard let self=self else { return }
                        let (key,value)=try self.recordStore.process(command)
                        self.reply(id,ok:true,key:key,value:value)
                    } catch { self?.reply(id,ok:false,key:"error",value:error.localizedDescription) }
                }
            case "longGameStorageInfo":
                let game=m["gameId"] as? String ?? ""
                recordStore.perform { [weak self] in
                    guard let self else{return}
                    do {self.reply(id,ok:true,key:"storage",value:try self.recordStore.longGameStorageInfo(game))}
                    catch {self.reply(id,ok:false,key:"error",value:error.localizedDescription)}
                }
            case "captureSaved","captureLongSaved":
                let long=method=="captureLongSaved"
                let url=try localURL(m["url"] as? String ?? ""),sessionId=m[long ? "gameId":"sessionId"] as? String ?? ""
                guard UUID(uuidString:sessionId) != nil else{throw appError("Invalid game id")}
                _ = BoundedRequest(URLRequest(url:url),limit:8*1024*1024,resourceTimeout:4) { [weak self] result in
                    do {
                        let (bytes,response)=try result.get()
                        guard response.statusCode==200 else { self?.reply(id,ok:false,key:"error",value:"camera/http/\(response.statusCode)"); return }
                        guard let self=self else { return }
                        self.recordStore.perform { [weak self] in
                            do {
                                let origin="http://127.0.0.1:\(self?.port ?? 17887)"
                                guard let self else{return}
                                let photo=try long ? self.recordStore.saveLongPhoto(bytes,recordId:sessionId,origin:origin):self.recordStore.savePhoto(bytes,sessionId:sessionId,origin:origin)
                                self.reply(id,ok:true,key:"photo",value:photo)
                            } catch { self?.reply(id,ok:false,key:"error",value:error.localizedDescription) }
                        }
                    } catch { self?.cameraFailure(id,error) }
                }
            case "recognizeLongPhoto":
                try startLongRecognition(address:m["url"] as? String ?? "",token:m["token"] as? String ?? "",
                                         gameID:m["gameId"] as? String ?? "",photoID:m["photoId"] as? String ?? "",id:id)
            case "archivePhoto","archiveLongPhoto":
                let long=method=="archiveLongPhoto"
                guard let dataUrl=m["dataUrl"] as? String,dataUrl.utf8.count<=((8*1024*1024+2)/3)*4+64 else { throw appError("Invalid imported image data") }
                let sessionId=m[long ? "gameId":"sessionId"] as? String ?? ""
                recordStore.perform { [weak self] in
                    do {
                        guard let self=self else { return }
                        let origin="http://127.0.0.1:\(self.port)"
                        let photo=try long ? self.recordStore.archiveLongPhoto(dataUrl,recordId:sessionId,origin:origin):self.recordStore.archivePhoto(dataUrl,sessionId:sessionId,origin:origin)
                        self.reply(id,ok:true,key:"photo",value:photo)
                    } catch { self?.reply(id,ok:false,key:"error",value:error.localizedDescription) }
                }
            case "exportGameBackup","exportLongGameBackup","exportLongGameJSON":
                guard !pickerBusy else{throw appError("Finish the current file operation first")}
                guard let recordID=m["recordId"] as? String,UUID(uuidString:recordID) != nil else{throw appError("Invalid record id")}
                beginExport(method:method,recordID:recordID,id:id)
            case "importGameBackup","importLongGameBackup":
                guard !pickerBusy else{throw appError("Finish the current file operation first")}
                let policy=m["conflictPolicy"] as? String ?? ""
                guard policy=="reject" || policy=="copy" else{throw appError("Backup conflict policy must be reject or copy")}
                backupImportRequest=id;backupImportPolicy=policy;backupImportLong=method=="importLongGameBackup"
                let types:[UTType]=backupImportLong ? [.data,.zip]:[.zip]
                let picker=UIDocumentPickerViewController(forOpeningContentTypes:types,asCopy:true);picker.delegate=self
                present(picker,animated:true)
            case "capture":
                let url=try localURL(m["url"] as? String ?? "")
                _ = BoundedRequest(URLRequest(url:url),limit:8*1024*1024,resourceTimeout:4) { [weak self] result in
                    do {
                        let (bytes,response)=try result.get()
                        guard response.statusCode==200 else { self?.reply(id,ok:false,key:"error",value:"camera/http/\(response.statusCode)"); return }
                        guard bytes.count>3,bytes[0]==255,bytes[1]==216 else { throw self?.appError("Use a JPEG snapshot address, not the video stream") ?? URLError(.cannotDecodeContentData) }
                        self?.reply(id,ok:true,key:"dataUrl",value:"data:image/jpeg;base64,"+bytes.base64EncodedString())
                    } catch { self?.cameraFailure(id,error) }
                }
            case "analyseLocal":
                guard let query = m["body"] as? String else { throw appError("Missing KataGo request") }
                kataGoQueue.async { [weak self] in
                    guard let self = self else { return }
                    do {
                        guard try JSONSerialization.jsonObject(with: Data(query.utf8)) is [String:Any] else {
                            throw self.appError("Invalid KataGo request")
                        }
                        let folder = "assets/engine"
                        guard let model = Bundle.main.path(forResource: "model.bin.gz", ofType: nil, inDirectory: folder),
                              let config = Bundle.main.path(forResource: "analysis.cfg", ofType: nil, inDirectory: folder) else {
                            throw self.appError("Missing KataGo model or configuration in assets/engine")
                        }
                        // Copy the engine-owned result before another request can reuse its buffer.
                        let result = model.withCString { modelPath in
                            config.withCString { configPath in
                                query.withCString { String(validatingUTF8: gr_analyze(modelPath, configPath, $0)) }
                            }
                        }
                        guard let json = result,
                              let body = try JSONSerialization.jsonObject(with: Data(json.utf8)) as? [String:Any] else {
                            throw self.appError("Invalid KataGo response")
                        }
                        self.reply(id,ok:true,key:"body",value:body)
                    } catch {
                        self.reply(id,ok:false,key:"error",value:error.localizedDescription)
                    }
                }
            case "analyse":
                let url=try localURL(m["url"] as? String ?? "")
                let token=m["token"] as? String ?? "",body=m["body"] as? String ?? ""
                guard body.utf8.count<=512*1024,token.count<=256,!token.contains("\r"),!token.contains("\n"),let data=body.data(using:.utf8),(try JSONSerialization.jsonObject(with:data)) is [String:Any] else { throw appError("Invalid analysis request") }
                var req=URLRequest(url:url);req.httpMethod="POST";req.httpBody=data
                req.setValue("application/json",forHTTPHeaderField:"Content-Type");req.setValue("Bearer "+token,forHTTPHeaderField:"Authorization")
                _ = BoundedRequest(req,limit:4*1024*1024,resourceTimeout:100) { [weak self] result in
                    do {
                        let (bytes,response)=try result.get()
                        guard let body=try JSONSerialization.jsonObject(with:bytes) as? [String:Any] else { throw URLError(.cannotParseResponse) }
                        guard (200...299).contains(response.statusCode) else { throw self?.appError(body["error"] as? String ?? "Analysis HTTP \(response.statusCode)") ?? URLError(.badServerResponse) }
                        self?.reply(id,ok:true,key:"body",value:body)
                    } catch { self?.reply(id,ok:false,key:"error",value:error.localizedDescription) }
                }
            case "chooseImage":
                guard !pickerBusy else { throw appError("Finish the current file operation first") }
                imageRequest=id
                let picker=UIDocumentPickerViewController(forOpeningContentTypes:[.image],asCopy:true);picker.delegate=self
                present(picker,animated:true)
            case "exportFile":
                guard !pickerBusy else{throw appError("Finish the current file operation first")}
                let text=m["text"] as? String ?? ""
                guard text.utf8.count<=16*1024*1024 else { throw appError("File is too large") }
                let name=(m["filename"] as? String ?? "position.json").filter { $0.isASCII && ($0.isLetter || $0.isNumber || "._-".contains($0)) }
                let folder=FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
                try FileManager.default.createDirectory(at:folder,withIntermediateDirectories:true)
                let file=folder.appendingPathComponent(name.isEmpty ? "position.json" : name)
                try Data(text.utf8).write(to:file)
                genericExportTemp=file
                let picker=UIDocumentPickerViewController(forExporting:[file],asCopy:true);picker.delegate=self
                present(picker,animated:true)
            default:break
            }
        } catch { reply(id,ok:false,key:"error",value:error.localizedDescription) }
    }
    // Calls from documentPickerWasCancelled: reply, deletingLastPathComponent, async.
    func documentPickerWasCancelled(_ controller:UIDocumentPickerViewController) {
        if let id=imageRequest {imageRequest=nil;reply(id,ok:false,key:"error",value:"Image selection cancelled");return}
        if let id=backupExportRequest {
            let file=backupExportTemp;backupExportRequest=nil;backupExportInfo=nil;backupExportTemp=nil
            if let folder=file?.deletingLastPathComponent(){fileIO.async{try? FileManager.default.removeItem(at:folder)}}
            reply(id,ok:false,key:"error",value:"Game export cancelled");return
        }
        if let id=backupImportRequest {
            backupImportRequest=nil;backupImportPolicy=nil;backupImportLong=false
            reply(id,ok:false,key:"error",value:"Game backup import cancelled");return
        }
        if let file=genericExportTemp {genericExportTemp=nil;fileIO.async{try? FileManager.default.removeItem(at:file.deletingLastPathComponent())}}
    }
    // Import finished. Uses async, reply.
    private func importFinished(_ id:String,result:[String:Any]?,error:Error?) {
        DispatchQueue.main.async { [weak self] in
            guard let self else{return}
            if self.backupImportRequest==id {self.backupImportRequest=nil;self.backupImportPolicy=nil;self.backupImportLong=false}
            if let result{self.reply(id,ok:true,key:"backup",value:result)}
            else{self.reply(id,ok:false,key:"error",value:error?.localizedDescription ?? "Backup import failed")}
        }
    }
    // Calls from documentPicker: async, defer, deletingLastPathComponent.
    func documentPicker(_ controller:UIDocumentPickerViewController,didPickDocumentsAt urls:[URL]) {
        if let id=backupExportRequest {
            let info=backupExportInfo,file=backupExportTemp,key=backupExportKey
            backupExportRequest=nil;backupExportInfo=nil;backupExportTemp=nil
            fileIO.async { [weak self] in
                defer{if let folder=file?.deletingLastPathComponent(){try? FileManager.default.removeItem(at:folder)}}
                guard let self else{return}
                do {
                    guard let destination=urls.first,let info else{throw self.appError("Game export failed")}
                    // Provider I/O and any provider network activity stay outside recordStore.perform.
                    try self.verifyProviderExport(destination,info:info,key:key)
                    self.reply(id,ok:true,key:key,value:info)
                }catch{self.reply(id,ok:false,key:"error",value:error.localizedDescription)}
            }
            return
        }
        if let id=backupImportRequest {
            let policy=backupImportPolicy ?? "",long=backupImportLong
            guard let source=urls.first else{importFinished(id,result:nil,error:appError("No game backup selected"));return}
            fileIO.async { [weak self] in
                guard let self else{return}
                let access=source.startAccessingSecurityScopedResource()
                defer{if access{source.stopAccessingSecurityScopedResource()}}
                do {
                    // Finish the system-provider copy first. The serialized record queue reads only a private local file.
                    let local=try self.recordStore.stageIncomingBackup(from:source,long:long)
                    self.recordStore.perform { [weak self] in
                        guard let self else{return}
                        defer{self.fileIO.async{try? FileManager.default.removeItem(at:local.deletingLastPathComponent())}}
                        do {
                            let origin="http://127.0.0.1:\(self.port)",result:[String:Any]
                            if long{result=try self.recordStore.importLongGameBackup(from:local,conflictPolicy:policy,origin:origin)}
                            else{result=try self.recordStore.importBackup(from:local,conflictPolicy:policy,origin:origin)}
                            self.importFinished(id,result:result,error:nil)
                        }catch{self.importFinished(id,result:nil,error:error)}
                    }
                }catch{self.importFinished(id,result:nil,error:error)}
            }
            return
        }
        if let file=genericExportTemp {
            genericExportTemp=nil;fileIO.async{try? FileManager.default.removeItem(at:file.deletingLastPathComponent())};return
        }
        guard let id=imageRequest else{return};imageRequest=nil
        guard let url=urls.first else{reply(id,ok:false,key:"error",value:"No image selected");return}
        fileIO.async { [weak self] in
            let access=url.startAccessingSecurityScopedResource();defer{if access{url.stopAccessingSecurityScopedResource()}}
            do {
                let values=try url.resourceValues(forKeys:[.fileSizeKey,.contentTypeKey])
                guard (values.fileSize ?? Int.max)<=8*1024*1024,values.contentType?.conforms(to:.image)==true else{throw URLError(.dataLengthExceedsMaximum)}
                let bytes=try Data(contentsOf:url);let mime=values.contentType?.preferredMIMEType ?? "image/jpeg"
                self?.reply(id,ok:true,key:"dataUrl",value:"data:\(mime);base64,"+bytes.base64EncodedString())
            }catch{self?.reply(id,ok:false,key:"error",value:error.localizedDescription)}
        }
    }
    // Calls from systemWord: hasPrefix.
    private func systemWord(_ en:String,_ ja:String,_ zh:String)->String {
        let language=nativeLanguage.isEmpty ? (Bundle.main.preferredLocalizations.first ?? "en") : nativeLanguage
        if language.hasPrefix("ko") { return en == "Cancel" ? "취소" : "확인" }
        return language.hasPrefix("ja") ? ja:language.hasPrefix("zh") ? zh:en
    }
    // Calls from webView: UIAlertController, addAction, UIAlertAction.
    func webView(_ webView:WKWebView,runJavaScriptConfirmPanelWithMessage message:String,initiatedByFrame frame:WKFrameInfo,completionHandler:@escaping(Bool)->Void) {
        let alert=UIAlertController(title:nil,message:message,preferredStyle:.alert)
        alert.addAction(UIAlertAction(title:systemWord("Cancel","キャンセル","取消"),style:.cancel){_ in completionHandler(false)})
        alert.addAction(UIAlertAction(title:systemWord("OK","OK","确定"),style:.default){_ in completionHandler(true)})
        present(alert,animated:true)
    }
    // Calls from webView: UIAlertController, addAction, UIAlertAction.
    func webView(_ webView:WKWebView,runJavaScriptAlertPanelWithMessage message:String,initiatedByFrame frame:WKFrameInfo,completionHandler:@escaping()->Void) {
        let alert=UIAlertController(title:nil,message:message,preferredStyle:.alert)
        alert.addAction(UIAlertAction(title:systemWord("OK","OK","确定"),style:.default){_ in completionHandler()})
        present(alert,animated:true)
    }
}

/// WKUserContentController retains handlers; keep its reference to the controller weak
/// so controller disposal can restore the system idle timer.
// Group the state and operations of WeakNativeMessageHandler.
private final class WeakNativeMessageHandler:NSObject,WKScriptMessageHandler {
    weak var owner:GoViewController?
    init(_ owner:GoViewController){self.owner=owner;super.init()}
    // Handle user content controller in GoViewController.
    func userContentController(_ userContentController:WKUserContentController,didReceive message:WKScriptMessage) {
        owner?.userContentController(userContentController,didReceive:message)
    }
}
