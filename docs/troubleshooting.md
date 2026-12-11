# Recover a recording or analysis session

[English](#english) | [日本語](#japanese) | [中文](#chinese)

<a id="english"></a>

Keep the app's stored data while diagnosing a problem. The phone retains originals and game history; the separate computer performs recognition and KataGo analysis. Start with the symptom below.

| What you see | Check and next action |
| --- | --- |
| The computer service cannot start | Run `.venv/bin/python -B tools/check_setup.py` from the repository root, using the environment and binary/model paths selected for startup. Follow the missing-file or dependency action, then use the [backend commands](backend-setup.md) to check native libraries and model loading. |
| A missing Python package message | Activate the backend virtual environment and run `python -m pip install -r requirements-backend.txt` from the repository root. Start the services again to check that their native libraries load. |
| The gateway responds at `/health`, but analysis is unavailable | `/health` establishes that the gateway process is reachable. Check the recognition service terminal on port 8765 and the history executable/model settings on port 8766. They use separate KataGo sessions. |
| The phone cannot reach the computer | Use the computer's LAN address, put both on a reachable local network, and check firewall permissions. `127.0.0.1` on a phone is the phone itself. Android Emulator normally reaches its host through `10.0.2.2`. Keep the model service on loopback. |
| The gateway asks for a token | Enter the token printed by that gateway, or stored in its selected token file, in the app's Connection password field. Keep it out of screenshots and shared logs. |
| The camera response is rejected or times out | Use a direct local-network URL that returns status 200 and one complete JPEG for a GET request. The app disables redirects and sends no camera authentication headers; HTML pages and MJPEG streams cannot supply the expected snapshot. The mobile request has a total 20-second network deadline and an 8 MiB limit. Check a saved frame with the [local photo tool](input-checks.md). |
| Recording remains at zero moves | An empty starting board and an unchanged board do not add moves. A new move needs stable legal observations with distinct image fingerprints. A cached byte-identical snapshot cannot supply those samples. |
| The board is briefly unclear | Keep hands clear and wait for the next photo. If the unclear interval persists, recording pauses. Check framing, focus and glare before choosing Resume recording. |
| Photos stopped arriving | Restore the camera and computer connections. Use Reconnect or Resume recording once the view is clear. The existing record stays saved. |
| Recording pauses after switching apps | Acquisition pauses when the app becomes hidden. Keep it in the foreground while recording; return and choose Resume recording to continue the saved game. |
| Changes could not be followed | The app ends and saves that record when intermediate moves are missing. Start a new record after inspecting the board; do not fill in unseen moves by guessing. |
| Analysis is not ready yet | The app automatically retries failed analysis up to twice. Inspect the computer terminal if the problem persists; the history request times out after 30 seconds. Reconnect or Resume recording can requeue failed analysis. Increasing search threads keeps the same deadline. |
| The game could not be saved | Recording pauses. Check available phone storage, close and reopen the app, and review the restored game before resuming. Keep the app's stored data while diagnosing the failure. |
| The app reopens in Paused state | This is the saved interrupted recording. Review it, then Resume recording or End game. |

The current recording flow has no pass control. A photograph of an unchanged board cannot indicate whether a player passed. Target-phone and complete physical-camera game trials are still pending.

When asking for engineering help, include the action, the visible message, OS and Python versions, selected hardware backend, and whether a controlled example or physical camera was used. Redact tokens, private photos, LAN addresses and personal filesystem paths from shared logs.

<a id="japanese"></a>

## 日本語

問題を調べる間は、アプリに保存されたデータを保持してください。スマートフォンは原画像と棋譜を保持し、別のコンピューターが認識とKataGo解析を行います。以下の症状から確認してください。

| 症状 | 確認事項と次の操作 |
| --- | --- |
| コンピューター側のサービスが起動しない | 起動用に選択した環境と実行ファイル／モデルのパスを使い、リポジトリのルートで`.venv/bin/python -B tools/check_setup.py`を実行してください。不足するファイルや依存パッケージへの対処に従い、[バックエンドのコマンド](backend-setup.md#japanese)でネイティブライブラリとモデルの読み込みを確認します。 |
| Pythonパッケージの不足が表示される | バックエンド用の仮想環境を有効にして、リポジトリのルートで`python -m pip install -r requirements-backend.txt`を実行してください。サービスを再起動し、ネイティブライブラリが読み込まれるか確認します。 |
| ゲートウェイが`/health`に応答するが、解析を利用できない | `/health`はゲートウェイのプロセスに到達できることを確認します。ポート8765の認識サービスのターミナルと、ポート8766の着手履歴解析用の実行ファイル／モデル設定を確認してください。それぞれ別のKataGoセッションを使います。 |
| スマートフォンからコンピューターに接続できない | コンピューターのLANアドレスを使い、両方を相互に到達可能なローカルネットワークに置いて、ファイアウォールの許可を確認してください。スマートフォン上の`127.0.0.1`はスマートフォン自身です。Android Emulatorは通常`10.0.2.2`経由でホストに接続します。モデルサービスはループバックで待ち受けてください。 |
| ゲートウェイがトークンを求める | ゲートウェイが表示したトークン、または選択したトークンファイルに保存された値を、アプリのConnection password欄に入力してください。スクリーンショットや共有ログに含めないでください。 |
| カメラの応答が拒否される、またはタイムアウトする | GETリクエストにステータス200と完全なJPEG1枚を返す、ローカルネットワーク内の直接URLを使ってください。アプリはリダイレクトを無効にし、カメラの認証ヘッダーを送りません。HTMLページとMJPEGストリームでは、期待するスナップショットを提供できません。モバイル側のリクエストはネットワーク処理全体の期限が20秒、上限が8 MiBです。保存したフレームを[ローカル写真ツール](input-checks.md#japanese)で確認してください。 |
| 記録が0手のまま | 空の開始盤面や変化のない盤面では、着手は追加されません。新しい着手には、異なる画像フィンガープリントを持つ、安定した合法な観測が必要です。バイト列が同一のキャッシュ済みスナップショットでは、その観測を得られません。 |
| 盤面が一時的に不鮮明 | 手を盤面から離し、次の写真を待ってください。不鮮明な状態が続くと記録は一時停止します。画角、ピント、反射を確認してからResume recordingを選んでください。 |
| 写真が届かなくなった | カメラとコンピューターへの接続を復旧してください。盤面が明瞭になったら、ReconnectまたはResume recordingを使います。既存の記録は保存されたままです。 |
| アプリを切り替えると記録が一時停止する | アプリが非表示になると取得は一時停止します。記録中はアプリを前面に保ち、続けるには戻ってResume recordingを選んでください。保存済みの対局を継続できます。 |
| 盤面の変化を追えなかった | 途中の着手が欠けると、アプリはその記録を終了して保存します。盤面を確認してから新しい記録を始めてください。見ていない着手を推測して補わないでください。 |
| 解析がまだ用意されていない | アプリは失敗した解析を自動で最大2回再試行します。問題が続く場合はコンピューターのターミナルを確認してください。着手履歴のリクエストは30秒でタイムアウトします。ReconnectまたはResume recordingで、失敗した解析を再びキューに入れられます。探索スレッドを増やしても期限は変わりません。 |
| 対局を保存できなかった | 記録は一時停止します。スマートフォンの空き容量を確認し、アプリを閉じて開き直し、復元された対局を確認してから再開してください。原因を調べる間はアプリに保存されたデータを保持してください。 |
| アプリを開き直すとPaused状態になる | 保存された中断中の記録です。内容を確認してからResume recordingまたはEnd gameを選んでください。 |

現在の記録フローには、パスの操作項目がありません。変化のない盤面の写真では、対局者がパスしたかどうかを示せません。対象のスマートフォンと実物カメラを使う、対局全体の試験はまだ実施していません。

技術支援を依頼する際は、操作内容、表示されたメッセージ、OSとPythonのバージョン、選択したハードウェアバックエンド、制御された例と実物カメラのどちらを使ったかを添えてください。共有ログからは、トークン、非公開写真、LANアドレス、個人のファイルシステムパスを伏せてください。

<a id="chinese"></a>

## 中文

排查问题时保留应用已存数据。手机保留原图与棋谱；另一台电脑执行识别和KataGo分析。请从以下症状开始检查。

| 现象 | 检查及下一步操作 |
| --- | --- |
| 电脑服务无法启动 | 在仓库根目录，使用选定的启动环境及可执行文件／模型路径运行`.venv/bin/python -B tools/check_setup.py`。按缺失文件或依赖的提示处理，再用[后端命令](backend-setup.md#chinese)检查原生库及模型加载。 |
| 提示缺少Python包 | 激活后端虚拟环境，在仓库根目录运行`python -m pip install -r requirements-backend.txt`。重新启动服务，检查原生库是否加载。 |
| 网关在`/health`有响应，但分析不可用 | `/health`确认网关进程可达。检查8765端口识别服务的终端，以及8766端口的历史分析可执行文件／模型设置。两者使用独立KataGo会话。 |
| 手机无法连接电脑 | 使用电脑的局域网地址，让两者处于可互相访问的本地网络，并检查防火墙权限。手机上的`127.0.0.1`指手机自身。Android Emulator通常通过`10.0.2.2`访问宿主机。模型服务保持监听环回地址。 |
| 网关要求token | 将该网关打印或保存在所选token文件中的token输入应用的Connection password栏。不要将其放入截图和共享日志。 |
| 相机响应被拒绝或超时 | 使用本地网络中的直接URL，向GET请求返回状态200和一张完整JPEG。应用禁用重定向，不发送相机认证头；HTML页面与MJPEG流无法提供所需快照。移动端请求的总网络期限为20秒，大小上限8 MiB。用[本地照片工具](input-checks.md#chinese)检查已存帧。 |
| 记录一直为零手 | 空棋盘起始局面与未变化的棋盘不会增加着手。新着手需要具有不同图像指纹的稳定合法观测。缓存中逐字节相同的快照无法提供这些样本。 |
| 棋盘短暂不清晰 | 将手移开，等待下一张照片。不清晰状态持续时，记录会暂停。选择Resume recording前检查取景、对焦及反光。 |
| 不再收到照片 | 恢复相机和电脑连接。画面清晰后使用Reconnect或Resume recording。已有记录仍会保留。 |
| 切换应用后记录暂停 | 应用隐藏时会暂停采集。记录期间保持前台；返回后选择Resume recording继续已保存的对局。 |
| 无法跟上局面变化 | 中间着手缺失时，应用会结束并保存该记录。检查棋盘后开始新记录；不要猜测补入未观察到的着手。 |
| 分析尚未就绪 | 应用会对失败的分析自动重试，最多两次。问题持续时检查电脑终端；历史请求在30秒后超时。Reconnect或Resume recording可以将失败分析重新加入队列。增加搜索线程不会改变期限。 |
| 对局无法保存 | 记录会暂停。检查手机可用存储空间，关闭并重开应用，查看恢复的对局后再继续。排查失败原因时保留应用已存数据。 |
| 应用重开后显示Paused状态 | 这是保存的中断记录。查看后选择Resume recording或End game。 |

当前记录流程没有停一手控件。盘面未变的照片无法表明棋手是否停了一手。目标手机及完整实物相机整盘试用仍待进行。

请求工程帮助时，请提供操作、可见消息、操作系统和Python版本、所选硬件后端，并说明使用的是受控示例还是实物相机。共享日志中应隐去token、私密照片、局域网地址及个人文件系统路径。
