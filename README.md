# Go recording and review

[English](#english) | [日本語](#japanese) | [中文](#chinese)

<a id="english"></a>

We are developing a product for recording games played on physical Go boards and reviewing saved games with KataGo. The Android prototype turns successive board photographs into a saved game for replay. The phone stores original images and game history; a separate computer recognises the board and runs KataGo.

We began this venture in October 2026. The current software demonstration uses an Android emulator; the portable-camera and physical-phone trial is being prepared.

A teammate relayed Go-club requests that guided the first version: save records of games played on physical boards, correct those records and return to particular moves afterwards. We are comparing existing recording methods and preparing a portable-camera trial with an ordinary board.

## My role

I planned how board photographs, recognised positions, saved moves and analysis would fit together. To reduce interruptions during play, I narrowed the first app to Start/End, automatic recording and replay, with automatic board-corner detection. For review, I chose larger A/B/C markers, numbered continuations and a win-rate graph with visible points. I also compared existing products, organised the questionnaire and compared camera procurement options.

I asked for a demonstration in which each of four played moves received real KataGo feedback through the app. I checked the size of candidate markers and whether numbered continuations could be followed, then directed display changes. AI helps me write and check code and run checks. Teammates contribute Go-playing experience and the camera electronics plan.

The [project decisions and contributions](docs/contributions.md) explain how I approached setup effort, readable analysis, supplier choices and testing. The [questionnaire findings](docs/project-background.md) guide the next interviews and hardware trial.

<p><img src="docs/assets/saved-game.png" width="300" alt="Wood theme: four saved moves, A/B/C suggestions and per-move win-rate points"> <img src="docs/assets/app-preview.png" width="300" alt="Blue theme: numbered KataGo continuation and Back to game control"></p>

These emulator screens show the same saved four-move game: the wood theme displays the recorded position and candidates; the blue theme displays a proposed continuation. Controlled JPEG sequences have exercised capture, recognition, recording and real desktop KataGo analysis together. Connecting the portable camera and a physical phone is the next integration trial.

## Interaction choices

| Player task or feedback | Choice in the prototype |
| --- | --- |
| Record a physical game with few interruptions | Start/End controls, automatic board-corner detection and stable-move recording after the initial device connection. |
| Understand where a suggestion leads | Larger A/B/C markers; selecting a candidate shows numbered moves, with Back to game to return to the recorded position. |
| See how the evaluation changes | A point for each completed analysis, a ring on the selected move and a lighter connecting line; missing results leave gaps. |
| Review an earlier position while recording continues | Incoming moves preserve the selected review position. |

These choices are implemented; ease of use through a complete physical game still needs a target-phone trial. The [design discussion](docs/contributions.md#making-analysis-easier-to-read) links the visible controls to their source and checks.

## Try the recording logic

With Node.js installed, run from the repository root:

```sh
node tools/run_js_tests.mjs
```

The checks cover legal moves, capture cleanup, unclear observations, interrupted recording, analysis replies, themes and variations. They use constructed board states and retained engine replies. For a smaller starting point, run the [recording example](examples/recording-logic/README.md), which needs Node.js and the included files.

## Prepare a camera integration trial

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

The English source edition compiles and its selected tests pass. The [validation record](docs/validation.md) covers those checks and the earlier emulator demonstration. Physical-camera integration and a complete game on the target phone remain the next trials. The current screen has no pass control; an unchanged photograph cannot identify a pass.

Model weights are supplied separately. See [third-party terms](THIRD_PARTY.md) for component notices and distribution questions. [Source edition](docs/source-edition.md) records the packaging changes and demonstrated APK identity.

<a id="japanese"></a>

## 日本語

実物の碁盤で打つ対局を記録し、保存した棋譜をKataGoで検討する製品の開発を進めています。Androidの試作アプリは、碁盤を続けて撮影した写真から、再生できる棋譜を作ります。元の画像と対局履歴はスマートフォンに保存し、盤面認識とKataGoの実行は別のパソコンで行います。

この起業プロジェクトは2026年10月に始めました。現在のソフトウェアのデモにはAndroidエミュレーターを使っており、携帯型カメラと実機スマートフォンでの試験を準備しています。

仲間が囲碁サークルで聞いた、実物の碁盤での対局を記録し、棋譜を修正して、後から特定の一手に戻って検討したいという要望を初版に反映しました。既存の記録方法を比較し、通常の碁盤を使う携帯型カメラの試験を準備しています。

### 私が担当したこと

碁盤の写真、認識した局面、保存する着手、解析をどうつなぐかを考えました。対局中の操作を減らすため、初版は開始・終了、自動記録、再生に絞り、碁盤の隅を自動で検出するようにしました。検討画面では、大きなA/B/Cの候補表示、番号付きの変化図、各手の点が見える勝率グラフを選びました。既存製品の比較、アンケートの整理、カメラの調達方法の比較も行いました。

実際に打った四手それぞれに、アプリでKataGoの解析結果が返ることを確認するデモを求めました。候補手マーカーの大きさと、選んだ手の続きを番号で追えるかを見て、表示の修正を指示しました。AIはコードの作成・確認とチェックの実行を助けています。仲間は囲碁の経験やカメラの電子回路案を提供しています。

[プロジェクトでの判断と分担](docs/contributions.md#japanese)には、準備の手間、解析表示の読みやすさ、調達先の選択、確認の進め方を記しています。[アンケート結果](docs/project-background.md#japanese)を基に、次の聞き取りと実物試験を考えています。

<p><img src="docs/assets/saved-game.png" width="300" alt="木目テーマ：保存した四手、A/B/Cの候補手、各手の勝率点"> <img src="docs/assets/app-preview.png" width="300" alt="青テーマ：KataGoの番号付き変化図と実戦へ戻る操作"></p>

エミュレーターの画面は、同じ四手の保存対局を示しています。木目テーマは記録した局面と候補手、青テーマは候補手の続きを表示します。用意したJPEG画像を順に入力して、画像取得、認識、記録、パソコン上の実際のKataGo解析をつないで動かしました。次は携帯型カメラと実機スマートフォンを接続して試験します。

### 操作をどう決めたか

| 対局者の作業や意見 | 試作アプリでの選択 |
| --- | --- |
| 実物の対局を少ない操作で記録する | 初回の機器接続後は、開始・終了、碁盤の隅の自動検出、安定した着手の記録を使います。 |
| 候補手の先を理解する | 大きなA/B/Cの目印を使い、候補を選ぶと手順を番号付きで表示します。Back to gameで記録した局面へ戻ります。 |
| 形勢評価の変化を見る | 解析が完了した各手に点を表示し、選択中の手を輪で囲み、つなぐ線は薄くします。未取得の結果は空白になります。 |
| 記録を続けながら以前の局面を検討する | 新しい着手を受け取っても、選んでいる検討局面を保ちます。 |

これらの操作は実装済みです。実物の対局を最後まで通して使いやすいかは、対象スマートフォンで試験します。[表示設計の説明](docs/contributions.md#making-analysis-easier-to-read)から、操作に対応するソースとチェックを確認できます。

### 記録の処理を試す

Node.jsをインストールし、リポジトリのルートから実行します。

```sh
node tools/run_js_tests.mjs
```

合法手、取った石の除去、不明な観測、記録の中断、解析応答、テーマ、変化図を確認します。作成した盤面と保存済みのエンジン応答を使います。小さな例から始めるには、Node.jsと同梱ファイルだけで動く[記録の例](examples/recording-logic/README.md#japanese)を使ってください。

### カメラ接続試験を準備する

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

英語ソース版はコンパイルでき、選んだテストに合格しています。[検証記録](docs/validation.md#japanese)には、そのチェックと以前のエミュレーターでのデモを記しています。次は実物カメラの接続と、対象スマートフォンでの一局を通した試験です。現在の画面にはパスの入力がなく、変化のない写真だけではパスを識別できません。

モデルの重みは別途用意します。部品ごとの注意書きと配布上の確認は[第三者の利用条件](THIRD_PARTY.md#japanese)を参照してください。[ソース版の説明](docs/source-edition.md#japanese)に、パッケージの変更とデモAPKの識別情報を記しています。

<a id="chinese"></a>

## 中文

我们正在开发一款产品，用于记录实体棋盘上的围棋对局，并用KataGo复盘保存的棋谱。Android原型将连续的棋盘照片转换为可回放的棋谱。手机保存原始图片与对局历史，另用电脑识别盘面并运行KataGo。

这项创业项目于2026年10月开始。目前软件演示使用Android模拟器，便携相机和实体手机试验正在准备中。

队友转达了围棋社的需求，帮助我们确定初版：保存实体对局、修正棋谱，并在之后回到某一手继续研究。我们正在比较现有记谱方法，准备使用普通棋盘进行便携相机试验。

### 我的工作

我考虑棋盘照片、识别后的局面、保存的落子与分析怎样衔接。为减少对局中断，首版缩减为开始、结束、自动记谱与回放，并自动检测棋盘角点。复盘显示采用更大的A/B/C标记、编号变化图与逐手点清楚的胜率图。我也比较现有产品、整理问卷并比较相机采购方案。

我要求演示实际落下的四手，让每手都通过App获得真实KataGo反馈。我检查候选标记的大小、能否按编号看懂后续，再提出显示修改。AI协助编写和检查代码、运行检查，队友提供围棋经验及相机电子方案。

[项目判断与贡献](docs/contributions.md#chinese)说明了我怎样考虑准备负担、分析显示、供应商选择和检查。[问卷结果](docs/project-background.md#chinese)用于安排下一轮访谈和硬件试用。

<p><img src="docs/assets/saved-game.png" width="300" alt="木色主题：保存的四手、A/B/C候选手和逐手胜率点"> <img src="docs/assets/app-preview.png" width="300" alt="蓝色主题：KataGo编号变化图和返回实战操作"></p>

这些模拟器截图展示同一份四手棋谱：木色主题显示实战局面与候选手，蓝色主题显示建议的后续。按预定顺序输入JPEG图片，已经连通取图、识别、记谱与电脑端真实KataGo分析。下一步接入便携相机和实体手机试验。

### 交互选择

| 对局者的操作或反馈 | 原型中的选择 |
| --- | --- |
| 尽量少打断实体对局的记录 | 初次连接设备后，使用开始、结束、自动检测棋盘角点和稳定落子记录。 |
| 理解候选手会怎样继续 | 放大A/B/C标记；选择候选手后显示编号后续，用Back to game返回实战局面。 |
| 查看评价怎样变化 | 每份已完成的分析显示一个点，所选手加圆环，连接线变淡；缺少结果处留空。 |
| 记录继续时查看早先局面 | 新落子到来时保持所选复盘局面。 |

这些选择已实现。整盘实体对局是否方便使用，还需在目标手机上试用。[显示设计说明](docs/contributions.md#making-analysis-easier-to-read)链接对应代码与检查。

### 试运行记谱逻辑

安装Node.js后，在仓库根目录运行：

```sh
node tools/run_js_tests.mjs
```

检查覆盖合法落子、提子后清理、模糊观测、中断记谱、分析回复、主题和变化图，使用构造的盘面状态与保留的引擎回复。较小的起点是[记谱示例](examples/recording-logic/README.md#chinese)，只需Node.js和随附文件。

### 准备相机接入试验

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

英文源码版已编译，选定测试已通过。[验证记录](docs/validation.md#chinese)列出这些检查及此前的模拟器演示。下一步是实体相机接入、在目标手机上完整对局。目前画面没有停一手的输入，未变化的照片也无法识别停一手。

模型权重另行提供。组件说明与分发事项见[第三方条款](THIRD_PARTY.md#chinese)；[源码版本说明](docs/source-edition.md#chinese)记录打包变更和演示APK身份。


---

## 2026-12-24 · [Mobile prototype / 実機試作 / 手机原型](GoRecord-mobile-source.zip)

Download and extract the source archive, then open `mobile/README.md`. · 解凍後に `mobile/README.md` をご覧ください。 · 解压后请从 `mobile/README.md` 开始。

## English

Go Record helps players revisit a game played on a physical board. A camera above the board takes photographs while the players concentrate on the game. Afterwards, they can step through the saved moves and use KataGo to explore alternatives.

### What we tested on phones · 24 December 2026

An ESP32 camera sent images over Wi-Fi to a Huawei nova 7 5G and an iPhone 14. We also tested Bluetooth reception and switching from a low-resolution monochrome preview to colour capture. On both phones, build 40 stores timestamped photographs locally, locates the grid and checks changes against the rules of Go. When play slows, it can revisit earlier photographs to fill in missed moves.

Players can defer analysis until the game is saved or enable it during recording. In a separate Android replay, we fed the same 35 photographs through both modes. We verified that the local engine saved a win rate and suggested moves for the move we checked in both runs. We still need to verify coverage across an entire game.

| Observation | Huawei | iPhone |
| --- | ---: | ---: |
| Frames timed in one shared trial | 1,349 | 1,363 |
| Mean time from receipt to a recognition decision | 77 ms | 52 ms |
| Moves saved in that trial | 54 | 53 |

That timing excludes the wait for a photograph and the time needed to confirm a move. In another trial, both phones agreed through move 29, but the last four moves took about 22–30 seconds each to confirm. In a capture sequence, the Huawei saw two successive plays in separate frames. The iPhone first saw both together and stopped at move 11. A gap in the photographs can leave more than one plausible order.

### My work and the team

I set the recording and review requirements, organised the questionnaire, compared camera options and tested the prototypes on a physical board. I specified two local tools so we could save a session once and replay the same input on each phone. AI assisted with implementation, code review and testing. Teammates brought feedback from a Go club, experience as players and a plan for the camera electronics. [Design decisions and contributions](docs/contributions.md)

### Next trial

We will test corner alignment, captures and starts from crowded boards against independently recorded games. A desktop comparison on 66 photographs reduced the median number of uncertain intersections from 13 to zero by changing the grid coordinates. We still need to check each move against the reference record. In club trials we want to see whether players can set up the camera unaided, finish a game without watching the phone and find a position afterwards. We will ask which recording method they would use again. [Questionnaire findings](docs/project-background.md)

## 日本語

Go Record は、実際の碁盤で打った一局を後から振り返るための試作システムです。対局中は盤上のカメラが撮影を続けます。終局後に棋譜を一手ずつたどり、気になる局面で KataGo の候補手や変化を確認できます。

### 実機で確認したこと（2026年12月24日）

ESP32 搭載カメラから Wi-Fi 経由で Huawei nova 7 5G と iPhone 14 に画像を送りました。Bluetooth での受信と、位置合わせ用の低解像度の白黒表示から記録用のカラー撮影への切り替えも試しました。両端末のビルド40では、撮影順に時刻付きの写真を端末内に保存し、盤の交点を特定して着手がルールに合うかを調べます。着手の間隔が空いたときに過去の写真を読み直し、抜けた手を補う処理も実機で確認しました。

解析は棋譜の保存後に始めるか、対局中にも行うかを選べます。別の Android 試験では同じ写真35枚を両方の設定で再生しました。確認対象の一手について、どちらの設定でも端末内の KataGo が算出した勝率と候補手が保存されました。一局の全手については引き続き確認が必要です。

| 同じ対局での測定項目 | Huawei | iPhone |
| --- | ---: | ---: |
| 計測した画像数 | 1,349枚 | 1,363枚 |
| 画像の受信から判定までの平均時間 | 77ミリ秒 | 52ミリ秒 |
| 保存された手数 | 54手 | 53手 |

この時間には、次の写真を待つ時間や着手の確定にかかる時間は含みません。別の試験では両端末の棋譜が29手目まで一致しましたが、最後の4手は確定までに各約22～30秒かかりました。石を取る場面では、Huawei は連続する二手を別々の写真で捉えました。iPhone では二手が同じ写真に初めて現れ、棋譜は11手目で止まりました。途中の写真が欠けると、手順を一つに絞れないことがあります。

### 私とチームの分担

私は記録と検討の操作を設計し、アンケートの取りまとめ、カメラの比較、実際の碁盤を使った試験を担当しました。同じ対局を両端末で繰り返し検証できるよう、撮影用と再生試験用のツールの仕様も決めました。実装、コードの確認、試験には AI を活用しました。メンバーは囲碁部で聞いた要望と対局者としての経験を共有し、カメラの電子回路を検討しました。[設計の経緯と分担](docs/contributions.md#japanese)

### 次の試用で確かめること

パソコンで同じ66枚を使い、盤の四隅の座標を変えると、判定できない交点数の中央値が13から0に減りました。次は別途記録した棋譜と一手ずつ照合し、盤の位置ずれ、石を取る場面、石の多い局面からの記録を検証します。囲碁部での試用では、自分で設置できるか、スマートフォンを気にせず打てるか、終局後に見たい局面を探せるかを確認し、次も使いたい記録方法を尋ねます。[アンケート結果](docs/project-background.md#japanese)

## 中文

Go Record 让棋手在实体棋盘上下棋，结束后再逐手复盘。对局时，架在棋盘上方的相机连续拍照。棋手可以在赛后回到感兴趣的局面，查看 KataGo 的候选手和后续变化。

### 真机进展（2026 年 12 月 24 日）

我们用 ESP32 相机通过 Wi-Fi 向华为 nova 7 5G 和 iPhone 14 传图，也测试了蓝牙收图，以及从低分辨率黑白预览切换到彩色记录。两台手机的构建 40 都会按时间顺序在本机保存照片，定位棋盘交叉点，再根据围棋规则确认落子。当棋手下慢了，程序可以回看缓存照片，补上漏记的手数。

用户可以选择存档后再分析，也可以开启对局中分析。在另一次安卓测试里，我们用同一组 35 张照片分别回放两种模式。抽查的那一手在两轮中都保存了本机 KataGo 算出的胜率和候选手。整局逐手分析的覆盖情况仍需验证。

| 同一局的测量项目 | 华为 | iPhone |
| --- | ---: | ---: |
| 计时帧数 | 1,349 | 1,363 |
| 收到照片至完成单帧判定的平均用时 | 77 毫秒 | 52 毫秒 |
| 存档手数 | 54 | 53 |

单帧用时不含等待照片和确认落子的时间。另一局两端前 29 手完全一致，最后 4 手却分别等了约 22 至 30 秒才确认。在一次提子过程中，华为先后拍到了两手，iPhone 第一次看到时两颗子都已经在盘上，棋谱停在第 11 手。缺少中间照片时，可能有多种落子顺序符合最终盘面。

### 我与团队的分工

我确定了记谱与复盘的操作方式，组织问卷、比较相机方案，并在实体棋盘上测试。我还设计了本地采集和手机回放工具的操作流程，让同一组照片可以在两台手机上反复测试。AI 协助实现代码、查错和执行测试。队友带来了围棋社的反馈和对局经验，并参与相机电路方案设计。[设计决策与分工](docs/contributions.md#chinese)

### 下一轮试用

在电脑上用相同的 66 张照片做对照，只改变棋盘定位坐标，每张照片中无法判定的交叉点数中位数就从 13 降到了 0。下一步会与独立记录的棋谱逐手核对，重点测试机位偏移、提子和从密集盘面开始记谱。计划请围棋社的棋手自行摆放设备，观察他们能否专心下完整局、赛后找到想看的局面，再询问下次愿意用哪种方式记谱。[问卷结果](docs/project-background.md#chinese)
