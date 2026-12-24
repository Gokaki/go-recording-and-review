# Mobile trials · 2026-12-24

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

I set the recording and review requirements, organised the questionnaire, compared camera options and tested the prototypes on a physical board. I specified two local tools so we could save a session once and replay the same input on each phone. AI assisted with implementation, code review and testing. Teammates brought feedback from a Go club, experience as players and a plan for the camera electronics. [Design decisions and contributions](contributions.md)

### Next trial

We will test corner alignment, captures and starts from crowded boards against independently recorded games. A desktop comparison on 66 photographs reduced the median number of uncertain intersections from 13 to zero by changing the grid coordinates. We still need to check each move against the reference record. In club trials we want to see whether players can set up the camera unaided, finish a game without watching the phone and find a position afterwards. We will ask which recording method they would use again. [Questionnaire findings](project-background.md)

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

私は記録と検討の操作を設計し、アンケートの取りまとめ、カメラの比較、実際の碁盤を使った試験を担当しました。同じ対局を両端末で繰り返し検証できるよう、撮影用と再生試験用のツールの仕様も決めました。実装、コードの確認、試験には AI を活用しました。メンバーは囲碁部で聞いた要望と対局者としての経験を共有し、カメラの電子回路を検討しました。[設計の経緯と分担](contributions.md#japanese)

### 次の試用で確かめること

パソコンで同じ66枚を使い、盤の四隅の座標を変えると、判定できない交点数の中央値が13から0に減りました。次は別途記録した棋譜と一手ずつ照合し、盤の位置ずれ、石を取る場面、石の多い局面からの記録を検証します。囲碁部での試用では、自分で設置できるか、スマートフォンを気にせず打てるか、終局後に見たい局面を探せるかを確認し、次も使いたい記録方法を尋ねます。[アンケート結果](project-background.md#japanese)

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

我确定了记谱与复盘的操作方式，组织问卷、比较相机方案，并在实体棋盘上测试。我还设计了本地采集和手机回放工具的操作流程，让同一组照片可以在两台手机上反复测试。AI 协助实现代码、查错和执行测试。队友带来了围棋社的反馈和对局经验，并参与相机电路方案设计。[设计决策与分工](contributions.md#chinese)

### 下一轮试用

在电脑上用相同的 66 张照片做对照，只改变棋盘定位坐标，每张照片中无法判定的交叉点数中位数就从 13 降到了 0。下一步会与独立记录的棋谱逐手核对，重点测试机位偏移、提子和从密集盘面开始记谱。计划请围棋社的棋手自行摆放设备，观察他们能否专心下完整局、赛后找到想看的局面，再询问下次愿意用哪种方式记谱。[问卷结果](project-background.md#chinese)
