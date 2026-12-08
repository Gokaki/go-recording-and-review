"""Apply optional hand coverage to the recognizer's original oriented photograph."""
import io,hashlib,time,copy
import numpy as np
from PIL import Image,ImageOps

def apply_photo_hand_check(photo,result,masker):
    started=time.perf_counter()
    if result.get('source_sha256')!=hashlib.sha256(photo).hexdigest():
        raise ValueError('Hand check and recognition must use the same photograph')
    with Image.open(io.BytesIO(photo)) as image:
        rgb=np.asarray(ImageOps.exif_transpose(image).convert('RGB'))
    rgb_sha=hashlib.sha256(rgb.tobytes()).hexdigest()
    if result.get('canonical_rgb_sha256')!=rgb_sha or result.get('canonical_size')!=[rgb.shape[1],rgb.shape[0]]:
        raise ValueError('Hand check and recognition have different oriented RGB pixels')
    n=result['board_size'];q=copy.deepcopy(result['grid_corners_tl_tr_br_bl'])
    original=list(result['states'])
    checked=masker.check(rgb,n,q,original,mode='broad_union')
    detection=checked['hand_detection']
    if detection.get('canonical_rgb_sha256')!=rgb_sha or detection.get('canonical_dimensions')!=result['canonical_size'] or detection.get('board_size')!=n or detection.get('corners_tl_tr_br_bl')!=q:
        raise ValueError('Hand mask does not match recognition image and grid')
    states=checked['masked_states'];mask=checked['masked_grid']
    if len(states)!=n*n or len(mask)!=n*n or any(type(x) is not bool for x in mask):
        raise ValueError('Hand mask dimensions or values differ from the board')
    if states!=[-1 if m else s for s,m in zip(original,mask)]:
        raise ValueError('Hand check changed an unmasked intersection')
    output=copy.deepcopy(result)
    output['states_before_hand_check']=original
    output['states']=states;output['known']=[s!=-1 for s in states]
    output['hand_detection']=detection
    output['hand_check']={k:detection[k] for k in ('visible_hand_candidate','palm_count','qualified_pose_count',
        'canonical_rgb_sha256','canonical_dimensions','board_size','corners_tl_tr_br_bl',
        'model_revision','model_sha256','backend','timing_ms')}
    output['hand_check'].update(mask_mode='broad_union',masked_indices=[i for i,m in enumerate(mask) if m],
        no_detection_means_clear=False,source_sha256=result['source_sha256'])
    output['classifier_policy']=(result.get('classifier_policy') or result['method'])+':hand-coverage'
    output['reviewed']=False
    for i,m in enumerate(mask):
        if m and 'diagnostics' in output:
            d=output['diagnostics'][i];d['reason_before_hand_check']=d.get('reason')
            d['reason']='detected_hand_area';d['confidence']=None
    output['timing_ms']=dict(result['timing_ms'])
    extra=(time.perf_counter()-started)*1000
    output['timing_ms']['hand_check']=extra
    output['timing_ms']['total']+=extra
    return output
