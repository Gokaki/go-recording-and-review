# Project decisions and contributions

[English](#english) | [日本語](#japanese) | [中文](#chinese)

<a id="english"></a>

I planned the path from successive board photographs to saved moves and per-position analysis so that players could return to a physical game afterwards. I chose what the first screen should let a player do, compared recording products and camera procurement routes, and reviewed the running app with teammates. AI helps me write and check code, run checks and prepare documentation.

## From player requests to a prototype

A teammate relayed Go-club requests to save physical-game records, correct them and return to particular moves for later study. I organised comparisons of phone recorders, dedicated cameras and electronic boards, then discussed the idea with people with startup experience. Their questions led us to look more closely at players' current methods, when an extra camera would help and what equipment or fees they would accept.

The app reproduces and refines familiar recording and review functions. The proposed portable camera is a way to investigate carrying, setup and phone use during play. Our [six questionnaire responses](project-background.md) contain requests for sharing and review, but no respondent selected the external-camera concept as their preferred method under the shown conditions. The next conversations will ask why some respondents rated it highly and still chose another method.

When questionnaire collection was slow, I proposed building one prototype for the team's own use while continuing the investigation. This gave us a concrete workflow to discuss and a reason to compare components, shipping and assembly requirements.

## Reducing work during recording

The early workflow required the user to identify board corners and confirm recognition results. I asked for automatic board detection and narrowed the first app to Start/End, automatic move recording, previous/next review and feedback for each position. The initial connection dialog stores the camera and computer addresses for later use.

The implementation compares successive recognised positions with the legal game history. Hands and capture cleanup can temporarily make the picture unclear, so it waits for stable observations or pauses when it cannot follow the game. The [recording example](../examples/recording-logic/README.md) lets a reader run those cases with constructed inputs. A real camera trial still needs to establish how often players must intervene.

## Making analysis easier to read

A player reported that the colours were faint, candidate labels were small and the suggested continuation was difficult to follow. I requested larger A/B/C markers and numbered continuation moves. I later asked for selectable colour schemes and a win-rate graph that emphasised individual points with a lighter connecting line.

| Interaction | Implemented response | Where to inspect it |
| --- | --- | --- |
| Choose a suggested move | A candidate opens its numbered continuation on the board. Back to game restores the recorded position. | [Variation generation and checks](../tests/analysis_insights.test.mjs), [screen rendering](../app/src/main/assets/ui/minimal-app.mjs) |
| Compare positions | The screen shows the selected position's score and win rate, alongside the change from the preceding analysed position. | [Position insights](../app/src/main/assets/ui/analysis-insights.mjs), [analysis tests](../tests/analysis_insights.test.mjs) |
| Read the win-rate history | Completed results have visible points; the selected move has a ring and exact value. Missing results remain gaps, and long graphs scroll within the chart. | [Theme and chart geometry](../app/src/main/assets/ui/themes.mjs), [theme tests](../tests/themes.test.mjs) |
| Choose a comfortable appearance | Wood, blue, plum and ivory themes change the board, page, candidate and chart colours together. Letters, move numbers and selection outlines accompany colour. | [Styles](../app/src/main/assets/ui/minimal.css), [theme persistence tests](../tests/themes.test.mjs) |

<img src="assets/saved-game.png" width="280" alt="Saved four-move game with larger A/B/C labels and individual win-rate points"> <img src="assets/app-preview.png" width="280" alt="The same saved game showing a numbered candidate variation">

The screens are retained emulator captures from the demonstrated app. They show the implemented recording and variation views. The original app supports Chinese, Japanese and English; this repository supplies the English source edition. These presentation changes still need feedback from people using the camera and phone through an actual game.

## Checking the connected workflow

I requested a demonstration of at least four played moves, with each move receiving actual KataGo feedback through the app. I reviewed the displayed results and requested further changes to the presentation. AI assistants helped write and run the checks, retaining requests, replies, original-image identities and saved-game comparisons.

The [validation record](validation.md) distinguishes the earlier emulator workflow from source compilation, constructed-state tests and retained engine replies. The public [reply-validation check](../tests/history_response.mjs) exercises accepted and altered replies without loading a model. The software keeps the selected review position when a new move arrives and associates analysis with its game and move history.

## Coordinating the camera trial

I compared procurement routes with attention to components, quantities and shipping, and proposed making the first unit for the team's own use while research continued. A teammate supplied the current camera electronics and firmware plan. The [hardware notes](hardware.md) identify the planned parts; the [camera interface](camera-interface.md) records what must be confirmed before connection.

The existing app requires foreground recording and uses a computer for recognition and KataGo. Testing how the camera changes carrying, preparation and phone use is part of the physical trial. Camera assembly, a full game on the target phone and the agreed distribution terms remain pending.

## Responsibilities

| Contributor | Role |
| --- | --- |
| Me, the student project lead | Needs discovery, engineering workflow, interaction design, technical decisions, product and market comparisons, questionnaires, scope and priorities, procurement comparisons, coordination, checking results and directing improvements. |
| Camera hardware teammate | Current electronics and firmware proposal; physical assembly and interface confirmation are the next stage. |
| Other teammates | Go-playing knowledge, player feedback, customer research and project discussions. |
| AI assistants | Help with writing and checking application, adapter, storage and test code, earlier CAD modelling and documentation, working to my engineering decisions and review. |
| Upstream authors | KataGo, Moku/Kaya, OpenCV Zoo and runtime libraries, with their original authorship and [component terms](../THIRD_PARTY.md). |

<a id="japanese"></a>

## 日本語

実物の対局を後から見返せるように、連続する碁盤写真から着手の保存、局面ごとの解析までをどうつなぐか考えました。初版の画面でできる操作を選び、記録製品とカメラの調達方法を比較し、仲間と動作中のアプリを確認しました。AIはコードの作成・確認、チェックの実行、資料作成を助けています。

### 囲碁仲間の要望から試作へ

仲間が囲碁サークルで聞いた、実物の対局の棋譜を保存・修正し、後から特定の一手に戻って研究したいという要望を伝えました。私はスマートフォンの記録アプリ、専用カメラ、電子碁盤の比較を整理し、起業経験のある人とも相談しました。その際の質問から、囲碁仲間が今使う方法、追加のカメラが役立つ場面、受け入れられる機材や料金を、さらに詳しく調べるようになりました。

アプリは既存の記録・検討機能を再現して改良しています。携帯型カメラ案では、持ち運び、設置、対局中のスマートフォン使用を調べます。[六件のアンケート](project-background.md#japanese)には共有や検討の改善要望がありましたが、示した条件で外付けカメラを第一希望に選んだ回答はありませんでした。次は、高く評価しても別の方法を選んだ理由を聞き取ります。

回答収集が進まなかったとき、調査を続けながらチームで使う一台を作ることを提案しました。具体的な操作の流れを示して話し合え、部品、送料、組立条件を比較するきっかけにもなりました。

### 記録中の操作を減らす

初期の操作では、ユーザーが碁盤の隅を指定し、認識結果を確認する必要がありました。私は碁盤の自動検出を求め、初版を開始・終了、自動記録、前後の手の閲覧、局面ごとの評価に絞りました。初回の接続画面は、次回使うためにカメラとパソコンのアドレスを保存します。

実装は、連続する認識局面を合法な対局履歴と比べます。手や提子後の石の除去で写真が一時的に不明瞭になるため、観測が安定するまで待ち、対局を追えないときは一時停止します。[記録の例](../examples/recording-logic/README.md#japanese)で、作成した入力を使ってこれらを試せます。実際に何度ユーザーの操作が必要になるかは、実物カメラの試験で調べます。

### 解析を読みやすくする

囲碁仲間から、色が薄い、候補の文字が小さい、提案された続きを追いにくいという意見がありました。私はA/B/Cの目印を大きくし、続きの手順を番号で示すよう求めました。その後、配色の選択と、各点を強調し、つなぐ線を薄くした勝率グラフも求めました。

| 操作 | 実装済みの動作 | 確認する場所 |
| --- | --- | --- |
| 候補手を選ぶ | 候補を選ぶと碁盤上に番号付きの続きを表示します。Back to gameで記録した局面へ戻ります。 | [変化図の生成とチェック](../tests/analysis_insights.test.mjs)、[画面描画](../app/src/main/assets/ui/minimal-app.mjs) |
| 局面を比較する | 選んだ局面の目数と勝率を、直前の解析済み局面からの変化とともに表示します。 | [局面の評価表示](../app/src/main/assets/ui/analysis-insights.mjs)、[解析テスト](../tests/analysis_insights.test.mjs) |
| 勝率の推移を読む | 完了した結果に見える点を付け、選択中の手を輪で囲んで正確な値を示します。未取得の結果は空白となり、長いグラフは領域内でスクロールします。 | [テーマとグラフの配置](../app/src/main/assets/ui/themes.mjs)、[テーマのテスト](../tests/themes.test.mjs) |
| 見やすい外観を選ぶ | 木目、青、梅色、アイボリーで、碁盤、ページ、候補、グラフの色をまとめて変更します。色に加え、文字、手番号、選択の輪郭も使います。 | [スタイル](../app/src/main/assets/ui/minimal.css)、[テーマ保存のテスト](../tests/themes.test.mjs) |

<img src="assets/saved-game.png" width="280" alt="大きなA/B/C表示と各手の勝率点がある四手の保存対局"> <img src="assets/app-preview.png" width="280" alt="同じ保存対局で候補手の番号付き変化図を表示">

デモアプリのエミュレーター画面を保存したもので、記録と変化図の実装を示しています。元のアプリは中国語、日本語、英語に対応し、このリポジトリは英語ソース版です。カメラとスマートフォンを実際の一局で使う人から、表示変更への意見を受ける必要があります。

### つながった処理を確認する

少なくとも四手を実際に打ち、各手でアプリを通して実際のKataGoの応答を受けるデモを求めました。表示結果を確認し、さらに表示変更を求めました。AIはチェックの作成・実行を助け、要求、応答、元画像の識別情報、保存棋譜の比較を残しました。

[検証記録](validation.md#japanese)では、以前のエミュレーターでの一連の処理と、ソースのコンパイル、作成した盤面によるテスト、保存済みのエンジン応答を分けて記しています。公開している[応答検証](../tests/history_response.mjs)は、モデルを読み込まずに、受け入れる応答と改変した応答を試します。新しい着手を受信しても、選んでいる検討局面は保ち、解析を対局と手順履歴に結び付けます。

### カメラ試験の準備を調整する

部品、数量、送料を考えて調達方法を比較し、調査を続けながらチームで使う初号機を作る案を出しました。仲間が現在のカメラの電子回路・ファームウェア案を提供しました。[ハードウェア](hardware.md#japanese)は予定部品、[カメラ接続](camera-interface.md#japanese)は接続前の確認事項を示します。

現在のアプリは前面で記録し、認識とKataGoにパソコンを使います。カメラが持ち運び、準備、スマートフォン使用をどう変えるかも実物試験の対象です。カメラの組立、対象スマートフォンでの一局を通した試験、配布条件の合意はこれからです。

### 分担

| 担当 | 役割 |
| --- | --- |
| 私（学生のプロジェクト担当者） | ニーズ把握、処理のつなぎ方、操作設計、技術判断、製品・市場比較、アンケート、範囲と優先順位、調達比較、調整、結果確認と改善の指示。 |
| カメラ担当の仲間 | 現在の電子回路とファームウェアの提案。次は実物の組立とインターフェース確認。 |
| ほかのメンバー | 囲碁の知識、囲碁仲間の意見、顧客調査、プロジェクトでの話し合い。 |
| AI | 私の技術判断と確認に沿い、アプリ、アダプター、保存処理、テストのコード作成・確認、以前のCADモデリング、資料作成を補助。 |
| 上流の開発者 | KataGo、Moku/Kaya、OpenCV Zoo、実行時ライブラリ。元の作者と[部品ごとの条件](../THIRD_PARTY.md#japanese)を保つ。 |

<a id="chinese"></a>

## 中文

我考虑从连续棋盘照片到保存落子、逐局面分析的衔接，让棋友之后能回看实体对局。我选择初版画面应提供的操作，比较记谱产品与相机采购渠道，并与队友审看运行中的App。AI协助编写、检查代码，运行检查和整理文档。

### 从棋友需求到原型

队友转达围棋社希望保存实体对局棋谱、修正记录、之后回到某一手研究的需求。我组织比较手机记谱、专用相机和电子棋盘，并与有创业经验的人交流。他们提出的问题促使我们进一步了解：棋友当前怎么做、额外相机何时有用，以及能接受什么设备和费用。

App再现并改进熟悉的记谱与复盘功能，便携相机方案用于调查携带、设置和对局中的手机使用。[六份问卷](project-background.md#chinese)包含分享和复盘需求，但在展示的条件下，无人将外置相机构想选为首选。下一次交流会问清为何有些回答给高分却选其他方法。

问卷收集较慢时，我提议一边继续调查，一边先做一套团队自用原型。这让讨论有了具体流程，也促使我们比较组件、运费与组装条件。

### 减少记谱时的操作

早期流程要求用户指定棋盘角点、确认识别结果。我提出自动检测棋盘，将首版缩小为开始、结束、自动记录、前后手回看和逐局面反馈。初始连接框保存相机与电脑地址，供下次使用。

实现会将连续识别局面与合法对局历史比较。手部和提子后清理会暂时使照片不明确，因此先等待稳定观测，无法跟随对局时暂停。[记谱示例](../examples/recording-logic/README.md#chinese)可用构造输入运行这些情况。真实相机试验还要查明棋友需要介入的频率。

### 让分析更易读

一位棋友反馈颜色浅、候选字母小、建议的后续难以看懂。我要求放大A/B/C标记、显示编号后续，之后加入可选配色，以及突出逐手点、淡化连接线的胜率图。

| 操作 | 已实现的响应 | 查看位置 |
| --- | --- | --- |
| 选择建议落子 | 候选手打开棋盘上的编号后续，Back to game恢复实战局面。 | [变化图生成与检查](../tests/analysis_insights.test.mjs)、[画面渲染](../app/src/main/assets/ui/minimal-app.mjs) |
| 比较局面 | 显示所选局面的目数、胜率，以及相较前一个已分析局面的变化。 | [局面信息](../app/src/main/assets/ui/analysis-insights.mjs)、[分析测试](../tests/analysis_insights.test.mjs) |
| 阅读胜率历史 | 已完成结果显示点；所选一手有圆环与精确数值。缺少结果处留空，长图在图内滚动。 | [主题与图表几何](../app/src/main/assets/ui/themes.mjs)、[主题测试](../tests/themes.test.mjs) |
| 选择舒适外观 | 木色、蓝色、梅色、象牙色同时改变棋盘、页面、候选和图表颜色；颜色之外也用字母、手数和选择轮廓。 | [样式](../app/src/main/assets/ui/minimal.css)、[主题持久化测试](../tests/themes.test.mjs) |

<img src="assets/saved-game.png" width="280" alt="四手保存棋谱，放大的A/B/C标记与逐手胜率点"> <img src="assets/app-preview.png" width="280" alt="同一棋谱显示候选手的编号变化图">

画面来自演示App保留的模拟器截图，展示已实现的记谱和变化图。原App支持中文、日文与英文，本仓库提供英文源码版。这些显示改动仍需实际使用相机、手机完成对局的人反馈。

### 检查连通的流程

我要求至少四手实战落子、每手通过App获得真实KataGo反馈的演示，审看结果后继续要求修改显示。AI协助编写和运行检查，保留请求、回复、原图身份以及保存棋谱的比较。

[验证记录](validation.md#chinese)分别记录此前的模拟器流程、源码编译、构造盘面测试与保留引擎回复。[公开回复检查](../tests/history_response.mjs)不加载模型，测试可接受与被改动的回复。新落子到来时软件保留所选复盘局面，分析结果关联对局与手顺历史。

### 协调相机试用

我按组件、数量和运费比较采购渠道，提出一边继续调查、一边先做团队自用首台。队友提供现行相机电子电路和固件方案。[硬件说明](hardware.md#chinese)列出计划部件，[相机接口](camera-interface.md#chinese)记录连接前需核对的内容。

现有App需前台记录，识别和KataGo使用电脑。相机怎样改变携带、准备和手机使用，也是实物试验要了解的问题。相机装配、目标手机整盘试用及分发条款的协商仍待完成。

### 职责

| 贡献者 | 工作 |
| --- | --- |
| 我，学生项目负责人 | 需求发现、处理流程、交互设计、技术判断、产品和市场比较、问卷、范围和优先级、采购比较、协调、检查结果并提出改进。 |
| 相机硬件队友 | 当前电路和固件提案；实物装配和接口确认是下一步。 |
| 其他队友 | 围棋知识、棋友反馈、客户调查与项目讨论。 |
| AI | 按我的工程判断与检查，协助编写和检查App、适配器、保存与测试代码，以及此前的CAD建模和文档。 |
| 上游作者 | KataGo、Moku/Kaya、OpenCV Zoo与运行库；保留原作者贡献和[组件条款](../THIRD_PARTY.md#chinese)。 |
