"""RGB-MODEL12: independently written manual-grid adapter for public Moku-v4.

Adapter code: MIT. Model and upstream Moku/Kaya: AGPL-3.0; see models/provenance.json.
No upstream source is vendored. This is not Kaya's automatic corner pipeline.
"""
from __future__ import annotations

import hashlib
import io
import math
import numbers
import sys
import time
from pathlib import Path

import numpy as np
from PIL import Image, ImageOps
from weak_evidence_export import build_weak_black_evidence
from runtime_dependencies import prepare_dependency

MODEL_SHA256 = "1cb25057bbc433f4db6838ce28a4dfa9c1ffb2d9b7e0d078aa437eb9ae79dc94"
MODEL_REVISION = "0449e6af8c67c24c0709752970dc2d4205314a43"
MODEL_PATH = Path.home() / ".cache/go-acquisition/moku-v4/model.onnx"
THRESHOLD = 0.035
SNAP_LIMIT_CELLS = 0.45
POLICY = "RGB-MODEL12-manual-grid-v1"


def _sha(data):
    return hashlib.sha256(data).hexdigest()


def _number(x):
    return isinstance(x, numbers.Real) and not isinstance(x, (bool, np.bool_)) and math.isfinite(x)


def validate_geometry(board_size, corners, width, height):
    if type(board_size) is not int or board_size not in (9, 13, 19):
        raise ValueError("board_size must be integer 9, 13 or 19")
    if not isinstance(corners, (list, tuple)) or len(corners) != 4:
        raise ValueError("four TL/TR/BR/BL corners required")
    if any(not isinstance(p, (list, tuple)) or len(p) != 2 or not all(_number(v) for v in p) for p in corners):
        raise ValueError("corners must contain finite numeric xy pairs")
    q = np.asarray(corners, dtype=np.float64)
    if np.any(q < 0) or np.any(q[:, 0] > width - 1) or np.any(q[:, 1] > height - 1):
        raise ValueError("corners outside EXIF-oriented image")
    if not (q[0, 0] < q[1, 0] and q[3, 0] < q[2, 0] and q[0, 1] < q[3, 1] and q[1, 1] < q[2, 1]):
        raise ValueError("corners must be image-aligned TL/TR/BR/BL")
    e = np.roll(q, -1, axis=0) - q
    cross = e[:, 0] * np.roll(e[:, 1], -1) - e[:, 1] * np.roll(e[:, 0], -1)
    if np.any(cross <= 1e-6):
        raise ValueError("corners must form a nondegenerate convex quadrilateral")
    return q


def homography(source, target):
    a, b = [], []
    for (x, y), (u, v) in zip(source, target):
        a.extend(([x, y, 1, 0, 0, 0, -u*x, -u*y], [0, 0, 0, x, y, 1, -v*x, -v*y]))
        b.extend((u, v))
    h = np.linalg.solve(np.asarray(a, dtype=float), np.asarray(b, dtype=float))
    return np.append(h, 1).reshape(3, 3)


def preprocess(rgb):
    """640-square half-pixel bilinear RGB, float32 CHW /255, no antialias/normalization.

    Replicated boundaries: clamp floor and floor+1 independently. This corrects the
    inspected Kaya code's upper-left upsampling edge convention. Aspect ratio is
    stretched, not letterboxed. Implementation uses independent NumPy operations.
    """
    height, width, _ = rgb.shape
    xs = (np.arange(640, dtype=float) + .5) * width / 640 - .5
    ys = (np.arange(640, dtype=float) + .5) * height / 640 - .5
    xf, yf = np.floor(xs), np.floor(ys)
    x0, y0 = np.clip(xf, 0, width-1).astype(int), np.clip(yf, 0, height-1).astype(int)
    x1, y1 = np.clip(xf+1, 0, width-1).astype(int), np.clip(yf+1, 0, height-1).astype(int)
    fx, fy = (xs-xf)[None, :, None], (ys-yf)[:, None, None]
    out = (rgb[y0[:, None], x0] * (1-fx)*(1-fy) + rgb[y0[:, None], x1]*fx*(1-fy)
           + rgb[y1[:, None], x0]*(1-fx)*fy + rgb[y1[:, None], x1]*fx*fy)
    return np.ascontiguousarray((out / 255).transpose(2, 0, 1)[None], dtype=np.float32)


