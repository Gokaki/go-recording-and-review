"""Original MIT metadata mapper for the already-computed Moku raw-view logits."""
import math
import numpy as np

SCORE_FLOOR=.02
SNAP_LIMIT=.45


def build_weak_black_evidence(logits,boxes,*,width,height,board_size,corners,grid_homography,
                              source_sha256,canonical_rgb_sha256,model_sha256):
    """No inference, decoding or classification changes; grid coordinates are in cells."""
    if type(board_size) is not int or board_size not in (9,13,19):raise ValueError('invalid board size')
    if any(type(x) is not int or x<2 for x in (width,height)):raise ValueError('invalid canonical dimensions')
    if logits.shape!=(1,300,3) or boxes.shape!=(1,300,4):raise ValueError('unexpected model output shapes')
    h=np.asarray(grid_homography,dtype=float);q=np.asarray(corners,dtype=float)
    if h.shape!=(3,3) or q.shape!=(4,2) or not all(np.isfinite(a).all() for a in (logits,boxes,h,q)):
        raise ValueError('nonfinite model/grid data')
    for value in (source_sha256,canonical_rgb_sha256,model_sha256):
        if type(value) is not str or len(value)!=64 or any(x not in '0123456789abcdef' for x in value):raise ValueError('SHA256 identity required')
    scores=1/(1+np.exp(-np.clip(logits[0].astype(float),-700,700)))
    candidates=[];n=board_size
    for query in range(300):
        if int(np.argmax(scores[query]))!=0 or scores[query,0]<SCORE_FLOOR:continue
        x,y=boxes[0,query,:2]*[width,height];p=h@[x,y,1]
        if abs(p[2])<1e-12:continue
        gx,gy=p[:2]/p[2];col,row=math.floor(gx+.5),math.floor(gy+.5)
        residual=float(max(abs(gx-col),abs(gy-row)))
        if not(0<=row<n and 0<=col<n) or residual>SNAP_LIMIT:continue
        candidates.append({'index':row*n+col,'row':row,'col':col,'query':query,
                           'black_score':float(scores[query,0]),'white_score':float(scores[query,1]),
                           'corner_score':float(scores[query,2]),'grid_x':float(gx),'grid_y':float(gy),
                           'residual_cells':residual})
    return {'schema_version':1,'source_sha256':source_sha256,'canonical_rgb_sha256':canonical_rgb_sha256,
            'canonical_size':[width,height],'board_size':n,'grid_corners_tl_tr_br_bl':q.tolist(),
            'model_sha256':model_sha256,'source_view':'raw','score_floor':SCORE_FLOOR,
            'snap_limit_cells':SNAP_LIMIT,'candidates':candidates}
