"""Declared input-only experiment. Original adapter/model/threshold remain unchanged.

Original MIT implementation; OpenCV is reused from the existing local installation.
Three fixed variants: raw, crop, warp. No automatic variant selection.
"""
import hashlib
import io
import sys
import time
from pathlib import Path

import numpy as np
from PIL import Image, ImageOps
from moku_recognizer import MokuRecognizer, validate_geometry, homography


def _cv2():
    from runtime_dependencies import prepare_dependency
    prepare_dependency('cv2')
    old = sys.dont_write_bytecode
    try:
        sys.dont_write_bytecode = True
        import cv2
    finally:
        sys.dont_write_bytecode = old
    return cv2


def transform_rgb(rgb, board_size, corners, variant):
    """Return RGB, transformed corners, original->transformed matrix and metadata."""
    height, width, _ = rgb.shape
    q = validate_geometry(board_size, corners, width, height)
    if variant == 'raw':
        return rgb, q.tolist(), np.eye(3), dict(kind='raw')
    if variant == 'crop':
        edge_pitches = np.linalg.norm(np.roll(q, -1, axis=0)-q, axis=1)/(board_size-1)
        margin = float(np.median(edge_pitches))
        x0=max(0,int(np.floor(q[:,0].min()-margin)))
        y0=max(0,int(np.floor(q[:,1].min()-margin)))
        x1=min(width,int(np.ceil(q[:,0].max()+margin)))
        y1=min(height,int(np.ceil(q[:,1].max()+margin)))
        h=np.array([[1,0,-x0],[0,1,-y0],[0,0,1]],dtype=float)
        return rgb[y0:y1,x0:x1].copy(),(q-[x0,y0]).tolist(),h,dict(
            kind='crop',bounds_xyxy_half_open=[x0,y0,x1,y1],margin_native_pixels=margin,
            margin_rule='one median of four edge pitches; floor min / ceil max / clip image')
    if variant == 'warp':
        cv2=_cv2()
        target=[[50,50],[849,50],[849,849],[50,849]]
        h=homography(q,target)
        warped=cv2.warpPerspective(rgb,h,(900,900),flags=cv2.INTER_LINEAR,
                                   borderMode=cv2.BORDER_CONSTANT,borderValue=(128,128,128))
        return warped,target,h,dict(kind='warp',size=[900,900],outer_grid=[50,849],
                                   interpolation='OpenCV INTER_LINEAR',border='constant RGB128',opencv=cv2.__version__)
    raise ValueError('variant must be raw, crop or warp')


class MokuVariantRecognizer:
    def __init__(self, recognizer=None):
        self.base = recognizer if recognizer is not None else MokuRecognizer()

    def recognize(self, image_bytes, board_size, corners, variant='raw'):
        if variant == 'raw':
            result = self.base.recognize(image_bytes, board_size, corners)
            result['input_variant']='raw'
            return result
        if variant not in ('crop','warp'):
            raise ValueError('variant must be raw, crop or warp')
        start=time.perf_counter()
        if type(image_bytes) is not bytes or not image_bytes or len(image_bytes)>32*1024*1024:
            raise ValueError('nonempty encoded image bytes up to32MiB required')
        with Image.open(io.BytesIO(image_bytes)) as im:
            if im.width*im.height>32_000_000 or min(im.size)<2:
                raise ValueError('invalid image dimensions or pixel budget')
            rgb=np.array(ImageOps.exif_transpose(im).convert('RGB'))
        transformed, tq, h, metadata=transform_rgb(rgb,board_size,corners,variant)
        encoded=io.BytesIO(); Image.fromarray(transformed).save(encoded,format='PNG')
        transformation_done=time.perf_counter()
        result=self.base.recognize(encoded.getvalue(),board_size,tq)
        # Transformed-image weak coordinates must never be exposed as original raw evidence.
        result.pop('weak_black_evidence',None)
        # Preserve the actual transformed input identity before restoring caller identity.
        metadata.update(encoded_model_source_sha256=result['source_sha256'],
                        canonical_model_source_rgb_sha256=result['canonical_rgb_sha256'],
                        transformed_size=result['canonical_size'],
                        original_to_transformed_H=h.tolist())
        inverse=np.linalg.inv(h)
        for detection in result['detections']:
            tx,ty=detection['source_x'],detection['source_y']
            original=inverse @ [tx,ty,1]
            detection['transformed_source_x']=tx; detection['transformed_source_y']=ty
            detection['source_x']=float(original[0]/original[2])
            detection['source_y']=float(original[1]/original[2])
        result['input_variant']=variant
        result['method']='RGB-MODEL12-input-variants-v1:'+variant
        result['source_sha256']=hashlib.sha256(image_bytes).hexdigest()
        result['canonical_rgb_sha256']=hashlib.sha256(rgb.tobytes()).hexdigest()
        result['canonical_size']=[rgb.shape[1],rgb.shape[0]]
        result['grid_corners_tl_tr_br_bl']=[[float(x),float(y)] for x,y in corners]
        result['source_to_rectified_H']=(np.asarray(result['source_to_rectified_H']) @ h).tolist()
        result['provenance']['input_transform']=metadata
        result['provenance']['geometry']='operator supplied original grid; declared input transform applied'
        result['timing_ms']['inner_recognition_total']=result['timing_ms']['total']
        result['timing_ms']['input_transform_decode_encode']=(transformation_done-start)*1000
        result['timing_ms']['total']=(time.perf_counter()-start)*1000
        return result
