# Third-party components and distribution status

[English](#english) | [日本語](#japanese) | [中文](#chinese)

<a id="english"></a>

Distribute each component under its applicable terms. The project lead is responsible for needs discovery, engineering decisions, interaction design and review. AI assists with writing and checking code. Upstream model and library authors retain their contributions and notices.

| Component | Source and retained notice | Use |
| --- | --- | --- |
| Moku/Kaya | [Moku](https://github.com/kaya-go/moku), [pinned Moku-v4 model](https://huggingface.co/kaya-go/moku-v4/tree/0449e6af8c67c24c0709752970dc2d4205314a43); [model card](backend/acquisition/rgb_round/models/moku_model_card.md), [provenance](backend/acquisition/rgb_round/models/provenance.json), [retained licence](backend/acquisition/rgb_round/models/AGPL-3.0.txt) | Automatic corners and stone recognition use the upstream model; weights are excluded. The model card identifies AGPL-3.0. |
| Local Moku adapters | `backend/acquisition/rgb_round/code/LICENSE.txt` | MIT applies to the adapter and test work; model terms are separate. |
| OpenCV Zoo MediaPipe palm/hand models and adapters | [OpenCV Zoo](https://github.com/opencv/opencv_zoo); pinned URLs/hashes and Apache-2.0 texts in `backend/acquisition/rgb_round/models/hand_detection/` | Both models are required by the phone's default hand check. Python adapters and notices are included; model weights are excluded. |
| KataGo | [KataGo](https://github.com/lightvector/KataGo); `licenses/KataGo-LICENSE.txt` | Separate installed executable; not bundled. Its binary dependencies have additional terms. |
| Official KataGo neural network | [Network licence](https://katagotraining.org/network_license/); retained page `licenses/KataGo-network-license.html` | Network file is excluded. Its terms are separate from the executable's code licence. |
| Earlier portable review module | `app/src/main/assets/vendor/portable/LICENSE` | Retain its existing notice with the selected review code. |
| Python libraries | `requirements-backend.txt` | Install separately. Preserve licence/notice information for the actual NumPy, Pillow, OpenCV, ONNX Runtime and sgfmill distributions used. |

The retained Moku licence matches [the pinned upstream file](https://github.com/kaya-go/moku/blob/562fa371e7a4fafa86c1873daee4d7b3af4fd4d8/LICENSE). Its section 13 differs from the [GNU AGPL-3.0 text](https://www.gnu.org/licenses/agpl-3.0.html). Confirm the applicable terms with the model's authors before distributing a combined application and model package.

Project-created files carry the notices shown above where present. The repository has no licence covering all remaining application and tool files; permission for redistribution of those files still needs to be agreed with their contributors. Keep the actual dependency notices with any package you distribute. Model weights, credentials, private photographs and team hardware drawings are supplied separately or kept in local project records.


<a id="japanese"></a>

## 日本語

各コンポーネントは、それぞれに適用される条件に従って配布してください。プロジェクト担当者はニーズ把握、技術判断、操作設計、確認を担当します。AIはコードの作成と確認を助けます。上流のモデルとライブラリの作者による貢献と告知を保持します。

| コンポーネント | 提供元と保存した告知 | 用途 |
| --- | --- | --- |
| Moku/Kaya | [Moku](https://github.com/kaya-go/moku)、[固定したMoku-v4モデル](https://huggingface.co/kaya-go/moku-v4/tree/0449e6af8c67c24c0709752970dc2d4205314a43)、[モデルカード](backend/acquisition/rgb_round/models/moku_model_card.md#japanese)、[出典記録](backend/acquisition/rgb_round/models/provenance.json)、[保存したライセンス](backend/acquisition/rgb_round/models/AGPL-3.0.txt) | 隅の自動検出と石の認識に上流モデルを使用します。重みは同梱していません。モデルカードはAGPL-3.0を示しています。 |
| ローカルのMokuアダプター | `backend/acquisition/rgb_round/code/LICENSE.txt` | アダプターとテストの作業にはMITが適用されます。モデルの条件は別です。 |
| OpenCV ZooのMediaPipe手のひら・手モデルとアダプター | [OpenCV Zoo](https://github.com/opencv/opencv_zoo)。固定したURL・ハッシュとApache-2.0文書は`backend/acquisition/rgb_round/models/hand_detection/`にあります。 | スマートフォンの既定の手の検出には両モデルが必要です。Pythonアダプターと告知を含み、モデルの重みは含みません。 |
| KataGo | [KataGo](https://github.com/lightvector/KataGo)、`licenses/KataGo-LICENSE.txt` | 別途インストールする実行ファイルです。同梱していません。バイナリの依存部品には追加の条件があります。 |
| KataGo公式ニューラルネットワーク | [ネットワークのライセンス](https://katagotraining.org/network_license/)、保存したページ`licenses/KataGo-network-license.html` | ネットワークファイルは含みません。その条件は実行ファイルのコードのライセンスとは別です。 |
| 以前の携帯型検討モジュール | `app/src/main/assets/vendor/portable/LICENSE` | 採用した検討コードに既存の告知を添えて保持します。 |
| Pythonライブラリ | `requirements-backend.txt` | 別途インストールします。実際に使用するNumPy、Pillow、OpenCV、ONNX Runtime、sgfmillの配布物のライセンスと告知を保持してください。 |

保存したMokuライセンスは[固定した上流ファイル](https://github.com/kaya-go/moku/blob/562fa371e7a4fafa86c1873daee4d7b3af4fd4d8/LICENSE)と一致します。その第13節は[GNU AGPL-3.0本文](https://www.gnu.org/licenses/agpl-3.0.html)と異なります。アプリとモデルをまとめて配布する前に、適用条件をモデルの作者に確認してください。

プロジェクト内で作成したファイルは、上記の告知がある箇所ではその告知に従います。残るアプリ・ツールの全ファイルを対象とするライセンスはなく、それらの再配布許可は貢献者との合意が必要です。配布パッケージには実際の依存部品の告知を添えてください。モデルの重み、認証情報、非公開写真、チームのハードウェア図面は、別途提供するかローカルのプロジェクト記録に保管しています。

<a id="chinese"></a>

## 中文

每个组件按其适用条款分发。项目负责人负责需求发现、工程判断、交互设计与检查，AI协助编写和检查代码。上游模型与库作者的贡献和声明予以保留。

| 组件 | 来源与保留的声明 | 用途 |
| --- | --- | --- |
| Moku/Kaya | [Moku](https://github.com/kaya-go/moku)、[固定版本的Moku-v4模型](https://huggingface.co/kaya-go/moku-v4/tree/0449e6af8c67c24c0709752970dc2d4205314a43)、[模型卡](backend/acquisition/rgb_round/models/moku_model_card.md#chinese)、[来源记录](backend/acquisition/rgb_round/models/provenance.json)、[保留的许可证](backend/acquisition/rgb_round/models/AGPL-3.0.txt) | 自动角点与棋子识别使用上游模型；不含权重。模型卡标为AGPL-3.0。 |
| 本地Moku适配代码 | `backend/acquisition/rgb_round/code/LICENSE.txt` | 适配与测试工作适用MIT；模型另有条款。 |
| OpenCV Zoo的MediaPipe手掌／手部模型与适配代码 | [OpenCV Zoo](https://github.com/opencv/opencv_zoo)；固定URL、哈希与Apache-2.0文本保存在`backend/acquisition/rgb_round/models/hand_detection/` | 手机默认手部检查需要两个模型。包含Python适配代码与声明，不含模型权重。 |
| KataGo | [KataGo](https://github.com/lightvector/KataGo)；`licenses/KataGo-LICENSE.txt` | 单独安装的可执行文件，不随仓库附带。其二进制依赖另有条款。 |
| KataGo官方神经网络 | [网络许可证](https://katagotraining.org/network_license/)；保留页面`licenses/KataGo-network-license.html` | 不含网络文件。其条款与可执行程序的代码许可证分开。 |
| 早期便携复盘模块 | `app/src/main/assets/vendor/portable/LICENSE` | 采用的复盘代码保留原声明。 |
| Python库 | `requirements-backend.txt` | 单独安装，保留实际使用的NumPy、Pillow、OpenCV、ONNX Runtime及sgfmill发行包的许可与声明。 |

保留的Moku许可证与[固定的上游文件](https://github.com/kaya-go/moku/blob/562fa371e7a4fafa86c1873daee4d7b3af4fd4d8/LICENSE)一致，其中第13节与[GNU AGPL-3.0文本](https://www.gnu.org/licenses/agpl-3.0.html)不同。将应用与模型合并分发前，请向模型作者确认适用条款。

项目自建文件中已有声明的部分适用上述声明。仓库尚无覆盖其余全部应用与工具文件的许可证，重新分发这些文件的许可仍需与贡献者商定。分发时须附上实际依赖的声明。模型权重、凭据、私人照片与团队硬件图纸另行提供或保留在本地项目记录。
