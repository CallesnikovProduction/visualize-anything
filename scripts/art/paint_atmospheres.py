#!/usr/bin/env python3
"""Paint the common ruin camera at native pixel resolution using four authored colour plates."""
from __future__ import annotations

import argparse
import json
import math
import random
from pathlib import Path
from PIL import Image, ImageColor, ImageDraw

W, H = 480, 270
MOODS = ('day', 'sunset', 'twilight', 'night')
ROOT = Path(__file__).resolve().parents[2]
SOURCE = Path(__file__).resolve().parent
OUT = ROOT / 'public' / 'art' / 'atmosphere'
Pal = tuple[int, int, int]
Pt = tuple[int, int]
BAYER = ((0, 8, 2, 10), (12, 4, 14, 6), (3, 11, 1, 9), (15, 7, 13, 5))


def mix(a: Pal, b: Pal, amount: float) -> Pal:
    amount = max(0, min(1, amount))
    return tuple(round(c + (d-c)*amount) for c, d in zip(a, b))


def palette(plate: dict, key: str, count: int) -> list[Pal]:
    values = plate[key]
    if len(values) != count:
        raise ValueError(f'{key}: expected {count} colours')
    return [ImageColor.getrgb(value) for value in values]


def stepped(points) -> list[Pt]:
    return [(round(x), round(y)) for x, y in points]


