"""Original MIT research wrapper; imports pinned Apache-2.0 OpenCV Zoo code.

No camera, server, recorder, or automatic visibility approval.
"""
from pathlib import Path
import hashlib
import importlib.util
import json
import sys
import time
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
ASSETS = ROOT / 'models' / 'hand_detection'
if str(ROOT/'code') not in sys.path:sys.path.insert(0,str(ROOT/'code'))
from runtime_dependencies import prepare_dependency
prepare_dependency('cv2')
import cv2 as cv


def upstream(name, filename):
    spec = importlib.util.spec_from_file_location(name, ASSETS / filename)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def raster(rgb):
    if not isinstance(rgb, np.ndarray) or rgb.dtype != np.uint8 or rgb.ndim != 3 or rgb.shape[2] != 3:
        raise ValueError('expected nonempty uint8 RGB raster')
    if min(rgb.shape[:2]) < 32:
        raise ValueError('raster too small')
    return np.ascontiguousarray(rgb)


def grid(corners, n):
    q = np.asarray(corners, dtype=np.float64)
    if type(n) is not int or n not in (9, 13, 19) or q.shape != (4, 2) or not np.isfinite(q).all():
        raise ValueError('finite TL/TR/BR/BL corners and9/13/19 required')
    if not cv.isContourConvex(q.astype(np.float32)) or cv.contourArea(q.astype(np.float32)) < 1:
        raise ValueError('nondegenerate convex quadrilateral required')
    hom = cv.getPerspectiveTransform(np.array([[0,0],[n-1,0],[n-1,n-1],[0,n-1]], np.float32), q.astype(np.float32))
    coordinates = np.array([[c, r] for r in range(n) for c in range(n)], dtype=np.float64)
    v = np.c_[coordinates, np.ones(n*n)] @ hom.T
    if np.any(np.abs(v[:, 2]) < 1e-12):
        raise ValueError('grid projects to infinity')
    return v[:, :2] / v[:, 2:], float(np.median(np.linalg.norm(np.roll(q,-1,axis=0)-q,axis=1)/(n-1)))


def masks(detections, shape, pitch):
    height, width = shape[:2]
    tight = np.zeros((height, width), np.uint8)
    broad = np.zeros_like(tight)

    def rect(box):
        x0, y0, x1, y1 = box
        if not np.isfinite(box).all() or x1 <= x0 or y1 <= y0:
            return
        left, top = max(0, int(np.floor(x0))), max(0, int(np.floor(y0)))
        right, bottom = min(width-1, int(np.ceil(x1))), min(height-1, int(np.ceil(y1)))
        if right >= left and bottom >= top:
            cv.rectangle(broad, (left, top), (right, bottom), 1, -1)

    for d in detections:
        box = np.asarray(d['palm_box_xyxy'], dtype=float)
        middle = (box[:2]+box[2:])/2
        half = box[2:]-box[:2]  #2x original width/height
        rect(np.r_[middle-half,middle+half])
        if d['pose'] is not None:
            pose = d['pose']
            points = np.asarray(pose['landmarks_xy'], dtype=float)
            hull = cv.convexHull(np.rint(points).astype(np.int32))
            cv.fillConvexPoly(tight,hull,1)
            rect(np.asarray(pose['box_xyxy'],float))
    radius = max(1,round(.25*pitch))
    tight = cv.dilate(tight,cv.getStructuringElement(cv.MORPH_ELLIPSE,(radius*2+1,radius*2+1)))
    return {'landmark_hull':tight,'broad_union':broad}


class HandDetector:
    def __init__(self):
        start = time.perf_counter()
        provenance = json.loads((ASSETS/'provenance.json').read_text())
        for item in provenance['models']:
            path = ASSETS/item['file']
            if hashlib.sha256(path.read_bytes()).hexdigest() != item['sha256']:
                raise ValueError('hand model hash mismatch')
        palm = upstream('hand12_zoo_palm', 'palm_detection_mediapipe_mp_palmdet.py')
        pose = upstream('hand12_zoo_pose', 'handpose_estimation_mediapipe_mp_handpose.py')
        self.palm = palm.MPPalmDet(str(ASSETS/'palm_detection_mediapipe_2023feb.onnx'),
                                  backendId=cv.dnn.DNN_BACKEND_OPENCV,targetId=cv.dnn.DNN_TARGET_CPU)
        self.pose = pose.MPHandPose(str(ASSETS/'handpose_estimation_mediapipe_2023feb.onnx'),
                                  backendId=cv.dnn.DNN_BACKEND_OPENCV,targetId=cv.dnn.DNN_TARGET_CPU)
        self.init_ms = (time.perf_counter()-start)*1000

    def detect(self, rgb, corners, board_size=13):
        start = time.perf_counter();rgb = raster(rgb)
        locations, pitch = grid(corners,board_size)
        if (locations[:,0]<0).any() or (locations[:,1]<0).any() or (locations[:,0]>rgb.shape[1]-1).any() or (locations[:,1]>rgb.shape[0]-1).any():
            raise ValueError('reference grid outside raster')
        bgr = np.ascontiguousarray(rgb[:,:,::-1])
        t=time.perf_counter();palms=self.palm.infer(bgr);palm_ms=(time.perf_counter()-t)*1000
        detections=[];pose_ms=0
        for palm in palms:
            t=time.perf_counter();p=self.pose.infer(bgr,palm);pose_ms+=(time.perf_counter()-t)*1000
            d={'palm_box_xyxy':palm[:4].tolist(),'palm_landmarks_xy':palm[4:18].reshape(7,2).tolist(),
               'palm_score':float(palm[-1]),'pose':None}
            if p is not None:
                d['pose']={'box_xyxy':p[:4].tolist(),'landmarks_xy':p[4:67].reshape(21,3)[:,:2].tolist(),
                           'presence_score':float(p[-1]),'handedness_output':float(p[-2])}
            detections.append(d)
        candidate_masks=masks(detections,rgb.shape,pitch)
        ij=np.rint(locations).astype(int)
        grid_mask={name:(mask[ij[:,1],ij[:,0]]!=0).tolist() for name,mask in candidate_masks.items()}
        return {'schema':1,'reviewed':False,'visible_hand_candidate':bool(detections),
                'visibility':'HAND_CANDIDATE' if detections else 'UNDETERMINED',
                'no_detection_means_clear':False,'detections':detections,
                'palm_count':len(detections),'qualified_pose_count':sum(d['pose'] is not None for d in detections),
                'grid_candidate_unknown':grid_mask,'grid_locations_xy':locations.tolist(),
                'policy':'upstream-default-palm0.5/pose0.8; hull+0.25pitch; 2x-palm/pose-box-union; research-only',
                'timing_ms':{'palm':palm_ms,'pose_total':pose_ms,'total':(time.perf_counter()-start)*1000}}
