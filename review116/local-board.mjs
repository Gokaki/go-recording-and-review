// Locate the grid, sample intersections and distinguish stones from shadows and uncertain points.
import {homography,mapPoint,validateCorners} from '../vendor/portable/geometry.mjs';
// One fixed pose, 16 background and 21 disc samples per intersection. Never cache colors.
let cache=null, lightingCache=null, gridCache=null;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const grid=[[0,0],[18,0],[18,18],[0,18]];
// Project narrow dark ridges along a fan of slopes. Each family must contain
// nineteen nearly concurrent lines at projectively spaced locations.
// Geometry only. Keep double precision and the same arithmetic order.
// Each of the 49 spacing models fixes the endpoints at 0 and 1. With b = 0 the 18 intervals are
// equal.
const fractions=Float64Array.from({length:49*19},(_,k)=>{
 const i=k%19,b=2*Math.floor(k/19)-36
 return i/(18+(18-i)*b*.01)
})
function family(gray,w,h,vertical,prior){
 // Swapping the scan axes lets both orientations use x as the coordinate across the lines.
 const n=vertical?w:h,m=vertical?h:w,step=vertical?1:w;
 const score=new Float32Array(n),angle=new Float32Array(n),ridge=new Float32Array(w*h);
 for(let y=0;y<m;y++)for(let x=2;x<n-2;x++){
  const i=vertical?y*w+x:x*w+y;
  // Both flanks two pixels away must exceed the center by more than two gray levels. Cap the
  // excess at 32 to limit isolated high contrasts.
  ridge[y*n+x]=clamp(Math.min(gray[i-2*step],gray[i+2*step])-gray[i]-2,0,32);
 }
 const span=Math.floor(Math.min(w,h)*.25);
 // Only adjacent samples with at least one nonzero ridge can contribute.
 // Keep row order and Float32 rounding. No reuse across images.
 const sum=new Float32Array(n), count=2*span+1
 const start=new Uint32Array(count+1), xs=new Uint16Array(n*count)
 let len=0
 for(let j=-span;j<=span;j++){
  const row=(m/2+j)*n
  for(let x=1;x<n-2;x++)if(ridge[row+x]||ridge[row+x+1])xs[len++]=x
  start[j+span+1]=len
 }
 // Sweep slopes from -0.42 to 0.42 in steps of 0.01, clearing the intercept totals between
 // slopes.
 for(let s=-42;s<=42;s++){
  const a=s/100;sum.fill(0)
  for(let j=-span;j<=span;j++){
   // Taking the floor keeps the fractional weight in [0, 1) even for negative shifts.
   const off=Math.floor(j*a),row=(m/2+j)*n,t=j*a-off,u=1-t
   const end=start[j+span+1]
   for(let q=start[j+span];q<end;q++){
    const x=xs[q],k=x-off
    if(k>=0&&k<n)sum[k]+=ridge[row+x]*u+ridge[row+x+1]*t
   }
  }
  // Each intercept keeps its strongest projection. Equal scores leave the earlier slope in place.
  for(let k=0;k<n;k++)if(sum[k]>score[k]){score[k]=sum[k];angle[k]=a;}
 }
 const peaks=[];
 // The strict comparison on the left selects the first pixel of a flat peak above the strength
 // threshold.
 for(let k=2;k<n-2;k++)if(score[k]>span*5&&score[k]>score[k-1]&&score[k]>=score[k+1]){
  // Estimate the subpixel peak from the vertex of the parabola through three adjacent scores.
  const x=k+.5*(score[k-1]-score[k+1])/(score[k-1]+score[k+1]-2*score[k]);
  peaks.push({x,a:angle[k],v:Math.min(1,score[k]/(span*20))});
 }
 // Limit the endpoint search to the 48 strongest peaks, then restore spatial order for
 // nearest-neighbor matching.
 if(peaks.length>48){peaks.sort((a,b)=>b.v-a.v);peaks.length=48;peaks.sort((a,b)=>a.x-b.x);}
 let best=null;const buffer=new Array(19);
 // A confirmed frame constrains the search, but only new ridges can support a fit.
 const expected=prior?.map(([x,y])=>vertical?[x,y]:[y,x]);
 function intercept(i,j){
  const [x,y]=expected[i],[u,v]=expected[j];
  return x+(m/2-y)*(u-x)/(v-y);
 }
 const first=prior?intercept(0,vertical?3:1):0,last=prior?intercept(vertical?1:3,2):0;
 for(let left=0;left<peaks.length;left++)for(let right=left+1;right<peaks.length;right++){
  const l=peaks[left],r=peaks[right];
  // Reject the pair if either outer line shifts by more than 2.6 percent of the previous span at
  // the image midline.
  if(prior&&Math.max(Math.abs(l.x-first),Math.abs(r.x-last))>(last-first)*.026)continue;
  const width=r.x-l.x;
  // The outer peaks must span at least 100 pixels and at most 270, with a slope difference no
  // greater than 0.75.
  if(width<100||width>Math.min(n,270)||Math.abs(l.a-r.a)>.75)continue;
  for(let b=-36;b<=60;b+=2){
   // Targets start at l and increase. Equal abscissae keep the original first tie.
   let quality=0,p=left,count=0;
   while(p>0&&peaks[p-1].x===l.x)p--;
   const offset=(b+36)*19/2;
   for(let i=0;i<=18;i++){
    const f=fractions[offset+i],x=l.x+width*f;
    while(p+1<peaks.length&&Math.abs(peaks[p+1].x-x)<Math.abs(peaks[p].x-x))p++;
    const q=peaks[p],d=Math.abs(q.x-x);
    // A match must fall strictly within both two pixels and one ninety-fifth of the span. Each pixel
    // of error costs 32 percent of its peak weight.
    if(d<Math.min(2,width/95)){buffer[i]=q;count++;quality+=q.v*(1-d*.32);}
    else {
     buffer[i]=null;
     // Three misses leave at most 16 lines. The existing gate requires 17.
     if(i-count>=2){count=-1;break;}
    }
   }
   if(count<17||quality<=(best?.quality??0))continue;
   const lines=buffer.map((q,i)=>q&&({i,...q})).filter(Boolean);
   // Robust line slope as a function of intercept, avoiding spurious edges.
   const slopes=[];
   // Estimate how slope varies with intercept from pairs at least six grid intervals apart to
   // reduce sensitivity to small position errors.
   for(const a of lines)for(const c of lines)if(c.i-a.i>=6)slopes.push((c.a-a.a)/(c.x-a.x));
   const median=a=>a.sort((x,y)=>x-y)[a.length>>1];
   const slope=median(slopes),bias=median(lines.map(q=>q.a-slope*q.x));
   // Discard slope residuals of 0.035 or more. At least 17 lines must still agree after this second
   // check.
   const valid=lines.filter(q=>Math.abs(q.a-slope*q.x-bias)<.035);
   if(valid.length<17)continue;
   quality*=valid.length/19;
   if(quality<=(best?.quality??0))continue;
   // Least squares fit for x = (a + b*i)/(1 + c*i).
   let x0=0,x1=0,x2=0,y0=0,y1=0;
   for(const q of valid){
    const f=q.i/(18+(18-q.i)*b*.01);
    x0++;x1+=f;x2+=f*f;y0+=q.x;y1+=q.x*f;
   }
   // For fixed perspective b, regress measured positions on the projected fractions. The intercept
   // gives the first line and the coefficient gives the full span.
   const size=(y1*x0-y0*x1)/(x0*x2-x1*x1),start=(y0-size*x1)/x0;
   best={quality,lines:[start,start+size].map(x=>({x:x-n/2,a:slope*x+bias})),b,count:valid.length};
  }
 }
 return best;
}
export function locate(gray,w,h,prior){
 const v=family(gray,w,h,true,prior);if(!v)return null;const horiz=family(gray,w,h,false,prior);
 if(!v||!horiz)return null;
 const corners=grid.map(([i,j])=>{
  const a=v.lines[i/18],b=horiz.lines[j/18];
  // Substitute the horizontal line equation into the vertical one in centered coordinates. A slope
  // product near one makes the intersection unstable.
  const x=(a.x+a.a*b.x)/(1-a.a*b.a);
  return [x+w/2,b.x+b.a*x+h/2];
 });
 try{validateCorners(corners,w,h);}catch{return null;}
 return {corners,v,horiz};
}
// Compare each stone-sized disc with the four surrounding grid cells.
// Tiny arrays of byte samples. Avoid two comparator callbacks per comparison.
function sortSamples(a){
 for(let i=1;i<a.length;i++){
  const value=a[i];let j=i;
  while(j&&a[j-1]>value){a[j]=a[j-1];j--;}
  a[j]=value;
 }
}
// One conversion per readPixels invocation. Never retain the previous frame.
function luminance(data,w,h){
 const gray=new Uint8Array(w*h);
 // Detect monochrome across the frame, never from a single neutral stone.
 let mono=true;
 for(let i=0;i<gray.length;i++){
  const r=data[4*i],g=data[4*i+1],b=data[4*i+2];
  // Green contributes half the brightness and red and blue each contribute a quarter. The byte
  // array drops the fractional part.
  gray[i]=(r+2*g+b)/4;
  if(r!==g||g!==b)mono=false;
 }
 return {gray,mono};
}
function rejectGrid(audit,reason,details={}){
 if(audit)audit.failure={reason,...details};
 return null;
}
export function inspect(data,w,h,prior,frame=luminance(data,w,h),audit){
 const {gray,mono}=frame;
 // A supplied pose goes straight to corner validation. Failure of the later support check returns
 // no fit for this call.
 const fit=prior?{corners:validateCorners(prior,w,h)}:locate(gray,w,h);
 // Reuse a fixed camera pose only when the current image still contains
 // the expected dark grid. Compare line midpoints with both sides.
 let gridSupport=Infinity;
 if(prior){
  const transform=homography(grid,prior);
  if(!gridCache||gridCache.w!==w||gridCache.h!==h||!transform.every((x,i)=>gridCache.H[i]===x)){
   const positions=new Uint32Array(2*19*18*5);
   let index=0;
   for(let axis=0;axis<2;axis++)for(let x=0;x<19;x++)for(let y=.5;y<18;y++){
    // Offsets are in grid intervals. The inner three probes allow slight misalignment while the
    // outer two sample either side of the line.
    for(const d of [-.09,0,.09,-.35,.35]){
     const [u,v]=axis?mapPoint(transform,y,x+d):mapPoint(transform,x+d,y);
     positions[index++]=clamp(Math.round(v),0,h-1)*w+clamp(Math.round(u),0,w-1);
    }
   }
   gridCache={w,h,H:transform,positions};
  }
  const pos=gridCache.positions;
  for(let axis=0;axis<=1;axis++){
   let hits=0;
   const end=(axis+1)*19*18*5;
   // Stop counting at 145 hits per axis, so reported support saturates even if all 342 midpoints
   // agree.
   for(let j=axis*19*18*5;j<end&&hits<145;j+=5){
    const center=Math.min(gray[pos[j]],gray[pos[j+1]],gray[pos[j+2]]);
    // The darkest inner probe must be at least eight gray levels below both flanks.
    if(Math.min(gray[pos[j+3]],gray[pos[j+4]])-center>=8)hits++;
   }
   // Each orientation needs 62 hits independently. Strong rows cannot compensate for missing
   // columns.
   if(hits<62)return rejectGrid(audit,'grid-support',{axis,hits});
   gridSupport=Math.min(gridSupport,hits);
  }
 }
 if(!fit)return null;
 const H=homography(grid,fit.corners),features=[];
 const hit=!!prior&&cache&&cache.w===w&&cache.h===h&&H.every((v,j)=>v===cache.H[j]);
 const indices=prior?(hit?cache.indices:new Uint32Array(361*37)):null;
 let cursor=0;
 for(let i=0;i<361;i++){
  const x=i%19,y=Math.floor(i/19);
  function sample(dx,dy){
   if(hit)return gray[indices[cursor++]];
   const [u,v]=mapPoint(H,x+dx,y+dy);
   // Round projected coordinates to the nearest pixel and clamp to the image. Several probes can
   // therefore share a border pixel.
   const idx=clamp(Math.round(v),0,h-1)*w+clamp(Math.round(u),0,w-1);
   if(indices)indices[cursor++]=idx;
   return gray[idx];
  }
  const bg=[],disc=[];
  for(const a of [-1,1])for(const b of [-1,1]){
   for(const j of [.38,.53])for(const k of [.38,.53])bg.push(sample(a*j,b*k));
  }
  // The squared-radius cutoff removes the four corners of the five-by-five stencil, leaving 21
  // samples spaced one eighth of a grid interval apart.
  for(let a=-2;a<=2;a++)for(let b=-2;b<=2;b++)if(a*a+b*b<=5)disc.push(sample(a*.125,b*.125));
  sortSamples(bg);sortSamples(disc);
  // At a corner most of the normal reference ring can lie outside
  // the board. Require a dark patch with light wood on both inward axes.
  let base=bg[8],cornerWood=0;
  // Only revisit a corner here if the disc median is below 110 and the background spread exceeds
  // 70 after dropping both extremes.
  if((x===0||x===18)&&(y===0||y===18)&&disc[10]<110&&bg[14]-bg[1]>70){
   const sx=x===0?1:-1,sy=y===0?1:-1;
   const inside=(a,b)=>{
    const [u,v]=mapPoint(H,x+sx*a,y+sy*b);
    return gray[clamp(Math.round(v),0,h-1)*w+clamp(Math.round(u),0,w-1)];
   };
   const wood=[];
   for(const a of [.48,.57,.66])for(const b of [.48,.57,.66])wood.push(inside(a,b));
   sortSamples(wood);
   // Use the median of nine inward samples as the local brightness reference for all subsequent
   // contrast ratios in this branch.
   const ref=wood[4];
   let dark=0,alongX=0,alongY=0;
   for(const a of [.07,.17,.27])for(const b of [.07,.17,.27]){
    if(inside(a,b)<ref*.60)dark++;
    if(inside(.82+a,b)>ref*.72)alongX++;
    if(inside(b,.82+a)>ref*.72)alongY++;
   }
   // Veto a connected dark border or a hand. Outside the grid we
   // only check for separation, never estimate the wood brightness.
   function separated(axis){
    let clear=0;
    // Each of three outward tracks can contribute one bright break. Off-image probes supply no
    // evidence of separation.
    for(const d of [-.15,0,.15]){
     for(const step of [.23,.32,.41,.50,.59,.68]){
      const [u,v]=mapPoint(H,x+sx*(axis?d:-step),y+sy*(axis?-step:d));
      const col=Math.round(u),row=Math.round(v);
      if(col<0||row<0||col>=w||row>=h)continue;
      if(gray[row*w+col]>ref*.72){clear++;break;}
     }
    }
    return clear>=2;
   }
   // The outer ring can contain bright wood when a stone is slightly
   // inward. Retain the two independent breaks between stone and trim.
   const compact=dark>=8&&alongX>=7&&alongY>=7&&disc[10]<ref*.36&&disc[12]<ref*.52;
   // A compact core can compensate for a bright seventeenth disc sample, but both outward
   // separation checks must still pass.
   if(ref>115&&dark>=6&&alongX>=5&&alongY>=5&&(disc[16]<ref*.70||compact)&&separated(0)&&separated(1)){
    cornerWood=ref;base=Math.max(base,ref);
   }
  }
  const [u,v]=mapPoint(H,x,y);
  // A corner stone can sit slightly inside its crossing. Measure a
  // compact dark core and the wood separating it from both frame edges.
  if(!cornerWood&&(x===0||x===18)&&(y===0||y===18)&&disc[10]<100){
   const sx=x===0?1:-1,sy=y===0?1:-1;
   const pixel=(a,b)=>{
    const [px,py]=mapPoint(H,x+sx*a,y+sy*b);
    const col=Math.round(px),row=Math.round(py);
    return col>=0&&row>=0&&col<w&&row<h?gray[row*w+col]:-1;
   };
   const refs=[.55,.7,.85].flatMap(a=>[.55,.7,.85].map(b=>pixel(a,b)));
   sortSamples(refs);
   const ref=refs[4];
   if(ref>110&&disc[10]<ref*.48){
    // Try nine candidate centers shifted up to 0.3 grid intervals inward along each axis.
    search:for(const a of [0,.15,.3])for(const b of [0,.15,.3]){
     let hits=0;
     for(const i of [-.2,-.1,0,.1,.2])for(const j of [-.2,-.1,0,.1,.2]){
      const t=pixel(a+i,b+j);if(t>=0&&t<ref*.52)hits++;
     }
     // At least 21 of 25 probes must be in frame and darker than 52 percent of the inward reference.
     if(hits<21)continue;
     const clear=(dx,dy)=>[-.16,0,.16].filter(t=>
      [.42,.52,.62,.72].some(d=>pixel(a+d*dx-t*dy,b+d*dy+t*dx)>ref*.73)).length>=2;
     // Require bright gaps on at least two of three tracks in each of four directions before
     // accepting the shifted core.
     if(clear(-1,0)&&clear(0,-1)&&clear(1,0)&&clear(0,1)){
      cornerWood=ref;base=Math.max(base,ref);break search;
     }
    }
   }
  }
  // On the rim a specular highlight can move across several rounded
  // samples at once. Count distinct pixels and require exposed wood
  // beyond the dark patch, separating it from the outside trim.
  let rimDisc=false;
  // Exactly one coordinate must lie on the boundary. This branch handles a dark median with weak
  // contrast in the brighter part of the disc.
  if(((x===0||x===18)!==(y===0||y===18))&&base>=90&&disc[10]<base*.45&&base-disc[16]<=Math.max(36,base*.26)){
   const dx=x===0?-1:x===18?1:0,dy=y===0?-1:y===18?1:0;
   const at=(a,b)=>{
    const col=Math.round(u)+a*dx-b*dy,row=Math.round(v)+a*dy+b*dx;
    return col>=0&&col<w&&row>=0&&row<h?gray[row*w+col]:-1;
   };
   let dark=0,left=0,right=0,clear=0;
   for(let b=-2;b<=2;b++){
    for(let a=-2;a<=2;a++){
     const value=at(a,b);
     if(value>=0&&value<base*.55){dark++;if(b<0)left++;if(b>0)right++;}
    }
    if(at(3,b)>base*.72||at(4,b)>base*.72)clear++;
   }
   // Require 15 dark pixels, including five on each lateral side, plus exposed wood on at least
   // three outward tracks.
   rimDisc=dark>=15&&left>=5&&right>=5&&clear>=3;
  }
  let red=0,green=0,blue=0;
  for(let j=-1;j<=1;j++)for(let k=-1;k<=1;k++){
   const a=4*(clamp(Math.round(v+j),0,h-1)*w+clamp(Math.round(u+k),0,w-1));
   red+=data[a]/9;green+=data[a+1]/9;blue+=data[a+2]/9;
  }
  // When a stone is off centre, a shadow can cover the intersection.
  // Count the white disc only inside this crossing's cell.
  let whiteDisc=false;
  if((x>0&&x<18&&y>0&&y<18||blue>185&&red-blue<55)&&!mono&&blue>85&&base>100&&base<235&&disc[10]>90&&disc[10]<230){
   let count=0,inner=0,total=0,dx=0,dy=0;
   for(let j=-3;j<=3;j++)for(let k=-3;k<=3;k++){
    const d=k*k+j*j;
    if(d>12)continue;
    const ix=Math.round(u)+k,iy=Math.round(v)+j;
    if(ix<0||iy<0||ix>=w||iy>=h)continue;
    const z=(iy*w+ix)*4,b=data[z+2],g=data[z+1];
    // High green and blue values identify bright pixels. The channel differences limit warm wood
    // tones and the green threshold adapts to local brightness.
    if(b>185&&g>185&&data[z]-b<45&&g-b<24&&g>=Math.min(211,base+6)){
     count++;dx+=k;dy+=j;total+=g;if(d<=5)inner++;
    }
   }
   // Require nine bright pixels, four within squared radius five, and a mean green value at least
   // as high as the capped local threshold.
   if(count>=9&&inner>=4&&total/count>=Math.min(225,base+12)){
    // Reject light spilling from a neighbouring stone into an empty cell.
    // Move the second search window by twice the mean offset to follow a bright patch toward its
    // source.
    const ax=Math.round(u+dx/count*2),ay=Math.round(v+dy/count*2);
    let mass=0,cx=0,cy=0;
    for(let j=-3;j<=3;j++)for(let k=-3;k<=3;k++){
     const ix=ax+k,iy=ay+j;
     if(ix<0||iy<0||ix>=w||iy>=h||j*j+k*k>12)continue;
     const z=(iy*w+ix)*4,b=data[z+2],g=data[z+1];
     if(b>185&&g>185&&data[z]-b<45&&g-b<24){mass++;cx+=ix;cy+=iy;}
    }
    if(mass>=14){
     const dist=(a,b)=>{const [px,py]=mapPoint(H,a,b);return (px-cx/mass)**2+(py-cy/mass)**2;};
     // Assign the bright centroid only if this projected crossing is strictly closer than all four
     // axial neighbors. Ties fail.
     whiteDisc=dist(x,y)<Math.min(dist(x-1,y),dist(x+1,y),dist(x,y-1),dist(x,y+1));
    }
   }
  }
  // A slightly off-centre stone can leave a bright crescent inside the disc.
  // Sample a two-dimensional patch in the cell; a line alone cannot fill it.
  let interiorDisc=false;
  if(x>0&&x<18&&y>0&&y<18&&base>100&&disc[10]<base*.46&&
     base-disc[16]<=Math.max(36,base*.26)){
   const at=(a,b)=>{
    const [px,py]=mapPoint(H,x+a,y+b);
    return gray[Math.round(py)*w+Math.round(px)];
   };
   // Test nine offsets for a dark interior patch. At least 21 of 25 samples must be dark and three
   // of four diagonal probes must show wood.
   search:for(const a of [0,-.14,.14])for(const b of [0,-.14,.14]){
    let dark=0,wood=0;
    for(let j=-2;j<=2;j++)for(let k=-2;k<=2;k++)
     if(at(a+j*.1,b+k*.1)<base*.56)dark++;
    if(dark<21)continue;
    for(const dx of [-1,1])for(const dy of [-1,1])
     if(at(a+dx*.43,b+dy*.43)>base*.7)wood++;
    if(wood>=3){interiorDisc=true;break search;}
   }
  }
  // Dark contrast uses the seventeenth sorted disc sample and light contrast uses the sixth, so a
  // few extreme pixels cannot dominate either measure.
  features.push({i,interiorDisc,rimDisc,whiteDisc,base,cornerWood,red,green,blue,range:bg[14]-bg[1],dark:base-disc[16],light:disc[5]-base,center:disc[10],ink:base-disc[2]});
 }
 // Publish the index table only after all 361 crossings have contributed exactly 37 entries
 // apiece in total.
 if(indices&&!hit&&cursor===indices.length)cache={w,h,H,indices};
 return {...fit,features,mono,gray,gridSupport};
}

