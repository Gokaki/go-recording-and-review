---
library_name: transformers
pipeline_tag: object-detection
license: agpl-3.0
base_model: kaya-go/moku-v2
datasets:
- kaya-go/moku-v4
tags:
- go
- baduk
- board-recognition
- onnx
---

# moku-v4

[English](#english) | [日本語](#japanese) | [中文](#chinese)

<a id="english"></a>

Go board detector used by [Kaya](https://github.com/kaya-go/kaya) to turn a photo
of a goban into a position (SGF). Trained with [moku](https://github.com/kaya-go/moku).

It detects three classes: `black_stone` (0), `white_stone` (1) and `board_corner` (2).
Kaya computes a homography from the 4 corners and snaps every stone onto the grid.

## Files

- `model.safetensors`, `config.json`, `preprocessor_config.json`: 🤗 transformers checkpoint.
- `model.onnx`: what Kaya runs (ONNX Runtime Web). Input `pixel_values` `(batch, 3, 640, 640)`,
  RGB scaled to [0, 1] with no mean/std normalization; outputs `logits` `(batch, 300, 3)`
  (apply a sigmoid) and `pred_boxes` `(batch, 300, 4)`, normalized `(cx, cy, w, h)`.
  With the corner head, a third output `corner_points` `(batch, 8, 3)` holds the 8 best
  board-corner peaks `(x, y, score)`, x and y normalized to [0, 1] (class-agnostic).
  The stone-threshold calibration is baked into `logits` (offset +0.35 on every
  class logit), so Kaya's fixed 0.035 threshold needs no per-model setting.

## Evaluation

| split | mAP@50 | stone cdAP | corner R@4 | perfect boards | errors / board |
|---|---|---|---|---|---|
| validation | 0.544 | 0.773 | 0.642 | 42% [31%, 54%] | 20.8 [12.8, 29.5] |
| test | 0.585 | 0.794 | 0.664 | 44% [35%, 53%] | 18.6 [10.6, 28.6] |

Board metrics run Kaya's own post-processing (stone threshold 0.035, corners from `head`) and compare the
resulting position with the one read from the annotations: *perfect* is the share of boards
without a single wrong intersection and no corner more than half a cell off. Intervals are 90%
bootstrap CIs over photos.

<a id="japanese"></a>

## 日本語

[Kaya](https://github.com/kaya-go/kaya)が碁盤の写真から局面（SGF）を得るために使う碁盤検出モデルです。[moku](https://github.com/kaya-go/moku)で学習しています。

検出するクラスは`black_stone`（0）、`white_stone`（1）、`board_corner`（2）です。Kayaは四隅から射影変換（ホモグラフィ）を求め、各石の位置を格子の交点に対応付けます。

### ファイル

- `model.safetensors`、`config.json`、`preprocessor_config.json`：🤗 transformersのチェックポイント。
- `model.onnx`：KayaがONNX Runtime Webで実行するモデル。入力`pixel_values`は`(batch, 3, 640, 640)`で、RGBを[0, 1]にスケーリングし、平均・標準偏差による正規化は行いません。出力は`logits` `(batch, 300, 3)`（シグモイドを適用）と`pred_boxes` `(batch, 300, 4)`で、後者は正規化した`(cx, cy, w, h)`です。隅の検出ヘッドがある場合、追加出力`corner_points` `(batch, 8, 3)`に、碁盤の隅としてスコアが高い八つのピーク`(x, y, score)`が入ります。xとyは[0, 1]に正規化され、クラスに依存しません。石のしきい値の較正は`logits`に組み込まれており（全クラスのロジットに+0.35）、Kayaの固定しきい値0.035にモデル別の設定は不要です。

### 評価

| 分割 | mAP@50 | stone cdAP | corner R@4 | 完全一致の碁盤 | 誤り数／碁盤 |
|---|---|---|---|---|---|
| validation | 0.544 | 0.773 | 0.642 | 42% [31%, 54%] | 20.8 [12.8, 29.5] |
| test | 0.585 | 0.794 | 0.664 | 44% [35%, 53%] | 18.6 [10.6, 28.6] |

碁盤単位の指標はKaya自身の後処理（石のしきい値0.035、隅は`head`から取得）を実行し、得た局面をアノテーションから読み取った局面と比較します。「完全一致」は、誤った交点が一つもなく、どの隅も半マスを超えてずれていない碁盤の割合です。区間は写真を単位としたブートストラップ法による90%信頼区間です。

<a id="chinese"></a>

## 中文

[Kaya](https://github.com/kaya-go/kaya)使用此棋盘检测模型，将棋盘照片转为局面（SGF）。模型使用[moku](https://github.com/kaya-go/moku)训练。

检测类别为`black_stone`（0）、`white_stone`（1）和`board_corner`（2）。Kaya用四个角点计算单应变换（homography），再将各棋子对应到网格交点。

### 文件

- `model.safetensors`、`config.json`、`preprocessor_config.json`：🤗 transformers检查点。
- `model.onnx`：Kaya通过ONNX Runtime Web运行的模型。输入`pixel_values`形状为`(batch, 3, 640, 640)`，RGB缩放到[0, 1]，不按均值／标准差归一化。输出`logits` `(batch, 300, 3)`需应用sigmoid，以及归一化的`pred_boxes` `(batch, 300, 4)`，表示`(cx, cy, w, h)`。带角点检测头时，另有`corner_points` `(batch, 8, 3)`，保存得分最高的八个棋盘角点峰值`(x, y, score)`；x、y归一化到[0, 1]，不区分类别。棋子阈值校准已写入`logits`（各类别logit加+0.35），因此Kaya固定的0.035阈值无需逐模型设置。

### 评估

| 数据划分 | mAP@50 | stone cdAP | corner R@4 | 完全正确棋盘 | 每盘错误数 |
|---|---|---|---|---|---|
| validation | 0.544 | 0.773 | 0.642 | 42% [31%, 54%] | 20.8 [12.8, 29.5] |
| test | 0.585 | 0.794 | 0.664 | 44% [35%, 53%] | 18.6 [10.6, 28.6] |

棋盘指标采用Kaya自身后处理（棋子阈值0.035、角点来自`head`），将所得局面与标注读取的局面比较。“完全正确”指没有任何交点判错、且所有角点偏移均不超过半个网格的棋盘比例。区间为以照片为抽样单位进行bootstrap所得的90%置信区间。
