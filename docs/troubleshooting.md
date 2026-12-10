# Recover a recording or analysis session

Keep the app's stored data while diagnosing a problem. The phone retains originals and game history; the separate computer performs recognition and KataGo analysis. Start with the symptom below.

| What you see | Check and next action |
| --- | --- |
| The computer service cannot start | Run `.venv/bin/python -B tools/check_setup.py` from the repository root, using the environment and binary/model paths selected for startup. Follow the missing-file or dependency action, then use the [backend commands](backend-setup.md) to check native libraries and model loading. |
| A missing Python package message | Activate the backend virtual environment and run `python -m pip install -r requirements-backend.txt` from the repository root. Start the services again to check that their native libraries load. |
| The gateway responds at `/health`, but analysis is unavailable | `/health` establishes that the gateway process is reachable. Check the recognition service terminal on port 8765 and the history executable/model settings on port 8766. They use separate KataGo sessions. |
| The phone cannot reach the computer | Use the computer's LAN address, put both on a reachable local network, and check firewall permissions. `127.0.0.1` on a phone is the phone itself. Android Emulator normally reaches its host through `10.0.2.2`. Keep the model service on loopback. |
| The gateway asks for a token | Enter the token printed by that gateway, or stored in its selected token file, in the app's Connection password field. Keep it out of screenshots and shared logs. |
| The camera response is rejected or times out | Use a direct local-network URL that returns status 200 and one complete JPEG for a GET request. The app disables redirects and sends no camera authentication headers; HTML pages and MJPEG streams cannot supply the expected snapshot. The mobile request has a total 20-second network deadline and an 8 MiB limit. Check a saved frame with the [local photo tool](input-checks.md). |
| Recording remains at zero moves | An empty starting board and an unchanged board do not add moves. A new move needs stable legal observations with distinct image fingerprints. A cached byte-identical snapshot cannot supply those samples. |
| The board is briefly unclear | Keep hands clear and wait for the next photo. If the unclear interval persists, recording pauses. Check framing, focus and glare before choosing Resume recording. |
| Photos stopped arriving | Restore the camera and computer connections. Use Reconnect or Resume recording once the view is clear. The existing record stays saved. |
| Recording pauses after switching apps | Acquisition pauses when the app becomes hidden. Keep it in the foreground while recording; return and choose Resume recording to continue the saved game. |
| Changes could not be followed | The app ends and saves that record when intermediate moves are missing. Start a new record after inspecting the board; do not fill in unseen moves by guessing. |
| Analysis is not ready yet | The app automatically retries failed analysis up to twice. Inspect the computer terminal if the problem persists; the history request times out after 30 seconds. Reconnect or Resume recording can requeue failed analysis. Increasing search threads keeps the same deadline. |
| The game could not be saved | Recording pauses. Check available phone storage, close and reopen the app, and review the restored game before resuming. Keep the app's stored data while diagnosing the failure. |
| The app reopens in Paused state | This is the saved interrupted recording. Review it, then Resume recording or End game. |

The current recording flow has no pass control. A photograph of an unchanged board cannot indicate whether a player passed. Target-phone and complete physical-camera game trials are still pending.

When asking for engineering help, include the action, the visible message, OS and Python versions, selected hardware backend, and whether a controlled example or physical camera was used. Redact tokens, private photos, LAN addresses and personal filesystem paths from shared logs.
