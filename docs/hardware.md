# Camera hardware and integration status

[English](#english) | [日本語](#japanese) | [中文](#chinese)

<a id="english"></a>

The team's camera hardware member proposed a small external camera to photograph ordinary Go boards while the phone displays the recording and review. The December plan identifies an aitendo 20970 camera baseboard, the original ESP-WROOM-32 module listed as product 15730, an OV2640-F0524A camera listed as product 20977, and a USB-to-TTL programming adapter.

The plan proposes a 5 V supply input and an electronic assembly approximately 40 × 27 mm, probably below 30 mm high. These are planning estimates. The supply input refers to the proposed assembled circuit; the bare module's supply and signal levels require their own specifications and wiring checks. Hardware selection, wiring and firmware are the camera member's responsibility.

The software receives one complete JPEG per HTTP request. Android saves the original image before the computer detects corners and recognises stones. The app checks successive positions against the game history, sends confirmed histories to the local KataGo service and saves the analysis for review. Confirm this JPEG interface with the camera member when preparing the firmware.

Application checks have used controlled HTTP image sources and saved or generated board images. Integration with the proposed camera's actual firmware, power supply, optics and wireless behaviour remains a physical test. The snapshot URL, image dimensions and orientation, JPEG quality, acquisition timing, network mode and behaviour after a disconnection must be confirmed with the camera hardware member.

Earlier mechanical work includes editable mounts and enclosures, manufacturing exports and geometric checks for a November ROCK 3A design. Measure the received ESP32 parts and connector clearances before adapting that CAD. Check framing, movement, power and wireless operation with the assembled camera in its mount.

## Responsibilities

The student project lead is responsible for needs discovery, the engineering workflow, interaction requirements, technical choices and checking improvements. AI helps with CAD modelling, writing and checking code, and recording checks. The camera hardware member supplied the current electronics and firmware plan. Interface questions and physical test requirements have been documented for coordination.

## Hardware source references

The hardware proposal is recorded in a two-page team camera plan received on 1 December 2026 and reconfirmed on 3 December. The plan and its drawings are retained privately.

Check component identifiers on the seller's pages: [camera baseboard 20970](https://www.aitendo.com/product/20970), [ESP-WROOM-32 listing 15730](https://www.aitendo.com/product/15730), and [OV2640-F0524A listing 20977](https://www.aitendo.com/product/20977). Confirm current stock and prices before ordering.

<a id="japanese"></a>

## 日本語

チームのカメラハードウェア担当者は、通常の囲碁盤を撮影する小型の外付けカメラを提案しました。スマートフォン側で記録と検討を表示します。12月の計画では、aitendo 20970カメラベースボード、商品15730として掲載されたオリジナルのESP-WROOM-32モジュール、商品20977のOV2640-F0524Aカメラ、USB-to-TTL書き込みアダプターを挙げています。

計画では、電源入力を5 V、電子回路の組立品を約40 × 27 mm、高さはおそらく30 mm未満としています。これらは計画段階の見積もりです。電源入力は提案中の組立回路への入力を指します。単体モジュールの電源・信号レベルには、それぞれ仕様と配線の確認が必要です。ハードウェアの選定、配線、ファームウェアはカメラ担当者が担います。

ソフトウェアはHTTPリクエストごとに完全なJPEGを1枚受け取ります。Androidが原画像を保存した後、コンピューターが隅を検出し、石を認識します。アプリは連続する局面を棋譜と照合し、確定した着手履歴をローカルのKataGoサービスへ送り、解析を検討用に保存します。ファームウェアの準備時に、カメラ担当者とこのJPEGインターフェースを確認してください。

アプリの確認では、制御されたHTTP画像ソースと、保存済みまたは生成した盤面画像を使っています。提案中のカメラの実際のファームウェア、電源、光学系、無線動作との接続は、実物での試験が必要です。スナップショットのURL、画像の寸法と向き、JPEG品質、取得タイミング、ネットワークモード、切断後の動作は、カメラハードウェア担当者との確認が必要です。

以前の機構設計には、11月のROCK 3A構成に向けた編集可能な取付部と筐体、製作用の書き出しデータ、形状の確認があります。そのCADを適用する前に、届いたESP32部品とコネクターの余裕を測定してください。カメラを取付部に組み込んだ状態で、画角、動き、電源、無線動作を確認してください。

### 役割分担

学生のプロジェクト責任者は、ニーズの把握、工程の組み立て、操作上の要件、技術的な選択、改善の確認を担います。AIはCADモデリング、コードの作成と確認、検査結果の記録を支援します。カメラハードウェア担当者が、現在の電子回路とファームウェアの計画を提示しました。連携のため、インターフェースに関する質問と実物試験の要件を文書化しています。

### ハードウェアの参照資料

ハードウェア案は、2026年12月1日に受領し、12月3日に再確認した2ページのチームカメラ計画に記録されています。計画と図面は非公開で保管しています。

販売店のページで部品番号を確認してください：[カメラベースボード20970](https://www.aitendo.com/product/20970)、[ESP-WROOM-32の掲載15730](https://www.aitendo.com/product/15730)、[OV2640-F0524Aの掲載20977](https://www.aitendo.com/product/20977)。注文前に現在の在庫と価格を確認してください。

<a id="chinese"></a>

## 中文

团队的相机硬件成员提出使用小型外置相机拍摄普通围棋盘，由手机显示记录与复盘。12月方案列出了aitendo 20970相机底板、商品15730所列的原版ESP-WROOM-32模块、商品20977所列的OV2640-F0524A相机及USB-to-TTL烧录适配器。

方案提出5 V供电输入，电子组件组装后约40 × 27 mm，高度可能低于30 mm。这些是规划估计。供电输入指拟议组装电路的输入；裸模块的供电和信号电平需要分别核对规格与接线。硬件选型、接线及固件由相机成员负责。

软件每次HTTP请求接收一张完整JPEG。Android保存原图后，由电脑检测角点并识别棋子。应用将连续局面与棋谱核对，把确认后的着手历史发送给本地KataGo服务，并保存分析供复盘使用。准备固件时，请与相机成员确认此JPEG接口。

应用检查使用了受控HTTP图像源和已保存或生成的棋盘图像。与拟用相机实际固件、供电、光学及无线行为的集成，仍需实物测试。快照URL、图像尺寸与方向、JPEG质量、采集时序、网络模式及断线后的行为，都必须与相机硬件成员确认。

早期机械工作包含针对11月ROCK 3A设计的可编辑支架与外壳、制造导出文件及几何检查。改用这些CAD前，请测量收到的ESP32零件和连接器间隙。在相机装入支架后，检查取景、移动、供电及无线运行。

### 职责

学生项目负责人负责发现需求、安排工程流程、提出交互要求、作出技术选择并检查改进。AI协助CAD建模、编写与检查代码及记录检查。相机硬件成员提供了当前电子件与固件方案。为协作已记录接口问题和实物测试要求。

### 硬件来源资料

硬件提案记录在团队的两页相机方案中，该方案于2026年12月1日收到，并于12月3日再次确认。方案和图纸私密保留。

请在卖方页面核对组件编号：[相机底板20970](https://www.aitendo.com/product/20970)、[ESP-WROOM-32商品15730](https://www.aitendo.com/product/15730)及[OV2640-F0524A商品20977](https://www.aitendo.com/product/20977)。下单前确认当前库存与价格。
