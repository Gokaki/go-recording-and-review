"""Original four-peak corner proposal using the unchanged Moku corner head.

The primary model card defines the eight (x,y,score) peaks. Numeric peak floor,
separation and area checks follow the documented upstream settings; no upstream
code is imported. The caller reviews the proposed outer grid before recognition.
"""
import sys,io,time,hashlib,math
from pathlib import Path
import numpy as np
from PIL import Image,ImageOps
R=Path(__file__).resolve().parents[1];sys.path.insert(0,str(R/'code'))
from moku_recognizer import preprocess,validate_geometry

def select_four(peaks,width,height):
    p=np.asarray(peaks,dtype=float)
    if p.shape!=(8,3) or not np.isfinite(p).all():raise ValueError('Expected eight finite corner peaks')
    if (p[:,2]<0).any() or (p[:,2]>1).any():raise ValueError('Corner scores must be in0..1')
    minimum_distance=.05*math.hypot(width,height);kept=[]
    for i in np.argsort(-p[:,2],kind='stable'):
        x,y,score=p[i];point=np.array([x*width,y*height])
        if score<.005 or not(0<=point[0]<=width-1 and 0<=point[1]<=height-1):continue
        if all(np.linalg.norm(point-k['xy'])>=minimum_distance for k in kept):
            kept.append({'peak_index':int(i),'xy':point,'score':float(score)})
        if len(kept)==4:break
    if len(kept)<4:return {'status':'unresolved','reason':'Fewer than four separated visible corner peaks','corners':None,'peak_count':len(kept)}
    points=np.stack([k['xy'] for k in kept]);centre=points.mean(axis=0)
    order=np.argsort(np.arctan2(points[:,1]-centre[1],points[:,0]-centre[0]));points=points[order]
    start=int(np.argmin(points[:,0]/width+points[:,1]/height));points=np.roll(points,-start,axis=0)
    selected_order=np.roll(order,-start)
    q=points.tolist()
    area=.5*abs(sum(q[i][0]*q[(i+1)%4][1]-q[(i+1)%4][0]*q[i][1] for i in range(4)))
    try:validate_geometry(9,q,width,height)
    except ValueError as error:return {'status':'unresolved','reason':str(error),'corners':None,'peak_count':4}
    if area<.02*width*height:return {'status':'unresolved','reason':'Proposed quadrilateral is smaller than2% of the photograph','corners':None,'peak_count':4}
    return {'status':'proposal','corners':q,'reviewed':False,'peak_count':4,
            'selected_scores':[kept[i]['score'] for i in selected_order],
            'selected_peak_indices':[kept[i]['peak_index'] for i in selected_order],
            'selected_order':'TL/TR/BR/BL','area_image_fraction':area/(width*height)}

def propose_encoded(photo,recognizer):
    started=time.perf_counter()
    if type(photo) is not bytes or not 0<len(photo)<=20*1024*1024:raise ValueError('Photograph must contain1byte to20MiB')
    with Image.open(io.BytesIO(photo)) as image:
        if image.width*image.height>32_000_000 or min(image.size)<2:raise ValueError('Photograph pixel budget exceeded')
        rgb=np.array(ImageOps.exif_transpose(image).convert('RGB'))
    tensor=preprocess(rgb);ready=time.perf_counter()
    if 'corner_points' not in [o.name for o in recognizer.session.get_outputs()]:raise ValueError('Loaded model has no corner head')
    peaks=recognizer.session.run(['corner_points'],{recognizer.session.get_inputs()[0].name:tensor})[0]
    if peaks.shape!=(1,8,3):raise ValueError('Unexpected corner head dimensions')
    inferred=time.perf_counter();h,w=rgb.shape[:2];result=select_four(peaks[0],w,h)
    result.update(source_sha256=hashlib.sha256(photo).hexdigest(),canonical_rgb_sha256=hashlib.sha256(rgb.tobytes()).hexdigest(),
        canonical_size=[w,h],raw_peaks=peaks[0].tolist(),model_sha256=recognizer.model_sha256,
        method='Moku corner-head proposal; four separated model peaks; operator review',
        policy={'score_floor':.005,'minimum_separation_diagonal_fraction':.05,'minimum_area_image_fraction':.02,'missing_corner_completion':False},
        timing_ms={'decode_preprocess':(ready-started)*1000,'inference':(inferred-ready)*1000,'total':(time.perf_counter()-started)*1000})
    return result