def map_detections(logits, boxes, width, height, board_size, corners):
    """Fixed policy: best-class query, threshold, manual homography, .45-cell snap.

    Absent detection -> inferred EMPTY suggestion. Opposite-colour cell collision
    or a near-grid detection failing the snap limit -> UNKNOWN. No learned empty score.
    """
    logits, boxes = np.asarray(logits), np.asarray(boxes)
    if logits.shape != (1, 300, 3) or boxes.shape != (1, 300, 4):
        raise ValueError("unexpected Moku-v4 output shape")
    if not np.isfinite(logits).all() or not np.isfinite(boxes).all():
        raise ValueError("nonfinite model output")
    scores = 1 / (1 + np.exp(-np.clip(logits[0].astype(float), -700, 700)))
    n = board_size
    h = homography(corners, [[0, 0], [n-1, 0], [n-1, n-1], [0, n-1]])
    hits = [[] for _ in range(n*n)]
    ambiguous = set()
    records = []
    for query in range(300):
        cls = int(np.argmax(scores[query])); score = float(scores[query, cls])
        if cls == 2 or score < THRESHOLD:
            continue
        cx, cy = boxes[0, query, :2] * [width, height]
        p = h @ [cx, cy, 1]
        if abs(p[2]) < 1e-12:
            continue
        gx, gy = p[:2] / p[2]
        col, row = math.floor(gx+.5), math.floor(gy+.5)
        residual = float(max(abs(gx-col), abs(gy-row)))
        rec = dict(query=query, state=cls+1, score=score, source_x=float(cx), source_y=float(cy),
                   grid_x=float(gx), grid_y=float(gy), row=row, col=col, residual_cells=residual)
        if not (0 <= row < n and 0 <= col < n):
            rec['status'] = 'outside_manual_grid'
        elif residual > SNAP_LIMIT_CELLS:
            ambiguous.add(row*n+col); rec['status'] = 'grid_snap_rejected'
        else:
            hits[row*n+col].append(rec); rec['status'] = 'mapped'
        records.append(rec)
    states, diagnostics, features = [], [], []
    for i, cell in enumerate(hits):
        row, col = divmod(i, n)
        colours = {r['state'] for r in cell}
        if i in ambiguous or len(colours) > 1:
            state, reason, confidence = -1, 'ambiguous_detection_or_grid_snap', None
        elif cell:
            best = max(cell, key=lambda r:r['score'])
            state, reason, confidence = best['state'], 'detected_stone', best['score']
        else:
            state, reason, confidence = 0, 'empty_inferred_no_detection', None
        states.append(state)
        diagnostics.append(dict(row=row, col=col, reason=reason, confidence=confidence,
                                detection_queries=[r['query'] for r in cell], reviewed=False))
        features.append(dict(row=row, col=col, x_rectified=50+col*799/(n-1),
                             y_rectified=50+row*799/(n-1), feature_kind='detector_grid_location_only'))
    return states, diagnostics, features, records, h