export function classify(data,w,h,prior,audit,frame){
 const fit=inspect(data,w,h,prior,frame,audit);
 if(!fit)return audit?.failure?null:rejectGrid(audit,'grid-not-found');
 // Without prior corners, both line families must score at least 8.
 if(!prior&&Math.min(fit.v.quality,fit.horiz.quality)<8)return rejectGrid(audit,'grid-quality');
 if(audit)audit.support=fit.gridSupport;
 const {features,corners}=fit;
 const masked=[];
 const bases=features.map(f=>f.base).sort((a,b)=>a-b);
 // The 19th lowest and 19th highest baselines allow up to 18 outliers at each end of the
 // brightness range.
 if(bases[18]<42||bases[342]>248)return rejectGrid(audit,'brightness',{low:bases[18],high:bases[342]});
 // A whole dark stripe at an edge is commonly the table or frame,
 // especially when the outer grid line was missed by one pitch.
 for(const [start,stride] of [[0,1],[342,1],[0,19],[18,19]]){
  let low=0;
  for(let k=0;k<19;k++)if(features[start+k*stride].base<bases[180]*.62)low++;
  // A majority of the 19 edge points below 62% of the board median triggers the shadow check.
  if(low>9){
   if(!prior)return rejectGrid(audit,'edge-dark',{start,stride,low});
   // With a locked grid, a cast shadow also darkens the adjacent wood.
   const inward=(start===0?1:-1)*(stride===1?19:1);
   let shared=0;
   for(let k=0;k<19;k++){
    const i=start+k*stride,a=features[i].base,b=features[i+inward].base;
    // Count shared shade only if the inward baseline is also dim and the edge retains at least 70%
    // of its brightness with a floor of 52.
    if(a<bases[180]*.62&&a>=52&&b<bases[180]*.76&&a>=b*.70)shared++;
   }
   if(shared<low*.75){
    // A marginal edge can contribute interior evidence only on a verified grid.
    // Allow a shortfall of at most one shared sample against the 75% target, subject to independent
    // grid confirmation.
    if(shared+1<low*.75)return rejectGrid(audit,'edge-shadow',{start,stride,low,shared});
    const found=locate(fit.gray,w,h);
    if(!found||!sameGrid(prior,found.corners))return rejectGrid(audit,'edge-grid',{start,stride,low,shared});
    // Mask both full rows or columns along this edge, including points that passed the brightness
    // check.
    for(let k=0;k<19;k++){
     const i=start+k*stride;
     masked.push(i,i+inward);
    }
   }
  }
 }
 const states=features.map(f=>{
  // An extreme local baseline makes the point unknown even when a disc detector fired.
  if(f.base<38||f.base>248)return -1;
  if(f.cornerWood||f.rimDisc||f.interiorDisc)return 1;
  if(f.whiteDisc)return 2;
  if(!fit.mono&&f.blue>143&&f.red-f.blue<52&&f.green-f.blue<24&&(f.center>f.base+6||f.blue>185&&f.green-f.blue<10&&f.center>=f.base))return 2;
  // The darkness score must exceed both 36 and 26% of the local baseline for this black verdict.
  if(f.dark>Math.max(36,f.base*.26))return 1;
  if((f.light>=16||f.center-f.base>26&&f.light> -18)&&f.center>150)return 2;
  // Reserve ambiguous contrast for review so only the remaining points default to empty.
  if(f.dark>26||f.light>8||f.range>145&&f.center<f.base-45)return -1;
  return 0;
 });
 // A dark stone or frame can depress a neighbour's outer reference
 // ring. Check the colour of the candidate itself against nearby wood.
 if(!fit.mono)for(const f of features){
  const i=f.i,x=i%19,y=Math.floor(i/19);
  if(states[i]!==2||f.whiteDisc||x>0&&x<18&&y>0&&y<18||
     f.center>=215||f.range<100)continue;
  const near=[x?i-1:null,x<18?i+1:null,y?i-19:null,y<18?i+19:null];
  // Reconsider a rim white only beside black or a white center more than 25 levels brighter.
  if(!near.some(k=>k!==null&&(states[k]===1||states[k]===2&&features[k].center>f.center+25)))continue;
  const wood=near.filter(k=>k!==null&&states[k]===0&&features[k].red-features[k].blue>40);
  // One empty wood neighbor suffices if the red excess exceeds 60% of its value and center and
  // blue differences stay below 20 and 28.
  if(wood.some(k=>f.red-f.blue>(features[k].red-features[k].blue)*.6&&Math.abs(f.center-features[k].center)<20&&Math.abs(f.blue-features[k].blue)<28))states[i]=0;
 }
 // A missing patch of grid or large shadow is ambiguous, never a legal move.
 for(let y=0;y<17;y++)for(let x=0;x<17;x++){
  let flat=0,shadow=0;
  for(let j=0;j<3;j++)for(let i=0;i<3;i++){
   const k=(y+j)*19+x+i,f=features[k];
   if(!states[k]&&f.ink<6)flat++;
   if(f.base<bases[180]*.38)shadow++;
  }
  // Reject the entire fit if any nine-point window contains eight low-ink empties or six baselines
  // below 38% of the median.
  if(flat>=8||shadow>=6)return rejectGrid(audit,flat>=8?'flat-patch':'shadow-patch',{x,y,flat,shadow});
 }
 for(const i of masked)states[i]=-1;
 const original={states,corners,masked,cornerWood:features.filter(f=>f.cornerWood).map(f=>[f.i,f.cornerWood]),centers:Uint8Array.from(features,f=>f.center)};
 if(audit)audit.original=original;
 // Supplying corners ends the search here, so a shifted candidate cannot trigger another
 // one-pitch correction.
 if(prior)return original;
 // Refit only if a missing outer line is visible and the alleged edge
 // lacks line support. A row of genuine stones is never removed by count.
 const H=homography(grid,corners);
 for(const [start,stride,dx,dy] of [[0,1,0,1],[342,1,0,-1],[0,19,1,0],[18,19,-1,0]]){
  const blacks=a=>{let n=0;for(let k=start,j=0;j<19;j++,k+=stride)n+=a[k]===1;return n;};
  if(blacks(states)<7)continue;
  const support=line=>{
   let hits=0;
   // Sample halfway between crossings at 18 positions to reduce interference from perpendicular
   // lines.
   for(let j=.5;j<18;j++){
    const read=offset=>{
     const [x,y]=dx?mapPoint(H,line+offset,j):mapPoint(H,j,line+offset);
     return x>=0&&y>=0&&x<w-1&&y<h-1?fit.gray[Math.round(y)*w+Math.round(x)]:NaN;
    };
    // Count a hit when the darkest central sample is at least eight levels below both flanks. An
    // out-of-bounds read makes the comparison fail.
    if(Math.min(read(-.35),read(.35))-Math.min(read(-.12),read(0),read(.12))>=8)hits++;
   }
   return hits;
  };
  const step=dx||dy;
  const lost=support(step>0?19:-1),outer=support(step>0?0:18);
  // A dark frame itself may look exactly like a grid line. Check
  // the continuation of the grid beyond the opposite edge as well.
  const beyond=support(step>0?-1:19);
  // Require eight hits on the missing line and a six-hit lead over the edge, unless twelve hits,
  // an eight-hit lead over the opposite extension and eight black points support the shift.
  if(lost<8||(lost-outer<6&&!(lost>=12&&lost-beyond>=8&&blacks(states)>=8)))continue;
  const shifted=grid.map(([x,y])=>mapPoint(H,x+dx,y+dy));
  try{validateCorners(shifted,w,h);}catch{continue;}
  const candidate=classify(data,w,h,shifted);
  // Accept the displaced grid only if at most one black point remains on that edge and the total
  // unknown count does not rise.
  if(candidate&&blacks(candidate.states)<=1&&candidate.states.filter(x=>x<0).length<=states.filter(x=>x<0).length)return candidate;
 }
 return original;
}

