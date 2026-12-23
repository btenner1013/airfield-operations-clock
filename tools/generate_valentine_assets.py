"""Decorative 2D animation asset generator; not an aircraft flight model."""
from PIL import Image,ImageDraw,ImageFilter,ImageEnhance
from math import sin,cos,pi,atan2,degrees,hypot,exp,atan
import random, bisect, json, argparse
from pathlib import Path
import numpy as np
W,H=720,405
parser=argparse.ArgumentParser(description='Regenerate decorative Valentine animation atlases from an approved transparent right-facing F-35 illustration.')
parser.add_argument('aircraft_image',type=Path)
args=parser.parse_args()
photo=Image.open(args.aircraft_image).convert('RGBA');photo=photo.crop(photo.getchannel('A').getbbox())
def bez(p0,p1,p2,p3,t):
  s=1-t
  return tuple(s**3*p0[k]+3*s*s*t*p1[k]+3*s*t*t*p2[k]+t**3*p3[k] for k in range(2))
# animation-only choreography; anchors describe smoke outlet in screen coordinates.
entry=[[(790,202),(610,202),(404,233),(360,196)]]
half=[[(360,196),(316,159),(247,135),(249,88)],[(249,88),(251,41),(286,32),(311,44)],[(311,44),(336,56),(354,60),(354,83)]]
exitp=[[(354,83),(354,106),(312,141),(270,174)],[(270,174),(228,207),(115,222),(-90,216)]]
arrow=[[( -80,239),(90,219),(250,159),(369,114)],[(369,114),(469,76),(558,52),(790,17)]]
def samples(parts):
 v=[bez(*p,k/100) for p in parts for k in range(100)]+[parts[-1][-1]]
 cum=[0.0]
 for a,b in zip(v,v[1:]):cum.append(cum[-1]+hypot(a[0]-b[0],a[1]-b[1]))
 return v,cum
segs=[samples(p) for p in [entry,half,exitp,arrow]]
def at(segment,u):
 v,cum=segs[segment];t=max(0,min(1,u))*cum[-1];i=max(0,min(len(cum)-2,bisect.bisect_right(cum,t)-1));f=(t-cum[i])/(cum[i+1]-cum[i]);a,b=v[i:i+2]
 return (a[0]+f*(b[0]-a[0]),a[1]+f*(b[1]-a[1])),atan2(b[1]-a[1],b[0]-a[0])
# smooth pacing along curves, no change in direction at starting or ending points
SPEED=190.0
A=segs[0][1][-1]/SPEED; B=A+segs[1][1][-1]/SPEED; C=B+segs[2][1][-1]/SPEED
D=segs[3][1][-1]/SPEED; DURATION=C+D+2.0
print("phase times",A,B,C,D,DURATION,flush=True)
def reflect(p,angle,mir):
 return ((W-p[0],p[1]),pi-angle) if mir else (p,angle)
def paired(t,mir):
 if t<A:x,a=at(0,t/A)
 elif t<B:x,a=at(1,(t-A)/(B-A))
 else:x,a=at(2,(t-B)/(C-B))
 return reflect(x,a,mir)
def third(t,mir):
 x,a=at(3,(t-C)/D);return reflect(x,a,mir)
# smoke puffs as soft translucent, slightly irregular volumes instead of painted outlines.
rng=random.Random(698); textures={}
for white in [False,True]:
 for night in [False,True]:
  c=(249,245,245) if white else ((245,119,157) if night else (207,63,100))
  arr=[]
  for seed in range(11):
   a=Image.new('L',(50,50));d=ImageDraw.Draw(a)
   for k in range(9):
    x=25+rng.uniform(-8,8);y=25+rng.uniform(-8,8);r=rng.uniform(6,13)
    d.ellipse((x-r,y-r,x+r,y+r),fill=rng.randint(48,115))
   a=a.filter(ImageFilter.GaussianBlur(3.0))
   tex=Image.new('RGBA',a.size,c+(0,));tex.putalpha(a);arr.append(tex)
  textures[white,night]=arr
