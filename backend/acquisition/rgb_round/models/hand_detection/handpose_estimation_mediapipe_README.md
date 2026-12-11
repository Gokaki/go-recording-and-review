# Hand pose estimation from MediaPipe Handpose

[English](#english) | [日本語](#japanese) | [中文](#chinese)

<a id="english"></a>

> Upstream model documentation. Run the demo commands below in the [pinned OpenCV Zoo directory](https://github.com/opencv/opencv_zoo/tree/48b10fa505aeb51fbd127fc60a5c660040e823b7/models/handpose_estimation_mediapipe). For this project, use [desktop setup](../../../../../docs/backend-setup.md).



This model estimates 21 hand keypoints per detected hand from [palm detector](https://github.com/opencv/opencv_zoo/blob/48b10fa505aeb51fbd127fc60a5c660040e823b7/models/palm_detection_mediapipe)..

This model is converted from TFlite to ONNX using following tools:
- TFLite model to ONNX: https://github.com/onnx/tensorflow-onnx
- simplified by [onnx-simplifier](https://github.com/daquexian/onnx-simplifier)

**Note**:
- The int8-quantized model may produce invalid results due to a significant drop of accuracy.
- Visit https://github.com/google/mediapipe/blob/master/docs/solutions/models.md#hands for models of larger scale.
- `handpose_estimation_mediapipe_2023feb_int8bq.onnx` represents the block-quantized version in int8 precision and is generated using [block_quantize.py](https://github.com/opencv/opencv_zoo/blob/48b10fa505aeb51fbd127fc60a5c660040e823b7/tools/quantize/block_quantize.py) with `block_size=64`.

## Demo

Run the following commands to try the demo:
```bash
# detect on camera input
python demo.py
# detect on an image
python demo.py -i /path/to/image -v
```

## License

All files in this directory are licensed under [Apache 2.0 License](https://github.com/opencv/opencv_zoo/blob/48b10fa505aeb51fbd127fc60a5c660040e823b7/models/handpose_estimation_mediapipe/LICENSE).

## Reference

- MediaPipe Handpose: https://developers.google.com/mediapipe/solutions/vision/hand_landmarker
- MediaPipe hands model and model card: https://github.com/google/mediapipe/blob/master/docs/solutions/models.md#hands
- Handpose TFJS:https://github.com/tensorflow/tfjs-models/tree/master/handpose

<a id="japanese"></a>

## 日本語

> 上流のモデル説明です。以下のデモコマンドは、[固定したOpenCV Zooディレクトリ](https://github.com/opencv/opencv_zoo/tree/48b10fa505aeb51fbd127fc60a5c660040e823b7/models/handpose_estimation_mediapipe)で実行してください。このプロジェクトでは[コンピューター側のセットアップ](../../../../../docs/backend-setup.md#japanese)を使ってください。

このモデルは、[手のひら検出器](https://github.com/opencv/opencv_zoo/blob/48b10fa505aeb51fbd127fc60a5c660040e823b7/models/palm_detection_mediapipe)で検出した手ごとに、21個のキーポイントを推定します。

以下のツールを使い、TFLiteからONNXへ変換されています。

- TFLiteモデルからONNXへの変換：https://github.com/onnx/tensorflow-onnx
- [onnx-simplifier](https://github.com/daquexian/onnx-simplifier)による簡略化

**注記**：

- int8量子化モデルは、精度の大幅な低下により、無効な結果を出す場合があります。
- より大規模なモデルは<https://github.com/google/mediapipe/blob/master/docs/solutions/models.md#hands>を参照してください。
- `handpose_estimation_mediapipe_2023feb_int8bq.onnx`はint8精度のブロック量子化版です。[block_quantize.py](https://github.com/opencv/opencv_zoo/blob/48b10fa505aeb51fbd127fc60a5c660040e823b7/tools/quantize/block_quantize.py)を使い、`block_size=64`で生成されています。

### デモ

以下のコマンドでデモを試せます。

```bash
# detect on camera input
python demo.py
# detect on an image
python demo.py -i /path/to/image -v
```

### ライセンス

このディレクトリ内のすべてのファイルには、[Apache 2.0 License](https://github.com/opencv/opencv_zoo/blob/48b10fa505aeb51fbd127fc60a5c660040e823b7/models/handpose_estimation_mediapipe/LICENSE)が適用されます。

### 参照資料

- MediaPipe Handpose：https://developers.google.com/mediapipe/solutions/vision/hand_landmarker
- MediaPipeの手のモデルとモデルカード：https://github.com/google/mediapipe/blob/master/docs/solutions/models.md#hands
- Handpose TFJS：https://github.com/tensorflow/tfjs-models/tree/master/handpose

<a id="chinese"></a>

## 中文

> 上游模型说明。以下演示命令应在[固定版本的OpenCV Zoo目录](https://github.com/opencv/opencv_zoo/tree/48b10fa505aeb51fbd127fc60a5c660040e823b7/models/handpose_estimation_mediapipe)中运行。本项目请使用[电脑端配置](../../../../../docs/backend-setup.md#chinese)。

该模型对[手掌检测器](https://github.com/opencv/opencv_zoo/blob/48b10fa505aeb51fbd127fc60a5c660040e823b7/models/palm_detection_mediapipe)检测到的每只手估计21个手部关键点。

该模型使用以下工具从TFLite转换为ONNX：

- TFLite模型转ONNX：https://github.com/onnx/tensorflow-onnx
- 通过[onnx-simplifier](https://github.com/daquexian/onnx-simplifier)简化

**注意**：

- int8量化模型可能因精度显著下降而产生无效结果。
- 更大规模的模型见<https://github.com/google/mediapipe/blob/master/docs/solutions/models.md#hands>。
- `handpose_estimation_mediapipe_2023feb_int8bq.onnx`是int8精度的分块量化版本，使用[block_quantize.py](https://github.com/opencv/opencv_zoo/blob/48b10fa505aeb51fbd127fc60a5c660040e823b7/tools/quantize/block_quantize.py)，以`block_size=64`生成。

### 演示

运行以下命令试用演示：

```bash
# detect on camera input
python demo.py
# detect on an image
python demo.py -i /path/to/image -v
```

### 许可证

本目录所有文件均采用[Apache 2.0 License](https://github.com/opencv/opencv_zoo/blob/48b10fa505aeb51fbd127fc60a5c660040e823b7/models/handpose_estimation_mediapipe/LICENSE)。

### 参考资料

- MediaPipe Handpose：https://developers.google.com/mediapipe/solutions/vision/hand_landmarker
- MediaPipe手部模型及模型卡：https://github.com/google/mediapipe/blob/master/docs/solutions/models.md#hands
- Handpose TFJS：https://github.com/tensorflow/tfjs-models/tree/master/handpose
