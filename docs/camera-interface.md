# Questions for the first camera-to-app integration

The implemented software receives a complete JPEG, saves the original privately, and submits it to the local recognition service. The December hardware plan does not yet specify this HTTP contract. Confirm the following against the actual firmware before using the camera as a live source.

| Item | Current evidence | Confirmation or physical check |
|---|---|---|
| Exact assembly | 20970 baseboard, original ESP-WROOM-32, OV2640-F0524A and USB-to-TTL adapter appear in the current plan. | Confirm received revisions, camera connector, module markings and what the baseboard kit includes. Do not substitute a different ESP32-CAM board or module suffix without agreement. |
| Power and programming | The plan proposes 5 V input for the assembly. | Confirm the assembled input connector, regulator path, USB-to-TTL logic levels, programming procedure and actual current requirement. Do not apply an assembly input voltage directly to the bare module. |
| Network | The plan includes wireless image transfer. | Confirm access-point or router mode, connection sequence, address discovery and whether the phone can reach both the camera and the computer gateway. |
| Snapshot response | The current software expects one complete JPEG per HTTP request. | Confirm URL, method, headers, authentication if needed, complete response boundaries and status when a frame is unavailable. An HTML home page or an MJPEG stream is a different response. |
| Image geometry | The plan does not give output dimensions, crop or orientation. | Record actual width, height, rotation, mirror state and whether these remain constant. Recognition coordinates must refer to the saved original image. |
| Optics and lighting | The planned sensor is OV2640-F0524A. Historical OV5647 framing calculations concern another lens. | Check focus, all outer intersections, stone appearance, hand occlusion, glare and exposure on a real board at the intended mounting height. |
| Image quality and size | No JPEG quality or byte budget is specified in the plan. | Measure representative complete frames. Check compatibility with the app's documented byte and request-time limits without assuming that compressed file size alone predicts recognition quality. |
| Timing | No acquisition cadence is specified. | Measure time between completed frames, exposure or source timestamps if the firmware provides them, and behaviour when requests overlap. Keep local receipt time distinct from source capture time. |
| Disconnection | No camera-side recovery or image cache is specified. | Interrupt and restore the connection during a controlled trial; record which images were actually saved and whether the game must pause for review. Do not assume an SD-card cache exists. |
| Mount and loaded operation | Assembly size and height are estimates; older CAD has a different electronics envelope. | Measure received parts, connectors and cable exits before deciding enclosure fit. Check tilt, vibration, power stability, temperature and wireless operation with the enclosure closed. |

Record the firmware version, assembly revision, actual endpoint, test conditions and retained original-image hashes when these checks are performed. This checklist is preparation; no camera hardware trial was performed for this repository review.
