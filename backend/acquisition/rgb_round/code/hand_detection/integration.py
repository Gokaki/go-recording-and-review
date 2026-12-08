"""Optional, synchronous hand-mask adapter. Original MIT; no UI or recorder writes."""
import copy
import hashlib
import json
import numpy as np
if __package__:
    from .hands import HandDetector,raster,ASSETS
else:
    from hands import HandDetector,raster,ASSETS


def apply_hand_mask(states, detection, mode='broad_union'):
    """Preserve all input codes; replace masked E/B/W/U with U in a separate copy."""
    if mode not in ('broad_union','landmark_hull','whole_frame_pause'):
        raise ValueError('unknown hand-mask mode')
    if not isinstance(states,(list,tuple)) or len(states) not in (81,169,361):
        raise ValueError('expected9/13/19 flat states')
    if any(type(x) is not int or x not in (-1,0,1,2) for x in states):
        raise ValueError('state codes must be exact integer E0/B1/W2/U-1')
    if not isinstance(detection,dict) or type(detection.get('visible_hand_candidate')) is not bool:
        raise ValueError('malformed detection')
    source=detection.get('grid_candidate_unknown')
    if not isinstance(source,dict):raise ValueError('missing masks')
    for key in ('broad_union','landmark_hull'):
        m=source.get(key)
        if not isinstance(m,list) or len(m)!=len(states) or any(type(x) is not bool for x in m):
            raise ValueError('mask dimensions/types mismatch')
    mask=[detection['visible_hand_candidate']]*len(states) if mode=='whole_frame_pause' else source[mode].copy()
    result=[-1 if flag else value for value,flag in zip(states,mask)]
    return {'original_states':list(states),'masked_states':result,'known':[x!=-1 for x in result],
            'known_count':sum(x!=-1 for x in result),
            'hand_detection':copy.deepcopy(detection),'hand_mask_mode':mode,'masked_grid':mask,
            'reviewed':False,'no_detection_means_clear':False}


class HandMasker:
    """Instantiate once; serialize calls just like other OpenCV DNN network instances."""
    def __init__(self):
        self.detector=HandDetector()
        self.provenance=json.loads((ASSETS/'provenance.json').read_text())

    def check(self,canonical_rgb,board_size,corners,states,mode='broad_union'):
        rgb=raster(canonical_rgb)
        if type(board_size) is not int or board_size not in (9,13,19) or not isinstance(states,(list,tuple)) or len(states)!=board_size**2:
            raise ValueError('board size and state count mismatch')
        if mode not in ('broad_union','landmark_hull','whole_frame_pause') or any(type(x) is not int or x not in (-1,0,1,2) for x in states):
            raise ValueError('invalid mask mode/state codes')
        detection=self.detector.detect(rgb,corners,board_size)
        detection['canonical_rgb_sha256']=hashlib.sha256(rgb.tobytes()).hexdigest()
        detection['canonical_dimensions']=[rgb.shape[1],rgb.shape[0]]
        detection['board_size']=board_size
        detection['corners_tl_tr_br_bl']=np.asarray(corners,dtype=float).tolist()
        detection['model_revision']=self.provenance['revision']
        detection['model_sha256']={x['file']:x['sha256'] for x in self.provenance['models']}
        detection['backend']='OpenCV DNN CPU'
        return apply_hand_mask(states,detection,mode)
