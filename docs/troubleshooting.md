# Recover a recording or analysis session

Keep the app's stored data while diagnosing a problem. The phone retains originals and game history; the separate computer performs recognition and KataGo analysis. Start with the symptom below.

| What you see | Check and next action |
| --- | --- |
| The computer service cannot start | Run `python tools/check_setup.py` with the same Python environment and binary/model paths used for startup. Follow the missing-file or dependency action, then use the [backend commands](backend-setup.md) to check native libraries and model loading. |
| A missing Python package message | Activate the backend virtual environment and install `requirements-backend.txt`. The checker reports metadata/module discovery; the intentional service startup tests whether native modules load. |
| The gateway responds at `/health`, but analysis is unavailable | `/health` establishes that the gateway process is reachable. Check the recognition service terminal on port 8765 and the history executable/model settings on port 8766. They use separate KataGo sessions. |
| The phone cannot reach the computer | Use the computer's LAN address, put both on a reachable local network, and check firewall permissions. `127.0.0.1` on a phone is the phone itself. Android Emulator normally reaches its host through `10.0.2.2`. Keep the model service on loopback. |
| The gateway asks for a token | Enter the token printed by that gateway, or stored in its selected token file. Keep it out of screenshots and shared logs. The token is a connection credential, not the computer's login password. |
| The camera response is rejected or times out | Confirm that its configured address returns one complete JPEG per request, not an HTML page or MJPEG stream. The mobile request has a total 20-second deadline and an 8 MiB limit. Check a saved frame with the [local photo tool](input-checks.md). |
| Recording remains at zero moves | An empty starting board and an unchanged board do not add moves. A new move needs stable legal observations with distinct image fingerprints. A cached byte-identical snapshot cannot supply those samples. |
| The board is briefly unclear | Keep hands clear and wait for the next photo. If the unclear interval persists, recording pauses. Check framing, focus and glare before choosing Resume recording. |
| Photos stopped arriving | Restore the camera and computer connections. Use Reconnect or Resume recording once the view is clear. The existing record stays saved. |
| Changes could not be followed | The app ends and saves that record when intermediate moves are missing. Start a new record after inspecting the board; do not fill in unseen moves by guessing. |
| Analysis is not ready yet | The app makes bounded retries for temporary failures. Inspect the computer terminal if the problem persists; the history request times out after 30 seconds. Reconnect/Resume can requeue failed analysis. Increasing search threads does not raise that deadline. |
| The game could not be saved | Recording pauses. Check available phone storage and reopen the saved record before resuming. Preserve app data rather than clearing it as a troubleshooting step. |
| The app reopens in Paused state | This is the saved interrupted recording. Review it, then Resume recording or End game. |

The current recording flow has no pass control. A photograph of an unchanged board cannot indicate whether a player passed. These instructions support the implemented prototype; target-phone and complete physical-camera game trials are still pending.

When asking for engineering help, include the action, the visible message, OS and Python versions, selected hardware backend, and whether a controlled example or physical camera was used. Redact tokens, private photos, LAN addresses and personal filesystem paths from shared logs.