class MokuRecognizer:
    """One reusable CPU session. Server should serialize calls to an instance."""
    def __init__(self, model_path=None, intra_op_threads=2):
        started = time.perf_counter()
        path = Path(model_path) if model_path is not None else MODEL_PATH
        actual = _sha(path.read_bytes())
        if actual != MODEL_SHA256:
            raise ValueError("Moku model SHA256 mismatch")
        if type(intra_op_threads) is not int or intra_op_threads < 1:
            raise ValueError("intra_op_threads must be a positive integer")
        prepare_dependency('onnxruntime')
        import onnxruntime as ort
        options = ort.SessionOptions()
        options.intra_op_num_threads = intra_op_threads
        options.inter_op_num_threads = 1
        self.session = ort.InferenceSession(str(path), sess_options=options, providers=['CPUExecutionProvider'])
        self.model_path, self.model_sha256 = str(path), actual
        self.runtime_version, self.threads = ort.__version__, intra_op_threads
        self.initialization_ms = (time.perf_counter()-started)*1000

    def recognize(self, image_bytes, board_size, corners):
        start = time.perf_counter()
        if type(image_bytes) is not bytes or not image_bytes or len(image_bytes) > 32*1024*1024:
            raise ValueError("nonempty encoded image bytes up to 32 MiB required")
        with Image.open(io.BytesIO(image_bytes)) as im:
            if im.width*im.height > 32_000_000 or min(im.size) < 2:
                raise ValueError("image pixel budget exceeded or dimensions too small")
            rgb = np.array(ImageOps.exif_transpose(im).convert('RGB'))
        height, width, _ = rgb.shape
        q = validate_geometry(board_size, corners, width, height)
        decoded = time.perf_counter()
        tensor = preprocess(rgb)
        ready = time.perf_counter()
        names = [o.name for o in self.session.get_outputs()]
        outputs = dict(zip(names, self.session.run(None, {self.session.get_inputs()[0].name:tensor})))
        inferred = time.perf_counter()
        states, diagnostics, features, detections, grid_h = map_detections(
            outputs['logits'], outputs['pred_boxes'], width, height, board_size, q)
        done = time.perf_counter()
        source_sha=_sha(image_bytes);rgb_sha=_sha(rgb.tobytes())
        weak=build_weak_black_evidence(outputs['logits'],outputs['pred_boxes'],width=width,height=height,
             board_size=board_size,corners=q,grid_homography=grid_h,source_sha256=source_sha,
             canonical_rgb_sha256=rgb_sha,model_sha256=self.model_sha256)
        exported=time.perf_counter()
        rect_h = np.array([[799/(board_size-1), 0, 50], [0, 799/(board_size-1), 50], [0, 0, 1]]) @ grid_h
        return dict(schema_version=1, method=POLICY, board_size=board_size,
                    coordinate_system='top-left-row-major', states=states, known=[s != -1 for s in states],
                    reviewed=False, point_reviewed=[False]*len(states), features=features,
                    next_player=None, history=None,
                    source_sha256=source_sha, canonical_rgb_sha256=rgb_sha,
                    canonical_size=[width, height], grid_corners_tl_tr_br_bl=q.tolist(),
                    weak_black_evidence=weak,
                    source_to_rectified_H=rect_h.tolist(),
                    diagnostics=diagnostics, detections=detections,
                    absence_policy='infer EMPTY suggestion from no accepted stone; no EMPTY model class; every point needs review',
                    time_semantics='offline photograph; call durations are not source/exposure timestamps',
                    provenance=dict(model='kaya-go/moku-v4', model_revision=MODEL_REVISION,
                                    model_sha256=self.model_sha256, model_license='AGPL-3.0', adapter_license='MIT',
                                    threshold=THRESHOLD, snap_limit_cells=SNAP_LIMIT_CELLS,
                                    preprocessing='EXIF once; RGB8; half-pixel bilinear stretch640 with replicated boundary; float32CHW/255; no mean/std',
                                    runtime='onnxruntime '+self.runtime_version, providers=self.session.get_providers(),
                                    intra_op_threads=self.threads, geometry='operator supplied; automatic corners not used'),
                    timing_ms=dict(decode_geometry=(decoded-start)*1000, preprocess=(ready-decoded)*1000,
                                   inference=(inferred-ready)*1000, postprocess=(done-inferred)*1000,
                                   weak_evidence_export=(exported-done)*1000,
                                   total=(exported-start)*1000, session_initialization=self.initialization_ms))


def main():
    import argparse, json
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('image', type=Path)
    parser.add_argument('--board-size', type=int, required=True)
    parser.add_argument('--corners', required=True, help='JSON TL/TR/BR/BL xy array')
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    result = MokuRecognizer().recognize(args.image.read_bytes(), args.board_size, json.loads(args.corners))
    with args.output.open('x') as f:
        json.dump(result, f, indent=2, allow_nan=False); f.write('\n')


if __name__ == '__main__':
    main()