// Confirm contrast on both sides of a lighting boundary. Never use
// pixels beyond the playing grid to corroborate a stone on the rim.
export function guardLighting(data,w,h,result){
 if(!result)return result;
 const H=homography(grid,result.corners),states=result.states.slice(),contrast=new Int16Array(361);
 // Pixel addresses depend only on pose and raster size. Always sample the current image.
 if(!lightingCache||lightingCache.w!==w||lightingCache.h!==h||!H.every((v,i)=>v===lightingCache.H[i])){
  const offsets=new Uint32Array(361*16);
  for(let i=0;i<361;i++){
   const x=i%19,y=Math.floor(i/19);
   let j=i*16;
   for(const a of [-1,1])for(const b of [-1,1]){
    if(x+a<0||x+a>18||y+b<0||y+b>18)continue;
    // Each valid diagonal stores two background samples followed by two inner samples, with offsets
    // measured in grid pitches along each axis.
    for(const d of [.44,.52,.16,.22]){
     const [u,v]=mapPoint(H,x+a*d,y+b*d);
     offsets[j++]=(clamp(Math.round(v),0,h-1)*w+clamp(Math.round(u),0,w-1))*4;
    }
   }
  }
  lightingCache={w,h,H,offsets};
 }
 // Use a green-weighted RGB average with weights 1:2:1 and ignore alpha.
 const value=k=>(data[k]+2*data[k+1]+data[k+2])*.25;
 const offsets=lightingCache.offsets;
 for(let i=0;i<361;i++){
  // A reflection may cover both inward contrast samples at the rim.
  // Require a dense dark cell with a light break toward every outer edge.
  if((states[i]===-1||states[i]===1)&&result.centers?.[i]<78&&
     (i<19||i>=342||i%19===0||i%19===18)){
   const col=i%19,row=Math.floor(i/19);
   const [u,v]=mapPoint(H,col,row);
   const gray=(a,b)=>{
    const x=Math.round(u)+a,y=Math.round(v)+b;
    if(x<0||y<0||x>=w||y>=h)return -1;
    return value((y*w+x)*4);
   };
   let dark=0;
   for(let y=-2;y<=2;y++)for(let x=-2;x<=2;x++){
    const g=gray(x,y);if(g>=0&&g<100)dark++;
   }
   let wood=0,samples=0;
   const gap=(dx,dy)=>{
    let bright=0;
    // Scan five parallel tracks per outward direction. Only the first pixel above 145 at depths
    // three through five contributes on each track.
    for(let d=-2;d<=2;d++){
     for(let j=3;j<=5;j++){
      const pixel=gray(j*dx-d*dy,j*dy+d*dx);
      if(pixel>145){bright++;wood+=pixel;samples++;break;}
     }
    }
    return bright>=3;
   };
   // Require 16 dark pixels in the central 5 by 5 patch and three bright tracks per exposed side. A
   // corner must pass both sides.
   if(dark>=16&&(col!==0||gap(-1,0))&&(col!==18||gap(1,0))&&
      (row!==0||gap(0,-1))&&(row!==18||gap(0,1))){
    states[i]=1;contrast[i]=Math.round(wood/samples)-result.centers[i];continue;
   }
  }
  if(states[i]===-1)continue;
  const x=i%19,y=Math.floor(i/19),sign=states[i]===1?1:-1;
  let lo=255,hi=0,votes=0,n=0,weak=0,delta=0;
  for(const a of [-1,1])for(const b of [-1,1]){
   if(x+a<0||x+a>18||y+b<0||y+b>18)continue;
   const j=i*16+n*4;
   const bg=(states[i]===1&&result.cornerWood?.find(pair=>pair[0]===i)?.[1])||(value(offsets[j])+value(offsets[j+1]))/2;
   const inner=(value(offsets[j+2])+value(offsets[j+3]))/2;
   delta+=bg-inner;
   lo=Math.min(lo,bg);hi=Math.max(hi,bg);n++;
   // Orient the vote toward the proposed color so black needs a drop of 20 and white a rise of 10.
   const contrast=sign*(bg-inner);
   if(contrast>=(sign===1?20:10))votes++;
   if(contrast<5)weak++;
  }
  // Store the mean background minus inner intensity before color normalization, preserving
  // negative values for brighter centers of discs.
  contrast[i]=Math.round(delta/n);
  if(states[i]===0)continue;
  // At the rim, compare white candidates only with wood inside the grid.
  // Clear a rim white with no supporting votes only when the center is below 220 and within ten
  // levels of a narrow background range midpoint.
  if(n<4&&states[i]===2&&result.centers&&votes===0&&result.centers[i]<220&&
    Math.abs(result.centers[i]-(lo+hi)/2)<10&&hi-lo<25){states[i]=0;continue;}
  // A cast shadow often crosses the disc and background together.
  // Require evidence from more than one direction in the interior.
  // With no votes, a background span of 75 or more and at least half weak directions make the
  // stone unknown. A rim black also fails if every direction is weak.
  if((hi-lo>=75&&weak>=n/2&&votes===0)||(sign===1&&n<4&&weak===n))states[i]=-1;
 }
 // Restore the original edge exclusions even if the dark-center check recovered a black stone
 // there.
 for(const i of result.masked||[])states[i]=-1;
 return {...result,states,contrast};
}

