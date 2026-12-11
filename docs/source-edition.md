# Source edition and demonstrated APK

[English](#english) | [日本語](#japanese) | [中文](#chinese)

<a id="english"></a>

The demonstrated Android prototype was checked on 7 December 2026. Its APK is retained in local review material. Identity:

| Item | Value |
| --- | --- |
| APK size | 273,647 bytes |
| APK SHA-256 | `96c087a8799d6cd1b5c5cfc82951ad621da31b3552d7dc080344f86d31c9b1e6` |
| DEX SHA-256 | `7398119ec9cabbbbe53672a9d61fcfa1d9717702931c9f4ce9a90a5ec37155f5` |
| Platform evidence | Android API 35 ARM64 emulator |
| Original fixed build-input set | 52 files; source hashes were compared with the retained fixed-source manifest |

This repository is an English source edition derived from those Android inputs and the current desktop adapters. Its independently compiled APK has a different identity and test key. The retained screenshot shows the demonstrated app, which supports Chinese, Japanese and English. Application UI text and native fixed messages in the source edition are English; the documentation is also available in Japanese and Chinese.

## Packaging changes

- Keep the minimal-screen runtime and its actual ES-module dependency closure. Omit inactive legacy pages, dictionaries and unused browser recognition assets from the new source package. The original files remain in local review storage.
- Translate the HTML labels and native fixed messages to English; retain element IDs and bridge method signatures. Remove the Chinese and Japanese message dictionaries. Set the remaining insight formatter and fallback to English.
- Point `tools/history_gateway.py` at `backend/acquisition/` within the repository. Preserve the selected backend's relative layout and keep model weights separate.
- Restrict the copied local server to its current analyse, recognise and corner routes. Its obsolete bookmark routes are disabled; use the retained trained configuration as its default configuration path.
- Give the Android build script a new output directory and independent debug key per invocation, unless an existing test keystore is explicitly supplied.
- Adapt the insight tests' text expectations to English. Keep the remaining selected tests and retained controlled-game engine receipt unchanged.
- Add project, configuration and validation documents.
- Keep the upstream hand-model README text and redirect its relative references to the pinned upstream tree. Example media are linked rather than copied.

`SOURCE_MANIFEST.json` retains the file identities recorded when this English source package was prepared. The Git history preserves earlier published versions and later documentation changes.

## Source selection

The Android tree includes capture and cancellation, original-image storage, legacy and incremental storage support, preferences, and the Java SQLite, archive and restore implementations used by the build.

The desktop source includes the mobile HTTP gateway, history adapter, automatic corner and recognition routes, Moku adapters, hand detection wrappers, OpenCV Zoo Python adapters and recorded model configuration. Start it with the commands in [desktop setup](backend-setup.md). The local server provides the mobile API routes; older browser pages and bookmark modules remain in the original project.

Current camera parts and integration work are described in [Hardware](hardware.md). Team drawings, questionnaire responses and other private material remain in local project records; supply model weights separately.


<a id="japanese"></a>

## 日本語

デモに使ったAndroid試作アプリは2026年12月7日に確認しました。APKはローカルの確認資料に保管しています。

| 項目 | 値 |
| --- | --- |
| APKのサイズ | 273,647 bytes |
| APK SHA-256 | `96c087a8799d6cd1b5c5cfc82951ad621da31b3552d7dc080344f86d31c9b1e6` |
| DEX SHA-256 | `7398119ec9cabbbbe53672a9d61fcfa1d9717702931c9f4ce9a90a5ec37155f5` |
| 動作確認の環境 | Android API 35 ARM64エミュレーター |
| 当時のビルド入力一式 | 52ファイル。保存済みの入力ソース一覧とハッシュを比較。 |

このリポジトリは、それらのAndroid入力と現在のパソコン側アダプターから作った英語ソース版です。別途コンパイルしたAPKは識別情報も試験鍵も異なります。保存済みのスクリーンショットは、中国語、日本語、英語に対応したデモアプリのものです。ソース版のアプリ文言とネイティブ側の固定メッセージは英語で、説明文書は日本語と中国語でも提供しています。

### パッケージにした際の変更

- 最小画面の実行コードと、実際に依存するESモジュール一式を残しました。使っていない旧ページ、辞書、ブラウザー認識用アセットは新ソースパッケージから外しました。元ファイルはローカルの確認用保管場所に残しています。
- HTMLラベルとネイティブ側の固定メッセージを英語にし、要素IDとブリッジメソッドの引数・戻り値の形を保ちました。中国語・日本語のメッセージ辞書を除き、残る局面情報の整形と代替表示を英語にしました。
- `tools/history_gateway.py`からリポジトリ内の`backend/acquisition/`を参照するようにしました。選んだバックエンドの相対配置を保ち、モデルの重みは分離しています。
- コピーしたローカルサーバーを、現在の解析、認識、角点の経路に絞りました。旧ブックマーク経路は無効化し、保存済みの学習設定を既定の設定パスとしました。
- Androidビルドスクリプトは、既存の試験キーストアを明示しない限り、実行ごとに新しい出力先と独立したデバッグ鍵を用います。
- 局面情報テストの期待文言を英語へ合わせました。それ以外の選定テストと、保存済みの制御した対局のエンジン記録は変更していません。
- プロジェクト、設定、検証の説明を追加しました。
- 上流の手検出モデルREADMEの原文を保ち、相対参照を固定した上流ツリーへ向けました。例のメディアはコピーせずリンクしています。

`SOURCE_MANIFEST.json`は、この英語ソースパッケージを準備した際のファイル識別情報を残しています。Git履歴に以前の公開版と、その後の文書変更を保持しています。

### 選んだソース

Android側には画像取得とキャンセル、原画像保存、従来と増分の保存処理、設定、およびビルドで使うJavaのSQLite・アーカイブ・復元実装を含みます。

パソコン側にはモバイルHTTPゲートウェイ、履歴アダプター、自動角点と認識の経路、Mokuアダプター、手検出のラッパー、OpenCV ZooのPythonアダプター、記録されたモデル設定を含みます。[パソコン側の準備](backend-setup.md#japanese)のコマンドで起動します。ローカルサーバーはモバイルAPIの経路を提供し、以前のブラウザーページやブックマーク用モジュールは元のプロジェクトに残っています。

現在のカメラ部品と接続作業は[ハードウェア](hardware.md#japanese)を参照してください。チームの図面、アンケート原回答などの非公開資料はローカルに保持し、モデルの重みは別途用意します。

<a id="chinese"></a>

## 中文

演示所用Android原型于2026年12月7日检查，APK保留在本地复核材料中。

| 项目 | 值 |
| --- | --- |
| APK大小 | 273,647 bytes |
| APK SHA-256 | `96c087a8799d6cd1b5c5cfc82951ad621da31b3552d7dc080344f86d31c9b1e6` |
| DEX SHA-256 | `7398119ec9cabbbbe53672a9d61fcfa1d9717702931c9f4ce9a90a5ec37155f5` |
| 平台验证 | Android API 35 ARM64模拟器 |
| 原先固定的构建输入 | 52个文件；源码哈希曾与保留的固定源清单比较。 |

本仓库是从这些Android输入和当前桌面适配器整理的英文源码版。其独立编译APK具有不同身份与测试密钥。保留截图来自支持中文、日文和英文的演示App。本源码版的App界面和原生固定消息为英文，文档也提供日文、中文。

### 打包修改

- 保留最小画面运行代码及其实际依赖的ES模块，省去新源码包中不使用的旧页面、字典、浏览器识别资源。原文件保留在本地复核存储中。
- 将HTML标签和原生固定消息译成英文，保留元素ID与桥接方法签名；移除中日文字典，将剩余局面信息格式化与后备显示设为英文。
- 让`tools/history_gateway.py`指向仓库内`backend/acquisition/`，保留所选后端相对布局，并分开提供模型权重。
- 将复制的本地服务器限制在当前分析、识别和角点路由。旧书签路由禁用，以保留的训练配置作为默认配置路径。
- Android构建脚本每次使用新输出目录与独立调试密钥，除非明确提供已有测试密钥库。
- 将局面信息测试的文案预期改成英文；其余所选测试与保留的受控对局引擎回执保持不变。
- 添加项目、配置和验证文档。
- 保留上游手部模型README原文，将相对引用指向固定的上游目录。示例媒体使用链接，未复制。

`SOURCE_MANIFEST.json`保留准备此英文源码包时记录的文件身份。Git历史保留以前公开版本与之后的文档修改。

### 源码范围

Android目录包含取图与取消、原图存储、旧式及增量存储支持、偏好设置，以及构建使用的Java SQLite、归档和恢复实现。

桌面源码包含手机HTTP网关、历史适配器、自动角点和识别路由、Moku适配器、手部检测封装、OpenCV Zoo Python适配器和已记录的模型配置。按[电脑端设置](backend-setup.md#chinese)中的命令启动。本地服务器提供手机API；旧浏览器页面与书签模块仍在原始工程。

当前相机部件和接入工作见[硬件](hardware.md#chinese)。团队图纸、问卷原答及其他私密资料保留在本地工程记录，模型权重另行提供。
