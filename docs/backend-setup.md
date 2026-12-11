# Desktop backend setup

[English](#english) | [日本語](#japanese) | [中文](#chinese)

<a id="english"></a>

The phone stores photographs and game history. A separate computer recognises the board and runs KataGo. Use Python 3.11–3.13 in a virtual environment; the recorded dependency set was originally used with Python 3.12. Run the commands in this guide from the repository root.

```sh
python3.12 -m venv .venv
.venv/bin/python -m pip install -r requirements-backend.txt
```

## Supply the models

Place these pretrained files at the locations used by the backend:

| Model | Required location | SHA-256 |
|---|---|---|
| Moku-v4 | `~/.cache/go-acquisition/moku-v4/model.onnx` | `1cb25057bbc433f4db6838ce28a4dfa9c1ffb2d9b7e0d078aa437eb9ae79dc94` |
| Palm detection | `backend/acquisition/rgb_round/models/hand_detection/palm_detection_mediapipe_2023feb.onnx` | `78ff51c38496b7fc8b8ebdb6cc8c1abb02fa6c38427c6848254cdaba57fcce7c` |
| Hand pose | `backend/acquisition/rgb_round/models/hand_detection/handpose_estimation_mediapipe_2023feb.onnx` | `db0898ae717b76b075d9bf563af315b29562e11f8df5027a1ef07b02bef6d81c` |
| KataGo b18 | `~/.cache/go-acquisition/katago13-official-model/kata1-b18c384nbt-s9996604416-d4316597426.bin.gz` | `9d7a6afed8ff5b74894727e156f04f0cd36060a24824892008fbb6e0cba51f1d` |


The [Moku provenance file](../backend/acquisition/rgb_round/models/provenance.json) records its pinned source. The [hand-model provenance](../backend/acquisition/rgb_round/models/hand_detection/provenance.json) records the OpenCV Zoo sources. Both hand models and their Python adapters are required by the phone's recognition requests. Obtain the b18 network from its [official file](https://media.katagotraining.org/uploaded/networks/models/kata1/kata1-b18c384nbt-s9996604416-d4316597426.bin.gz).

Preserve the component notices when redistributing models or code. Moku weights, local adapters, OpenCV Zoo models and KataGo have separate terms; see [third-party components](../THIRD_PARTY.md).

## Inspect the desktop prerequisites

Run the checker with the Python interpreter that will start the services:

```sh
.venv/bin/python -B tools/check_setup.py
```

It reports installed package metadata, module files, adapters, model files and the history executable. Add `--verify-hashes` to compare local model identities, or `--json` for script-readable output. Exit status 0 means the local checks passed; 1 means prerequisites need attention; 2 means invalid arguments. Pass the same custom `--history-binary` and `--history-model` values to the checker and gateway, and use those paths as `--binary` and `--model` on the recognition server. Recognition weights use the locations listed above.

The inspection runs offline and leaves the environment unchanged. After fixing missing prerequisites, start the services to check native libraries, model loading and the selected provider. Use an interpreter supported by the recorded dependencies.


## Start the services

Install a KataGo executable for the computer's OS, architecture and inference backend. Run each command below in a separate terminal from the repository root. Replace the executable path if your installation differs.

```sh
.venv/bin/python -B backend/acquisition/integration_round/local_server.py \
  --port 8765 --rgb-backend cpu --rgb-threads 2 \
  --binary "$HOME/.cache/go-acquisition/katago-v1.18.2/katago" \
  --model "$HOME/.cache/go-acquisition/katago13-official-model/kata1-b18c384nbt-s9996604416-d4316597426.bin.gz" \
  --config backend/acquisition/integration_round/trained_engine.cfg
```

```sh
.venv/bin/python -B tools/phone_gateway.py \
  --host 0.0.0.0 --port 8766 --backend http://127.0.0.1:8765 \
  --history-binary "$HOME/.cache/go-acquisition/katago-v1.18.2/katago" \
  --history-model "$HOME/.cache/go-acquisition/katago13-official-model/kata1-b18c384nbt-s9996604416-d4316597426.bin.gz" \
  --history-search-threads 1
```

Use the explicit trained-model arguments above: the recognition server's unmodified model default names an input-test network. That server opens its KataGo session at startup; the history gateway opens another on its first valid analysis request.

With no token file, the gateway prints a newly generated token. With `--token-file PATH`, it reads an existing token or writes the generated token there, then reports the file location. Enter the token in the app's Connection password field and keep it private.

## Connect the phone

On first use, choose Start game to open Connect devices. Enter the camera's direct JPEG snapshot URL in Camera address, the computer gateway's base URL in Computer address and the gateway token in Connection password. A physical phone uses the computer's LAN address with port 8766. Android Emulator normally uses `http://10.0.2.2:8766`. `127.0.0.1` on a phone refers to the phone itself. The native app accepts local-network addresses and disables redirects, so use addresses that lead directly to each service. Keep these HTTP services on a trusted local network and the recognition service on loopback.

Choose Connect and start and keep the app in the foreground while recording. Switching away pauses acquisition; return to the app and choose Resume recording. See [camera integration](camera-interface.md) for the snapshot response requirements.

The gateway's `/health` response checks that the gateway process is reachable. Then confirm recognition and history analysis through a controlled app trial. The recognition weights load on demand, so the first image request may include model-loading time. Check a saved JPEG with [input checks](input-checks.md), and use [troubleshooting](troubleshooting.md) for missing prerequisites or interrupted recording.

## Run protocol checks

With Node.js on `PATH`:

```sh
python3 -B -m unittest discover -s tests -p 'test_*gateway.py' -v
```

These tests use loopback HTTP, constructed inputs and a controlled Python engine. The [recording example](../examples/recording-logic/README.md) also runs with the included files and Node.js. [Validation](validation.md) records the tested source and earlier application demonstration.

## Choose computer resources

| Process | Setting | Effect |
| --- | --- | --- |
| Recognition server | `--rgb-backend cpu` | Select CPU Moku recognition, the default. |
| Recognition server | `--rgb-threads 1`, `2`, `4` or `8` | Set ONNX intra-operation CPU threads; default 2. |
| Recognition server | `--rgb-backend coreml` or `cuda` | Request that ONNX provider. Supply a matching runtime and check the providers returned by the actual session. |
| Phone gateway | `--history-search-threads N` | Set search workers for its single KataGo position; default 1. |
| KataGo executable | Binary for the target OS and CPU/GPU | Choose the engine's inference backend through the executable and its configuration. |

Keep the defaults for the first trial. The history-search option accepts 1–4 workers while preserving 32 visits, one position at a time, BLACK values and the 30-second timeout. Raise the worker count only after checking responsiveness on the target computer. Extra workers can compete for CPU and change search results. Saved feedback remains associated with its original search.

Moku's ONNX provider and KataGo's inference backend are independent. ONNX may use CPU for nodes unsupported by the selected accelerator. The recognition server and the gateway each open a KataGo session, so budget for both processes plus the recognition and hand models. Thread options control work inside the selected process. Monitor total CPU and memory use across both engine sessions and the recognition models.

References: [KataGo analysis configuration](https://github.com/lightvector/KataGo/blob/v1.18.2/cpp/configs/analysis_example.cfg), [ONNX execution providers](https://onnxruntime.ai/docs/execution-providers/), and [ONNX thread management](https://onnxruntime.ai/docs/performance/tune-performance/threading.html).

<a id="japanese"></a>

## 日本語

スマートフォンは写真と棋譜を保存します。盤面の認識とKataGoの実行は別のコンピューターが担います。仮想環境内でPython 3.11–3.13を使ってください。記録済みの依存パッケージ構成は、当初Python 3.12で使用したものです。このガイドのコマンドは、リポジトリのルートで実行してください。

```sh
python3.12 -m venv .venv
.venv/bin/python -m pip install -r requirements-backend.txt
```

### モデルの配置

次の学習済みファイルを、バックエンドが参照する場所に配置してください。

| モデル | 必須の配置場所 | SHA-256 |
|---|---|---|
| Moku-v4 | `~/.cache/go-acquisition/moku-v4/model.onnx` | `1cb25057bbc433f4db6838ce28a4dfa9c1ffb2d9b7e0d078aa437eb9ae79dc94` |
| 手のひら検出 | `backend/acquisition/rgb_round/models/hand_detection/palm_detection_mediapipe_2023feb.onnx` | `78ff51c38496b7fc8b8ebdb6cc8c1abb02fa6c38427c6848254cdaba57fcce7c` |
| 手の姿勢推定 | `backend/acquisition/rgb_round/models/hand_detection/handpose_estimation_mediapipe_2023feb.onnx` | `db0898ae717b76b075d9bf563af315b29562e11f8df5027a1ef07b02bef6d81c` |
| KataGo b18 | `~/.cache/go-acquisition/katago13-official-model/kata1-b18c384nbt-s9996604416-d4316597426.bin.gz` | `9d7a6afed8ff5b74894727e156f04f0cd36060a24824892008fbb6e0cba51f1d` |

[Mokuの出所記録](../backend/acquisition/rgb_round/models/provenance.json)には固定した参照元を、[手のモデルの出所記録](../backend/acquisition/rgb_round/models/hand_detection/provenance.json)にはOpenCV Zooの参照元を記録しています。スマートフォンからの認識リクエストには、手のモデル2つと、それぞれのPythonアダプターが必要です。b18ネットワークは[公式ファイル](https://media.katagotraining.org/uploaded/networks/models/kata1/kata1-b18c384nbt-s9996604416-d4316597426.bin.gz)から取得してください。

モデルやコードを再配布する際は、各構成要素の告知を保持してください。Mokuの重み、ローカルアダプター、OpenCV Zooのモデル、KataGoには、それぞれ別の利用条件があります。[サードパーティーの構成要素](../THIRD_PARTY.md#japanese)を参照してください。

### コンピューター側の前提条件の確認

サービスの起動に使うPythonインタープリターでチェッカーを実行します。

```sh
.venv/bin/python -B tools/check_setup.py
```

インストール済みパッケージのメタデータ、モジュールファイル、アダプター、モデルファイル、着手履歴解析用の実行ファイルを報告します。ローカルモデルのハッシュを照合するには`--verify-hashes`、スクリプトで読み取れる出力にするには`--json`を加えます。終了ステータス0はローカル検査に合格、1は前提条件への対応が必要、2は不正な引数を示します。`--history-binary`と`--history-model`に独自の値を使う場合は、チェッカーとゲートウェイで同じ値を指定し、認識サーバーではそのパスを`--binary`と`--model`に指定してください。認識用の重みは上表の場所を使います。

検査はオフラインで実行され、環境を変更しません。不足する前提条件を整えたら、サービスを起動し、ネイティブライブラリ、モデルの読み込み、選択した実行プロバイダーを確認してください。記録済みの依存パッケージが対応するインタープリターを使ってください。

### サービスの起動

コンピューターのOS、アーキテクチャ、推論バックエンドに合うKataGo実行ファイルをインストールしてください。以下のコマンドを、それぞれ別のターミナルでリポジトリのルートから実行します。インストール先が異なる場合は、実行ファイルのパスを置き換えてください。

```sh
.venv/bin/python -B backend/acquisition/integration_round/local_server.py \
  --port 8765 --rgb-backend cpu --rgb-threads 2 \
  --binary "$HOME/.cache/go-acquisition/katago-v1.18.2/katago" \
  --model "$HOME/.cache/go-acquisition/katago13-official-model/kata1-b18c384nbt-s9996604416-d4316597426.bin.gz" \
  --config backend/acquisition/integration_round/trained_engine.cfg
```

```sh
.venv/bin/python -B tools/phone_gateway.py \
  --host 0.0.0.0 --port 8766 --backend http://127.0.0.1:8765 \
  --history-binary "$HOME/.cache/go-acquisition/katago-v1.18.2/katago" \
  --history-model "$HOME/.cache/go-acquisition/katago13-official-model/kata1-b18c384nbt-s9996604416-d4316597426.bin.gz" \
  --history-search-threads 1
```

上記の学習済みモデル用引数を明示的に使ってください。認識サーバーの既定のモデル名は、入力テスト用ネットワークを指しています。認識サーバーは起動時にKataGoセッションを開き、着手履歴用ゲートウェイは最初の有効な解析リクエストで別のセッションを開きます。

トークンファイルを指定しない場合、ゲートウェイは新しく生成したトークンを表示します。`--token-file PATH`を指定すると、既存のトークンを読むか、生成したトークンをその場所に保存し、ファイルの場所を報告します。トークンはアプリのConnection password欄に入力し、非公開にしてください。

### スマートフォンの接続

初回はStart gameを選び、Connect devicesを開きます。Camera addressにカメラのJPEGスナップショットを直接取得できるURL、Computer addressにコンピューター側ゲートウェイのベースURL、Connection passwordにゲートウェイのトークンを入力します。実機のスマートフォンでは、コンピューターのLANアドレスとポート8766を使います。Android Emulatorでは通常`http://10.0.2.2:8766`を使います。スマートフォン上の`127.0.0.1`は、スマートフォン自身を指します。ネイティブアプリはローカルネットワークのアドレスを受け付け、リダイレクトを無効にしているため、各サービスに直接つながるアドレスを使ってください。HTTPサービスは信頼できるローカルネットワーク内に置き、認識サービスはループバックで待ち受けてください。

Connect and startを選び、記録中はアプリを前面に保ってください。別のアプリに切り替えると画像取得が一時停止します。戻ってResume recordingを選んでください。スナップショットの応答要件は[カメラの接続](camera-interface.md#japanese)を参照してください。

ゲートウェイの`/health`応答は、ゲートウェイのプロセスに到達できるかを確認するものです。その後、条件を管理したアプリ試験で認識と着手履歴の解析を確認してください。認識用の重みは必要時に読み込まれるため、最初の画像リクエストにはモデルの読み込み時間が含まれる場合があります。保存したJPEGは[入力の検査](input-checks.md#japanese)で確認し、前提条件の不足や記録の中断には[トラブルシューティング](troubleshooting.md#japanese)を使ってください。

### プロトコルの検査

Node.jsが`PATH`上にある状態で実行します。

```sh
python3 -B -m unittest discover -s tests -p 'test_*gateway.py' -v
```

これらのテストはループバックHTTP、テスト用に作成した入力、制御されたPythonエンジンを使います。[記録の例](../examples/recording-logic/README.md#japanese)も、同梱ファイルとNode.jsで実行できます。[検証](validation.md#japanese)には、テストしたソースと以前のアプリ実演を記録しています。

### コンピューターのリソース設定

| プロセス | 設定 | 効果 |
| --- | --- | --- |
| 認識サーバー | `--rgb-backend cpu` | CPUでMoku認識を実行します。既定の設定です。 |
| 認識サーバー | `--rgb-threads 1`、`2`、`4`または`8` | ONNXの演算内CPUスレッド数を設定します。既定値は2です。 |
| 認識サーバー | `--rgb-backend coreml`または`cuda` | 指定したONNX実行プロバイダーを要求します。対応するランタイムを用意し、実際のセッションが返すプロバイダーを確認してください。 |
| スマートフォン用ゲートウェイ | `--history-search-threads N` | 1つのKataGo局面の探索ワーカー数を設定します。既定値は1です。 |
| KataGo実行ファイル | 対象OSとCPU/GPU用のバイナリ | 実行ファイルとその設定で、エンジンの推論バックエンドを選びます。 |

初回試験では既定値を使ってください。着手履歴の探索設定はワーカー数1–4を受け付けますが、32 visits、同時に1局面、BLACK視点の評価値、30秒のタイムアウトは維持します。対象のコンピューターで応答性を確認した後に限り、ワーカー数を増やしてください。追加のワーカーがCPUを奪い合い、探索結果を変える場合があります。保存済みのフィードバックは、元の探索に対応付いたままです。

MokuのONNX実行プロバイダーとKataGoの推論バックエンドは独立しています。ONNXは、選択したアクセラレーターが対応していないノードをCPUで実行する場合があります。認識サーバーとゲートウェイは、それぞれKataGoセッションを開くため、両方のプロセスに加えて認識モデルと手のモデルのリソースも見込んでください。スレッド設定は、選択したプロセス内の処理を制御します。両方のエンジンセッションと認識モデルを合わせたCPU・メモリ使用量を監視してください。

参考：[KataGoの解析設定](https://github.com/lightvector/KataGo/blob/v1.18.2/cpp/configs/analysis_example.cfg)、[ONNX実行プロバイダー](https://onnxruntime.ai/docs/execution-providers/)、[ONNXのスレッド管理](https://onnxruntime.ai/docs/performance/tune-performance/threading.html)。

<a id="chinese"></a>

## 中文

手机保存照片和棋谱，另一台电脑识别棋盘并运行KataGo。请在虚拟环境中使用Python 3.11–3.13；记录的依赖组合最初使用Python 3.12运行。本指南中的命令均从仓库根目录执行。

```sh
python3.12 -m venv .venv
.venv/bin/python -m pip install -r requirements-backend.txt
```

### 准备模型

将这些预训练文件放在后端使用的位置：

| 模型 | 所需位置 | SHA-256 |
|---|---|---|
| Moku-v4 | `~/.cache/go-acquisition/moku-v4/model.onnx` | `1cb25057bbc433f4db6838ce28a4dfa9c1ffb2d9b7e0d078aa437eb9ae79dc94` |
| 手掌检测 | `backend/acquisition/rgb_round/models/hand_detection/palm_detection_mediapipe_2023feb.onnx` | `78ff51c38496b7fc8b8ebdb6cc8c1abb02fa6c38427c6848254cdaba57fcce7c` |
| 手部姿态 | `backend/acquisition/rgb_round/models/hand_detection/handpose_estimation_mediapipe_2023feb.onnx` | `db0898ae717b76b075d9bf563af315b29562e11f8df5027a1ef07b02bef6d81c` |
| KataGo b18 | `~/.cache/go-acquisition/katago13-official-model/kata1-b18c384nbt-s9996604416-d4316597426.bin.gz` | `9d7a6afed8ff5b74894727e156f04f0cd36060a24824892008fbb6e0cba51f1d` |

[Moku来源文件](../backend/acquisition/rgb_round/models/provenance.json)记录了固定的来源版本。[手部模型来源文件](../backend/acquisition/rgb_round/models/hand_detection/provenance.json)记录了OpenCV Zoo来源。手机发起的识别请求需要两个手部模型及其Python适配器。请从[官方文件](https://media.katagotraining.org/uploaded/networks/models/kata1/kata1-b18c384nbt-s9996604416-d4316597426.bin.gz)获取b18网络。

重新分发模型或代码时，请保留各组件的声明。Moku权重、本地适配器、OpenCV Zoo模型与KataGo分别适用各自条款；见[第三方组件](../THIRD_PARTY.md#chinese)。

### 检查电脑端前提条件

使用将用于启动服务的Python解释器运行检查工具：

```sh
.venv/bin/python -B tools/check_setup.py
```

工具报告已安装包的元数据、模块文件、适配器、模型文件和历史分析可执行文件。添加`--verify-hashes`可核对本地模型的哈希，添加`--json`可得到供脚本读取的输出。退出状态0表示本地检查通过；1表示前提条件需要处理；2表示参数无效。若自定义`--history-binary`和`--history-model`，请向检查工具和网关传入相同的值，并在识别服务器上将这些路径作为`--binary`和`--model`。识别权重使用上表列出的位置。

检查离线运行，不改变环境。补齐缺失的前提条件后，启动服务以检查原生库、模型加载及所选执行提供程序。请使用记录的依赖所支持的解释器。

### 启动服务

安装适用于电脑操作系统、架构及推理后端的KataGo可执行文件。在仓库根目录，分别用独立终端运行以下命令。若安装位置不同，请替换可执行文件路径。

```sh
.venv/bin/python -B backend/acquisition/integration_round/local_server.py \
  --port 8765 --rgb-backend cpu --rgb-threads 2 \
  --binary "$HOME/.cache/go-acquisition/katago-v1.18.2/katago" \
  --model "$HOME/.cache/go-acquisition/katago13-official-model/kata1-b18c384nbt-s9996604416-d4316597426.bin.gz" \
  --config backend/acquisition/integration_round/trained_engine.cfg
```

```sh
.venv/bin/python -B tools/phone_gateway.py \
  --host 0.0.0.0 --port 8766 --backend http://127.0.0.1:8765 \
  --history-binary "$HOME/.cache/go-acquisition/katago-v1.18.2/katago" \
  --history-model "$HOME/.cache/go-acquisition/katago13-official-model/kata1-b18c384nbt-s9996604416-d4316597426.bin.gz" \
  --history-search-threads 1
```

请明确使用上述训练模型参数：识别服务器未经修改的默认模型名指向输入测试网络。该服务器启动时会开启KataGo会话；历史网关在收到首个有效分析请求时会再开启一个会话。

未指定token文件时，网关打印新生成的token。指定`--token-file PATH`时，会读取已有token，或将生成的token写入该位置，然后报告文件位置。将token输入应用的Connection password栏，并妥善保密。

### 连接手机

首次使用时，选择Start game打开Connect devices。在Camera address填写相机直接返回JPEG快照的URL，在Computer address填写电脑网关的基础URL，在Connection password填写网关token。实体手机使用电脑的局域网地址及8766端口。Android Emulator通常使用`http://10.0.2.2:8766`。手机上的`127.0.0.1`指向手机自身。原生应用接受本地网络地址并禁用重定向，因此应使用直达各服务的地址。将这些HTTP服务限制在可信本地网络内，并让识别服务监听环回地址。

选择Connect and start，记录期间保持应用在前台。切换到其他应用会暂停采集；返回应用后选择Resume recording。快照响应要求见[相机集成](camera-interface.md#chinese)。

网关的`/health`响应只检查网关进程是否可达。之后应通过受控应用试用确认识别和历史分析。识别权重按需加载，所以首个图像请求可能包含模型加载时间。用[输入检查](input-checks.md#chinese)检查保存的JPEG，前提条件缺失或记录中断时查看[故障排查](troubleshooting.md#chinese)。

### 运行协议检查

确保Node.js位于`PATH`中：

```sh
python3 -B -m unittest discover -s tests -p 'test_*gateway.py' -v
```

这些测试使用环回HTTP、构造的输入和受控Python引擎。[记录示例](../examples/recording-logic/README.md#chinese)也可使用随附文件及Node.js运行。[验证](validation.md#chinese)记录了受测源码和此前的应用演示。

### 选择电脑资源配置

| 进程 | 设置 | 效果 |
| --- | --- | --- |
| 识别服务器 | `--rgb-backend cpu` | 选择CPU上的Moku识别，为默认设置。 |
| 识别服务器 | `--rgb-threads 1`、`2`、`4`或`8` | 设置ONNX算子内CPU线程数；默认2。 |
| 识别服务器 | `--rgb-backend coreml`或`cuda` | 请求该ONNX执行提供程序。需提供匹配的运行时，并检查实际会话返回的提供程序。 |
| 手机网关 | `--history-search-threads N` | 设置其单个KataGo局面的搜索工作线程数；默认1。 |
| KataGo可执行文件 | 适用于目标操作系统及CPU/GPU的二进制文件 | 通过可执行文件及其配置选择引擎推理后端。 |

首次试用保持默认值。历史搜索选项接受1–4个工作线程，同时保持32 visits、一次一个局面、BLACK视角评估值及30秒超时。先检查目标电脑上的响应情况，再增加工作线程数。额外线程可能争用CPU并改变搜索结果。已保存反馈仍与原搜索关联。

Moku的ONNX执行提供程序与KataGo的推理后端相互独立。所选加速器不支持的节点，ONNX可能交由CPU执行。识别服务器与网关各自开启一个KataGo会话，因此应为这两个进程及识别和手部模型预留资源。线程选项控制所选进程内部的工作。请监控两个引擎会话和识别模型合计的CPU及内存使用量。

参考：[KataGo分析配置](https://github.com/lightvector/KataGo/blob/v1.18.2/cpp/configs/analysis_example.cfg)、[ONNX执行提供程序](https://onnxruntime.ai/docs/execution-providers/)及[ONNX线程管理](https://onnxruntime.ai/docs/performance/tune-performance/threading.html)。
