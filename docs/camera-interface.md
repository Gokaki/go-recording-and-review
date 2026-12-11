# Questions for the first camera-to-app integration

[English](#english) | [日本語](#japanese) | [中文](#chinese)

<a id="english"></a>

The app saves each complete JPEG privately and submits it to the computer for recognition. Confirm the interface below with the camera hardware member, then test it against the assembled camera's firmware.

| Item | Current evidence | Confirmation or physical check |
|---|---|---|
| Exact assembly | 20970 baseboard, original ESP-WROOM-32, OV2640-F0524A and USB-to-TTL adapter appear in the current plan. | Confirm received revisions, camera connector, module markings and what the baseboard kit includes. Do not substitute a different ESP32-CAM board or module suffix without agreement. |
| Power and programming | The plan proposes 5 V input for the assembly. | Confirm the assembled input connector, regulator path, USB-to-TTL logic levels, programming procedure and actual current requirement. Do not apply an assembly input voltage directly to the bare module. |
| Network | The plan includes wireless image transfer. | Confirm access-point or router mode, connection sequence, address discovery and whether the phone can reach both the camera and the computer gateway. |
| Snapshot response | The app sends an HTTP(S) GET to a local-network address and expects status 200 with one complete JPEG. Redirects are disabled. | Confirm a direct snapshot URL, complete response boundaries and status when a frame is unavailable. The app sends no camera authentication headers and rejects credentials embedded in the URL. Agree on a compatible endpoint if the firmware requires authentication. HTML pages and MJPEG streams cannot supply the expected snapshot. |
| Image geometry | The plan does not give output dimensions, crop or orientation. | Record actual width, height, rotation, mirror state and whether these remain constant. Recognition coordinates must refer to the saved original image. |
| Optics and lighting | The planned sensor is OV2640-F0524A. Historical OV5647 framing calculations concern another lens. | Check focus, all outer intersections, stone appearance, hand occlusion, glare and exposure on a real board at the intended mounting height. |
| Image quality and size | No JPEG quality or byte budget is specified in the plan. | Measure representative complete frames. Check compatibility with the app's documented byte and request-time limits without assuming that compressed file size alone predicts recognition quality. |
| Timing | The app captures and recognises one image before requesting the next, with a minimum loop interval of 700 ms. Each camera request has a total network deadline of 20 seconds. The firmware's frame cadence is not specified. | Measure time between completed frames and confirm that successive snapshots are fresh. The recorder needs distinct image fingerprints to confirm a new move. The app currently stores local receipt time and no camera capture timestamp; agree on a timestamp interface if the firmware provides one. |
| Disconnection | No camera-side recovery or image cache is specified. | Confirm whether the firmware caches images on an SD card. Interrupt and restore the connection during a controlled trial; record which images were saved and whether the game must pause for review. |
| Mount and loaded operation | Assembly size and height are estimates; older CAD has a different electronics envelope. | Measure received parts, connectors and cable exits before deciding enclosure fit. Check tilt, vibration, power stability, temperature and wireless operation with the enclosure closed. |

Record the firmware version, assembly revision, actual endpoint, test conditions and original-image hashes during the trial. Use [the photo checker](input-checks.md) for file decoding and size checks before testing recognition.

<a id="japanese"></a>

## 日本語

アプリは完全なJPEGを1枚ずつ非公開領域に保存し、認識のためにコンピューターへ送ります。カメラのハードウェア担当者と以下のインターフェースを確認し、組み立てたカメラのファームウェアに対して試験してください。

| 項目 | 現時点の根拠 | 確認または実物での検査 |
|---|---|---|
| 実際の構成 | 現在の計画には20970ベースボード、オリジナルのESP-WROOM-32、OV2640-F0524A、USB-to-TTLアダプターがあります。 | 届いた部品のリビジョン、カメラコネクター、モジュールの刻印、ベースボードキットの同梱物を確認します。合意なしに別のESP32-CAMボードや型番末尾の異なるモジュールへ置き換えないでください。 |
| 電源と書き込み | 計画では、組立品への入力を5 Vとしています。 | 組立品の入力コネクター、レギュレーターを通る電源経路、USB-to-TTLの論理レベル、書き込み手順、実際に必要な電流を確認します。組立品への入力電圧を、単体モジュールへ直接加えないでください。 |
| ネットワーク | 計画には無線による画像転送があります。 | アクセスポイントモードかルーター経由か、接続順序、アドレスの取得方法、スマートフォンがカメラとコンピューター側ゲートウェイの両方に到達できるかを確認します。 |
| スナップショットの応答 | アプリはローカルネットワークのアドレスへHTTP(S) GETを送り、ステータス200と完全なJPEG1枚を期待します。リダイレクトは無効です。 | スナップショットの直接URL、完全な応答の区切り、フレームが取得できない場合のステータスを確認します。アプリはカメラの認証ヘッダーを送らず、URLに埋め込まれた認証情報を拒否します。ファームウェアが認証を要求する場合は、対応可能なエンドポイントを合意してください。HTMLページやMJPEGストリームでは、期待するスナップショットを提供できません。 |
| 画像の寸法と向き | 計画には出力寸法、切り抜き、向きの記載がありません。 | 実際の幅、高さ、回転、左右反転の有無と、それらが一定かを記録します。認識座標は保存した原画像に対応する必要があります。 |
| 光学系と照明 | 計画中のセンサーはOV2640-F0524Aです。過去のOV5647の画角計算は別のレンズに関するものです。 | 想定する取付高さで、実物の盤上のピント、外周の全交点、石の写り方、手による遮蔽、反射、露出を確認します。 |
| 画質とサイズ | 計画にはJPEGの品質設定やバイト数の予算がありません。 | 代表的な完全フレームを測定します。圧縮ファイルのサイズだけで認識品質を予測せず、アプリの文書にあるバイト数とリクエスト時間の制限に適合するか確認します。 |
| タイミング | アプリは1枚の画像を取得して認識した後、次の画像を要求します。ループの最小間隔は700 msです。各カメラリクエストのネットワーク処理全体の期限は20秒です。ファームウェアのフレーム更新間隔は未指定です。 | フレームの受信完了間隔を測り、連続したスナップショットが新しいものか確認します。新しい着手の確定には、異なる画像フィンガープリントが必要です。現在のアプリはローカルの受信時刻を保存し、カメラの撮影タイムスタンプは保存しません。ファームウェアが撮影時刻を提供する場合は、そのインターフェースを合意してください。 |
| 切断 | カメラ側の復旧処理や画像キャッシュは未指定です。 | ファームウェアがSDカードに画像をキャッシュするか確認します。条件を管理した試験で接続を切断・復旧し、どの画像が保存されたか、確認のため対局の記録を一時停止する必要があるかを記録します。 |
| 取付部と実装状態での動作 | 組立品の大きさと高さは見積もりで、以前のCADは電子部品の占有範囲が異なります。 | 筐体への収まりを判断する前に、届いた部品、コネクター、ケーブル出口を測定します。筐体を閉じた状態で、傾き、振動、電源の安定性、温度、無線動作を確認します。 |

試験では、ファームウェアのバージョン、組立品のリビジョン、実際のエンドポイント、試験条件、原画像のハッシュを記録してください。認識を試す前に、[写真チェッカー](input-checks.md#japanese)でファイルのデコードとサイズを確認してください。

<a id="chinese"></a>

## 中文

应用将每张完整JPEG私密保存，并提交到电脑识别。请与相机硬件成员确认以下接口，再针对组装相机的固件进行测试。

| 项目 | 当前依据 | 待确认或实物检查 |
|---|---|---|
| 确切组装配置 | 当前方案包含20970底板、原版ESP-WROOM-32、OV2640-F0524A及USB-to-TTL适配器。 | 确认收到的版本、相机连接器、模块标识及底板套件包含的物品。未经协商，不要换成其他ESP32-CAM板或后缀不同的模块。 |
| 供电与烧录 | 方案提出向组装电路输入5 V。 | 确认组装后的输入接口、稳压路径、USB-to-TTL逻辑电平、烧录流程及实际电流需求。不要将组装电路的输入电压直接加到裸模块上。 |
| 网络 | 方案包含无线图像传输。 | 确认使用接入点还是路由器模式、连接顺序、地址发现方式，以及手机能否同时访问相机和电脑网关。 |
| 快照响应 | 应用向本地网络地址发送HTTP(S) GET，要求状态200及一张完整JPEG。已禁用重定向。 | 确认直接快照URL、完整响应边界及无可用帧时的状态。应用不发送相机认证头，并拒绝URL中嵌入的凭据。若固件要求认证，需商定兼容端点。HTML页面和MJPEG流无法提供所需快照。 |
| 图像几何 | 方案未给出输出尺寸、裁剪或方向。 | 记录实际宽、高、旋转、镜像状态及其是否保持不变。识别坐标必须对应已保存原图。 |
| 光学与照明 | 计划使用OV2640-F0524A传感器。历史OV5647取景计算针对另一镜头。 | 在预定安装高度，用真实棋盘检查对焦、全部外侧交点、棋子外观、手部遮挡、反光及曝光。 |
| 图像质量与大小 | 方案未指定JPEG质量或字节预算。 | 测量有代表性的完整帧。检查是否符合应用文档中的字节和请求时间限制，不要假定仅凭压缩文件大小就能预测识别质量。 |
| 时序 | 应用采集并识别一张图像后才请求下一张，循环最短间隔为700 ms。每次相机请求的总网络期限为20秒。固件帧更新节奏尚未指定。 | 测量完整帧的完成间隔，并确认连续快照是新帧。记录器需要不同的图像指纹才能确认新着手。应用目前保存本地接收时间，不保存相机拍摄时间戳；若固件提供拍摄时间戳，需商定接口。 |
| 断线 | 未指定相机端恢复行为或图像缓存。 | 确认固件是否将图像缓存在SD卡上。在受控试用中中断并恢复连接，记录保存了哪些图像，以及是否必须暂停对局记录以供检查。 |
| 安装与装配运行 | 组装尺寸和高度是估计值；旧CAD的电子件占用空间不同。 | 判断外壳适配前，测量到货零件、连接器及线缆出口。外壳闭合时检查倾斜、振动、供电稳定性、温度及无线运行。 |

试用时记录固件版本、组装版本、实际端点、测试条件和原图哈希。在测试识别前，用[照片检查工具](input-checks.md#chinese)检查文件解码与大小。
