# Validation and remaining device work

[English](#english) | [日本語](#japanese) | [中文](#chinese)

<a id="english"></a>

## Checks on this English source edition

The source edition was checked on the preparation Mac with Node.js v24.22.3, Python's standard-library test runner, Android build-tools 35.0.0, platform 35 and a local JDK.

| Check | Actual result and scope |
| --- | --- |
| JavaScript module syntax | The selected minimal-screen module closure parsed successfully. |
| Rules, recorder, analysis queue, theme and insight tests | 33 Node tests passed. They use constructed states, preference mocks and retained engine replies. |
| Retained history reply validation | Existing controlled-game b18 replies were accepted; altered input, model, perspective and final statistics were rejected. |
| Gateway protocol tests | 18 Python tests passed, using real loopback HTTP and a controlled Python engine process. They cover validation, cancellation, incomplete bodies, route/authentication checks and browser request projection. |
| Android compilation and signing | Resource compilation, Java compilation, DEX generation, alignment and signature verification passed for an isolated debug build. This source-edition APK was not installed. |

`VALIDATION.json` records the commands, versions and build identity. Generated logs and APKs are local build output and are excluded from the source manifest.

## Usage checks on 8 December 2026

The combined Python suite passed 64 tests. It checks offline prerequisite discovery, generated JPEGs, build startup, request validation, search-thread forwarding, cancellation and setup advice. The fixtures use package stubs, loopback HTTP and a controlled Python child process. The run used Python 3.15 with Pillow; the backend's recorded Python environment remains as described in [desktop setup](backend-setup.md).

The 33 JavaScript tests and retained-reply validation passed again, and the standalone recording example passed its 7 tests. Android source and assets remained unchanged during these usage improvements. Build checks exercised help, missing tools and output preservation; the earlier compilation result above belongs to the previous source check.

## Repository checks on 10 December 2026

From the release checkout, 71 Python tests, 33 JavaScript tests, retained-reply validation and the 7-test recording example passed. The added gateway checks cover invalid ports and backend URLs, unreadable or invalid token files, bind/save failures and non-ASCII authentication headers. All 15 application modules passed Node's syntax check. The Python fixtures used Python 3.15 with Pillow, loopback HTTP and a controlled engine process; full backend setup still uses the supported environment in the desktop guide.

Android source and assets are unchanged from the previous edition. This review ran no new inference, APK build or device trial. The preview remains the earlier emulator screenshot.

Source review also found that exhausting a game's photo allowance can produce the camera/computer connection warning. Distinguishing that capacity error in the app and checking the pause/recovery message on a device remain follow-up work.

## Documentation and example checks on 11 December 2026

From this checkout, the 33 JavaScript tests, retained-reply validation and the 7-test recording example passed. All 71 Python tests passed with Python 3.14 and Pillow 12.2.0. An initial run with Python 3.15 and no Pillow skipped the 11 real-JPEG fixtures. These are source and protocol checks; use the supported backend environment in [desktop setup](backend-setup.md) for model loading. No new model inference, APK build or physical-device trial was run.

## Existing application evidence

The original prototype was run on an Android API 35 ARM64 emulator. Controlled JPEG sequences passed through HTTP capture, automatic corners, Moku recognition, native SQLite, the app's analysis queue and real desktop KataGo b18. Saved four-move and capture-sequence games supplied per-turn results. Tests covered replay, stale replies, bounded analysis retry, interruption recovery and theme persistence. Source-image identities were retained with those checks.

The screenshot shows four played moves and a numbered KataGo continuation. The original theme build was checked with Android screenshots, saved-data comparisons and a force-stop/reopen cycle.

Earlier storage work checked a 3,390-observation empty-board record. Its timing log contains host-time gaps; continuous camera operation still needs a timed hardware trial.

## Next physical checks

- Assemble and identify the actual December camera parts; verify supply, firmware, endpoint, geometry, timing and disconnection behaviour in [Camera interface](camera-interface.md).
- Install a deliberately signed test build on the target physical phone. Confirm WebView capabilities, permissions, local network routing and memory behaviour while recording.
- Check JPEG freshness and stable-confirmation behaviour using the actual firmware. Repeated byte-identical responses may not satisfy distinct-fingerprint confirmation.
- Record a real complete game with hands, captures, glare and temporary missed views; compare saved moves and pauses against an independent reference. Report exact conditions and errors.
- Review the component terms before distributing a combined application and model package.

iPhone installation needs a separate iOS build and device trial.


<a id="japanese"></a>

## 日本語

### この英語ソース版のチェック

準備に使ったMac上で、Node.js v24.22.3、Python標準のテストランナー、Android build-tools 35.0.0、platform 35、ローカルJDKを使って確認しました。

| チェック | 実際の結果と範囲 |
| --- | --- |
| JavaScriptモジュールの構文 | 選んだ最小画面のモジュールとその依存モジュールを正常に解析できました。 |
| ルール、記録、解析キュー、テーマ、局面表示のテスト | Nodeの33件が合格。作成した状態、設定のモック、保存済みのエンジン応答を使っています。 |
| 保存済み履歴応答の検証 | 既存の制御した対局のb18応答を受け入れ、入力、モデル、視点、最終統計を改変したものを拒否しました。 |
| ゲートウェイのプロトコルテスト | Pythonの18件が合格。実際のループバックHTTPと制御したPythonエンジンプロセスを使い、検証、キャンセル、不完全な本文、経路・認証チェック、ブラウザー要求の変換を扱います。 |
| Androidのコンパイルと署名 | 独立したデバッグビルドで、リソースとJavaのコンパイル、DEX生成、配置の調整、署名検証に合格しました。このソース版のAPKはインストールしていません。 |

`VALIDATION.json`はコマンド、バージョン、ビルドの識別情報を記録しています。生成ログとAPKはローカルのビルド出力で、ソースの一覧から除いています。

### 2026年12月8日の使用手順チェック

Pythonの統合テスト64件に合格しました。オフラインでの必要ファイル・ツールの確認、生成JPEG、ビルド開始、要求検証、探索スレッド数の受け渡し、キャンセル、設定の案内を調べます。パッケージのスタブ、ループバックHTTP、制御したPython子プロセスを使っています。実行環境はPython 3.15とPillowで、バックエンドについて記録されたPython環境は[パソコン側の設定](backend-setup.md#japanese)を参照してください。

JavaScriptの33件と保存済み応答の検証が再び合格し、単独の記録例も七件に合格しました。この使用手順の改善中、Androidソースとアセットは変更していません。ビルドのチェックはヘルプ、ツール不足、既存出力の保護を扱います。上のコンパイル結果は、それ以前のソースチェックのものです。

### 2026年12月10日のリポジトリチェック

公開用チェックアウトから、Python71件、JavaScript33件、保存済み応答の検証、七件の記録例が合格しました。追加したゲートウェイのチェックは、不正なポートやバックエンドURL、読めない・不正なトークンファイル、バインド・保存失敗、非ASCIIの認証ヘッダーを扱います。アプリの15モジュールすべてがNodeの構文チェックを通りました。PythonのテストはPython 3.15、Pillow、ループバックHTTP、制御したエンジンプロセスで行い、バックエンド全体の設定には引き続きパソコン向けガイドの対応環境を使います。

Androidのソースとアセットは前版から変更していません。この確認では、新しい推論、APKビルド、実機試験は行っていません。プレビューは以前のエミュレーター画面です。

ソースの確認では、対局の写真保存上限に達した場合にも、カメラ・パソコンの接続警告が出ることが分かりました。この容量エラーをアプリで区別し、実機で一時停止・復帰の表示を確認する作業が残っています。

### 2026年12月11日の文書と例のチェック

このチェックアウトで、JavaScript33件、保存済み応答の検証、七件の記録例が合格しました。Python 3.14とPillow 12.2.0では、Python71件すべてに合格しました。最初のPython 3.15・Pillowなしの実行では、実際のJPEGを使う11件がスキップされました。これらはソースとプロトコルの確認です。モデルの読み込みには[パソコン側の設定](backend-setup.md#japanese)の対応環境を使ってください。新しいモデル推論、APKビルド、実機試験は行っていません。

### 既存アプリの記録

元の試作アプリはAndroid API 35 ARM64エミュレーターで動かしました。用意したJPEG画像列を、HTTP取得、自動角点検出、Moku認識、ネイティブSQLite、アプリの解析キュー、パソコン上の実際のKataGo b18へ通しました。保存した四手対局と提子を含む対局列では、各手の結果を取得しました。再生、古い応答、回数を制限した解析再試行、中断からの復帰、テーマの保存をテストし、元画像の識別情報を保持しました。

スクリーンショットは実際に打った四手とKataGoの番号付き変化図を示します。元のテーマ版は、Androidのスクリーンショット、保存データの比較、強制停止して開き直す操作で確認しました。

以前の保存処理では、空の碁盤を3,390回観測した記録をチェックしました。その時刻ログにはホスト側の時間の空きがあり、カメラの連続動作は時間を測る実物試験が必要です。

### 次の実物確認

- 12月の実際のカメラ部品を組み立てて識別し、[カメラ接続](camera-interface.md#japanese)に従い電源、ファームウェア、画像URL、幾何関係、時刻、切断時の動作を確認します。
- 試験用として署名したビルドを対象スマートフォンへ入れ、記録中のWebView機能、権限、ローカルネットワーク経路、メモリ動作を確認します。
- 実際のファームウェアでJPEGの新しさと安定確認を調べます。バイト単位で同じ応答が繰り返されると、異なる画像の指紋による確認を満たさない場合があります。
- 手、提子、反射、一時的な見逃しがある実際の一局を記録し、保存された着手と停止を独立した参照記録と比較します。条件と誤りを具体的に報告します。
- アプリとモデルをまとめて配布する前に、各部品の条件を確認します。

iPhoneへのインストールには、別途iOSビルドと実機試験が必要です。

<a id="chinese"></a>

## 中文

### 此英文源码版的检查

在准备所用Mac上，使用Node.js v24.22.3、Python标准测试运行器、Android build-tools 35.0.0、platform 35及本地JDK进行了检查。

| 检查 | 实际结果与范围 |
| --- | --- |
| JavaScript模块语法 | 选定最小画面及其依赖模块成功解析。 |
| 规则、记录器、分析队列、主题和局面信息测试 | 33项Node测试通过，使用构造状态、设置模拟对象与保留的引擎回复。 |
| 保留历史回复的验证 | 接受已有受控对局b18回复，拒绝修改输入、模型、视角或最终统计后的回复。 |
| 网关协议测试 | 18项Python测试通过，使用真实回环HTTP和受控Python引擎进程，覆盖验证、取消、不完整正文、路由与认证检查及浏览器请求转换。 |
| Android编译和签名 | 独立调试构建通过资源编译、Java编译、DEX生成、对齐和签名验证；此源码版APK未安装。 |

`VALIDATION.json`记录命令、版本与构建身份。生成日志和APK为本地构建输出，不包含在源码清单中。

### 2026年12月8日的使用检查

组合Python测试通过64项，检查离线必要条件发现、生成JPEG、构建启动、请求验证、搜索线程转发、取消和设置建议。测试使用包替身、回环HTTP及受控Python子进程，在Python 3.15与Pillow下运行。后端记录的Python环境仍以[电脑端设置](backend-setup.md#chinese)为准。

33项JavaScript测试和保留回复验证再次通过，独立记谱示例七项测试通过。这些使用改善没有改动Android源码与资源。构建检查涵盖帮助、缺少工具和保护已有输出；上方编译结果属于前一次源码检查。

### 2026年12月10日的仓库检查

在待发布检出目录中，71项Python测试、33项JavaScript测试、保留回复验证及七项记谱示例通过。新增网关检查涵盖无效端口和后端网址、无法读取或无效令牌文件、绑定和保存失败、非ASCII认证头。全部15个应用模块通过Node语法检查。Python测试使用Python 3.15、Pillow、回环HTTP与受控引擎进程；完整后端设置仍使用电脑端指南中的支持环境。

Android源码和资源与前版相同。本轮未运行新推理、APK构建或设备试验，预览仍为此前的模拟器截图。

源码复核还发现，用完一局的照片容量时也可能出现相机、电脑连接警告。App区分此容量错误，以及在设备上检查暂停和恢复提示，仍待处理。

### 2026年12月11日的文档与示例检查

在本检出目录中，33项JavaScript测试、保留回复验证及七项记谱示例通过。使用Python 3.14和Pillow 12.2.0时，71项Python测试全部通过。最初用Python 3.15且未安装Pillow运行时，跳过了11项真实JPEG测试。这些是源码与协议检查；加载模型时请使用[电脑端设置](backend-setup.md#chinese)中的支持环境。本轮未运行新模型推理、APK构建或实物设备试验。

### 已有App验证记录

原型曾在Android API 35 ARM64模拟器运行。按顺序输入的JPEG图像通过HTTP取图、自动角点、Moku识别、原生SQLite、App分析队列和电脑端真实KataGo b18。保存的四手棋局和提子序列提供逐手结果。测试涉及回放、过期回复、有限重试、中断恢复和主题持久化，保留原图身份。

截图显示四手实战落子和KataGo编号后续。原主题构建通过Android截图、保存数据比较，以及强制停止后重开检查。

此前保存工作检查了一份3,390次空盘观测记录。其时序日志含主机时间缺口；连续相机运行还需计时的硬件试验。

### 下一步实物检查

- 装配并确认12月实际相机部件，按[相机接口](camera-interface.md#chinese)核对供电、固件、图像入口、几何关系、时序及断线行为。
- 在目标实体手机安装明确签名的测试构建，检查记谱中的WebView能力、权限、本地网络路由和内存表现。
- 使用实际固件检查JPEG新鲜度和稳定确认行为。字节完全相同的重复回复可能无法满足不同图片指纹的确认条件。
- 记录有手部、提子、反光和临时漏拍的真实完整对局，将保存的手顺及暂停与独立参考记录比较，报告具体条件和错误。
- 分发组合App和模型包前，检查各组件条款。

iPhone安装需要单独的iOS构建和实机试验。