class Ruins:
    """One fixed-camera drawing. Palette, sky accents and cloud density are atmosphere inputs."""

    def __init__(self, profile: dict) -> None:
        self.profile = profile
        self.image = Image.new('RGB', (W,H))
        self.d = ImageDraw.Draw(self.image)
        self.sky = palette(profile,'sky',3)
        self.haze = palette(profile,'haze',2)
        self.clouds = palette(profile,'clouds',3)
        self.stone = palette(profile,'stone',5)
        self.moss = palette(profile,'moss',3)
        self.water = palette(profile,'water',4)
        self.portal = palette(profile,'portal',3)
        self.lamp = palette(profile,'lantern',3)
        self.fog = profile['fog']
        self.shore: list[Pt] = [
            (176,148),(220,147),(238,151),(260,148),(303,158),(325,177),(339,185),(335,203),
            (316,214),(311,226),(330,234),(342,246),(341,269),(105,269),(111,250),(133,233),
            (143,221),(157,216),(169,199),(170,189),(178,177),(165,171),(171,160),
        ]

    def line(self, points, colour: Pal, width: int=1) -> None:
        self.d.line(stepped(points), fill=colour, width=width)

    def rect(self, x,y,w,h,c:Pal) -> None:
        if w>0 and h>0:
            left, top = round(x), round(y)
            self.d.rectangle((left, top, left + max(1, round(w))-1, top + max(1, round(h))-1), fill=c)

    def poly(self, points, colour: Pal) -> None:
        self.d.polygon(stepped(points), fill=colour)

    def sky_field(self) -> None:
        # Large colour bands plus fine low-amplitude ordered dither keep the horizon quiet.
        pixels = self.image.load()
        for y in range(H):
            for x in range(W):
                side_sun = max(0,1-abs(x-410)/285)
                depth = max(0,min(1, y/168 + side_sun*.11))
                split = depth*2
                base = min(1, int(split))
                tone = math.floor((split-base)*18 + BAYER[y%4][x%4]/16)/18
                pixels[x,y] = mix(self.sky[base],self.sky[base+1],tone)
        r=random.Random(436)
        for n in range(int(170*self.profile['stars'])):
            x=r.randrange(7,W-7);y=r.randrange(4,132)
            if r.random()<y/164:
                continue
            lum=.22+r.random()*.55
            c=mix(self.sky[min(1,y//85)], self.portal[2], lum)
            self.rect(x,y,1+(n%23==0),1,c)
            if n%33==0:
                self.rect(x,y-1,1,3,mix(c,self.sky[0],.30))
        # Rounded forms break into deliberate square-ended horizontal cloud bands.
        for i,(cx,cy,span,thick) in enumerate([
            (82,27,126,16),(150,54,126,24),(254,42,163,20),(385,68,130,14),
            (332,96,173,17),(452,101,103,12),(180,116,162,10),(316,122,191,12),(440,130,151,10),
        ]):
            r=random.Random(3100+i)
            if self.profile['cloudCover'] < .3 and i in (1,3,4):
                continue
            opacity=.34 + self.profile['cloudCover']*.54
            for s in range(1+int(thick/2)):
                y=cy+s*2; u=s/max(1,int(thick/2))
                ease=math.sin(math.pi*(.13+u*.81))
                band=(.49+max(0,ease)*.49)*span
                start=cx-band/2 + r.randrange(-7,8) + s*1.7
                base=mix(self.sky[min(1,y//90)], self.clouds[0 if u>.67 else (2 if u<.24 else 1)],opacity)
                for j in range(3):
                    x=start+j*band/2.6
                    wid=band*(.28+r.random()*.19)
                    self.rect(x,y,wid,1+(i+s+j)%3,base)
                    if (s+j)%3==0:
                        self.rect(x+wid*.51,y-1,wid*.37,1,mix(base,self.clouds[2],.30))
        for mark in self.profile.get('skyMarks',[]):
            x,y,w,h=(int(mark[k]) for k in ('x','y','w','h'))
            if not (0<=x<W and 0<=y<=138 and 0<w<=96 and 0<h<=15):
                raise ValueError(f'invalid sky mark: {mark}')
            c=ImageColor.getrgb(mark['color'])
            opacity=mark.get('opacity',.66)
            if opacity<1:
                c=mix(pixels[x,y],c,opacity)
            self.rect(x,y,min(w,W-x),h,c)
        for d in range(3):
            xs=list(range(-7,W+18,10));r=random.Random(440+d)
            chain=[(x,132 + d*7 + math.sin(x*.015+d)*10 + r.randrange(-7,8)) for x in xs]
            colour=mix(self.haze[d%2],self.sky[2],.44-.12*d + self.fog*.18)
            self.poly(chain+[(W,H),(0,H)],colour)

    def island(self, x:int, y:int, size:float, seed:int, hidden=.0) -> None:
        r=random.Random(seed)
        top=mix(self.moss[1],self.haze[1],.51+hidden)
        side=mix(self.stone[2],self.haze[0],.57+hidden)
        ink=mix(self.stone[1],self.haze[0],.64+hidden)
        shine=mix(self.water[3],self.haze[1],.54+hidden)
        p=lambda points:[(x+a*size,y+b*size) for a,b in points]
        self.poly(p([(-39,0),(-33,-5),(-18,-7),(-9,-12),(18,-10),(29,-6),(46,-1),(41,4),(30,9),(-19,12),(-36,6)]),top)
        self.poly(p([(-39,1),(46,0),(41,11),(30,15),(25,23),(11,33),(4,25),(-3,35),(-14,25),(-24,23),(-31,16),(-35,14)]),side)
        for i in range(14):
            a=-35+i*5.4;b=r.randrange(7,16)
            length=r.randrange(5,23) if abs(a)<25 else r.randrange(3,10)
            self.poly(p([(a,b-3),(a+3,b),(a+2,b+length),(a-1,b+length-2)]),ink)
        for a,wide,hi in [(-15,8,11),(-1,6,18),(6,3,12),(19,7,9)]:
            self.poly(p([(a,-4),(a,-hi),(a+wide*.46,-hi-4),(a+wide,-hi),(a+wide,-4)]),ink)
            self.poly(p([(a+wide*.57,-hi),(a+wide,-hi),(a+wide,-5),(a+wide*.57,-4)]),side)
        self.poly(p([(20,5),(24,5),(22,30),(19,44),(17,43),(19,29)]),shine)
        self.line(p([(20,12),(19,25),(16,36)]),mix(shine,self.water[1],.36))
        for j in range(6):
            a=r.randrange(-31,34)
            self.line(p([(a,1),(a+r.randrange(2,7),0)]),mix(top,self.moss[2],.26))

    def far_bank(self) -> None:
        self.island(392,111,.86,32)
        self.island(333,96,.49,33,.12)
        self.island(444,121,.39,34,.12)
        self.island(182,117,.56,35,.10)
        self.poly([(0,115),(41,110),(58,114),(81,107),(110,117),(141,116),(147,123),(173,127),(192,137),
                   (232,140),(275,144),(303,141),(337,146),(366,152),(400,151),(480,138),(480,H),(0,H)],self.stone[0])
        self.poly([(0,145),(100,137),(147,140),(168,148),(201,144),(224,149),(267,148),
                   (296,154),(331,159),(369,164),(410,154),(480,143),(480,H),(0,H)],self.stone[1])

    def floor(self) -> None:
        # Slabs fan toward one shared vanishing point. Inset faces break wet edges naturally.
        r=random.Random(490)
        vp_x=226
        levels=[144,152,163,174,188,203,222,245,270]
        for row,(yt,yb) in enumerate(zip(levels,levels[1:])):
            wt=18+(yt-144)*.65
            wb=18+(yb-144)*.65
            for k in range(-16,17):
                f=(k+(.48 if row%2 else .02))*1.03
                xt=vp_x+f*wt
                xb=vp_x+f*wb
                if max(xt+wt,xb+wb)<0 or min(xt,xb)>W:
                    continue
                p=[(xt+2,yt+1),(xt+wt-3,yt+1),(xt+wt,yt+3),(xb+wb-3,yb-4),(xb+wb-8,yb-1),
                   (xb+3,yb-1),(xb,yb-3)]
                warm=max(0,1-abs((xt+xb)*.5-52)/110)*max(0,1-abs(yb-209)/83)
                base=mix(self.stone[1],self.stone[3],.18+r.random()*.52)
                base=mix(base,self.lamp[1],warm*.38)
                self.poly(p,base)
                self.line([(xt+2,yt+1),(xt+wt-4,yt+1)],mix(base,self.stone[4],.49))
                self.line([(xb+5,yb-2),(xb+wb-8,yb-2)],mix(base,self.stone[0],.53))
                for _ in range(4+row):
                    t=r.random(); y=yt+2+(yb-yt-5)*t
                    x=xt*(1-t)+xb*t + r.random()*max(1,min(wt,wb)-8)+4
                    self.rect(x,y,1+r.randrange(2+row//3),1,mix(base,self.stone[r.choice([0,2,4])],r.uniform(.16,.48)))
                if row>2 and r.random()<.42:
                    x=xb+wb*r.uniform(.2,.74)
                    y=yb-2
                    self.line([(x,y-1),(x+4,y-3),(x+7,y-3)],self.moss[0])
                    self.rect(x+2,y-2,r.randrange(2,7),1,mix(self.moss[1],self.lamp[1],warm*.28))
        self.poly(self.shore,self.water[0])
        self.line(self.shore[:-2],mix(self.water[1],self.stone[3],.38))
        water=Image.new('1',(W,H),0)
        ImageDraw.Draw(water).polygon(self.shore,fill=1)
        gloss=Image.new('RGB',(W,H),self.water[0])
        ink=ImageDraw.Draw(gloss)
        for y in range(148,H):
            a=(y-148)/max(1,H-148)
            c=mix(self.water[1],self.water[0],.14+a*.76)
            ink.line((0,y,W,y),fill=c)
        for _ in range(510):
            y=r.randrange(150,H); x=r.randrange(97,344)
            q=r.random()
            range_lit=max(0,1-abs(x-(258+(y-160)*.38))/74)
            c=mix(self.water[1],self.water[2 if q<.91 else 3],q*.59*range_lit+.15)
            if abs(x-174)<28 and y<213 and q>.79:
                c=mix(c,self.portal[1],.40)
            if abs(x-146)<24 and y>209 and q>.88:
                c=mix(c,self.lamp[2],.36)
            ww=1+r.randrange(2+int((y-149)/12))+(r.randrange(10) if q>.89 else 0)
            ink.rectangle((x,y,x+ww,y+(q>.9 and y>225)), fill=c)
        self.image.paste(gloss,(0,0),water)
        for i,(x,y) in enumerate([(188,172),(215,175),(297,179),(312,195),(160,218),(174,212),(318,243),(134,245),(147,253),(124,260)]):
            self.poly([(x-5,y),(x-2,y-2),(x+5,y-2),(x+7,y),(x+2,y+2),(x-4,y+1)],mix(self.moss[0],self.water[1],.24))
            self.line([(x-3,y-1),(x+3,y-1)],self.moss[1])
            if i in (2,5,8):
                self.rect(x+2,y-3,1,2,self.portal[2])

    def wall_chunk(self, x, y, width, height, seed, opacity=0.0) -> None:
        r=random.Random(seed)
        for row in range(height//9+1):
            yy=y+row*9
            for col in range(-1,width//10+1):
                xx=x+col*12+(5 if row%2 else 0)+r.choice([0,1,2])
                if xx < x-2 or xx+11 > x+width+1 or yy >= y+height or row==0 and col%3==1:
                    continue
                hi=min(9,y+height-yy);wid=10+r.randrange(3)
                c=mix(self.stone[1],self.stone[3],r.uniform(.15,.68))
                c=mix(c,self.haze[0],opacity)
                self.poly([(xx,yy+1),(xx+1,yy),(xx+wid-2,yy),(xx+wid,yy+3),(xx+wid-1,yy+hi-1),(xx,yy+hi-1)],c)
                self.line([(xx+1,yy+1),(xx+wid-3,yy+1)],mix(c,self.stone[4],.41))
                self.line([(xx+wid-2,yy+hi-2),(xx+2,yy+hi-2)],mix(c,self.stone[0],.56))
                for i in range(4):
                    self.rect(xx+r.randrange(2,wid),yy+r.randrange(hi),1+(i%2),1,mix(c,self.stone[r.choice((1,3,4))],.41))

    def arch(self, cx, cy, rx, ry, thickness, base, seed, distance=0.0) -> None:
        rng=random.Random(seed)
        ink=mix(self.stone[0],self.haze[0],distance)
        middle=mix(self.stone[2],self.haze[0],distance)
        roof=lambda angle, radx, rady: (cx+math.cos(angle)*radx,cy-math.sin(angle)*rady)
        def ledge(a0,a1,r0,r1,s=0):
            xx,yy=roof(a0,*r0);u,v=roof(a1,*r0);p,q=roof(a1,*r1);m,n=roof(a0,*r1)
            return [(xx+s,yy+s*.70),(u+s,v+s*.70),(p+s,q+s*.70),(m+s,n+s*.70)]
        foot=thickness*.91
        self.poly([(cx-rx-6,cy-4),(cx-rx+foot+1,cy),(cx-rx+foot+2,base),(cx-rx-10,base+2)],ink)
        self.poly([(cx+rx+4,cy-3),(cx+rx-foot-1,cy),(cx+rx-foot-1,base),(cx+rx+13,base+2)],ink)
        if base>cy+4:
            self.wall_chunk(round(cx-rx),round(cy),round(foot),round(base-cy),seed+1,distance)
            self.wall_chunk(round(cx+rx-foot),round(cy),round(foot),round(base-cy),seed+2,distance)
        pieces=max(10, round(rx*.15))
        for i in range(pieces):
            a=i*math.pi/pieces; b=(i+1)*math.pi/pieces
            old=thickness+rng.randrange(-2,3)
            outer=(rx+rng.randrange(-2,3),ry+rng.randrange(-1,3))
            inner=(rx-old,ry-old*.80)
            self.poly(ledge(a,b,outer,inner,8 if rx>100 else 5),ink)
            q=ledge(a+.005,b-.005,outer,inner)
            layer=mix(middle,self.stone[3],.10+rng.random()*.46)
            warm_air = max(0, self.haze[1][0]-self.haze[1][2])/255
            face=mix(layer,self.lamp[1],max(0,1-abs(i/pieces-.63)*3)*(.09+.59*warm_air)*(1-distance))
            self.poly(q,face)
            self.line(q[:2],mix(face,self.stone[4],.47*(1-distance)))
            self.line(q[2:],mix(face,self.stone[0],.78))
            p0,p1,p2,p3=q
            for _ in range(8 if rx>90 else 3):
                t=rng.uniform(.1,.9);s=rng.uniform(.1,.82)
                x=(p0[0]*(1-t)+p1[0]*t)*(1-s)+(p3[0]*(1-t)+p2[0]*t)*s
                y=(p0[1]*(1-t)+p1[1]*t)*(1-s)+(p3[1]*(1-t)+p2[1]*t)*s
                self.rect(x,y,rng.randrange(1,4),rng.randrange(1,3),mix(face,self.stone[rng.choice((0,1,3,4))],.34))
            if i%4==0:
                mid=(a+b)/2
                start=roof(mid,rx,ry)
                end=roof(mid,rx-old*.42,ry-old*.29)
                self.line([start,end],mix(face,self.stone[0],.52))

    def lantern(self,x,y,scale,seed) -> None:
        r=random.Random(seed)
        def rect(a,b,w,h,c):self.rect(x+a*scale,y+b*scale,w*scale,h*scale,c)
        # Sparse pixel light spill, cumulative only on actual surfaces surrounding the fixture.
        for dy in range(round(-19*scale),round(20*scale)):
            for dx in range(round(-24*scale),round(25*scale)):
                px=x+dx;py=y+dy
                if not(0<=px<W and 0<=py<H):
                    continue
                dist=((dx/(24*scale))**2+(dy/(20*scale))**2)**.5
                if dist>1 or r.random()>max(.0,1-dist)*.93:
                    continue
                old=self.image.getpixel((px,py))
                self.rect(px,py,1,1,mix(old,self.lamp[1],max(.0,1-dist)**1.28*.7))
        self.poly([(x-9*scale,y-7*scale),(x-5*scale,y-14*scale),(x+5*scale,y-14*scale),(x+9*scale,y-7*scale)],
                  self.stone[0])
        rect(-7,-7,15,13,self.stone[0]);rect(-5,-6,11,11,self.lamp[0])
        rect(-3,-4,7,9,self.lamp[1]);rect(-1,-4,3,8,self.lamp[2]);rect(1,-5,1,9,self.lamp[2])
        rect(-6,4,13,2,self.stone[0]);rect(-8,6,17,2,self.stone[1])
        rect(-5,-9,11,2,self.stone[1]);rect(-4,-9,9,1,self.lamp[1])
        rect(5,-7,2,12,self.stone[0]);rect(-5,-7,1,12,self.stone[0])

    def shoot(self,x,y,height,seed,palette=None,lean=0) -> None:
        r=random.Random(seed)
        c=palette or self.moss
        stem=[(x,y),(x+lean*.35,y-height*.58),(x+lean,y-height)]
        self.line(stem,c[0],2 if height>37 else 1)
        for s in range(3+height//10):
            t=.07+.84*(s+1)/(4+height//10); dx=lean*t
            xx=x+dx; yy=y-height*t; side=(-1 if (s+seed)%2 else 1)
            dl=3+t*4+r.random()*3
            self.poly([(xx,yy),(xx+side*dl*.52,yy-3),(xx+side*dl,yy-4),(xx+side*dl*.82,yy-1),(xx+side*dl*.60,yy+1)],
                      c[1+(s%3==0)])
            self.rect(xx+side*dl*.68,yy-3,2,1,c[2])

    def vines(self, x, y, length, lean, seed) -> None:
        r=random.Random(seed)
        points=[(x+r.randrange(-4,5)+lean*t/length,y+t) for t in range(0,length,5)]
        self.line(points,self.moss[0],2)
        for j,(a,b) in enumerate(points[1:]):
            if j%3==1:
                continue
            side=(-1 if r.random()<.5 else 1)
            self.poly([(a,b-2),(a+side*4,b-4),(a+side*7,b-1),(a+side*5,b+3),(a+side*2,b+4)],self.moss[1+(j%5==0)])
            self.rect(a+side*3,b-1,1,2,self.moss[2])

    def paint(self) -> Image.Image:
        self.sky_field()
        self.far_bank()
        self.floor()
        self.wall_chunk(66,114,126,44,607,.26)
        self.wall_chunk(107,104,49,26,609,.21)
        self.wall_chunk(269,137,48,19,617,.30)
        self.wall_chunk(401,132,72,41,618,.16)
        self.arch(356,145,49,47,7,164,624,.40)
        self.arch(199,151,25,27,6,166,680,.39)
        for i,(dx,dy) in enumerate([(186,128),(187,135),(184,148),(210,144),(239,146),(338,148),(362,139),(402,160)]):
            self.rect(dx,dy,1+i%3,3+i%4,mix(self.portal[1],self.stone[3],.21+i*.035))
        self.arch(344,129,131,105,21,202,648,.08)
        self.wall_chunk(-7,8,87,138,691)
        self.poly([(0,0),(111,0),(106,17),(95,18),(95,25),(87,25),(87,65),(79,66),(76,101),
                   (68,140),(60,145),(24,144),(18,166),(0,168)],mix(self.stone[0],self.stone[1],.44))
        self.wall_chunk(-6,2,72,132,711)
        self.wall_chunk(69,14,16,71,700)
        self.wall_chunk(0,126,78,37,712)
        self.wall_chunk(0,164,39,34,713)
        self.poly([(0,244),(33,228),(54,229),(69,241),(94,252),(99,270),(0,270)],self.stone[0])
        self.poly([(0,244),(33,229),(52,230),(70,242),(64,248),(24,249),(0,260)],self.stone[1])
        for i,(x,y,growth,dx) in enumerate([(24,0,112,18),(44,0,68,16),(87,3,65,16),(111,5,28,-5),
            (212,80,54,-6),(270,18,37,-7),(310,13,51,7),(390,16,48,-4),(447,64,44,-7),(466,90,55,4)]):
            self.vines(x,y,growth,dx,849+i)
        for i,(x,y,h,lean) in enumerate([(39,218,41,-18),(68,217,31,8),(20,227,36,15),(86,249,34,-8),(9,261,53,17),
            (43,254,39,-8),(67,266,35,11),(106,264,29,-10),(340,237,33,-9),(418,223,31,17),(459,245,41,-16),
            (380,242,25,-8),(26,193,32,-7),(165,159,12,3),(267,181,14,-3),(443,171,15,-3),(18,269,61,-8)]):
            self.shoot(x,y,h,119+i,lean=lean)
        for i,(x,y,scale) in enumerate([(40,194,1.64),(129,157,.65),(243,158,.47),(432,175,.55)]):
            self.lantern(x,y,scale,890+i)
        for j,(x,y,h) in enumerate([(18,237,15),(30,235,11),(45,230,9),(71,241,12),(404,231,8),(425,229,13),(449,251,12)]):
            c=mix(self.portal[1],self.moss[0],.28)
            self.rect(x,y-h+3,1+(j%2),h-3,c)
            self.poly([(x-5,y-h+2),(x-3,y-h-1),(x+2,y-h-2),(x+5,y-h+2),(x+4,y-h+4),(x-4,y-h+4)],c)
            self.line([(x-3,y-h),(x+2,y-h)],mix(self.portal[2],self.water[2],.24))
        return self.image


def main() -> None:
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('moods',nargs='*')
    args=parser.parse_args()
    OUT.mkdir(parents=True,exist_ok=True)
    for name in args.moods or MOODS:
        if name not in MOODS:
            parser.error(f'unknown mood: {name}')
        profile=json.loads((SOURCE/f'{name}.json').read_text(encoding='utf-8'))
        if profile['id']!=name:
            raise ValueError(f'plate id mismatch: {name}')
        result=Ruins(profile).paint()
        output=OUT/f'{name}.png'
        result.save(output,optimize=True)
        print(f'{output.name}: {result.width}×{result.height} · {output.stat().st_size:,} bytes')


if __name__=='__main__':
    main()
