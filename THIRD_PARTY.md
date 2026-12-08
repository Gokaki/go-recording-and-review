# Third-party components and distribution status

This is a local source-review candidate. The student project lead coordinated requirements, AI-assisted implementation and review. Model and library authors retain their own contributions. There is no new blanket licence that replaces component terms.

| Component | Source and retained notice | Use |
| --- | --- | --- |
| Moku/Kaya | [Moku](https://github.com/kaya-go/moku), [pinned Moku-v4 model](https://huggingface.co/kaya-go/moku-v4/tree/0449e6af8c67c24c0709752970dc2d4205314a43); `backend/acquisition/rgb_round/models/` | Automatic corners and stone recognition use the upstream model; weights are excluded. The model card identifies AGPL-3.0. |
| Local Moku adapters | `backend/acquisition/rgb_round/code/LICENSE.txt` | The original adapter notice is MIT and explicitly scoped to the adapter/test work. It does not relicense the model. |
| OpenCV Zoo MediaPipe palm/hand models and adapters | [OpenCV Zoo](https://github.com/opencv/opencv_zoo); pinned URLs/hashes and Apache-2.0 texts in `backend/acquisition/rgb_round/models/hand_detection/` | Both models are required by the phone's default hand check. Python adapters and notices are included; model weights are excluded. |
| KataGo | [KataGo](https://github.com/lightvector/KataGo); `licenses/KataGo-LICENSE.txt` | Separate installed executable; not bundled. Its binary dependencies have additional terms. |
| Official KataGo neural network | [Network licence](https://katagotraining.org/network_license/); retained page `licenses/KataGo-network-license.html` | Network file is excluded. Its terms are separate from the executable's code licence. |
| Earlier portable review module | `app/src/main/assets/vendor/portable/LICENSE` | Retain its existing notice with the selected review code. |
| Python libraries | `requirements-backend.txt` | Install separately. Preserve licence/notice information for the actual NumPy, Pillow, OpenCV, ONNX Runtime and sgfmill distributions used. |

The local source audit identified a difference between the previously saved Moku AGPL text and the standard licence text. The original retained notice has not been silently replaced. Before publishing a combined distribution, check the authoritative upstream terms, complete licence text, dependency notices and team permission for the project-created code. No weights, trained model claim, private hardware drawing or user photograph is included in this candidate.