sprites={}
# perspective-projected photographic airframe; smooth aircraft pose independent of screen position
def projected_sprite(bank,pitch,night,w):
 key=(round(bank*32),round(pitch*32),night,w)
 if key in sprites:return sprites[key]
 r=key[0]/32;p=key[1]/32;ww=w;hh=w*photo.height/photo.width
 cr,sr,cp,sp=cos(r),sin(r),cos(p),sin(p)
 # The photo approximates the airframe surface. Keep a thin fuselage visible at knife-edge.
 if abs(cr)<.14:cr=.14 if cr>=0 else -.14
 coords=[];src=[]
 for x,y in [(-ww/2,-hh/2),(ww/2,-hh/2),(ww/2,hh/2),(-ww/2,hh/2)]:
  y1=y*cr;z1=y*sr
  x2=x*cp+z1*sp;z2=-x*sp+z1*cp
  scale=1/(1+z2/140.0)
  coords.append((x2*scale+48,y1*scale+48))
  src.append(((x/ww+.5)*photo.width,(y/hh+.5)*photo.height))
 A=[];B=[]
 for (x,y),(u,v) in zip(coords,src):
  A.extend([[x,y,1,0,0,0,-u*x,-u*y],[0,0,0,x,y,1,-v*x,-v*y]]);B.extend([u,v])
 coeff=tuple(np.linalg.solve(np.array(A),np.array(B)))
 v=photo.transform((96,96),Image.Transform.PERSPECTIVE,coeff,resample=Image.Resampling.BICUBIC)
 a=v.getchannel('A')
 # Simulate lighting and undersurface shading while banking or rolling.
 shade=(.78 if night else 1.0)*(1-.22*(1-cr)/2)
 v=ImageEnhance.Brightness(v).enhance(shade);v.putalpha(a)
 sprites[key]=v
 return v
def angle_difference(a,b):return atan2(sin(a-b),cos(a-b))
def smoothstep(x):
 x=max(0,min(1,x));return x*x*(3-2*x)
def pose(t,mir):
 # calculate a smooth roll command from the visual path curvature
 dt=.14
 p,aa=paired(t,mir)
 _,prev=paired(max(0,t-dt),mir);_,nxt=paired(min(C-.00001,t+dt),mir)
 # average across small window; aligned heading stays tangent to the photo path
 turning=angle_difference(nxt,prev)/(2*dt)
 bank=atan(turning*.66)
 # at the center crease both planes present a narrower banked profile with independent continuous roll
 bank+=(-1 if mir else 1)*.22*exp(-((t-B)/.42)**2)
 pitch=-sin(aa)*.60
 # gentle angle-of-attack correction in the climbing and descending sections
 pitch+=.04*sin(t*2.4)
 return p,aa,bank,pitch
def jet(im,loc,angle,bank,pitch,night,depth):
 w=(57 if depth==0 else 52)
 # small apparent scale change as jet climbs and pitches away
 w=round(w*(1-.07*abs(sin(pitch))))
 v=projected_sprite(bank,pitch,night,w).rotate(-degrees(angle),expand=False,resample=Image.Resampling.BICUBIC)
 x,y=loc
 im.alpha_composite(v,(round(x-v.width/2),round(y-v.height/2)))

# Regenerate the browser atlases. Run from repository root.
FPS=30; tile=96; cols=16; frames=[]; tiles=[]
assets=Path('public/assets/valentine')
assets.mkdir(parents=True,exist_ok=True)
def track(p,a,r,pitch,depth):
    im=Image.new('RGBA',(96,96));jet(im,(48,48),a,r,pitch,False,depth)
    index=len(tiles);tiles.append(im)
    return [round(p[0],2),round(p[1],2),index]
for j in range(int(DURATION*FPS)+1):
    t=j/FPS; pair=[]; third_sprite=None
    if t<C:
        for depth,mir in enumerate([False,True]):
            p,a,r,pitch=pose(t,mir);pair.append(track(p,a,r,pitch,depth))
    if C<=t<C+D:
        p,a=third(t,False);u=smoothstep((t-C-.38)/2.1)
        bank=2*pi*u;pitch=-sin(a)*.41+.11*sin(bank)
        third_sprite=track(p,a,bank,pitch,0)
    frames.append([pair,third_sprite])
sheet=Image.new('RGBA',(cols*tile,((len(tiles)+cols-1)//cols)*tile))
for i,im in enumerate(tiles):sheet.paste(im,((i%cols)*tile,(i//cols)*tile))
sheet.save(assets/'aircraft.png',optimize=True)
smoke_sheet=Image.new('RGBA',(11*50,100))
for night in [False,True]:
    for i,tex in enumerate(textures[True,night]):smoke_sheet.paste(tex,(i*50,night*50))
smoke_sheet.save(assets/'smoke.png',optimize=True)
points=[]
for mir in [False,True]:
    for i in range(120):
        u=i/119;p,a=at(1,u);p,a=reflect(p,a,mir)
        points.append([round(A+u*(B-A),4),round(p[0],2),round(p[1],2),i+int(mir)*200,0])
for i in range(120):
    u=.18+i/119*.61;p,a=at(3,u)
    points.append([round(C+u*D,4),round(p[0],2),round(p[1],2),i,1])
data=dict(fps=FPS,passDurationMs=round(DURATION*1000),tile=tile,columns=cols,tileCount=len(tiles),frames=frames,smoke=points)
Path('app/valentineAnimation.json').write_text(json.dumps(data,separators=(',',':'))+'\n')
print('Frames',len(frames),'sprites',len(tiles),'duration',DURATION)
