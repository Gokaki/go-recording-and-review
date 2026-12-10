# Desktop backend setup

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
