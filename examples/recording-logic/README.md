# Go recording logic

[English](#english) | [日本語](#japanese) | [中文](#chinese)

<a id="english"></a>

Run the observation-to-move part of an Android Go recorder with Node.js. The example compares successive board states, waits for stable legal changes and keeps the resulting history.

## Run

From this directory:

```sh
node --test tests/minimal_recorder.test.mjs
```

The retained check used Node.js v24.22.3 and passed 7 tests. [Test output](test-output.txt), [run details](TEST_RESULT.json) and [source hashes](SOURCE_FILES.json) describe that run.

The inputs are constructed board states. The tests cover repeated images, occlusion, receipt gaps, a preexisting setup, missed moves and capture cleanup. A player may place a capturing stone before removing the captured stones; the recorder waits for the complete legal result.

## Application preview

<img src="assets/app-preview.png" width="420" alt="Android emulator showing four recorded moves and a numbered KataGo continuation">

This retained Android API 35 screen shows four played moves and a proposed engine continuation. The demonstrated app received controlled JPEGs, recognised the board on a computer, stored moves on the phone and requested real KataGo b18 analysis. The example above runs the recording logic with supplied states.

## Source files

`app/src/main/assets/ui/game.mjs` represents coordinates, positions, ordered moves and rules. `app/src/main/assets/ui/minimal-recorder.mjs` converts stable observations into moves. The source layout matches the full application.

The [full repository](../../README.md) contains the Android and desktop services. Physical-camera and target-phone trials are the next integration work. The current app reviews its latest saved game and has no pass-entry, saved-game-list or export button.

## Contributions

The project lead is responsible for identifying needs, the engineering workflow, interaction design, technical decisions and checking improvements. The lead also compares approaches and coordinates the team. AI assistants help write and check code and improve development efficiency. A teammate proposed the camera hardware. The full prototype uses upstream [Moku](https://github.com/kaya-go/moku) and [KataGo](https://github.com/lightvector/KataGo) models. See [component terms](../../THIRD_PARTY.md) before distribution.

<a id="japanese"></a>

## 日本語

Node.jsで、Android囲碁記録アプリの「観測から着手を決める」部分を動かします。連続する盤面状態を比べ、合法な変化が安定するまで待って、得られた手順を保持する例です。

### 実行

このディレクトリから実行します。

```sh
node --test tests/minimal_recorder.test.mjs
```

保存済みの実行記録はNode.js v24.22.3で七件のテストに合格しています。[出力](test-output.txt)、[実行情報](TEST_RESULT.json)、[ソースのハッシュ](SOURCE_FILES.json)に、その実行の詳細があります。

入力には作成した盤面状態を使います。テストは同じ画像の繰り返し、遮蔽、受信間隔の空き、途中局面からの開始、着手の見逃し、提子後の石の除去を扱います。相手の石を取る手を打ってから、取った石を除くまでには間があります。記録処理は合法な結果が揃うまで待ちます。

### アプリの画面

<img src="assets/app-preview.png" width="420" alt="四手の記録とKataGoの番号付き変化図を示すAndroidエミュレーター">

保存済みのAndroid API 35画面は、実際に打った四手とエンジンが提案した続きを示しています。デモのアプリは、用意したJPEGを受け取り、パソコンで盤面を認識し、スマートフォンに着手を保存して、実際のKataGo b18へ解析を求めました。上の例は、同梱の盤面状態で記録のロジックを実行します。

### ソース

`app/src/main/assets/ui/game.mjs`は座標、局面、順序付きの着手、ルールを表します。`app/src/main/assets/ui/minimal-recorder.mjs`は安定した観測を着手へ変換します。ソースの配置はアプリ全体と同じです。

[リポジトリ全体](../../README.md#japanese)にはAndroidとパソコンのサービスがあります。次は実物カメラと対象スマートフォンの接続試験です。現在のアプリは直近に保存した対局を検討でき、パス入力、保存棋譜一覧、エクスポートのボタンはありません。

### 分担

プロジェクト担当者は、ニーズ把握、処理のつなぎ方、操作設計、技術判断、改善の確認を担当し、方法の比較やチームの調整も行っています。AIはコードの作成・確認と開発の効率化を助けます。仲間がカメラのハードウェアを提案しました。試作システム全体は上流の[Moku](https://github.com/kaya-go/moku)と[KataGo](https://github.com/lightvector/KataGo)モデルを使います。配布前に[部品ごとの条件](../../THIRD_PARTY.md#japanese)を確認してください。

<a id="chinese"></a>

## 中文

用Node.js运行Android围棋记录器中从观测推断落子的部分。示例比较连续盘面状态，等待稳定的合法变化，并保留形成的历史。

### 运行

在此目录运行：

```sh
node --test tests/minimal_recorder.test.mjs
```

保留的执行记录使用Node.js v24.22.3，通过七项测试。[测试输出](test-output.txt)、[运行详情](TEST_RESULT.json)、[源码哈希](SOURCE_FILES.json)说明该次执行。

输入为构造的盘面状态，测试覆盖重复图片、遮挡、接收间隔、中途局面、漏手及提子后清理。棋手可能先放下提子的一手，再移走被提棋子；记录器等待完整合法结果。

### App预览

<img src="assets/app-preview.png" width="420" alt="Android模拟器显示四手记录与KataGo编号后续">

保留的Android API 35画面展示四手实战落子与引擎建议后续。演示App接收预先准备的JPEG，在电脑识别棋盘，在手机保存落子记录，并请求真实KataGo b18分析。上述示例只用附带状态运行记谱逻辑。

### 源文件

`app/src/main/assets/ui/game.mjs`表示坐标、局面、按顺序的落子及规则，`app/src/main/assets/ui/minimal-recorder.mjs`将稳定观测转成落子。源码目录与完整App对应。

[完整仓库](../../README.md#chinese)包含Android和电脑端服务，实体相机与目标手机试验是下一步接入工作。目前App可复盘最近保存的一局，没有停一手、保存棋谱列表或导出按钮。

### 贡献

项目负责人负责需求发现、处理衔接、交互设计、技术判断和改进检查，也比较方案并协调团队。AI帮助编写和检查代码、提高开发效率。队友提出相机硬件方案。完整原型使用上游[Moku](https://github.com/kaya-go/moku)和[KataGo](https://github.com/lightvector/KataGo)模型，分发前请查看[组件条款](../../THIRD_PARTY.md#chinese)。
