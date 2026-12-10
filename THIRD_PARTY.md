# Third-party components and distribution status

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