export function recordingUrl(url){
 return url==='http://192.168.4.1/capture'?url+'?gray=0':url;
}

// Compare independent re-localization with the last confirmed geometry.
export function sameGrid(prior,next){
 const inverse=homography(prior,grid);
 return next.every(([x,y],i)=>{
  const [u,v]=mapPoint(inverse,x,y);
  // Measure displacement in the prior grid. A shift of exactly half a pitch on either axis fails
  // the corner check.
  return Math.max(Math.abs(u-grid[i][0]),Math.abs(v-grid[i][1]))<.5;
 });
}

export function createFrameReader(){
 const cache=new Map();
 let closed=false;
 return {
  read:(photo,anchor,lane)=>recognizeSaved(photo,anchor,lane,closed?null:{cache,open:()=>!closed}),
  close(){closed=true;cache.clear();}
 };
}

export async function recognizeSaved(photo,anchor,lane='live',session=null){
 const started=performance.now();
 const unresolved={status:'unresolved',states:Array(361).fill(-1),corners:null};
 // Cap the nominal long side at 320 pixels and round each scaled dimension independently to the
 // nearest even integer.
 const scale=Math.min(1,320/photo.width,320/photo.height);
 const w=2*Math.round(photo.width*scale/2),h=2*Math.round(photo.height*scale/2);
 const {url,sha256,width,height}=photo;
 const cache=session?.cache;
 const old=cache?.get(photo);
 let pixels;
 // A cache hit requires the same photo object and matching URL, digest and source dimensions.
 if(old&&old.url===url&&old.sha256===sha256&&old.width===width&&old.height===height){
  pixels=old.pixels;
 }else{
  const image=new Image();
  const loaded=new Promise((resolve,reject)=>{
   const timeout=setTimeout(()=>reject(Error('Local image decode timeout')),3000);
   image.onload=()=>{clearTimeout(timeout);resolve();};
   image.onerror=()=>{clearTimeout(timeout);reject(Error('Local image decode failed'));};
  });
  image.src=photo.url;
  await loaded;
  if(image.naturalWidth!==photo.width||image.naturalHeight!==photo.height)throw Error('Local photo geometry changed');
  const canvas=document.createElement('canvas');
  canvas.width=w;canvas.height=h;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(image,0,0,w,h);
  pixels=ctx.getImageData(0,0,w,h).data;
  canvas.width=canvas.height=1;
  // After asynchronous decoding, cache pixels only if the session remains open and the original
  // metadata still matches, including a nonempty digest.
  if(session?.open()&&sha256&&photo.url===url&&photo.sha256===sha256&&photo.width===width&&photo.height===height){
   cache.set(photo,{url,sha256,width,height,pixels});
   // Evict the earliest inserted key above two entries. Reading a cached image does not refresh its
   // position.
   if(cache.size>2)cache.delete(cache.keys().next().value);
  }
 }
 // Reuse anchor corners only for matching source dimensions and scale them into the actual
 // rounded raster.
 const prior=anchor?.raster_width===photo.width&&anchor.raster_height===photo.height
  ?anchor.corners.map(([x,y])=>[x*w/photo.width,y*h/photo.height]):null;
 const {result,thread,gridFailure}=await dispatch(pixels,w,h,prior,lane);

 // Undo horizontal and vertical scaling separately because even rounding can change the aspect
 // ratio slightly.
 const factor=[photo.width/w,photo.height/h];
 return {photo_id:photo.id,sha256:photo.sha256,board_size:19,
  thread,...(gridFailure?{gridFailure}:{}),recognizer:'local-grid-disc-v3',corner_source:'local-grid',
  elapsed_ms:Math.round(performance.now()-started),
  ...(result?{status:'recognized',states:result.states,contrast:result.contrast,centers:result.centers,corners:result.corners.map(p=>p.map((a,i)=>a*factor[i]))}:unresolved)};
}

