# Player needs and prototype decisions

[English](#english) | [日本語](#japanese) | [中文](#chinese)

<a id="english"></a>

## Where the requirements came from

A teammate relayed Go-club requests to save records of games played on physical boards, correct those records and return to a selected move for later study. The project lead organised market research into phone recorders, dedicated cameras, electronic boards and review software. These comparisons raised a question for the prototype: when would a separate portable camera make recording easier than the player's current method?

The app reproduces and refines familiar recording and review functions. The camera proposal aims to work with ordinary boards, fit into a player's bag and let players use their phone for other tasks during play. Players' carrying, setup and phone-use requirements are still being investigated. The current Android app stays in the foreground while recording, with recognition and KataGo running on a computer.

## Questionnaire findings

As of 9 December 2026, the reviewed material comprised six responses: three paper questionnaires and three Google Forms responses. The questionnaire presented a phone camera with Baduk Cap, an external-camera concept and a dedicated recorder, with equipment and fee information. The camera concept used a hypothetical JPY 7,120 kit price, the player's own phone and an external power supply; optional AI analysis fees were undecided.

- Sharing records was selected in three responses. Automatic recording, reopening saved games, checking the score, understanding a move and tracking recurring mistakes were each selected in two. This question allowed multiple selections; one response was blank. It asked what respondents wanted added or improved in software.
- Four responses supplied numeric ratings for both methods. Phone-camera / external-camera ratings were 0/4, 0/7, 6/8 and 4/7 on a 0–10 suitability scale. Another respondent could not rate the phone method and rated the camera concept 10; one could rate neither.
- In the preferred-method question, two chose the phone method, one a dedicated recorder, one another method, one needed more information and one declined to answer. None chose the external-camera concept.
- Fitting equipment into a daily bag and reducing stand adjustment were each selected in three responses. Using the phone for other purposes appeared as a choice factor in one response. For total recurring software and service spending, three selected JPY 0/month, two JPY 1–299/month and one declined to answer.

These responses came from a small convenience sample. The contrast between ratings and choices guides the next conversations: ask players to show how they record and share a recent game, what the extra camera would change, and which equipment and price conditions affect their choice. Trials should compare preparation, carrying and reopening a saved game with each player's existing method.

## What feedback changed

The lead is responsible for identifying needs, defining the engineering workflow, designing the interaction and checking improvements. The lead narrowed the first app to Start/End, automatic recording, replay and per-position feedback, and requested automatic board-corner detection. Later player comments about faint colours, small candidate labels and hard-to-follow continuations led to larger A/B/C markers, numbered variations, selectable themes and more visible win-rate points.

The team has demonstrated the software with controlled JPEG sequences and real desktop KataGo analysis on an Android emulator. The portable camera still needs assembly and integration with a physical phone. The next trial will check frame freshness, framing, hands and captures through a complete game, alongside the practical setup and carrying questions. [Contributions](contributions.md) identifies the lead, teammates, AI assistance and upstream components.

<a id="japanese"></a>

## 日本語

### 要求の出発点

仲間が囲碁サークルから、実物の碁盤で打つ対局を記録し、棋譜を修正して、後から選んだ一手に戻って検討したいという要望を伝えました。プロジェクト担当者は、スマートフォンの記録アプリ、専用カメラ、電子碁盤、検討ソフトを市場調査しました。比較から、別に携帯するカメラが現在の方法より記録を楽にするのはどんな場合か、という試作上の問いが生まれました。

アプリは既存の記録・検討機能を再現して改良しています。カメラ案は通常の碁盤で使え、日常のかばんに入り、対局中にスマートフォンをほかの用途にも使えることを目指しています。携帯、設置、スマートフォン使用の要求は調査中です。現在のAndroidアプリは記録中に前面で動かし、認識とKataGoはパソコンで実行します。

### アンケート結果

2026年12月9日までに確認した回答は、紙のアンケートとGoogleフォームが各三件、計六件です。質問票は、スマートフォンのカメラとBaduk Cap、外付けカメラの構想、専用記録機について、機材と料金の情報を示しました。カメラ案は仮のキット価格7,120円、回答者のスマートフォン、外部電源を用いる条件で、任意のAI解析料金は未定でした。

- 棋譜の共有は三件で選ばれました。自動記録、保存棋譜を開く、目数の確認、一手の理由の理解、繰り返すミスの確認は、それぞれ二件でした。この設問は複数回答可で、一件は空欄でした。ソフトウェアに追加・改善してほしい機能を尋ねたものです。
- 両方の方式に数値を付けた回答は四件でした。0〜10の適合度で、スマートフォン方式／外付けカメラ方式は0/4、0/7、6/8、4/7でした。別の一件はスマートフォン方式を判断できずカメラ案を10とし、残る一件はどちらも判断できませんでした。
- 希望する方式では、スマートフォン方式が二件、専用記録機が一件、別の方法が一件、追加情報が必要が一件、回答しないが一件でした。外付けカメラ案を選んだ回答はありませんでした。
- 日常のかばんに入ることと、スタンド調整を減らすことは各三件で選ばれました。スマートフォンをほかの用途に使うことは、一件で選択理由に挙がりました。ソフト・サービス全体の継続支出上限は月0円が三件、月1〜299円が二件、回答しないが一件でした。

少数の、回答を得られた人を対象にした調査です。評価と選択の違いを次の聞き取りにつなげます。最近の一局をどう記録し共有したか、カメラが加わると何が変わるか、どの機材・価格条件が選択を左右するかを、実際のやり方を見せてもらって確認します。試用では、準備、携帯、保存した棋譜を開く操作を各人の現在の方法と比べます。

### 意見を受けて変えたこと

担当者はニーズ把握、処理のつなぎ方、操作設計、改善の確認を担当しています。初版を開始・終了、自動記録、再生、局面ごとの評価に絞り、碁盤の隅の自動検出を求めました。その後、色が薄い、候補表示が小さい、続きが分かりにくいという棋友の意見から、大きなA/B/C表示、番号付き変化図、テーマ選択、見やすい勝率点を採り入れました。

チームは、用意したJPEG画像列とパソコン上の実際のKataGo解析を使い、Androidエミュレーターでソフトウェアを動かしました。携帯型カメラの組立と実機スマートフォンへの接続はこれからです。次の試験では一局を通して、画像の新しさ、写る範囲、手や提子の影響を、設置・携帯の実際の負担とともに確認します。[分担](contributions.md#japanese)には、担当者、仲間、AIの助け、上流の部品を記しています。

<a id="chinese"></a>

## 中文

### 需求从哪里来

队友转达了围棋社的需求：保存实体对局、修正棋谱，之后回到所选一手继续研究。项目负责人组织市场调查，比较手机记谱、专用相机、电子棋盘与复盘软件。这些比较提出了原型需要回答的问题：独立携带一台相机，什么时候会比棋友现有的方法更方便？

App再现并改进已有的记谱、复盘功能。相机构想希望使用普通棋盘、装入日常背包，并让棋友在对局中将手机用于其他事情。携带、设置与手机使用要求仍在调查。目前Android记录时需保持前台，识别与KataGo在电脑运行。

### 问卷结果

截至2026年12月9日，核对材料包括六份回答：纸质问卷与Google Forms各三份。问卷在介绍设备和费用后，让回答者比较手机摄像头配Baduk Cap、外置相机构想和专用记谱器。相机构想采用假设的7,120日元套装价格、回答者自己的手机及外接电源；可选AI分析费用未定。

- 三份选择了共享棋谱。自动记录、重新打开保存棋谱、确认目数、理解一手的理由、查看反复出现的失误各有两份选择。此题可多选，一份未填，问的是希望软件增加或改善什么。
- 四份为两种方法都提供了数值评分。在0—10适合度尺度上，手机／外置相机分别为0/4、0/7、6/8、4/7。另一份无法评价手机方式、给相机构想10分；一份两种都无法判断。
- 首选方式中，两份选择手机，一份专用记谱器，一份其他办法，一份需要更多信息，一份不回答。无人选择外置相机构想。
- 装进日常背包、减少支架调整，各有三份选择。将手机用于其他用途在一份回答中被选为选择因素。软件和服务合计的持续支出上限，三份选择每月0日元，两份每月1—299日元，一份不回答。

这些回答来自小规模便利抽样。评分与选择的差别用于安排下一步交流：请棋友展示最近一局怎样记录和分享，独立相机会改变什么，哪些设备或价格条件影响选择。试用应将准备、携带、重新打开棋谱的操作与每位棋友现用方法比较。

### 反馈改变了什么

负责人负责发现需求、确定处理怎样衔接、设计交互并检查改进。首版缩小到开始、结束、自动记谱、回放及逐局面反馈，加入自动棋盘角点检测。此后，棋友关于颜色淡、候选标记小、后续难理解的意见，促成更大的A/B/C标记、编号变化图、可选主题和更醒目的胜率点。

团队已用按顺序输入的JPEG图片和真实桌面KataGo分析，在Android模拟器展示软件。便携相机仍需装配并接入实体手机。下一步会在完整对局中检查帧的新鲜度、取景、手与提子的影响，同时检查设置和携带的实际问题。[贡献说明](contributions.md#chinese)记录负责人、队友、AI帮助与上游组件的工作。
