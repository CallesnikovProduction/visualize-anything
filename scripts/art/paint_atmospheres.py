#!/usr/bin/env python3
"""Paint a common settings-panel atrium from four authored colour plates."""
from __future__ import annotations

import argparse
import json
import math
import random
from pathlib import Path
from PIL import Image, ImageColor, ImageDraw

W, H = 576, 360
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
    """One fixed-camera atrium. Palette, sky accents and cloud density are atmosphere inputs."""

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
                depth = max(0,min(1, y/186 + side_sun*.09))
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

    def ambient_foyer(self) -> None:
        """The quiet region is painted, but contains no legible foreground objects."""
        midnight, lift = palette(self.profile, 'inner', 2)
        ink = Image.new('RGB',(W,H),midnight)
        brush = ImageDraw.Draw(ink)
        for y in range(0,H,2):
            amount = .14 + .62*(y/H)**1.30
            brush.rectangle((0,y,W,y+1),fill=mix(midnight,lift,amount))
        for (x,y,ax,ay,level) in [(55,176,230,250,.16),(304,356,290,154,.13),(559,133,240,185,.20)]:
            wash=Image.new('L',(W,H),0)
            mask=ImageDraw.Draw(wash)
            for i in range(15,0,-1):
                r=i/15
                mask.ellipse((x-ax*r,y-ay*r,x+ax*r,y+ay*r),
                             fill=round(255*level*(1-r)**.75))
            ink.paste(lift,(0,0,W,H),wash)
        self.image=ink
        self.d=ImageDraw.Draw(self.image)

    def opening(self) -> None:
        """A genuine arch aperture cuts into the quiet stone frame, not a wallpaper wash."""
        ink=self.image
        self.image=Image.new('RGB',(W,H))
        self.d=ImageDraw.Draw(self.image)
        self.sky_field()
        self.island(538,133,.73,4294,.10)
        self.island(468,145,.43,4297,.15)
        self.island(567,156,.40,4298,.16)
        for k in range(4):
            h=173+k*8
            tint=mix(self.haze[0],self.water[k],.63)
            self.poly([(387,h-3),(477,h-5),(577,h+2),(576,h+14),(439,h+10)],tint)
        for x,y,w in [(469,182,23),(517,181,16),(550,190,18),(495,204,33),(526,208,11),(544,220,29),(488,227,16)]:
            self.rect(x,y,w,1,mix(self.water[3],self.haze[0],.45))
        sky=self.image
        self.image=ink; self.d=ImageDraw.Draw(ink)
        aperture=Image.new('L',(W,H),0)
        points=[(530+112*math.cos(i*math.pi/36),153-107*math.sin(i*math.pi/36)) for i in range(37)]
        points += [(420,199),(435,236),(444,280),(576,321),(592,280),(642,273)]
        ImageDraw.Draw(aperture).polygon(stepped(points),fill=255)
        ink.paste(sky,(0,0),aperture)

    def apron(self) -> None:
        """Hand-sized chipped paving stones, with narrow reflected bands along the threshold."""
        r=random.Random(1187)
        vanishing=331
        rows=[291,301,314,331,349,364]
        for row,(top,bottom) in enumerate(zip(rows,rows[1:])):
            for i in range(-14,15):
                a=i+(row%2)*.51
                w1=23+row*10;w2=w1+12
                near=vanishing+a*w1
                far=vanishing+a*w2
                if max(near+w1,far+w2)<0 or min(near,far)>W:continue
                y=top+r.randrange(-2,2);low=bottom+r.randrange(-2,2)
                source=mix(self.stone[0],self.stone[2],.35+.26*r.random())
                light=max(0,(near-332)/224)*.20
                source=mix(source,self.water[3],light)
                mod=max(0,1-abs((near+far)*.5-99)/147)
                if row>=2:
                    source=mix(source,self.lamp[1],mod*.10)
                self.poly([(near+3,y),(near+w1-4,y),(near+w1,y+5),(far+w2-5,low-2),(far+1,low-3),(far-2,low-6)],source)
                self.line([(near+6,y+1),(near+w1-5,y+1)],mix(source,self.stone[4],.17+light))
                self.line([(far+3,low-2),(far+w2-6,low-2)],mix(source,self.stone[0],.61))
                for j in range(3+row):
                    x=r.randrange(round(min(near,far)+4),round(max(near+w1,far+w2)-2))
                    yy=r.randrange(y+3,max(y+4,low-3))
                    self.rect(x,yy,1+(j%3),1,mix(source,self.water[(row+j)%4],.19))
        for i,(x,y,w) in enumerate([(109,326,35),(124,336,24),(134,342,58),(170,349,37),(396,334,38),(421,347,55),(453,350,30),(478,353,54),(511,348,27)]):
            hue=mix(self.lamp[1],self.stone[2],.56) if i<4 else mix(self.water[2],self.stone[1],.40)
            self.rect(x,y,w,1+(i%3==0),hue)

    def limestone_stairs(self) -> None:
        """Whole descending/ascending treads cast onto their individual risers."""
        r=random.Random(2016)
        for step in range(13):
            # Paint higher terraces first; each lower tread overlaps the base of its riser.
            y=125+(step*17)
            left=-19+step*.93
            right=42+step*11.9
            depth=8+(step%3)
            h=10+(step%2)
            top=[(left+6,y-depth),(right-8,y-depth+1),(right+3,y-4),(right,y),(left,y),(left+3,y-3)]
            riser=[(left,y),(right,y),(right-5,y+h),(left+3,y+h+1)]
            warm=max(0,1-abs(step-9.0)/5)*.39
            side=mix(self.stone[0],self.stone[2],.43+.14*r.random())
            upper=mix(self.stone[1],self.stone[4],.38+r.random()*.17)
            upper=mix(upper,self.lamp[1],warm)
            self.poly(riser,side)
            self.poly([(right-3,y),(right+4,y-5),(right+7,y+3),(right+1,y+h-3),(right-5,y+h)],mix(side,self.stone[0],.39))
            self.poly(top,upper)
            self.line([(left+5,y),(right-1,y),(right+2,y-4)],mix(upper,self.stone[4],.59))
            self.line([(left+3,y+h),(right-5,y+h)],mix(side,self.stone[0],.69))
            for seam in range(1,2+step//3):
                pos=left+seam*(right-left)/(2+step//3)
                self.line([(pos+4,y-depth+1),(pos,y-1),(pos+1,y+h-1)],mix(side,self.stone[0],.54))
                if (step+seam)%3==1:
                    self.rect(pos,y-2,r.randrange(3,9),1,self.moss[0])
                    self.rect(pos+2,y-2,r.randrange(2,5),1,mix(self.moss[1],self.lamp[1],warm*.44))
            for _ in range(6+step):
                x=r.randrange(round(left+8),round(right-1))
                if x<0:continue
                surface = upper if r.random()>.52 else side
                yy=y-r.randrange(2,depth) if surface==upper else y+r.randrange(1,h)
                self.rect(x,yy,1+r.randrange(3),1,mix(surface,self.stone[r.choice((0,1,3,4))],r.uniform(.20,.53)))

    def hanging_crown(self) -> None:
        """Overhanging relief and a few botanical silhouettes leave the header legible."""
        self.poly([(0,0),(125,0),(119,9),(105,13),(104,23),(88,25),(84,31),(79,31),(75,44),(63,44),
                   (56,60),(43,61),(34,74),(23,80),(0,96)],self.stone[0])
        self.wall_chunk(-3,0,80,39,611,.05)
        self.wall_chunk(-15,41,62,35,617,.11)
        self.poly([(370,0),(576,0),(576,18),(553,22),(544,26),(530,26),(522,34),(497,38),(480,29),
                   (466,17),(435,21),(426,11),(394,10)],self.stone[0])
        self.wall_chunk(442,0,135,24,632,.10)
        for i,(x,y,l,dx) in enumerate([
            (13,0,73,12),(35,1,55,10),(54,5,63,-4),(76,1,42,11),(98,0,27,3),
            (403,1,36,-7),(432,1,49,10),(457,0,51,-6),(486,1,58,-7),(518,0,51,9),
            (548,10,52,-5),(566,12,40,5),(571,90,46,-6),(411,109,33,8),
        ]):
            self.vines(x,y,l,dx,2900+i)

    def paint(self) -> Image.Image:
        self.ambient_foyer()
        self.opening()
        # Distinct shallow relief on the outer sides, not panels of generated noise.
        self.wall_chunk(-11,64,73,117,904,.08)
        self.wall_chunk(544,121,43,143,919,.14)
        self.arch(552,166,103,100,13,298,3512,.36)
        self.arch(528,146,125,112,29,301,3501,.07)
        self.apron()
        self.limestone_stairs()
        self.hanging_crown()
        for i,(x,y,h,lean) in enumerate([
            (11,159,20,7),(39,189,22,-14),(7,233,30,10),(28,261,36,-7),(58,284,28,-4),
            (8,308,45,22),(43,335,39,-8),(18,357,47,22),(73,354,24,13),(94,356,21,9),
            (418,319,22,-3),(465,315,27,-6),(527,315,24,7),(554,351,31,12),(570,354,43,-3)
        ]):
            self.shoot(x,y,h,795+i,lean=lean)
        for i,(x,y,scale) in enumerate([(24,203,.83),(68,277,1.52),(24,324,.88),(524,278,.55)]):
            self.lantern(x,y,scale,1250+i)
        for j,(x,y,h) in enumerate([(11,347,13),(27,352,10),(49,357,16),(65,353,8),(548,332,10),(563,348,13)]):
            c=mix(self.portal[1],self.moss[0],.16)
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
