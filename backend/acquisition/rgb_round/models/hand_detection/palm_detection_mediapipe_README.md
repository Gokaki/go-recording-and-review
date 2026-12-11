# Palm detector from MediaPipe Handpose

[English](#english) | [日本語](#japanese) | [中文](#chinese)

<a id="english"></a>

> Upstream model documentation. Run the demo commands below in the [pinned OpenCV Zoo directory](https://github.com/opencv/opencv_zoo/tree/48b10fa505aeb51fbd127fc60a5c660040e823b7/models/palm_detection_mediapipe). For this project, use [desktop setup](../../../../../docs/backend-setup.md).



This model detects palm bounding boxes and palm landmarks, and is converted from TFLite to ONNX using following tools:

- TFLite model to ONNX: https://github.com/onnx/tensorflow-onnx
- simplified by [onnx-simplifier](https://github.com/daquexian/onnx-simplifier)

SSD Anchors are generated from [GenMediaPipePalmDectionSSDAnchors](https://github.com/VimalMollyn/GenMediaPipePalmDectionSSDAnchors)

**Note**:
- Visit https://github.com/google/mediapipe/blob/master/docs/solutions/models.md#hands for models of larger scale.
- `palm_detection_mediapipe_2023feb_int8bq.onnx` represents the block-quantized version in int8 precision and is generated using [block_quantize.py](https://github.com/opencv/opencv_zoo/blob/48b10fa505aeb51fbd127fc60a5c660040e823b7/tools/quantize/block_quantize.py) with `block_size=64`.

## Demo

### Python

Run the following commands to try the demo:

```bash
# detect on camera input
python demo.py
# detect on an image
python demo.py -i /path/to/image -v

# get help regarding various parameters
python demo.py --help
```

### C++

Install latest OpenCV (with opencv_contrib) and CMake >= 3.24.0 to get started with:

```shell
# A typical and default installation path of OpenCV is /usr/local
cmake -B build -D OPENCV_INSTALLATION_PATH=/path/to/opencv/installation .
cmake --build build

# detect on camera input
./build/demo
# detect on an image
./build/demo -i=/path/to/image -v
# get help messages
./build/demo -h
```

## License

All files in this directory are licensed under [Apache 2.0 License](https://github.com/opencv/opencv_zoo/blob/48b10fa505aeb51fbd127fc60a5c660040e823b7/models/palm_detection_mediapipe/LICENSE).

## Reference

- MediaPipe Handpose: https://developers.google.com/mediapipe/solutions/vision/hand_landmarker
- MediaPipe hands model and model card: https://github.com/google/mediapipe/blob/master/docs/solutions/models.md#hands
- Handpose TFJS:https://github.com/tensorflow/tfjs-models/tree/master/handpose

<a id="japanese"></a>

## 日本語

> 上流のモデル説明です。以下のデモコマンドは、[固定したOpenCV Zooディレクトリ](https://github.com/opencv/opencv_zoo/tree/48b10fa505aeb51fbd127fc60a5c660040e823b7/models/palm_detection_mediapipe)で実行してください。このプロジェクトでは[コンピューター側のセットアップ](../../../../../docs/backend-setup.md#japanese)を使ってください。

このモデルは、手のひらのバウンディングボックスとランドマークを検出します。以下のツールを使い、TFLiteからONNXへ変換されています。

- TFLiteモデルからONNXへの変換：https://github.com/onnx/tensorflow-onnx
- [onnx-simplifier](https://github.com/daquexian/onnx-simplifier)による簡略化

SSDのアンカーは[GenMediaPipePalmDectionSSDAnchors](https://github.com/VimalMollyn/GenMediaPipePalmDectionSSDAnchors)で生成しています。

**注記**：

- より大規模なモデルは<https://github.com/google/mediapipe/blob/master/docs/solutions/models.md#hands>を参照してください。
- `palm_detection_mediapipe_2023feb_int8bq.onnx`はint8精度のブロック量子化版です。[block_quantize.py](https://github.com/opencv/opencv_zoo/blob/48b10fa505aeb51fbd127fc60a5c660040e823b7/tools/quantize/block_quantize.py)を使い、`block_size=64`で生成されています。

### デモ

#### Python

以下のコマンドでデモを試せます。

```bash
# detect on camera input
python demo.py
# detect on an image
python demo.py -i /path/to/image -v

# get help regarding various parameters
python demo.py --help
```

#### C++

最新版のOpenCV（opencv_contribを含む）とCMake >= 3.24.0をインストールし、次のコマンドから始めてください。

```shell
# A typical and default installation path of OpenCV is /usr/local
cmake -B build -D OPENCV_INSTALLATION_PATH=/path/to/opencv/installation .
cmake --build build

# detect on camera input
./build/demo
# detect on an image
./build/demo -i=/path/to/image -v
# get help messages
./build/demo -h
```

### ライセンス

このディレクトリ内のすべてのファイルには、[Apache 2.0 License](https://github.com/opencv/opencv_zoo/blob/48b10fa505aeb51fbd127fc60a5c660040e823b7/models/palm_detection_mediapipe/LICENSE)が適用されます。

### 参照資料

- MediaPipe Handpose：https://developers.google.com/mediapipe/solutions/vision/hand_landmarker
- MediaPipeの手のモデルとモデルカード：https://github.com/google/mediapipe/blob/master/docs/solutions/models.md#hands
- Handpose TFJS：https://github.com/tensorflow/tfjs-models/tree/master/handpose

<a id="chinese"></a>

## 中文

> 上游模型说明。以下演示命令应在[固定版本的OpenCV Zoo目录](https://github.com/opencv/opencv_zoo/tree/48b10fa505aeb51fbd127fc60a5c660040e823b7/models/palm_detection_mediapipe)中运行。本项目请使用[电脑端配置](../../../../../docs/backend-setup.md#chinese)。

该模型检测手掌边界框与手掌关键点，使用以下工具从TFLite转换为ONNX：

- TFLite模型转ONNX：https://github.com/onnx/tensorflow-onnx
- 通过[onnx-simplifier](https://github.com/daquexian/onnx-simplifier)简化

SSD锚框通过[GenMediaPipePalmDectionSSDAnchors](https://github.com/VimalMollyn/GenMediaPipePalmDectionSSDAnchors)生成。

**注意**：

- 更大规模的模型见<https://github.com/google/mediapipe/blob/master/docs/solutions/models.md#hands>。
- `palm_detection_mediapipe_2023feb_int8bq.onnx`是int8精度的分块量化版本，使用[block_quantize.py](https://github.com/opencv/opencv_zoo/blob/48b10fa505aeb51fbd127fc60a5c660040e823b7/tools/quantize/block_quantize.py)，以`block_size=64`生成。

### 演示

#### Python

运行以下命令试用演示：

```bash
# detect on camera input
python demo.py
# detect on an image
python demo.py -i /path/to/image -v

# get help regarding various parameters
python demo.py --help
```

#### C++

先安装最新版OpenCV（包含opencv_contrib）及CMake >= 3.24.0，再执行：

```shell
# A typical and default installation path of OpenCV is /usr/local
cmake -B build -D OPENCV_INSTALLATION_PATH=/path/to/opencv/installation .
cmake --build build

# detect on camera input
./build/demo
# detect on an image
./build/demo -i=/path/to/image -v
# get help messages
./build/demo -h
```

### 许可证

本目录所有文件均采用[Apache 2.0 License](https://github.com/opencv/opencv_zoo/blob/48b10fa505aeb51fbd127fc60a5c660040e823b7/models/palm_detection_mediapipe/LICENSE)。

### 参考资料

- MediaPipe Handpose：https://developers.google.com/mediapipe/solutions/vision/hand_landmarker
- MediaPipe手部模型及模型卡：https://github.com/google/mediapipe/blob/master/docs/solutions/models.md#hands
- Handpose TFJS：https://github.com/tensorflow/tfjs-models/tree/master/handpose
