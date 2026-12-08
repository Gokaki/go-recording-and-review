"""Two previously fixed view-combination rules; raw remains the default.

Original MIT adapter. Underlying Moku model remains AGPL-3.0. No fitting, learned
confidence calibration, independent-camera observation or history reconstruction.
"""
import copy
import hashlib
import math
import time

from moku_recognizer import MODEL_SHA256
from moku_variants import MokuVariantRecognizer

COMPOSITE_VIEWS = {'raw_crop_agree': ('raw','crop'),
                   'three_view_majority': ('raw','crop','warp')}


def combine_states(views, mode):
    if mode not in COMPOSITE_VIEWS: raise ValueError('unsupported composite mode')
    arrays=[views[k] for k in COMPOSITE_VIEWS[mode]]
    if not arrays or any(type(v) is not list or len(v)!=len(arrays[0]) for v in arrays):
        raise ValueError('view state lengths differ')
    if any(type(s) is not int or s not in (-1,0,1,2) for v in arrays for s in v):
        raise ValueError('view states must be integers -1,0,1,2')
    if mode=='raw_crop_agree':
        return [a if a==b else -1 for a,b in zip(*arrays)]
    return [next((s for s in (0,1,2) if votes.count(s)>=2),-1) for votes in zip(*arrays)]


def _validate_view(result, source_sha, board_size, corners, reference=None):
    if result.get('source_sha256')!=source_sha or result.get('board_size')!=board_size:
        raise ValueError('view source/grid identity mismatch')
    if result.get('coordinate_system')!='top-left-row-major': raise ValueError('view orientation mismatch')
    rgb_sha=result.get('canonical_rgb_sha256');size=result.get('canonical_size')
    if type(rgb_sha) is not str or len(rgb_sha)!=64 or any(c not in '0123456789abcdef' for c in rgb_sha):
        raise ValueError('missing canonical RGB identity')
    if type(size) is not list or len(size)!=2 or any(type(s) is not int or s<2 for s in size):
        raise ValueError('invalid canonical dimensions')
    if result.get('grid_corners_tl_tr_br_bl')!=corners: raise ValueError('view does not bind requested corners')
    n=board_size; states=result.get('states');known=result.get('known');features=result.get('features')
    if type(states) is not list or len(states)!=n*n or any(type(s) is not int or s not in (-1,0,1,2) for s in states):
        raise ValueError('malformed view states')
    if type(known) is not list or len(known)!=n*n or any(k is not (s!=-1) for k,s in zip(known,states)):
        raise ValueError('view known mask mismatch')
    if type(features) is not list or len(features)!=n*n: raise ValueError('view feature count mismatch')
    for i,f in enumerate(features):
        row,col=divmod(i,n)
        if f.get('row')!=row or f.get('col')!=col: raise ValueError('view feature order mismatch')
        for key,want in [('x_rectified',50+col*799/(n-1)),('y_rectified',50+row*799/(n-1))]:
            actual=f.get(key)
            if type(actual) not in (int,float) or not math.isfinite(actual) or actual!=want:
                raise ValueError('view feature geometry mismatch')
    if result.get('provenance',{}).get('model_sha256')!=MODEL_SHA256: raise ValueError('view model identity mismatch')
    if reference is not None:
        for key in ('canonical_rgb_sha256','canonical_size','grid_corners_tl_tr_br_bl','coordinate_system'):
            if result.get(key)!=reference.get(key): raise ValueError('view canonical image/geometry mismatch')


class MokuCompositeRecognizer:
    """Same image API with two extra optional variant names; one reused session.

    Pass an existing MokuVariantRecognizer to reuse a server's initialized session.
    Serialize calls on an instance. A failed constituent call raises, with no partial
    combined observation returned. There is no hidden result cache or automatic mode.
    """
    def __init__(self, variant_recognizer=None):
        self.views=variant_recognizer if variant_recognizer is not None else MokuVariantRecognizer()

    def recognize(self,image_bytes,board_size,corners,variant='raw'):
        if variant in ('raw','crop','warp'):
            return self.views.recognize(image_bytes,board_size,corners,variant=variant)
        if variant not in COMPOSITE_VIEWS:
            raise ValueError('variant must be raw, crop, warp, raw_crop_agree or three_view_majority')
        started=time.perf_counter()
        if type(image_bytes) is not bytes or not image_bytes: raise ValueError('encoded image bytes required')
        source_sha=hashlib.sha256(image_bytes).hexdigest();q=copy.deepcopy(corners)
        results={}
        for view in COMPOSITE_VIEWS[variant]:
            result=self.views.recognize(image_bytes,board_size,copy.deepcopy(q),variant=view)
            _validate_view(result,source_sha,board_size,q,results.get('raw'))
            results[view]=result
        merge_start=time.perf_counter()
        states=combine_states({k:v['states'] for k,v in results.items()},variant)
        raw=results['raw'];output=copy.deepcopy({k:v for k,v in raw.items()
            if k not in ('states','known','features','diagnostics','detections','provenance','timing_ms','weak_black_evidence')})
        output.update(method='RGB-MODEL12-fixed-view-combination-v1:'+variant,input_variant=variant,
                      states=states,known=[s!=-1 for s in states],reviewed=False,point_reviewed=[False]*len(states),
                      features=copy.deepcopy(raw['features']))
        diagnostics=[]
        for i,state in enumerate(states):
            votes={k:v['states'][i] for k,v in results.items()}
            diagnostics.append(dict(row=i//board_size,col=i%board_size,reason=(variant+'_accepted' if state!=-1 else variant+'_unresolved'),
                                    confidence=None,view_states=votes,support_views=[k for k,s in votes.items() if s==state and state!=-1],
                                    reviewed=False))
        output['diagnostics']=diagnostics
        output['detections']=[dict(copy.deepcopy(d),view=view) for view,r in results.items() for d in r['detections']]
        output['view_results']={view:dict(states=r['states'].copy(),known=r['known'].copy(),
                                         diagnostics=copy.deepcopy(r['diagnostics']),provenance=copy.deepcopy(r['provenance']),
                                         timing_ms=copy.deepcopy(r['timing_ms'])) for view,r in results.items()}
        output['provenance']=copy.deepcopy(raw['provenance'])
        output['provenance'].update(combination_rule=variant,views=list(results),model_passes=len(results),
                                    voting_confidence='not calibrated; confidence is null',
                                    prior_source='https://docs.ultralytics.com/yolov5/tutorials/test-time-augmentation/',
                                    adaptation='fixed Go-grid voting of our raw/crop/warp; not YOLOv5 TTA reproduction')
        output['absence_policy']='no EMPTY model class; combined EMPTY derives from absence-based view suggestions; shared misses can agree; every point needs review'
        timing={key:sum(r['timing_ms'].get(key,0) for r in results.values())
                for key in ('decode_geometry','preprocess','inference','postprocess')}
        timing.update(per_view_total={view:r['timing_ms']['total'] for view,r in results.items()},
                      session_initialization=raw['timing_ms']['session_initialization'])
        timing['merge_and_output']=(time.perf_counter()-merge_start)*1000
        timing['total']=(time.perf_counter()-started)*1000
        output['timing_ms']=timing
        return output
