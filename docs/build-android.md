# Build the Android source edition

[English](#english) | [日本語](#japanese) | [中文](#chinese)

<a id="english"></a>

Install the Android SDK command-line tools and a JDK before building. The Python script compiles, signs and checks the APK with those installed tools.

Required tools:

- Android build-tools 35.0.0: `aapt2`, `zipalign`, `lib/d8.jar`, `lib/apksigner.jar`.
- Android platform 35: `android.jar`.
- A JDK with `javac`, `java` and `keytool`. The source is compiled with `--release 8`.
- Python 3 with the standard library.

From the repository root, set paths to the installed tools:

```sh
export GO_ANDROID_BUILD_TOOLS=/path/to/android-sdk/build-tools/35.0.0
export GO_ANDROID_JAR=/path/to/android-sdk/platforms/android-35/android.jar
export GO_JAVA_BIN=/path/to/jdk/bin
python3 tools/build_android.py
```

Use `python3 tools/build_android.py --help` to inspect the required environment variables. Missing tools are reported before a build directory is created.

The script creates a new time-stamped directory under `build/`, compiles resources and Java, creates DEX, aligns the APK, signs it and verifies the signature. Inside that directory, the APK is `dist/GoRecord-0.1.0-debug.apk`; `review/Android_Build_Log.json` records command output and `review/Android_Build_Result.json` records the APK SHA-256, signature verification and manifest details. Set `GO_ANDROID_OUTPUT` to choose a different unused output directory; an existing directory is rejected.

Each default build creates its own debug key. For repeated updates of a dedicated test installation, set `GO_ANDROID_KEYSTORE` to the same keystore path. The script creates a key if that file is absent; its parent directory must exist. It uses alias `androiddebugkey` and `android` for both the store and key passwords. Android requires matching signatures for an update. Use another test device for a differently signed build to preserve the existing installation and its saved records. Keep signing keys outside version control. The package name is `org.gorecord.prototype`.

The manifest uses minimum API 26 and target API 35. Check that the target phone's WebView supports the JavaScript and module-Worker APIs used by the app, then run the recording trial on that device.

The English source edition was compiled and signature-verified on the preparation Mac. Installing it on a test device is the next build check. [Validation](validation.md) describes the earlier demonstrated app. An iPhone version requires a separate iOS build.

<a id="japanese"></a>

## 日本語

ビルドの前にAndroid SDKのコマンドラインツールとJDKをインストールしてください。Pythonスクリプトが、インストール済みのツールでAPKをコンパイルし、署名して検査します。

必要なツール：

- Android build-tools 35.0.0：`aapt2`、`zipalign`、`lib/d8.jar`、`lib/apksigner.jar`。
- Android platform 35：`android.jar`。
- `javac`、`java`、`keytool`を含むJDK。ソースは`--release 8`でコンパイルします。
- 標準ライブラリを備えたPython 3。

リポジトリのルートで、インストールしたツールのパスを設定します。

```sh
export GO_ANDROID_BUILD_TOOLS=/path/to/android-sdk/build-tools/35.0.0
export GO_ANDROID_JAR=/path/to/android-sdk/platforms/android-35/android.jar
export GO_JAVA_BIN=/path/to/jdk/bin
python3 tools/build_android.py
```

必要な環境変数は`python3 tools/build_android.py --help`で確認できます。不足しているツールは、ビルドディレクトリを作成する前に報告されます。

スクリプトは`build/`以下にタイムスタンプ付きの新しいディレクトリを作成し、リソースとJavaのコンパイル、DEXの作成、APKのアライメント調整、署名、署名の検証を行います。そのディレクトリ内のAPKは`dist/GoRecord-0.1.0-debug.apk`です。`review/Android_Build_Log.json`にはコマンドの出力を、`review/Android_Build_Result.json`にはAPKのSHA-256、署名検証、マニフェストの詳細を記録します。別の未使用の出力先にするには`GO_ANDROID_OUTPUT`を設定してください。既存のディレクトリは受け付けません。

標準設定では、ビルドごとにデバッグ鍵を作成します。専用のテスト用インストールを繰り返し更新する場合は、`GO_ANDROID_KEYSTORE`を同じキーストアのパスに設定してください。そのファイルがなければスクリプトが鍵を作成しますが、親ディレクトリは存在している必要があります。エイリアスは`androiddebugkey`、ストアと鍵のパスワードはいずれも`android`です。Androidの更新には署名の一致が必要です。署名の異なるビルドは別のテスト端末で使い、既存のインストールと保存済み記録を保持してください。署名鍵はバージョン管理の対象外に置いてください。パッケージ名は`org.gorecord.prototype`です。

マニフェストの最小APIは26、ターゲットAPIは35です。対象のスマートフォンのWebViewが、このアプリで使うJavaScriptとモジュールWorkerのAPIに対応しているか確認し、その端末で記録試験を行ってください。

英語ソース版は、準備に使ったMacでコンパイルと署名検証を行いました。次のビルド確認は、テスト端末へのインストールです。以前のアプリ実演については[検証](validation.md#japanese)を参照してください。iPhone版には、別途iOS向けのビルドが必要です。

<a id="chinese"></a>

## 中文

构建前请安装Android SDK命令行工具和JDK。Python脚本使用这些已安装工具编译、签名并检查APK。

所需工具：

- Android build-tools 35.0.0：`aapt2`、`zipalign`、`lib/d8.jar`、`lib/apksigner.jar`。
- Android platform 35：`android.jar`。
- 包含`javac`、`java`和`keytool`的JDK。源码使用`--release 8`编译。
- 带标准库的Python 3。

在仓库根目录设置已安装工具的路径：

```sh
export GO_ANDROID_BUILD_TOOLS=/path/to/android-sdk/build-tools/35.0.0
export GO_ANDROID_JAR=/path/to/android-sdk/platforms/android-35/android.jar
export GO_JAVA_BIN=/path/to/jdk/bin
python3 tools/build_android.py
```

用`python3 tools/build_android.py --help`查看所需环境变量。工具缺失会在创建构建目录之前报告。

脚本会在`build/`下创建带时间戳的新目录，编译资源和Java，生成DEX，对齐APK，为其签名并验证签名。该目录内的APK为`dist/GoRecord-0.1.0-debug.apk`；`review/Android_Build_Log.json`记录命令输出，`review/Android_Build_Result.json`记录APK的SHA-256、签名验证及清单详情。设置`GO_ANDROID_OUTPUT`可选择其他尚未使用的输出目录；已有目录会被拒绝。

默认情况下，每次构建都会创建自己的调试密钥。若要反复更新专用测试安装，请将`GO_ANDROID_KEYSTORE`设为同一个密钥库路径。该文件不存在时，脚本会创建密钥；其父目录必须已存在。脚本使用别名`androiddebugkey`，密钥库密码和密钥密码均为`android`。Android更新要求签名一致。签名不同的构建请使用另一台测试设备，以保留现有安装及其已存记录。签名密钥应放在版本控制之外。包名为`org.gorecord.prototype`。

清单设置的最低API为26，目标API为35。先确认目标手机的WebView支持应用所用的JavaScript及模块Worker API，再在该设备上进行记录试用。

英文源码版已在准备工作所用Mac上完成编译与签名验证。下一项构建检查是将其安装到测试设备。[验证](validation.md#chinese)说明了此前演示过的应用。iPhone版本需要单独进行iOS构建。