// A camera nudge can put one family of lines halfway between intersections.
// Refit only on weak line support. Require a coherent sub-cell displacement
// and independent support from the new grid in both directions.
function smallShift(before,after){
 const H=homography(before,grid);
 const delta=after.map(([x,y],i)=>mapPoint(H,x,y).map((v,j)=>v-grid[i][j]));
 return [0,1].every(j=>{
  const ds=delta.map(d=>d[j]);
  // On each axis, both the largest absolute corner shift and the spread across corners must stay
  // below 0.85 grid pitches.
  return Math.max(...ds.map(Math.abs))<.85&&Math.max(...ds)-Math.min(...ds)<.85;
 });
}
let lastRefit;
export function readPixels(pixels,w,h,prior,diagnostic){
 const audit={};
 const frame=luminance(pixels,w,h);
 let result=classify(pixels,w,h,prior,audit,frame);
 // Only a failed anchored fit or support below 130 opens the search for a replacement.
 if(prior&&(!result||audit.support<130)){
  // Recheck the refit against this image before using it again.
  if(lastRefit&&lastRefit.w===w&&lastRefit.h===h&&prior.every((p,i)=>p.every((v,j)=>v===lastRefit.from[i][j]))){
   const test={};
   const cached=classify(pixels,w,h,lastRefit.to,test,frame);
   // The cached geometry must score at least 140 on this frame and improve on the original support
   // by at least 24.
   if(cached&&test.support>=140&&test.support>=(audit.support||0)+24)
    return guardLighting(pixels,w,h,cached);
  }
  const freshAudit={};
  const fresh=classify(pixels,w,h,undefined,freshAudit,frame);
  if(diagnostic&&!result)diagnostic.refit=freshAudit.failure??{reason:'shift'};
  // Check corner motion before scoring the independently detected grid again with its corners
  // fixed.
  if(fresh&&smallShift(prior,fresh.corners)){
   const check={};
   const aligned=classify(pixels,w,h,fresh.corners,check,frame);
   if(diagnostic&&!result)diagnostic.refit=check.failure??{reason:'insufficient-gain',support:check.support};
   if(aligned&&check.support>=140&&check.support>=(audit.support||0)+24){
    result=aligned;
    lastRefit={w,h,from:prior,to:fresh.corners};
   }
   else if(!result&&sameGrid(prior,fresh.corners))result=fresh;
  }
 }
 if(diagnostic&&!result)diagnostic.primary=audit.failure??{reason:'unknown'};
 return guardLighting(pixels,w,h,result);
}

