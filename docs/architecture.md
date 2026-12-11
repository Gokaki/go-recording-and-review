# Implementation and data flow

[English](#english) | [日本語](#japanese) | [中文](#chinese)

<a id="english"></a>

```mermaid
flowchart LR
  Camera[External camera or controlled JPEG source] -->|HTTP JPEG| Native[Android Java: bounded acquisition]
  Native --> Originals[Private original-image files]
  Native -->|JPEG with game ID, photo ID and SHA-256| Gateway[Computer phone gateway]
  Gateway --> Recognition[Computer: automatic corners and Moku recognition]
  Recognition -->|States, corners and source identity| Recorder[WebView: legal-position confirmation]
  Recorder --> SQLite[Native SQLite: core and paged observations]
  Recorder -->|Legal move history| Gateway
  Gateway --> Engine[Computer: KataGo b18]
  Engine -->|Black-perspective analysis| Review[WebView: saved per-turn review]
  Review --> SQLite
```

The current phone stores originals, maintains the game history and presents feedback. Recognition and KataGo run on a separate computer. The proposed ESP32 camera still needs firmware and physical integration testing.

## Code entry points

| Responsibility | Files |
| --- | --- |
| Single-screen interface, recording lifecycle, recovery and analysis retry | `app/src/main/assets/ui/minimal-app.mjs` |
| Stable observations and legal move detection | `ui/minimal-recorder.mjs`, `ui/game.mjs` |
| Analysis queue, prefix identity, model validation and cache | `ui/minimal-analysis.mjs`, `ui/history-analysis.mjs` |
| Candidate variations and per-move explanations | `ui/analysis-insights.mjs` |
| Colours, contrast and long-game trend geometry | `ui/themes.mjs` |
| Native bridge, preferences and file selection | `app/src/main/java/org/gorecord/prototype/MainActivity.java` |
| Network deadlines and cancellation | `CameraRequests.java`, `PhotoRecognitionRequests.java` |
| Originals, capacity and application storage | `LongNativeStorage.java` |
| Transactional core and observation storage | `tools/long_record_store/android/LongRecordStore.java` |
| Streaming archive and restore support | `tools/long_record_store/archive/java/`, `tools/long_record_store/backup/java/` |
| Authenticated phone-facing HTTP API | `tools/phone_gateway.py` |
| Validated KataGo histories and persistent process | `tools/history_gateway.py`, `backend/acquisition/integration_round/katago_session.py` |
| Photo-to-recognition adapter | `tools/photo_recognition_gateway.py` |
| Corner and image-recognition routes | `backend/acquisition/integration_round/local_server.py` |

The abbreviated `ui/` paths in this table are under `app/src/main/assets/`. Java names without a directory are in the same package as MainActivity.

## Identity and failure handling

An original is saved before its recognition result is applied. Game UUID, photo UUID and SHA-256 associate recognition with the actual image. Unknown intersections and unresolved corners retain their status. A stable legal position is needed before a move is appended; several missed moves are not reconstructed from one final photograph.

The native SQLite transaction checks the expected revision. Observations are stored as individual rows and read in bounded pages; the core record has an empty observation array. Analyses identify the game, revision, move prefix, query, engine model and value perspective. A late reply cannot replace feedback for another game or history. Reopening an interrupted recording preserves the record and presents a paused state.

Confirming a new move requires distinct image fingerprints. Check the actual camera's frame freshness during integration. An unchanged board alone cannot reveal a pass.

## Interface scope

The current screen provides Start/End, replay, per-position feedback, suggested moves and variations, a win-rate trend and colour themes. Archive and restore operations are available through the native APIs. The screen's controls are recording and review controls; access to saved-game export would need a separate interface. See [Source edition](source-edition.md) for the English packaging changes.

<a id="japanese"></a>

## 日本語

```mermaid
flowchart LR
  Camera[外付けカメラまたは試験用JPEG入力] -->|HTTP JPEG| Native[Android Java: 制限付きの画像取得]
  Native --> Originals[非公開の原画像ファイル]
  Native -->|対局ID・写真ID・SHA-256付きJPEG| Gateway[パソコン側のスマートフォン用ゲートウェイ]
  Gateway --> Recognition[パソコン: 隅の自動検出とMoku認識]
  Recognition -->|状態・隅・元画像の識別情報| Recorder[WebView: 合法な局面の確認]
  Recorder --> SQLite[ネイティブSQLite: コアとページ単位の観測]
  Recorder -->|合法な着手履歴| Gateway
  Gateway --> Engine[パソコン: KataGo b18]
  Engine -->|黒視点の解析| Review[WebView: 保存した着手ごとの検討]
  Review --> SQLite
```

現在、スマートフォンは原画像の保存、棋譜の管理、フィードバックの表示を担います。認識とKataGoは別のコンピューターで実行します。提案中のESP32カメラは、ファームウェアの準備と実物での接続試験が必要です。

### コードの入口

| 役割 | ファイル |
| --- | --- |
| 単一画面のインターフェース、記録状態の管理、復旧、解析の再試行 | `app/src/main/assets/ui/minimal-app.mjs` |
| 安定した観測と合法な着手の検出 | `ui/minimal-recorder.mjs`, `ui/game.mjs` |
| 解析キュー、着手列の先頭部分の識別、モデルの検証、キャッシュ | `ui/minimal-analysis.mjs`, `ui/history-analysis.mjs` |
| 候補手の変化図と着手ごとの説明 | `ui/analysis-insights.mjs` |
| 配色、コントラスト、長い対局の推移グラフの形状 | `ui/themes.mjs` |
| ネイティブブリッジ、設定、ファイル選択 | `app/src/main/java/org/gorecord/prototype/MainActivity.java` |
| ネットワーク処理の期限とキャンセル | `CameraRequests.java`, `PhotoRecognitionRequests.java` |
| 原画像、容量、アプリのストレージ | `LongNativeStorage.java` |
| トランザクションによるコアデータと観測データの保存 | `tools/long_record_store/android/LongRecordStore.java` |
| ストリーミング方式のアーカイブと復元 | `tools/long_record_store/archive/java/`, `tools/long_record_store/backup/java/` |
| スマートフォン向けの認証付きHTTP API | `tools/phone_gateway.py` |
| 検証済みのKataGo着手履歴と常駐プロセス | `tools/history_gateway.py`, `backend/acquisition/integration_round/katago_session.py` |
| 写真を認識処理に渡すアダプター | `tools/photo_recognition_gateway.py` |
| 隅の検出と画像認識のルート | `backend/acquisition/integration_round/local_server.py` |

表中で省略した`ui/`のパスは`app/src/main/assets/`以下にあります。ディレクトリを省略したJavaファイルは、MainActivityと同じパッケージにあります。

### データの識別と失敗時の処理

認識結果を適用する前に原画像を保存します。対局UUID、写真UUID、SHA-256により、認識結果を実際の画像に対応付けます。状態が不明な交点と位置が未確定の隅は、それぞれ不明・未確定の状態を維持します。着手を追加するには、合法な局面が安定して観測される必要があります。途中で見逃した複数の着手を、最後の写真1枚から復元することはありません。

ネイティブSQLiteのトランザクションは、想定するリビジョンを確認します。観測は個別の行として保存し、件数を制限してページ単位で読み出します。コアレコードの観測配列は空です。解析には、対局、リビジョン、着手列の先頭部分、クエリー、エンジンモデル、評価値の視点を識別する情報があります。遅れて届いた応答が、別の対局や着手履歴のフィードバックを置き換えることはありません。中断した記録を開き直すと、記録を保持したまま一時停止状態で表示します。

新しい着手の確定には、異なる画像フィンガープリントが必要です。接続試験では、実際のカメラが新しいフレームを返しているか確認してください。盤面が変わらないことだけでは、パスを判定できません。

### インターフェースの範囲

現在の画面には、開始／終了、棋譜の再生、局面ごとのフィードバック、候補手と変化図、勝率の推移、配色テーマがあります。アーカイブと復元はネイティブAPIから利用できます。画面の操作項目は記録と検討用であり、保存済み対局をエクスポートするには別のインターフェースが必要です。英語ソース版の配布用変更については、[ソース版](source-edition.md#japanese)を参照してください。

<a id="chinese"></a>

## 中文

```mermaid
flowchart LR
  Camera[外置相机或受控JPEG来源] -->|HTTP JPEG| Native[Android Java：限制采集大小与时间]
  Native --> Originals[私密保存的原图文件]
  Native -->|带对局ID、照片ID及SHA-256的JPEG| Gateway[电脑端手机网关]
  Gateway --> Recognition[电脑：自动角点检测与Moku识别]
  Recognition -->|状态、角点及原图身份| Recorder[WebView：合法局面确认]
  Recorder --> SQLite[原生SQLite：核心记录与分页观测]
  Recorder -->|合法着手历史| Gateway
  Gateway --> Engine[电脑：KataGo b18]
  Engine -->|黑方视角分析| Review[WebView：保存的逐手复盘]
  Review --> SQLite
```

目前，手机负责保存原图、维护棋谱并显示反馈。识别与KataGo在另一台电脑上运行。拟用的ESP32相机仍需准备固件并进行实物集成测试。

### 代码入口

| 职责 | 文件 |
| --- | --- |
| 单屏界面、记录状态管理、恢复与分析重试 | `app/src/main/assets/ui/minimal-app.mjs` |
| 稳定观测与合法着手检测 | `ui/minimal-recorder.mjs`, `ui/game.mjs` |
| 分析队列、着手前缀身份、模型校验与缓存 | `ui/minimal-analysis.mjs`, `ui/history-analysis.mjs` |
| 候选手变化与逐手说明 | `ui/analysis-insights.mjs` |
| 配色、对比度与长对局趋势图的几何形状 | `ui/themes.mjs` |
| 原生桥接、偏好设置与文件选择 | `app/src/main/java/org/gorecord/prototype/MainActivity.java` |
| 网络期限与取消 | `CameraRequests.java`, `PhotoRecognitionRequests.java` |
| 原图、容量与应用存储 | `LongNativeStorage.java` |
| 通过事务保存核心记录与观测 | `tools/long_record_store/android/LongRecordStore.java` |
| 流式归档与恢复支持 | `tools/long_record_store/archive/java/`, `tools/long_record_store/backup/java/` |
| 面向手机的带认证HTTP API | `tools/phone_gateway.py` |
| 已校验的KataGo着手历史与常驻进程 | `tools/history_gateway.py`, `backend/acquisition/integration_round/katago_session.py` |
| 从照片到识别的适配器 | `tools/photo_recognition_gateway.py` |
| 棋盘角点与图像识别路由 | `backend/acquisition/integration_round/local_server.py` |

表中简写的`ui/`路径位于`app/src/main/assets/`之下。未写目录的Java文件与MainActivity处于同一包。

### 身份标识与失败处理

应用先保存原图，再应用其识别结果。对局UUID、照片UUID和SHA-256将识别结果与实际图像关联。未知交点和未解出的角点保留各自的未知或未解出状态。追加着手前，必须得到稳定且合法的局面；不会根据最后一张照片重建漏掉的多手棋。

原生SQLite事务会检查预期修订号。观测按独立行存储，按限定条数分页读取；核心记录的观测数组为空。分析会标明对局、修订号、着手前缀、查询、引擎模型及评估值视角。迟到的回复不能替换另一对局或另一着手历史的反馈。重新打开中断的记录时，会保留记录并显示为暂停状态。

确认新着手需要不同的图像指纹。集成时要检查实际相机是否返回新帧。单凭盘面未变，无法判断是否发生了停一手。

### 界面范围

当前画面提供开始／结束、棋谱回放、逐局面反馈、候选手及变化、胜率趋势和配色主题。归档与恢复操作可通过原生API使用。画面的控件用于记录与复盘；导出已保存对局还需要单独的界面。英文打包调整见[源码版](source-edition.md#chinese)。
