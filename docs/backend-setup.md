# Desktop backend setup

The source uses `tools/phone_gateway.py` and `backend/acquisition/`. The history gateway's acquisition path is adapted to this repository. The demonstrated APK used the original project layout; see [Source edition](source-edition.md).

The phone stores photographs and game history locally. Board recognition and KataGo analysis run on a desktop computer. The desktop requires Python 3.11–3.13, NumPy, Pillow, OpenCV and ONNX Runtime. Use a virtual environment and the recorded `requirements-backend.txt`. The dependency versions were recorded for an earlier Python 3.12 environment; installation on other systems needs verification.

```sh
python3.12 -m venv .venv
.venv/bin/python -m pip install -r requirements-backend.txt
```

Provide the pretrained weights separately. They are excluded from the source package.

| Model | Required location | SHA-256 |
|---|---|---|
| Moku-v4 | `~/.cache/go-acquisition/moku-v4/model.onnx` | `1cb25057bbc433f4db6838ce28a4dfa9c1ffb2d9b7e0d078aa437eb9ae79dc94` |
| Palm detection | `backend/acquisition/rgb_round/models/hand_detection/palm_detection_mediapipe_2023feb.onnx` | `78ff51c38496b7fc8b8ebdb6cc8c1abb02fa6c38427c6848254cdaba57fcce7c` |
| Hand pose | `backend/acquisition/rgb_round/models/hand_detection/handpose_estimation_mediapipe_2023feb.onnx` | `db0898ae717b76b075d9bf563af315b29562e11f8df5027a1ef07b02bef6d81c` |
| KataGo b18 | `~/.cache/go-acquisition/katago13-official-model/kata1-b18c384nbt-s9996604416-d4316597426.bin.gz` | `9d7a6afed8ff5b74894727e156f04f0cd36060a24824892008fbb6e0cba51f1d` |

The Moku provenance file records the pinned Hugging Face URL. The hand-detection provenance file records the pinned OpenCV Zoo URLs and Apache-2.0 attribution. The current phone recognition request enables hand detection, so both hand models and their Python adapters are required. The KataGo network is available from its [official network file](https://media.katagotraining.org/uploaded/networks/models/kata1/kata1-b18c384nbt-s9996604416-d4316597426.bin.gz).

Moku weights are identified as AGPL-3.0. The local adapter has a separate MIT notice. KataGo code and its official neural network have separate licenses. Retain the upstream license files and review their requirements before redistribution. A repository-wide license has to account for each component.

Install a KataGo executable built for the desktop's OS and architecture. The commands below use the original cache convention; replace the executable path when needed. Run each service in a separate terminal, from the repository root:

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
  --history-model "$HOME/.cache/go-acquisition/katago13-official-model/kata1-b18c384nbt-s9996604416-d4316597426.bin.gz"
```

The gateway prints a newly generated access token when no token file is supplied. Enter it only in the local app. Keep tokens out of source control, screenshots and shared logs. Use the computer's LAN address with port 8766 on a physical phone; `127.0.0.1` on the phone refers to the phone itself. The services use local HTTP, not a public deployment. Keep the recognition backend on loopback.

The recognition server starts a KataGo session during startup. The phone history gateway lazily starts another session on the first valid analysis request. The supplied trained configuration reports values from BLACK's perspective with a maximum of 32 visits. The server's unmodified default network is a test model, so use the explicit trained-network arguments above.

For an offline, model-free example, use `examples/recording-logic/`. Existing source tests also include pure rule and chart tests. HTTP gateway tests use controlled local servers and a fake Python engine; they exercise protocol behaviour without loading KataGo weights. Tests that read retained engine receipts need those fixture files. They do not establish a new real-engine or device run.

Run the included model-free HTTP checks with Node.js on `PATH`:

```sh
python3 -B -m unittest discover -s tests -p 'test_*gateway.py' -v
```

For Android Emulator, `http://10.0.2.2:8766` reaches the host gateway when that host mapping is available. A physical phone uses the computer's actual LAN address. In the app's connection settings, enter the single-JPEG camera URL, gateway base URL and gateway access token. The expected camera response is a JPEG, not a web control page or continuous MJPEG stream. The health response at `http://127.0.0.1:8766/health` checks the gateway process; it does not verify that models have loaded or that the camera is reachable.

Do not copy old `.deps` directories, private photographs, local credentials or full research outputs. Gateway imports and CLI help were checked in this source edition. Its model-free HTTP tests passed with a controlled backend and fake engine. These commands have not been used to run a new recognition or real-engine session from this edition.