// The two decoding lanes report the same local rejection details.
export function readFrame(pixels,w,h,prior){
 const details={};
 const result=readPixels(pixels,w,h,prior,details);
 return result?{result}:{result,gridFailure:details};
}
const lanes=new Map();
function dispatch(pixels,w,h,prior,lane){
 const execute=()=>compute(pixels,w,h,prior,lane);
 // Serialize work within each lane while allowing the next frame to run even after a rejected
 // task.
 const task=(lanes.get(lane)||Promise.resolve()).then(execute,execute);
 lanes.set(lane,task.then(()=>{},()=>{}));
 return task;
}
const workers=new Map();
async function compute(pixels,w,h,prior,lane){
 const local=()=>({...readFrame(pixels,w,h,prior),thread:'main'});
 if(typeof Worker==='undefined'||workers.get(lane)===false)return local();
 let slot=workers.get(lane);

 try{
  if(!slot){
   slot={worker:new Worker(new URL('./board-worker.mjs',import.meta.url),{type:'module'})};
   workers.set(lane,slot);
  }
  slot.busy=true;
  const result=await new Promise((resolve,reject)=>{
   // Reject the worker request after 1.5 seconds so the same pixels can be processed on the main
   // thread.
   const timer=setTimeout(()=>reject(Error('Worker timeout')),1500);
   slot.worker.onmessage=({data})=>{clearTimeout(timer);data.error?reject(Error(data.error)):resolve(data.value);};
   slot.worker.onerror=e=>{clearTimeout(timer);e.preventDefault();reject(Error(e.message));};
   // Keep the source buffer for local fallback on older WebViews.
   slot.worker.postMessage({pixels,w,h,prior});
  });
  slot.busy=false;
  return {...result,thread:lane};
 }catch(error){
  // Disable the failed worker for this lane on subsequent calls and retry the current frame
  // locally.
  slot?.worker.terminate();workers.set(lane,false);console.warn('Using local decoder',error);
  return local();
 }
}
