# Go recording and review

**Build 116** · [Download ZIP / 一括ダウンロード / 下载源码](GoRecord-116-EN-JA.zip?raw=true) · [Recognition code / 盤面認識 / 识别源码](review116/) · [Recognition and replay](review116/REVIEW.md) · [盤面認識と手順の復元](review116/REVIEW.ja.md) · [Field notes / 実戦記録 / 实拍记录](review116/CURRENT_CHALLENGES.md)

[English](#english) | [日本語](#japanese) | [中文](#chinese)

<a id="english"></a>

Go Record turns a game on a physical Go board into a record you can replay on your phone. Open a move after the game to see how the position changed and explore another line with KataGo.

We started in October 2026 with an Android demo that relied on a computer. By December we were testing a portable camera with a Huawei phone and an iPhone. Players can choose analysis during play or after saving the game.

A teammate relayed Go-club requests that guided the first version: save records of games played on physical boards, correct those records and return to particular moves afterwards.

## My role

I compared recording apps and camera options, organised a questionnaire and kept the first version focused on starting, stopping and replaying a game. Automatic corner detection saves players from marking the board by hand.

I asked for a demonstration in which each of four played moves received real KataGo feedback through the app. I checked the size of candidate markers and whether numbered continuations could be followed, then directed display changes. AI helps me write and check code and run checks. Teammates contribute Go-playing experience and the camera electronics plan.

The [project decisions and contributions](docs/contributions.md) explain how I approached setup effort, readable analysis, supplier choices and testing. The [questionnaire findings](docs/project-background.md) guide the next interviews and hardware trial.

<p><img src="docs/assets/saved-game.png" width="300" alt="Played position"> <img src="docs/assets/app-preview.png" width="300" alt="Suggested line"></p>

Android emulator, build 40. The left screen shows the game after move 14. Selecting Q3 reveals the numbered continuation on the right.

### How I test changes

When I played quickly, one phone missed a capture that the other recorded. I asked for photos to be saved with timestamps so the app could revisit them when play slowed. I designed a pair of local tools to capture a game once and replay it on both phones. That lets us change the recognition code and check the same moves again without setting up the board each time.

[Mobile source](GoRecord-mobile-source.zip) · [Phone trials](docs/mobile-trials.md#english)

## Interaction choices

| Player task or feedback | Choice in the prototype |
| --- | --- |
| Record a physical game with few interruptions | Start/End controls, automatic board-corner detection and stable-move recording after the initial device connection. |
| Explore another move | Select a suggestion to show the numbered line. Return to the game to hide it. |
| See how the evaluation changes | A point for each completed analysis, a ring on the selected move and a lighter connecting line; missing results leave gaps. |
| Review an earlier position while recording continues | Incoming moves preserve the selected review position. |

These choices are implemented; ease of use through a complete physical game still needs a target-phone trial. The [design discussion](docs/contributions.md#making-analysis-easier-to-read) links the visible controls to their source and checks.

## Try the recording logic

With Node.js installed, run from the repository root:

```sh
node tools/run_js_tests.mjs
```

The checks cover legal moves, capture cleanup, unclear observations, interrupted recording, analysis replies, themes and variations. They use constructed board states and retained engine replies. For a smaller starting point, run the [recording example](examples/recording-logic/README.md), which needs Node.js and the included files.

## Run the earlier desktop-assisted demo

Follow [desktop setup](docs/backend-setup.md) to install the Python dependencies and supply the recorded model files and a compatible KataGo executable. Run `tools/check_setup.py` in that environment to inspect the prerequisites before starting the services.

Build a test app with the [Android instructions](docs/build-android.md). In its connection settings, enter the complete-JPEG camera address, computer gateway address and connection token. Use [camera integration](docs/camera-interface.md) to check the actual firmware, framing and frame timing. The [photo checker](docs/input-checks.md) inspects a saved JPEG; [troubleshooting](docs/troubleshooting.md) covers startup failures and paused recordings.

## Review a saved game

End a game to keep its history and analysis for replay. Reopening an interrupted recording preserves the game in a paused state.

The screen displays score lead, Black's win-rate history, candidate moves and changes from the preceding position. It supports wood, blue, plum and ivory themes. Application text in this source edition is English; the demonstrated app also supports Chinese and Japanese.

## How a photograph becomes a move

Each recognition reply identifies its original image and game. Uncertain intersections remain unknown. The recorder waits for stable legal positions, including the removal of captured stones. Analysis results are associated with the relevant game history, so a late reply cannot replace another position's feedback. See [architecture](docs/architecture.md) for source entry points and storage details.

## Development and next trials

The project is investigating who would benefit from carrying a separate camera and using their phone for other tasks during play. The current prototype uses the phone's foreground app for capture and recording; phone use during a real game is part of the next trial.

By 9 December 2026, we had reviewed six questionnaire responses. Respondents requested easier sharing and review, and some gave the external-camera concept higher suitability ratings than a phone camera. None chose it as their preferred method under the displayed equipment and fee conditions. [Project background](docs/project-background.md) describes the findings, existing alternatives and follow-up questions.

The English source edition compiled and passed the selected [checks](docs/validation.md). A photograph of an unchanged board cannot distinguish a pass from a pause.

Model weights are supplied separately. See [third-party terms](THIRD_PARTY.md) for component notices and distribution questions. [Source edition](docs/source-edition.md) records the packaging changes and demonstrated APK identity.

<a id="japanese"></a>

## 日本語

Go Recordは、実際の碁盤で打った対局をスマートフォンに記録します。終局後は気になった一手に戻り、形勢の変化を見たり、KataGoが提案する別の手順を並べたりできます。

2026年10月に開発を始め、当初はAndroid端末とパソコンを併用していました。12月には小型カメラを使い、Huawei端末とiPhoneで記録を試しました。解析は対局中に行うか、棋譜を保存してから行うかを選べます。

仲間が囲碁サークルで聞いた、実物の碁盤での対局を記録し、棋譜を修正して、後から特定の一手に戻って検討したいという要望を初版に反映しました。

### 私が担当したこと

既存の記録アプリとカメラの候補を比較し、アンケートをまとめました。初版では記録の開始と終了、棋譜の再生に機能を絞り、碁盤の四隅は自動で検出するようにしました。

実際に打った四手それぞれに、アプリでKataGoの解析結果が返ることを確認するデモを求めました。候補手マーカーの大きさと、選んだ手の続きを番号で追えるかを見て、表示の修正を指示しました。AIはコードの作成・確認とチェックの実行を助けています。仲間は囲碁の経験やカメラの電子回路案を提供しています。

[プロジェクトでの判断と分担](docs/contributions.md#japanese)には、準備の手間、解析表示の読みやすさ、調達先の選択、確認の進め方を記しています。[アンケート結果](docs/project-background.md#japanese)を基に、次の聞き取りと実物試験を考えています。

<p><img src="docs/assets/saved-game.png" width="300" alt="実戦"> <img src="docs/assets/app-preview.png" width="300" alt="変化図"></p>

Androidエミュレーターで開いたビルド40の画面です。左は実戦の14手目。候補手のQ3を選ぶと、右のように変化図が表示されます。

### 同じ対局で改良を確かめる

早打ちを試したところ、片方の端末だけが石を取った場面を記録できませんでした。そこで、撮影時刻と一緒に写真を保存し、対局のペースが落ちたときに見直す方式を提案しました。撮影用と再生用のツールの使い方も設計しました。一度撮った対局を両端末で再生できるので、認識処理を変えるたびに石を並べ直さずに済みます。

[スマートフォン版のソース](GoRecord-mobile-source.zip) · [実機試験の記録](docs/mobile-trials.md#japanese)

### 操作をどう決めたか

| 対局者の作業や意見 | 試作アプリでの選択 |
| --- | --- |
| 実物の対局を少ない操作で記録する | 初回の機器接続後は、開始・終了、碁盤の隅の自動検出、安定した着手の記録を使います。 |
| 別の手を試す | 候補手を選ぶと手順が数字で表示され、実戦に戻ると数字が消えます。 |
| 形勢評価の変化を見る | 解析が完了した各手に点を表示し、選択中の手を輪で囲み、つなぐ線は薄くします。未取得の結果は空白になります。 |
| 記録を続けながら以前の局面を検討する | 新しい着手を受け取っても、選んでいる検討局面を保ちます。 |

これらの操作は実装済みです。実物の対局を最後まで通して使いやすいかは、対象スマートフォンで試験します。[表示設計の説明](docs/contributions.md#making-analysis-easier-to-read)から、操作に対応するソースとチェックを確認できます。

### 記録の処理を試す

Node.jsをインストールし、リポジトリのルートから実行します。

```sh
node tools/run_js_tests.mjs
```

合法手、取った石の除去、不明な観測、記録の中断、解析応答、テーマ、変化図を確認します。作成した盤面と保存済みのエンジン応答を使います。小さな例から始めるには、Node.jsと同梱ファイルだけで動く[記録の例](examples/recording-logic/README.md#japanese)を使ってください。

### 初期のパソコン連携版を試す

[パソコン側の準備](docs/backend-setup.md#japanese)に従ってPythonの依存パッケージを入れ、記載のモデルファイルと互換性のあるKataGo実行ファイルを用意します。その環境で`tools/check_setup.py`を実行すると、サービス起動前に必要なものを確認できます。

[Androidの手順](docs/build-android.md#japanese)に従って試験用アプリをビルドします。接続設定には、完全なJPEG画像を返すカメラのアドレス、パソコンのゲートウェイアドレス、接続トークンを入力します。[カメラ接続](docs/camera-interface.md#japanese)で、実際のファームウェア、碁盤の写り方、画像取得の間隔を確認してください。[写真チェッカー](docs/input-checks.md#japanese)は保存済みJPEGを調べます。起動失敗や記録の一時停止は[トラブル対処](docs/troubleshooting.md#japanese)を参照してください。

### 保存した対局を検討する

対局を終了すると、履歴と解析を再生用に保存します。中断した記録を開き直すと、その対局は一時停止した状態で保持されます。

画面には目数差、黒の勝率の推移、候補手、前の局面からの変化を表示します。木目、青、梅色、アイボリーのテーマがあります。このソース版のアプリ文言は英語です。デモに使ったアプリは中国語と日本語にも対応しています。

### 写真が着手になるまで

認識応答は、それぞれ元画像と対局を識別します。判定できない交点は不明のまま扱います。記録処理は、取った石の除去も含めて合法な局面が安定するまで待ちます。解析結果は対応する対局履歴に結び付け、遅れて届いた応答が別の局面の評価を置き換えないようにしています。ソースの入口と保存方法は[構成](docs/architecture.md#japanese)に記しています。

### 開発と次の試験

別のカメラを持ち歩き、対局中にスマートフォンをほかの用途に使う方法が、誰にとって役立つかを調べています。現在の試作アプリは、画像取得と記録の間、スマートフォン上で前面に表示して使います。実際の対局中にスマートフォンをどう使うかも、次の試験で確認します。

2026年12月9日までに、アンケート六件を確認しました。棋譜共有や検討を容易にしたいという要望があり、一部の回答では外付けカメラ案がスマートフォンのカメラより高い適合度評価を受けました。示した機材・料金条件では、この案を第一希望に選んだ回答はありませんでした。[背景](docs/project-background.md#japanese)に結果、既存の方法、今後の質問をまとめています。

英語ソース版のビルドと[動作確認](docs/validation.md#japanese)を行いました。盤面が変わらない写真だけでは、パスと考慮中の区別がつきません。

モデルの重みは別途用意します。部品ごとの注意書きと配布上の確認は[第三者の利用条件](THIRD_PARTY.md#japanese)を参照してください。[ソース版の説明](docs/source-edition.md#japanese)に、パッケージの変更とデモAPKの識別情報を記しています。

<a id="chinese"></a>

## 中文

Go Record 把实体棋盘上的对局记成手机里可以逐手回放的棋谱。下完棋，点开当时犹豫的那一手，就能查看形势变化，试试 KataGo 建议的另一种下法。

项目始于 2026 年 10 月。最初的安卓演示版依靠电脑识别和分析。到了 12 月，我们已经用便携相机在华为和 iPhone 上实测记谱。棋手可以选择对局中分析，或者存档后再分析。

队友转达了围棋社的需求，帮助我们确定初版：保存实体对局、修正棋谱，并在之后回到某一手继续研究。

### 我的工作

我比较了现有记谱产品和相机采购方案，整理了问卷。为了让棋手少碰手机，我把首版操作缩减到开始、结束和回放，棋盘四角由程序自动定位。

我要求演示实际落下的四手，让每手都通过App获得真实KataGo反馈。我检查候选标记的大小、能否按编号看懂后续，再提出显示修改。AI协助编写和检查代码、运行检查，队友提供围棋经验及相机电子方案。

[项目判断与贡献](docs/contributions.md#chinese)说明了我怎样考虑准备负担、分析显示、供应商选择和检查。[问卷结果](docs/project-background.md#chinese)用于安排下一轮访谈和硬件试用。

<p><img src="docs/assets/saved-game.png" width="300" alt="实战局面"> <img src="docs/assets/app-preview.png" width="300" alt="建议变化图"></p>

安卓模拟器上的构建 40。左图是实战第 14 手，右图是点选 Q3 后的变化图。

### 我怎样验证每次改动

我在实体棋盘上故意下快棋，发现同一次提子，一台手机记下了，另一台却漏了。我提出先按时间保存照片，等落子慢下来再回看漏掉的过程。我还设计了采集和回放两个本地工具的操作流程。现在一盘棋只需摆一次，每次改完识别代码，都能在两台手机上用同一批照片重测。

[手机原型源码](GoRecord-mobile-source.zip) · [双机测试记录](docs/mobile-trials.md#chinese)

### 交互选择

| 对局者的操作或反馈 | 原型中的选择 |
| --- | --- |
| 尽量少打断实体对局的记录 | 初次连接设备后，使用开始、结束、自动检测棋盘角点和稳定落子记录。 |
| 尝试另一种下法 | 点选候选手才显示编号，回到实战后数字消失。 |
| 查看评价怎样变化 | 每份已完成的分析显示一个点，所选手加圆环，连接线变淡；缺少结果处留空。 |
| 记录继续时查看早先局面 | 新落子到来时保持所选复盘局面。 |

这些选择已实现。整盘实体对局是否方便使用，还需在目标手机上试用。[显示设计说明](docs/contributions.md#making-analysis-easier-to-read)链接对应代码与检查。

### 试运行记谱逻辑

安装Node.js后，在仓库根目录运行：

```sh
node tools/run_js_tests.mjs
```

检查覆盖合法落子、提子后清理、模糊观测、中断记谱、分析回复、主题和变化图，使用构造的盘面状态与保留的引擎回复。较小的起点是[记谱示例](examples/recording-logic/README.md#chinese)，只需Node.js和随附文件。

### 运行早期电脑辅助演示版

按[电脑端设置](docs/backend-setup.md#chinese)安装Python依赖，准备文档列出的模型文件和兼容KataGo可执行文件。在该环境中运行`tools/check_setup.py`，可在服务启动前检查必要条件。

按[Android说明](docs/build-android.md#chinese)构建测试App，在连接设置中填写返回完整JPEG的相机地址、电脑网关地址和连接令牌。按[相机接入](docs/camera-interface.md#chinese)检查实际固件、棋盘取景与帧间隔。[照片检查器](docs/input-checks.md#chinese)检查保存的JPEG；启动失败或记谱暂停见[故障处理](docs/troubleshooting.md#chinese)。

### 复盘保存的棋局

结束一局后，历史与分析会保留供回放。重新打开中断的记录时，该局会保持暂停状态。

画面显示领先目数、黑方胜率历史、候选手与相较前一局面的变化，提供木色、蓝色、梅色和象牙色主题。此源码版的App文案为英文，演示所用App也支持中文与日文。

### 照片怎样成为一手棋

每份识别回复都标识原图与对局。识别不清的交点按未知处理。记录器等待稳定的合法局面，包括移除已被提走的棋子。分析结果关联相应对局历史，迟到回复不会替换另一局面的反馈。代码入口与保存方式见[架构](docs/architecture.md#chinese)。

### 开发与下一步试验

项目正在调查：哪些人会受益于携带独立相机、在对局中将手机用于其他事情。目前原型取图和记谱时需要保持App在手机前台，真实对局中的手机使用也将纳入下一步试验。

截至2026年12月9日，我们核对了六份问卷。回答希望分享和复盘更方便；部分回答对外置相机构想的适合度评分高于手机摄像头。在展示的设备和收费条件下，无人将该构想选为首选。[项目背景](docs/project-background.md#chinese)说明调查结果、现有替代方法与后续问题。

英文源码版已编译并通过[选定测试](docs/validation.md#chinese)。仅凭静止的盘面照片，程序无法区分停一手和长考。

模型权重另行提供。组件说明与分发事项见[第三方条款](THIRD_PARTY.md#chinese)；[源码版本说明](docs/source-edition.md#chinese)记录打包变更和演示APK身份。
