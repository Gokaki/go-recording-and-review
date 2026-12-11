# Check a saved camera frame

[English](#english) | [日本語](#japanese) | [中文](#chinese)

<a id="english"></a>

Use this when a camera integration trial has produced a local JPEG and the app reports a file or decode error. Keep the original for comparison.

From the repository root, use the backend environment:

```sh
.venv/bin/python tools/check_photo.py path/to/frame.jpg
```

The command reads one local file, decodes its pixels and prints its dimensions and compressed size. It checks the mobile limit of 8 MiB, dimensions from 2 to 16,384 on each side, and the recognizer limit of 32,000,000 pixels. The file stays unchanged, and the command runs offline with Pillow.

Add `--json` for script-readable output, including the original SHA-256. Exit status 0 means file checks passed; 1 indicates a file or decoding prerequisite to fix; 2 indicates an argument error. JSON output omits the source path and private EXIF fields.

For an EXIF rotation or mirror warning, compare the displayed image, native saved dimensions and returned corners during the integration trial. All must use the same orientation. Configure the camera to return upright pixels with EXIF orientation absent or set to 1 to keep the saved dimensions and recognition coordinates consistent. A renamed PNG, an HTML page or a truncated response needs to be replaced by a complete JPEG snapshot from the configured camera.

After checking the file, inspect the whole physical 19-line board, including every outer intersection. Check that stones are distinguishable and that focus, glare, hands and perspective leave the grid visible. Test a complete board view before recording: partial-board close-ups can still confuse the automatic recognizer.

To confirm a new move, the recorder requires distinct image fingerprints. An unchanged board can represent either waiting or a pass, and the current recording screen has no pass control. See [camera integration](camera-interface.md) for frame freshness and [troubleshooting](troubleshooting.md) for interrupted recordings.

<a id="japanese"></a>

## 日本語

カメラの接続試験でローカルJPEGが得られたものの、アプリがファイルやデコードのエラーを報告する場合に使います。比較用に原画像を保持してください。

リポジトリのルートから、バックエンド用の環境を使います。

```sh
.venv/bin/python tools/check_photo.py path/to/frame.jpg
```

コマンドはローカルファイルを1つ読み、画素をデコードして、画像の寸法と圧縮後のサイズを表示します。モバイル側の上限8 MiB、各辺2〜16,384の寸法、認識側の上限32,000,000画素を確認します。ファイルは変更せず、Pillowを使ってオフラインで実行します。

`--json`を加えると、元のSHA-256を含む、スクリプトで読み取れる出力になります。終了ステータス0はファイルの検査に合格、1は修正すべきファイルまたはデコードの前提条件、2は引数のエラーを示します。JSON出力には元ファイルのパスと非公開のEXIF項目を含めません。

EXIFの回転や反転の警告が出たら、接続試験中に表示画像、ネイティブ側で保存した寸法、返された隅の座標を比較してください。すべて同じ向きである必要があります。保存した寸法と認識座標を一致させるため、カメラが正しい向きの画素を返し、EXIFの向き情報を付けないか1に設定するよう構成してください。拡張子だけ変えたPNG、HTMLページ、不完全な応答は、設定したカメラからの完全なJPEGスナップショットに置き換える必要があります。

ファイルの検査後は、実物の19路盤全体を、外周の全交点も含めて確認してください。石を区別でき、ピント、反射、手、遠近による影響があっても格子が見えるか確認します。記録前に盤全体が写った状態で試してください。盤の一部だけを拡大した画像は、自動認識を混乱させることがあります。

新しい着手を確定するには、異なる画像フィンガープリントが必要です。盤面が変わらない状態は、待機中の場合もパスの場合もあり、現在の記録画面にはパスの操作項目がありません。フレームが新しいかの確認は[カメラの接続](camera-interface.md#japanese)、記録の中断は[トラブルシューティング](troubleshooting.md#japanese)を参照してください。

<a id="chinese"></a>

## 中文

相机集成试用已产生本地JPEG，而应用报告文件或解码错误时，可使用此检查。保留原图以便比较。

在仓库根目录使用后端环境：

```sh
.venv/bin/python tools/check_photo.py path/to/frame.jpg
```

命令读取一个本地文件，解码其像素，并打印尺寸与压缩后大小。它检查移动端8 MiB上限、每边2至16,384的尺寸范围，以及识别端32,000,000像素上限。文件保持不变，命令使用Pillow离线运行。

添加`--json`可输出供脚本读取的结果，其中包含原始SHA-256。退出状态0表示文件检查通过；1表示有文件或解码前提需要修正；2表示参数错误。JSON输出不包含源路径和私密EXIF字段。

出现EXIF旋转或镜像警告时，在集成试用中对比显示的图像、原生保存尺寸及返回的角点。各处必须采用相同方向。将相机配置为返回方向正确的像素，且不带EXIF方向信息或将其设为1，以保持保存尺寸与识别坐标一致。改名后的PNG、HTML页面或不完整响应，需要替换为配置的相机返回的完整JPEG快照。

检查文件后，查看实物19路棋盘的完整画面，包括所有外侧交点。检查棋子能否区分，以及对焦、反光、手部和透视影响下棋盘网格是否仍清晰可见。记录前先用完整棋盘画面测试：局部棋盘特写仍可能使自动识别出错。

确认新着手时，记录器要求不同的图像指纹。盘面未变可能表示等待，也可能表示停一手，而当前记录画面没有停一手控件。帧是否为新帧见[相机集成](camera-interface.md#chinese)，记录中断见[故障排查](troubleshooting.md#chinese)。
