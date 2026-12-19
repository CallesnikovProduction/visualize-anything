#!/usr/bin/env python3
"""Paint an original perspective ruin stage and separate vista thumbnails.

Only describes original geometry, pigment and light. No source screenshots are read.
Requires Pillow; outputs unframed decor for the separately composed settings UI.
"""
from __future__ import annotations

import argparse
import json
import math
import random
from pathlib import Path

from PIL import Image, ImageColor, ImageDraw, ImageFilter

from stone_finish import StoneFinish

HERE = Path(__file__).resolve().parent
DEST = HERE.parents[1] / "public/art/settings-stage"
MODES = ("day", "sunset", "twilight", "night")
W, H = 704, 452
CLAMP = lambda x: max(0, min(1, x))


def mix(a, b, t):
    t = CLAMP(t)
    return tuple(round(x + (y-x)*t) for x,y in zip(a,b))


def ramp(pigments, t):
    t = CLAMP(t) * (len(pigments)-1)
    i = min(int(t), len(pigments)-2)
    return mix(pigments[i], pigments[i+1], t-i)


def read_profile(mode):
    p = json.loads((HERE / "stage-profiles" / f"{mode}.json").read_text())
    keys = dict(sky=3, clouds=3, stone=5, leaves=4, puddle=3, amber=3, foil=3)
    for key, count in keys.items():
        if len(p[key]) != count:
            raise ValueError(f"{mode}: expected {count} colours for {key}")
        p[key] = [ImageColor.getrgb(c) for c in p[key]]
    for key in ("haze", "cardAccent"):
        p[key] = ImageColor.getrgb(p[key])
    return p


def smooth_falloff(distance):
    """Finite smooth attenuation; no light or slope at the end of the field."""
    t = CLAMP(1.0 - distance)
    return t * t * (3.0 - 2.0 * t)


def grid(points):
    return [(round(x), round(y)) for x,y in points]


def chipped_edges(points, r, amplitude=2.7):
    """Break long light-catching edges into several chipped planar facets."""
    out = []
    for i, (a, b) in enumerate(zip(points, points[1:]+points[:1])):
        out.append(a)
        d = math.dist(a,b)
        if d > 16:
            dx,dy = b[0]-a[0],b[1]-a[1]
            for t in (.27,.59,.79) if d > 44 else (.45,):
                k = min(d*.13, amplitude)*r.uniform(-.95,.8)
                out.append((a[0]+t*dx+k*dy/d, a[1]+t*dy-k*dx/d))
    return out


class Atelier:
    """Pixel clusters, perspective geometry and localized light for one camera."""

    def __init__(self, mode, size):
        self.p = read_profile(mode)
        self.mode = mode
        self.w, self.h = size
        self.image = Image.new("RGB", size)
        self.d = ImageDraw.Draw(self.image)
        self.r = random.Random(62917)
        self.lights = ((117, 366, 171, 1.0), (29, 232, 67, .35))
        self.terrace = False
        stone=self.p["stone"]
        self.minerals=StoneFinish((stone[0],stone[4],self.p["leaves"][2]))

    def polygon(self, pts, c):
        self.d.polygon(grid(pts), fill=c)

    def line(self, pts, c, width=1):
        self.d.line(grid(pts), fill=c, width=width)

    def hue(self, x,y, level, sky=.0, warm=.0, pigment="stone"):
        q = self.p
        c = ramp(q[pigment], level)
        if sky:
            c = mix(c, q["clouds"][-1], sky*q["skyTint"]*q["skyLight"])
            if self.w > 640:
                # Window light grazes top-facing paving and the rounded inner reveal.
                # It falls off to nothing across the quiet content column.
                beam = max(0, 1-abs(x-(626-(y-138)*.21))/141)**1.7
                c = mix(c, q["clouds"][-1], beam*sky*q["skyLight"]*.44)
        if not self.terrace:
            for lx,ly,reach,power in self.lights:
                distance = math.hypot((x-lx)*.84, (y-ly)*1.06)
                weight = max(0, 1-distance/reach)**2 * power * warm * q["lampLight"]
                c = mix(c, q["amber"][1], weight)
        return c

    def face(self, pts, level, *, seed=0, sky=0., warm=.0, pigment="stone", detail=1., edge=.0):
        r = random.Random(seed)
        warped = chipped_edges(pts,r) if detail>.55 else pts
        cx = sum(p[0] for p in pts)/len(pts)
        cy = sum(p[1] for p in pts)/len(pts)
        c = self.hue(cx,cy,level,sky,warm,pigment)
        self.polygon(warped,c)
        if not detail:
            return
        x0,x1 = round(min(p[0] for p in warped)),round(max(p[0] for p in warped))
        y0,y1 = round(min(p[1] for p in warped)),round(max(p[1] for p in warped))
        if x1 <= x0 or y1 <= y0:
            return
        # Keep mineral inclusions, tool marks and grazing catches within each facet.
        mask=Image.new("L", (x1-x0+1,y1-y0+1))
        md=ImageDraw.Draw(mask)
        md.polygon(grid([(x-x0,y-y0) for x,y in warped]),fill=255)
        layer=Image.new("RGB", mask.size, c)
        d=ImageDraw.Draw(layer)
        if self.terrace and sky>=.13:
            # Sample one lattice in image space, not one lattice per face. The
            # receiving polygon clips the sampled light, including chipped seams.
            for y in range(y0-y0%2,y1+1,2):
                for x in range(x0-x0%2,x1+1,2):
                    native=self.hue(x,y,level,sky,warm,pigment)
                    d.rectangle((x-x0,y-y0,x-x0+1,y-y0+1),fill=native)
        elif not self.terrace and (sky >= .13 or warm >= .30):
            # Bound the light gradients to each authored stone face and to a 3px
            # raster lattice; unlike an overlay this cannot brighten the gaps.
            stride=3 if self.w>640 else 2
            for iy in range(0,layer.height,stride):
                for ix in range(0,layer.width,stride):
                    if mask.getpixel((ix,iy)) or mask.getpixel((min(ix+stride,layer.width-1),min(iy+stride,layer.height-1))):
                        native=self.hue(ix+x0,iy+y0,level,sky,warm,pigment)
                        if native != c:
                            d.rectangle((ix,iy,ix+stride-1,iy+stride-1), fill=native)
        count = min(68, max(1, int((x1-x0)*(y1-y0)*detail/190)))
        for _ in range(count):
            x,y=r.randrange(layer.width),r.randrange(layer.height)
            w=r.randrange(2, max(4,min(20,layer.width//3+3)))
            h=r.choices((1,2,3,4,6),weights=(5,3,3,2,1))[0]
            amount=r.uniform(-.13,.12)
            cc=self.hue(x+x0,y+y0,level+amount,sky,warm,pigment)
            cc=mix(layer.getpixel((x,y)),cc,r.uniform(.36,.79))
            if r.random()<.63:
                d.polygon([(x,y+h),(x+max(1,w//4),y+1),(x+w-1,y),(x+w,y+1),
                           (x+w-2,y+h),(x+max(1,w//3),y+h+1)],fill=cc)
            else:
                d.line([(x,y),(x+w//3,y),(x+w//2,y-1),(x+w,y-1)], fill=cc)
        if edge:
            a,b=pts[:2]
            aa=(a[0]-x0,a[1]-y0)
            bb=(b[0]-x0,b[1]-y0)
            for i in range(max(2,int(math.dist(a,b)/8))):
                v=r.uniform(.02,.86)
                t=min(.98,v+r.uniform(.07,.25))
                x,y=(aa[j]+(bb[j]-aa[j])*v for j in range(2))
                xx,yy=(aa[j]+(bb[j]-aa[j])*t for j in range(2))
                cc=mix(c,self.hue(x+x0,y+y0,level+.18,sky,warm,pigment),
                       edge*r.uniform(.42,.94))
                d.line(grid([(x,y+1),(xx,yy+1)]),fill=cc,width=r.choice((1,1,1,2)))
        if self.terrace and pigment=="stone" and detail>=1.0 and sky>=.11:
            self.minerals.paint(pts,mask,(x0,y0),layer,seed,level,sky)
        self.image.paste(layer,(x0,y0),mask)

    def occlusion(self, points, *, softness, opacity, tint=None):
        """Feather only a defined cast/contact shadow; never the full raster."""
        mask=Image.new("L", self.image.size)
        ImageDraw.Draw(mask).polygon(grid(points),fill=round(255*opacity))
        if softness:
            mask=mask.filter(ImageFilter.GaussianBlur(softness))
        c=tint if tint is not None else self.p["stone"][0]
        self.image.paste(c, (0,0,self.w,self.h), mask)

    def emit(self, color, lobes):
        """Local light addition, composed before the solid pixel silhouettes.

        Lobes use source pixel centres and finite radii; coverage is smooth,
        layered, and never acts as a global blur or boosts the UI.
        """
        if not lobes:
            return
        xmin=max(0,math.floor(min(x-rx for x,y,rx,ry,gain in lobes)))
        xmax=min(self.w-1,math.ceil(max(x+rx for x,y,rx,ry,gain in lobes)))
        ymin=max(0,math.floor(min(y-ry for x,y,rx,ry,gain in lobes)))
        ymax=min(self.h-1,math.ceil(max(y+ry for x,y,rx,ry,gain in lobes)))
        pixels=self.image.load()
        for y in range(ymin,ymax+1):
            for x in range(xmin,xmax+1):
                remaining=1.
                for cx,cy,rx,ry,gain in lobes:
                    distance=math.hypot((x-cx)/rx,(y-cy)/ry)
                    if distance<1:
                        remaining*=1.-gain*smooth_falloff(distance)
                if remaining>.997:
                    continue
                base=pixels[x,y]
                alpha=1.-remaining
                pixels[x,y]=tuple(round(v+(255-v)*alpha*c/255) for v,c in zip(base,color))

    def warm_terrace(self):
        """Apply one irradiance field to the finished terrace, seam to seam.

        The flat flags do not get per-face lighting coefficients; their colour and
        cracks are material, not phantom steps in the light. The silhouettes and
        narrow contact shadows survive underneath this unquantized wash.
        """
        p=self.image.load()
        amber=self.p["amber"][1]
        power=self.p["lampLight"]
        for y in range(165,self.h):
            for x in range(min(303,self.w)):
                main=smooth_falloff(math.hypot((x-112)/154.0,(y-361)/104.0))
                small=smooth_falloff(math.hypot((x-29)/59.0,(y-224)/48.0))
                amount=(.604*main+.224*small)*power
                if amount<=.002:
                    continue
                here=p[x,y]
                # Let deep cracks catch a little bounce without washing them out.
                diffuse=.43+.57*CLAMP(((here[0]+here[1]+here[2])/3-19)/43)
                p[x,y]=mix(here,amber,amount*diffuse)

    def lantern_radiance(self,x,y,size):
        """Separate the gold air around the flame from the diffuse stone pool."""
        gain=.75+.25*self.p["lampLight"]
        center=y-size*.62
        gold=mix(self.p["amber"][1],(255,154,64),.25)
        self.emit(gold, (
            (x,center-size*.20,size*2.12,size*2.18,.36*gain),
            (x,center,size*1.23,size*1.48,.46*gain),
            (x+size*.43,y-size*.18,size*1.10,size*.67,.18*gain),
        ))

    def suspended_air(self, boundary):
        """Dark open space on the left: no slab, false wall or contour behind text."""
        mask=Image.new("L", (self.w,self.h))
        ImageDraw.Draw(mask).polygon(grid(boundary),fill=255)
        tone=Image.new("RGB", mask.size)
        pixels=tone.load()
        shadow=mix(self.p["stone"][0],self.p["sky"][0],.07)
        air=mix(self.p["haze"],self.p["stone"][1],.84)
        for y in range(363):
            for x in range(min(self.w,580)):
                lower=smooth_falloff(math.hypot((x-337)/325,(y-266)/175))
                cool=smooth_falloff(math.hypot((x-83)/265,(y-37)/251))
                strength=round((.46*lower+.36*cool)*32)/32
                pixels[x,y]=mix(shadow,air,strength)
        # Alpha and grain are limited to this hand-laid depth surface.
        self.image.paste(tone,(0,0),mask)

    def skylight_clouds(self):
        """Three soft-backed but pixel-edged cloud volumes behind the bridges."""
        p=self.p
        cast={
            "day":((85,149,198),(180,220,228),(255,241,190),.76),
            "sunset":((138,75,127),(239,143,118),(255,215,148),.85),
            "twilight":((86,56,121),(172,100,154),(224,153,184),.62),
            "night":((27,45,85),(48,77,123),(87,136,175),.43),
        }[self.mode]
        shade,side,key,strength=cast
        cloud_shapes=[
            [(464,96),(478,95),(490,84),(508,79),(518,65),(544,66),(558,55),(578,59),(588,72),
             (611,67),(632,82),(654,83),(680,98),(702,114),(670,115),(645,113),(619,117),(597,111),(551,111),(521,106)],
            [(513,32),(523,25),(540,27),(548,14),(565,16),(576,5),(594,7),(604,16),(627,19),
             (641,27),(663,25),(689,33),(705,46),(679,50),(644,41),(614,45),(581,39),(552,43),(526,38)],
            [(567,155),(581,144),(603,142),(619,135),(634,141),(660,136),(682,144),(706,148),
             (706,163),(684,165),(650,159),(619,163),(585,158)],
        ]
        for i,pts in enumerate(cloud_shapes):
            if self.mode=="night" and i==1:
                continue  # Leave clear sky at the crescent.
            r=random.Random(921+i)
            shadow=mix(p["sky"][1],shade,strength)
            body=mix(p["clouds"][1],side,strength)
            crest=mix(body,key,strength*.82)
            self.polygon(chipped_edges(pts,r,2.1),shadow)
            face=[(x,y-4+(k%4-2)*1.4) for k,(x,y) in enumerate(pts)]
            face=face[:12]+[(face[-2][0],face[-2][1]-8),(face[-1][0],face[-1][1]-8)]
            self.polygon(chipped_edges(face,r,2.2),body)
            for j in range(1,min(11,len(face)-2),2):
                x,y=face[j]
                self.line([(x-5,y+2),(x+3,y+2),(x+5,y),(x+8+r.randrange(9),y)],
                          crest,1+(j%3==0))
        # Color is concentrated in small independent bodies with jagged lit
        # tops; darker undersides and air gaps prevent horizontal sky stripes.
        if self.mode!="night":
            for i,(x,y,w,t) in enumerate(((531,87,37,11),(570,92,42,14),(611,105,46,12),
                                         (647,91,31,9),(674,132,37,12),(631,148,29,9))):
                c=mix(side,key,(.38,.69,.54,.30,.32,.45)[i]*strength)
                shadow=mix(shade,side,.52)
                self.polygon([(x-w*.52,y+t*.45),(x-w*.34,y+t*.19),(x-w*.17,y+t*.25),
                              (x+w*.01,y-t*.38),(x+w*.15,y-t*.15),(x+w*.26,y-t*.23),
                              (x+w*.45,y+t*.22),(x+w*.55,y+t*.40),(x+w*.20,y+t*.79),
                              (x-w*.19,y+t*.69)],shadow)
                self.polygon([(x-w*.44,y+t*.40),(x-w*.25,y+t*.15),(x-w*.11,y+t*.19),
                              (x+w*.01,y-t*.33),(x+w*.12,y-t*.13),(x+w*.28,y-t*.18),
                              (x+w*.39,y+t*.05),(x+w*.24,y+t*.29),(x-w*.03,y+t*.31),
                              (x-w*.19,y+t*.45)],c)
                c=mix(c,key,.59*strength)
                self.line([(x-w*.10,y+t*.12),(x-w*.03,y-t*.08),(x+w*.01,y-t*.30),
                           (x+w*.10,y-t*.14)],c)
                self.line([(x+w*.20,y-t*.09),(x+w*.27,y-t*.16),(x+w*.32,y-t*.05)],c)
        else:
            self.crescent(663,65,6)

    def skylight_grove(self):
        """Unreadable in near black it was one mass; overlapping tree crowns are actual depth."""
        q=self.p
        # Trees meet a thin continuous terrace behind the main arch, not
        # exposed trunks suspended over the edge of a sky band.
        shelf=[(513,151),(535,143),(551,145),(565,140),(582,145),(597,147),
               (611,153),(631,151),(645,160),(666,163),(681,158),(704,162),
               (712,168),(702,183),(674,178),(652,181),(627,170),(612,174),
               (590,161),(568,162),(546,154),(525,158)]
        self.polygon(shelf,mix(q["stone"][2],q["haze"],.49))
        self.line([(522,152),(534,146),(548,147),(562,143),(570,146),(582,148),
                   (593,148),(617,157),(630,154)],mix(q["leaves"][2],q["haze"],.53),2)
        for i,(x,y,rise,width) in enumerate(((541,145,43,18),(572,144,51,23),(598,152,34,17),
                                            (651,166,42,20),(679,168,42,20),(708,164,58,23))):
            colors=[
                mix(q["leaves"][0],q["haze"],.33),
                mix(q["leaves"][1],q["haze"],.41),
                mix(q["leaves"][2],q["clouds"][1],.31),
                mix(q["leaves"][3],q["clouds"][2],.38),
            ]
            self.line([(x-2,y),(x-1,y-13),(x-4,y-24),(x-7,y-rise*.79)],colors[0],3)
            self.line([(x-1,y-13),(x+9,y-22),(x+11,y-31)],colors[0],2)
            r=random.Random(11925+i)
            top=y-rise
            for k,(xx,yy,ss) in enumerate((
                (x-width*.39,top+rise*.31,width*.70),
                (x+width*.46,top+rise*.31,width*.65),
                (x-width*.28,top+rise*.08,width*.67),
                (x+width*.49,top+rise*.15,width*.58),
                (x+width*.01,top-rise*.03,width*.71),
            )):
                pp=[(xx-ss,yy+ss*.22),(xx-ss*.78,yy-ss*.23),(xx-ss*.31,yy-ss*.50),
                    (xx-ss*.16,yy-ss*.74),(xx+ss*.29,yy-ss*.62),(xx+ss*.35,yy-ss*.43),
                    (xx+ss*.82,yy-ss*.38),(xx+ss*.91,yy-ss*.1),(xx+ss,yy+ss*.36),
                    (xx+ss*.35,yy+ss*.53),(xx-ss*.55,yy+ss*.47)]
                self.polygon(chipped_edges(pp,r,1.4),colors[(k+i)%2])
                self.polygon([(xx-ss*.67,yy-ss*.20),(xx-ss*.38,yy-ss*.32),(xx-ss*.22,yy-ss*.58),
                              (xx+ss*.19,yy-ss*.49),(xx+ss*.42,yy-ss*.32),(xx+ss*.65,yy-ss*.30),
                              (xx+ss*.54,yy-ss*.14),(xx,yy-ss*.05)],colors[2+(k%3==1)])
                # Three asymmetrical little masses catch the sky at different
                # heights, so distant crowns no longer read as flat cutouts.
                for z in range(3):
                    nx=xx+ss*r.uniform(-.69,.57)
                    ny=yy-ss*r.uniform(.24,.66)
                    step=ss*r.uniform(.12,.34)
                    c=mix(colors[2],q["clouds"][2],
                          (.46 if self.mode=="sunset" else .27)*(1-z*.16))
                    self.polygon([(nx-step,ny+1),(nx-step*.64,ny-1),
                                  (nx,ny-1),(nx+step*.21,ny-2),(nx+step*.63,ny-1),
                                  (nx+step,ny),(nx+step*.20,ny+2),(nx-step*.6,ny+2)],c)
                if k%2==0:
                    self.line([(xx-ss*.46,yy-ss*.30),(xx-ss*.29,yy-ss*.45),
                               (xx-ss*.02,yy-ss*.45)],colors[3],1)

    def crescent(self, mx, my, radius):
        mask=Image.new("L",(2*radius+1,2*radius+1))
        md=ImageDraw.Draw(mask)
        md.ellipse((0,0,2*radius,2*radius),fill=255)
        md.ellipse((radius*.52,-radius*.22,radius*2.31,radius*1.49),fill=0)
        self.image.paste(mix(self.p["cardAccent"],(222,248,255),.76),
                         (mx-radius,my-radius,mx+radius+1,my+radius+1),mask)

    def sky_field(self, small=False):
        q=self.p
        for iy in range(self.h):
            t=iy/self.h
            c=ramp(q["sky"], round(CLAMP(t*1.50)*45)/45)
            self.d.line((0,iy,self.w,iy),fill=c)
        r=random.Random(3881)
        if q["stars"]:
            stars=q["stars"] * (1 if small else 3)
            for i in range(stars):
                x=r.randrange(2,self.w-2)
                y=r.randrange(2,round(self.h*.47))
                if i>10 and r.random()<(y/self.h)*1.22:
                    continue
                c=mix(ramp(q["sky"], y/self.h*1.5), q["cardAccent"], r.uniform(.24,.7))
                self.d.point((x,y),fill=c)
                if i%13==0:
                    self.d.line((x-1,y,x+1,y),fill=c)
                    self.d.line((x,y-1,x,y+1),fill=c)
        # A modal-specific crescent is placed after clouds at the actual
        # opening. Preserve the established small Night card.
        if q["moon"] and small:
            self.crescent(194,25,4)
        clouds=[(.14,.16,.25,.10),(.29,.33,.40,.13),(.54,.085,.37,.065),(.65,.29,.28,.08),(.85,.39,.4,.13)]
        for i,(cx,cy,ww,hh) in enumerate(clouds):
            if q["moon"] and i in (2,3):
                continue
            x,y,ww,hh=(self.w*cx,self.h*cy,self.w*ww,self.h*hh)
            bands=(.75,.92,.72,.54,.89,.66,.49)
            for j,band in enumerate(bands):
                yj=y+j*hh/len(bands)
                left = x - .5*ww*band + r.uniform(-.10,.10)*ww
                c=mix(ramp(q["sky"],yj/self.h*1.5),q["clouds"][min(2,j//2)], .44 if q["moon"] else .65)
                points=[(left,yj+hh*.16),(left+ww*.11,yj+hh*.05),(left+ww*.28,yj+hh*.005),
                        (left+ww*.45,yj+hh*.025),(left+ww*band,yj+hh*.05),(left+ww*band*1.06,yj+hh*.17),
                        (left+ww*.48,yj+hh*.20),(left+ww*.16,yj+hh*.21)]
                self.polygon(points,c)

    def floating(self,x,y,scale,seed):
        r=random.Random(seed)
        def pts(items):
            return [(x+a*scale,y+b*scale) for a,b in items]
        fog=self.p["haze"]; sl=self.p["stone"]
        silhouette=[(-42,3),(-26,-4),(-16,-13),(-9,-12),(-3,-18),
            (9,-15),(15,-8),(28,-5),(40,1),(43,5),(35,10),(24,12),(12,23),(8,16),
            (0,28),(-10,18),(-18,19),(-30,10)]
        self.polygon(pts(silhouette),mix(fog,sl[1],.42))
        self.polygon(pts([(-41,3),(-26,-4),(-16,-13),(-8,-11),(-3,-16),(9,-15),(16,-6),(33,-1),(42,5),(16,8),(-2,4),(-23,6)]),mix(fog,self.p["leaves"][2],.39))
        for i in range(6):
            xx=r.randrange(-23,31); yy=r.randrange(4,10)
            self.polygon(pts([(xx,yy),(xx+4,yy-1),(xx+2,yy+r.randrange(4,10)),(xx-1,yy+3)]),
                         mix(fog,sl[1],.54))
        if scale>.8:
            self.line(pts([(22,6),(24,15),(23,24),(25,30)]),mix(fog,self.p["puddle"][2],.62),2)
            self.line(pts([(23,11),(23,22),(21,27)]),mix(fog,self.p["clouds"][0],.45))

    def arch(self, center, rx, ry, thickness, perspective, seed, behind=False, slant=0):
        """Different depths for front, underside and fractured radial construction."""
        cx,cy=center; sx,sy=perspective
        rr=random.Random(seed)
        total=13 if rx>150 else 11
        angles=[0] + [math.pi*(i+rr.uniform(-.34,.34))/total for i in range(1,total)] + [math.pi]
        def pt(a,RX,RY,dx=0,dy=0):
            horizontal= -math.cos(a)*RX
            return (cx+horizontal+dx, cy-math.sin(a)*RY+dy+horizontal*slant)
        # Back opening darker spring and the curved underside behind the arch face.
        under=[pt(a,rx,ry) for a in angles] + [pt(a,rx*.987,ry*.965,sx,sy) for a in reversed(angles)]
        self.polygon(under,self.hue(cx,cy,.14 if not behind else .34, .20))
        # A continuous rubble vault behind the uneven blocks; dark joint gaps,
        # not high-contrast sky seams, are visible between the voussoirs.
        backing=[pt(a,rx,ry) for a in angles]
        backing.extend(pt(a,rx+thickness*.99,ry+thickness*.81) for a in reversed(angles))
        self.polygon(backing,self.hue(cx,cy,.20 if behind else .143,.13))
        for i,(a,b) in enumerate(zip(angles,angles[1:])):
            ad,bd=a+.006,b-.006
            t=thickness*rr.uniform(.89,1.11)
            aa,bb=pt(ad,rx,ry),pt(bd,rx,ry)
            dd,cc=pt(ad,rx+t,ry+t*.83),pt(bd,rx+t,ry+t*.83)
            level = rr.uniform(.32,.46) + .23*(i/total) if behind else rr.uniform(.31,.47)+.24*(i/total)
            self.face([aa,bb,pt(bd,rx*.985,ry*.965,sx,sy),pt(ad,rx*.985,ry*.965,sx,sy)],
                      level-.16,seed=seed+i,sky=.11,detail=.69,edge=.44)
            self.face([dd,cc,bb,aa], level,seed=seed*271+i,sky=(.29 if behind else .15),
                      detail=1.55,edge=1.0)
            if self.terrace and not behind and i in (1,2,3,4,5):
                # Warm sky energy reaches the inward face of three neighboring
                # worn stones, not the mortar or the shadowed outer lip.
                tint,weight={
                    "day":((224,213,162),.39),"sunset":((231,146,116),.55),
                    "twilight":((181,132,186),.34),"night":((97,142,192),.226),
                }[self.mode]
                span=bd-ad
                a1,b1=ad+span*.11,ad+span*(.66+(i%3)*.078)
                # Keep every vertex within the source radial block and leave
                # variable-depth chips at points where the material turns away.
                A,B=pt(a1,rx+3,ry+2.3),pt(b1,rx+3,ry+2.3)
                BB,AA=pt(b1,rx+9+(i%3)*3,ry+6+i%4),pt(a1,rx+8+i%4,ry+7)
                wear=mix(self.hue(*A,level+.12,.31),tint,weight*(.61 if i in (1,5) else 1))
                self.polygon(chipped_edges([A,B,BB,AA],random.Random(seed+i*1049),1.4),wear)
                self.line([pt(a1+span*.02,rx+4,ry+3),pt(a1+span*.34,rx+4,ry+3)],
                          mix(wear,tint,.29),1+(i==3))
            self.face([aa,bb,pt(bd,rx+4,ry+3),pt(ad,rx+5,ry+4)],
                      level+.15,seed=seed*164+i,sky=.25,detail=.62,edge=.9)
            if i in ({2,3,5} if rx>150 else {2,4,7}):
                # An interrupted warm/cold edge grazes the source-facing inner bevel
                # instead of lighting every stone joint or lifting the whole canvas.
                amount={"day":.59,"sunset":.62,"twilight":.42,"night":.37}[self.mode]
                tint=self.p["clouds"][2] if self.mode in ("day","sunset") else self.p["cardAccent"]
                cc=mix(self.hue(*aa,level+.16,.22),tint,amount)
                for u,v in ((.14,.29),(.43,.77)):
                    A=pt(ad+(bd-ad)*u,rx+3,ry+2)
                    B=pt(ad+(bd-ad)*v,rx+3,ry+2)
                    self.line([A,B],cc,2 if rx>150 else 1)
        # Ragged adjoining side piers with different stagger and shoulder depth.
        for side in (-1,1):
            xx=cx+side*(rx+thickness*.48)
            for i in range(1+int((self.h-cy)/(thickness*.56))):
                y=cy+i*thickness*.56+side*rx*slant
                if y>self.h:
                    break
                ww=thickness*(.74+rr.uniform(.08,.4))
                offset=rr.uniform(-3.7,4.3)
                notch=rr.uniform(-8,11)
                self.face([(xx-ww*.55+offset,y),(xx+ww*.57+offset,y+notch*.35),
                           (xx+ww*.57+offset,y+thickness*.56-.9),(xx-ww*.58+offset,y+thickness*.56+notch*.38)],
                          rr.uniform(.31,.49), seed=seed*192+side*71+i,sky=.20, warm=.14,detail=.95,edge=.53)
                if side==-1:
                    self.face([(xx-ww*.55+offset,y),(xx-ww*.55+offset+sx,y+sy*.60),
                               (xx-ww*.58+offset+sx,y+thickness*.56+sy*.60),(xx-ww*.58+offset,y+thickness*.56)],
                              rr.uniform(.18,.29),seed=seed*82+i,sky=.11,detail=.55)

    def plain(self):
        # Establish a real back landing; architecture never opens on sky through
        # foreground or coplanar decorative gaps.
        self.polygon([(0,230),(154,223),(312,211),(463,208),(571,220),(704,222),(704,H),(0,H)],
                     self.hue(432,268,.06, .11))
        # Dark raised lips in the existing far landing, half lost in the air.
        # They break the hard meeting line with the sky without moving the sill.
        for i, lip in enumerate((
            [(612,199),(626,197),(633,195),(641,195),(647,191),(657,192),(664,196),(673,198),(676,203),(610,203)],
            [(678,201),(684,198),(694,195),(705,193),(709,204),(681,205)],
        )):
            c=mix(self.hue(650,202,.29,.26), self.p["haze"], .16 if i==0 else .19)
            self.polygon(lip,c)
        self.face([(461,217),(574,199),(704,201),(704,258),(558,250),(494,237)],.30,
                  seed=4421,sky=.29,detail=1.0,edge=.76)
        self.face([(490,236),(607,221),(704,227),(704,274),(556,262)],.201,
                  seed=4422,sky=.28,detail=.92,edge=.65)
        # The open canopy and terrace are one depicted place, not the settings
        # frame. Dark air replaces the old slab behind the title.
        self.suspended_air([(0,0),(565,0),(529,91),(519,162),(507,222),(503,263),(308,327),(0,358)])
        self.face([(0,230),(325,230),(509,251),(704,353),(704,H),(0,H)],
                  .121,seed=87822,warm=.33,sky=.07,detail=.18)
        # Ancient pier lives well to the right of the headline. Its broad return
        # gives the arch an honest bearing, with different stone depths.
        for i,(ya,yb,x0,x1) in enumerate(((0,27,409,478),(25,53,397,471),
                                            (51,82,398,479),(80,115,408,489),
                                            (113,148,405,481),(146,187,410,483),
                                            (185,222,405,479),(218,264,410,476))):
            hu=.27+.013*(i%3)
            self.face([(x0,ya+7),(x0+17,ya+3),(x1-5,ya),(x1-7,yb-2),(x0+23,yb),(x0-3,yb-5)],
                      hu,seed=4323+i,sky=.22,detail=1.33,edge=.72)
            self.face([(x1-7,ya),(x1+11,ya+9),(x1+9,yb+1),(x1-7,yb-2)],
                      hu-.106,seed=827+i,sky=.11,detail=.65,edge=.48)
            dx=x0+17+(i*13)%25
            self.face([(dx,ya+8),(dx+24,ya+3),(x1-12,ya+5),(x1-9,yb-5),
                       (dx+4,yb-5),(dx-6,yb-9)],hu+.071,seed=1094+i,sky=.29,detail=1.22,edge=.83)
            if i in (0,2,3):
                c=mix(self.hue(x1-11,yb-5,hu+.13,.31),self.p["clouds"][2],
                      .25 if self.mode=="sunset" else .16)
                self.line([(x1-28,ya+6),(x1-17,ya+6),(x1-13,ya+5)],c,1)
        # Long, interrupted brow ribs belong to the overhang, not to a
        # centered framing rectangle. Inset joints and reflected light give mass.
        self.face([(314,-20),(528,-20),(549,12),(518,36),(468,39),(432,26),(391,30),(363,12)],
                  .295,seed=36117,sky=.29,detail=1.44,edge=.7)
        self.face([(360,11),(392,26),(432,22),(467,37),(519,32),(507,46),(463,54),
                   (421,37),(386,39),(356,20)],.21,seed=28026,sky=.22,detail=1.4,edge=.70)
        self.face([(456,-10),(552,-10),(573,9),(557,16),(518,25),(491,14),(462,17)],
                  .355,seed=28032,sky=.25,detail=1.3,edge=.95)
        for i in range(6):
            y=172+i*27
            self.face([(-16,y+8),(31+(i%4)*11,y),(59+(i%4)*7,y+14),(56+(i%4)*9,y+29),
                       (18+(i%3)*14,y+45),(-15,y+43)],
                      .32+(i%3)*.02,seed=129+i,sky=.1,warm=.32,edge=.46)
        horizon=(468,221)
        planes=(237,252,271,298,329,369,418,472)
        for i,(ya,yb) in enumerate(zip(planes,planes[1:])):
            ra=random.Random(889+i)
            spans=(ya-horizon[1])*.0135, (yb-horizon[1])*.0135
            anchors=[-686]
            while anchors[-1]<829:
                anchors.append(anchors[-1]+ra.uniform(61,145))
            for j,(left,right) in enumerate(zip(anchors,anchors[1:])):
                ax=horizon[0]+left*spans[0]; bx=horizon[0]+right*spans[0]
                dx=horizon[0]+left*spans[1]; cx=horizon[0]+right*spans[1]
                if ax > W+50 and dx > W+50 or bx < -25 and cx < -25:
                    continue
                bottom=yb-ra.uniform(1.4,4.8)
                cut=ra.uniform(1.8,7.8)
                # Flat horizontal flags, but corner cuts and unequal mortar
                # widths keep one plane from reading as one repeated texture.
                p=[(ax+2,ya+1),(bx-2.6,ya+1),(bx+.1,ya+3),
                   (cx-1,bottom-cut),(cx-cut-2,bottom),(dx+6,bottom+.1),
                   (dx+3,bottom-2.2),(dx+1,bottom-cut)]
                # At the lamp's flat landing, stone variation stays limited
                # to mineral texture; never darkening successive rows like steps.
                flat_apron=CLAMP((275-(ax+bx+dx+cx)*.25)/145)*CLAMP((yb-297)/82)
                v=ra.uniform(.20,.34)+(i/len(planes))*.055
                v=v*(1-flat_apron)+.306*flat_apron
                self.face(p,v,seed=31531+i*89+j,sky=.176 if j%3==0 else .125,
                          detail=1.20 if i>1 else .75,edge=.60*(1-flat_apron*.54))
                if (i*11+j)%4==0 and i>1:
                    self.face([(ax+8,ya+4),(bx-14,ya+5),(cx-22,yb-12),
                               (dx+18,yb-8),(dx+22,yb-13)],v-.11,seed=i*55+j,
                              sky=.14,warm=.46,pigment="puddle",detail=.38)
                    # Water catches the actual local sky in broken, short marks.
                    c=mix(self.hue(cx,yb,.48,.31,pigment="puddle"),self.p["clouds"][1],.23)
                    self.line([(ax+11,ya+7),(min(bx-16,ax+25),ya+6)],c)
                    if i>3 and bx-ax>30:
                        self.line([(dx+20,yb-13),(dx+31,yb-13),(dx+37,yb-14)],c)
        r=random.Random(980)
        for i in range(36):
            yy=r.uniform(384,450); xx=r.uniform(10,690)
            if yy<426 and 240<xx<440:
                continue
            c=self.hue(xx,yy,r.uniform(.25,.42),.08, .47, "leaves")
            self.line([(xx,yy),(xx+r.uniform(3,11),yy-1),(xx+r.uniform(12,22),yy-2)],c,r.randrange(1,3))

    def steps(self):
        """Distinct bed-top, front rise, edge bevel and locally occluded seating."""
        # Back-to-front, each upper plane terminates in its own riser, not in a
        # new band of lighting on the apron. Shared points meet adjacent faces.
        flights=(
            ((-18,208),(68,204),(84,219),(-18,225),9),
            ((-20,234),(87,228),(106,248),(-22,258),12),
            ((-22,269),(113,255),(135,280),(-25,296),16),
            ((-24,309),(138,292),(172,322),(-28,341),18),
            ((-28,352),(171,334),(211,367),(-36,394),22),
            ((-36,404),(212,386),(267,428),(-43,478),22),
        )
        def lerp(a,b,t):
            return (a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t)
        r=random.Random(93)
        for i,(a,b,c,d,h) in enumerate(flights):
            foot=(c[0]+4,c[1]+h)
            dl=(d[0]-2,d[1]+h)
            self.face([b,c,foot,(b[0]+3,b[1]+h-4)],.29+i*.009,
                      seed=1602+i,sky=.29,edge=.76,detail=1.25)
            self.face([d,c,foot,dl],.205+i*.010,
                      seed=1804+i,sky=.12,edge=.36,detail=1.45)
            cuts=[0,.26+r.uniform(-.04,.05),.55+r.uniform(-.09,.04),.82+r.uniform(-.04,.04),1]
            for j,(u,v) in enumerate(zip(cuts,cuts[1:])):
                ul,vr=u+.007,v-.010
                p0,p1,p2,p3=lerp(d,c,ul),lerp(d,c,vr),lerp(a,b,vr),lerp(a,b,ul)
                z=.41+(i*.013)+r.uniform(-.061,.041)
                self.face([p0,p1,p2,p3],z,seed=8098+i*17+j,sky=.22,detail=1.8,edge=.92)
                # A chipped nosing descends less than one storm-worn corner.
                t0,t1=lerp(p0,p1,.10),lerp(p0,p1,.85)
                self.face([t0,t1,(t1[0]+1,t1[1]+2.0),(t0[0]+1,t0[1]+3.0)],
                          z-.071,seed=5767+i*32+j,sky=.20,edge=.4,detail=.47)
                if j in (1,3) and (i+j)%2==0:
                    self.plant(p1[0]-3,p1[1]-3,3+i*1.04,2729+i*43+j)
            # Contact in the joint catches weight without painting the top darker.
            self.occlusion([dl,foot,(foot[0]+1,foot[1]+2),(dl[0]+1,dl[1]+4)],
                           softness=.95,opacity=.27 if i<5 else .15)
        # Moss where the stone runs into the damp bank, rather than regular clumps.
        for i,(x,y,z) in enumerate(((81,222,5),(101,256,6),(135,285,7),(174,331,9),
                                    (195,355,7),(207,373,11),(237,418,11),(256,434,9))):
            self.plant(x,y,z,17621+i*63)

    def lit_step_bevels(self):
        """Catch a few true stone rims; thin light, not a new false tread."""
        for i,(y0,x0,y1,x1,amount) in enumerate((
            (329,100,323,167,.29), (384,58,377,113,.58), (374,149,370,193,.43),
        )):
            c=mix(self.hue(x0,y0,.55,.17),self.p["amber"][1],
                  amount*self.p["lampLight"])
            low=self.hue(x0,y0,.28,.08)
            for u,v in ((0,.20),(.26,.55),(.62,.79),(.83,.96)):
                ax,ay=x0+(x1-x0)*u,y0+(y1-y0)*u
                bx,by=x0+(x1-x0)*v,y0+(y1-y0)*v
                self.line([(ax,ay+2),(bx,by+2)],low,1)
                self.line([(ax,ay),(bx,by)],c,1+(i==1 and u in (.26,.62)))
                if u==.62:
                    self.line([(ax+2,ay-1),(ax+5,ay-1)],mix(c,self.p["amber"][2],.18))

    def plant(self,x,y,size,seed,color="leaves",flip=False):
        r=random.Random(seed)
        for i in range(r.randrange(6,11)):
            dx,dy=r.uniform(-1,1)*size,r.uniform(-1.0,.57)*size
            eX,eY=x+dx,y+dy
            ww=r.uniform(.21,.68)*size;hh=r.uniform(.25,.73)*size
            c=self.hue(eX,eY,r.uniform(.24,.72),.11,.61,color)
            self.polygon([(eX-ww*.7,eY),(eX-ww*.5,eY-hh*.5), (eX+ww*.15,eY-hh),
                          (eX+ww*.65,eY-hh*.8),(eX+ww,eY-hh*.39),(eX+ww*.5,eY),
                          (eX+ww*.16,eY+.19*hh)],c)
            if i%3==0 and size>5:
                self.line([(eX,eY-hh*.63),(eX+ww*.4,eY-hh*.72)],
                          self.hue(eX,eY,.77,.17,.57,color))

    def vines(self):
        records=[(8,-14,128,16),(28,-16,87,10),(50,-15,115,16),(74,-18,66,10),
                 (111,-16,51,8),(406,-11,55,10),(444,-10,90,16),(481,-18,118,21),
                 (512,-15,88,13),(544,-16,119,19),(572,-30,83,15),(641,-22,92,16),
                 (685,-29,141,19),(706,-18,122,11)]
        for i,(x,y,length,density) in enumerate(records):
            r=random.Random(973+i)
            pts=[(x,y)]
            for k in range(1,7):
                step=length*k/6
                pts.append((x+math.sin(k*.89+i)*5+r.uniform(-4,5), y+step))
            self.line(pts,self.hue(x,y,.28,.08,.18,"leaves"),2)
            for j in range(density):
                t=r.uniform(.05,1); idx=min(5,int(t*6))
                yy=y+t*length
                xx=pts[idx][0]+r.uniform(-5,6)
                size=(3.5+r.random()*6)*(1-t*.66)
                self.plant(xx,yy,size,335+i*119+j)
                if j%3!=1 and size>2.7:
                    color=mix(self.p["leaves"][2],self.p["clouds"][2],
                              .34 if i in (1,2,6,7,10,12) else .19)
                    side=-1 if (i+j)%2 else 1
                    self.polygon([(xx,yy-2),(xx+side*size*.55,yy-4),
                                  (xx+side*size,yy-4),(xx+side*size*.81,yy-1),
                                  (xx+side*size*.33,yy+1)],color)
                    # A few sunset-facing chips on two near vines, not a rim
                    # on every leaf or a glow behind the headline.
                    if self.mode=="sunset" and i in (6,7) and j in (2,5,8):
                        px=xx+side*size*.79
                        warm=mix(color,(196,147,87),.72)
                        self.line([(px,yy-4),(px+side,yy-4)],warm)
        for i,(x,y,s) in enumerate([(15,427,18),(29,423,15),(60,438,12),(84,428,17),(163,433,7),
                                   (214,438,13),(698,410,27),(680,421,17),(707,362,23),(659,444,19)]):
            self.plant(x,y,s,683+i*73)

    def fungi(self):
        """Faceted caps, ribs and stems, plus short violet bounce on the damp ground."""
        color_day=((40,40,73),(115,92,181),(186,166,228))
        color_sunset=((50,36,89),(144,77,222),(233,198,255))
        color_twilight=((40,30,92),(145,92,222),(229,204,255))
        color_night=((26,36,89),(110,105,220),(185,199,255))
        shadow,medium,light={
            "day":color_day, "sunset":color_sunset, "twilight":color_twilight, "night":color_night,
        }[self.mode]
        bed=((40,413,13,16),(64,443,19,29),(97,450,27,35),(126,447,13,17),(146,454,10,13),
             (34,443,7,12),(118,424,9,13),(78,420,8,9))
        glow={
            "day":(160,95,248),"sunset":(181,79,255),
            "twilight":(175,94,255),"night":(143,104,255),
        }[self.mode]
        strength={"day":.72,"sunset":1.0,"twilight":.93,"night":.97}[self.mode]
        small=((31,247,5),(44,257,7))
        # Stone reflects along shallow ovals below/beside the caps. The
        # compact contact at each stem will be drawn on top afterwards.
        received=[]
        halo=[]
        for x,base,w,h in bed:
            cap=base-h-w*.24
            halo.append((x,cap-2,w*1.60+10,w*1.45+10,strength*(.21+w*.0072)))
            if w>=13:
                halo.append((x,cap,w*.93+8,w*.63+8,strength*.20))
            received.append((x+w*.35,base-7,w*1.69+15,w*.65+10,strength*(.10+w*.004)))
        for x,y,w in small:
            halo.append((x,y-2,w*2.5+4,w*2.5+4,strength*.35))
            received.append((x+4,y+7,w*2+9,w+5,strength*.16))
        self.emit(mix(glow,medium,.23),received)
        self.emit(glow,halo)
        glint=mix(self.hue(125,438,.55,.23),glow,.39 if self.mode!="day" else .27)
        self.line([(78,439),(87,439),(91,440),(98,440)],glint)
        self.line([(109,442),(116,441),(126,441),(128,440)],glint)
        for i,(x,base,w,h) in enumerate(sorted(bed,key=lambda k:k[1])):
            y=base-h
            flip=-1 if i%3==1 else 1
            def shape(points,c):
                self.polygon([(x+dx*w*flip,y+dy*w) for dx,dy in points],c)
            self.occlusion([(x-w*.42,base),(x+w*.59,base-1),(x+w*.57,base+4),
                            (x-w*.48,base+3)],softness=1.15,opacity=.42)
            if w>15:
                foot=self.hue(x,base,.14,.075)
                self.polygon([(x-w*.16,base-1),(x+w*.14,base-1),
                              (x+w*.17,base+1),(x+w*.04,base+3),(x-w*.19,base+2)],foot)
            self.polygon([(x-w*.16,y+1),(x+w*.11,y+2),(x+w*.12,base-w*.18),
                          (x+w*.19,base-3),(x-w*.06,base),(x-w*.15,base-w*.18)],shadow)
            self.line([(x-w*.040,y+2),(x+w*.009,base-w*.27),(x+w*.07,base-2)],
                      mix(shadow,light,.60),max(1,round(w*.102)))
            shape([(-.97,-.03),(-.72,-.33),(-.56,-.44),(-.36,-.67),(-.05,-.70),
                   (.16,-.62),(.28,-.47),(.50,-.40),(.86,-.16),(1.00,.04),
                   (.56,.22),(.08,.17),(-.49,.19),(-.87,.10)],medium)
            shape([(-.97,-.03),(-.49,.06),(-.16,.01),(.32,.07),(.69,.04),(1,.04),
                   (.56,.22),(.21,.24),(-.32,.21),(-.67,.16)],shadow)
            shape([(-.83,-.08),(-.61,-.28),(-.52,-.35),(-.30,-.50),(-.07,-.58),
                   (.12,-.52),(.24,-.45),(.03,-.43),(-.19,-.41),(-.34,-.23),(-.60,-.16)],light)
            shape([(-.44,-.22),(-.11,-.36),(.14,-.37),(.32,-.30),(.64,-.21),
                   (.78,-.04),(.55,.03),(.26,-.08),(-.02,-.05),(-.11,-.10),(-.43,-.07)],
                  mix(medium,light,.42))
            bright=mix(light,(251,233,255),.61)
            self.line([(x-w*.47*flip,y-w*.34),(x-w*.33*flip,y-w*.44),
                       (x-w*.15*flip,y-w*.51),(x+w*.01*flip,y-w*.48)],bright,1+(w>=13))
            for k in range(5):
                x1=x+w*(-.67+k*.33)*flip
                self.line([(x1,y+w*.104),(x+w*(-.45+k*.225)*flip,y+w*.18),
                           (x+w*(-.15+k*.073)*flip,y+w*.131)],mix(shadow,light,.82 if k%2 else .62))
            for dx,dy in ((-.32,-.39),(.16,-.30),(.39,-.21),(-.62,-.09),(.02,-.19)):
                xx=x+w*dx*flip;yy=y+w*dy
                self.line([(xx,yy),(xx+max(1,w*.088),yy)],mix(medium,light,.87),1+(w>21))
            if w>=13:
                violet=mix(medium,(180,95,246),.34 if self.mode!="night" else .18)
                self.line([(x+w*.18*flip,y+w*.17),(x+w*.42*flip,y+w*.16),
                           (x+w*.57*flip,y+w*.13)],violet,1+(w>20))
            if i%2==0:
                self.plant(x-2,base+2,5+w*.29,21667+i)
        # Preserve a small responsive hint high in the left margin.
        for x,y,w in small:
            self.line([(x,y),(x+1,y+7)],mix(shadow,light,.61))
            self.polygon([(x-w,y),(x-w*.5,y-3),(x+1,y-5),(x+w*.57,y-3),(x+w,y),(x+3,y+1)],medium)
            self.line([(x-2,y-4),(x+2,y-3)],mix(light,(249,229,255),.58))
            self.line([(x-2,y+1),(x+2,y+1)],mix(light,medium,.32))

    def lantern(self,x,y,size,secondary=False):
        q=self.p["amber"]
        r=random.Random(int(x*55+y))
        def pts(items):
            return [(x+a*size,y+b*size) for a,b in items]
        def poly(items,c):
            self.polygon(pts(items),c)
        # The far mini-vista is unchanged; the terrace uses shared material
        # lighting, not disconnected additive stamps over the existing surfaces.
        stamps=(42 if not secondary else 17) if not self.terrace else 0
        for i in range(stamps):
            xx=r.uniform(-2.1,4.4); yy=r.uniform(-.20,.83)
            if xx>2 and yy<.04:
                continue
            exist=self.image.getpixel((max(0,min(self.w-1,round(x+xx*size))),
                                       max(0,min(self.h-1,round(y+yy*size)))))
            w=r.uniform(.12,.77);hh=(r.random()*.17+.04)
            poly([(xx,yy),(xx+w*.7,yy-.02),(xx+w,yy+hh),(xx+.14,yy+hh)],
                 mix(exist,q[1],max(.05,.38-abs(xx)*.091-abs(yy)*.14)*(.68 if secondary else 1)))
        if self.terrace:
            self.occlusion(pts([(-.97,.34),(.89,.38),(1.39,.51),(1.07,.63),
                                (.14,.66),(-.68,.54),(-1.19,.43)]),
                           softness=max(1,size*.092),opacity=.48)
        self.face(pts([(-.86,.21),(.71,.21),(.94,.02),(-.48,-.14)]),.35,seed=378,sky=.12,warm=.67,edge=.85)
        self.face(pts([(-.86,.22),(.71,.22),(.71,.46),(-.88,.44)]),.22,seed=903,sky=.08,warm=.68)
        if self.terrace:
            # Leave a little occlusion below the iron edge as well as a wider
            # softer shadow below the plinth. This gives the fixture weight.
            self.occlusion(pts([(-.54,.02),(.15,.06),(.56,.07),(.71,.11),
                                (.62,.16),(.12,.17),(-.49,.12),(-.59,.07)]),
                           softness=.48,opacity=.60 if not secondary else .40,
                           tint=mix(self.p["stone"][0], self.p["stone"][1], .23))
        metal=self.hue(x,y,.11)
        copper=mix(metal,q[0],.55)
        poly([(-.69,0),(.52,.07),(.68,-.14),(.60,-1.18),(.34,-1.30),(-.49,-1.38),(-.69,-1.19)],metal)
        poly([(-.48,-.14),(.24,-.12),(.28,-1.04),(-.45,-1.12)],mix(q[0],q[1],.61))
        poly([(.31,-.14),(.54,-.23),(.53,-1.05),(.33,-1.04)],mix(q[0],q[1],.36))
        if self.terrace:
            # Hot glass around the wick; deliberately leave dark cutout seams
            # around metal and keep the flame and hot glints hard-edged.
            poly([(-.44,-.20),(.18,-.18),(.26,-.42),(.16,-.80),(-.13,-.96),
                  (-.39,-.76),(-.43,-.50)],mix(q[1],(255,213,113),.63))
            poly([(.34,-.25),(.49,-.29),(.5,-.78),(.36,-.85)],mix(q[1],q[2],.34))
        poly([(-.23,-.22),(.13,-.22),(.18,-.48),(.03,-.58),(-.03,-.83),(-.17,-.68),(-.17,-.51),(-.29,-.45)],q[2])
        if self.terrace:
            poly([(-.11,-.23),(.08,-.23),(.10,-.42),(.04,-.50),(-.005,-.64),(-.105,-.50)],
                 (255,249,215))
            self.line(pts([(.13,-.34),(.17,-.44),(.15,-.57)]),(255,224,154),max(1,round(size*.075)))
        self.line(pts([(-.09,-.16),(-.07,-1.09)]),copper,max(1,round(size*.095)))
        self.line(pts([(-.64,-.29),(.27,-.25),(.59,-.35)]),copper,max(1,round(size*.076)))
        poly([(-.77,-1.15),(-.53,-1.35),(-.32,-1.42),(-.22,-1.56),(.10,-1.58),(.27,-1.45),
              (.53,-1.40),(.72,-1.16),(.32,-1.10),(-.37,-1.14)],metal)
        self.line(pts([(-.64,-1.21),(-.43,-1.41),(-.21,-1.48),(.10,-1.51)]),
                  copper,max(1,round(size*.11)))
        if self.terrace:
            # Warm reflected light on brass flanges; corners stay black cast iron.
            brass=mix(copper,q[1],.59)
            for A,B in (((-.59,-.24),(-.60,-.79)),((.53,-.31),(.54,-.78)),
                        ((-.47,-1.29),(-.27,-1.42)),((-.42,.05),(-.14,.07)),((.28,-1.14),(.54,-1.19))):
                self.line(pts([A,B]),brass,max(1,round(size*.039)))
            self.line(pts([(-.35,-.90),(-.33,-.62),(-.30,-.59)]),
                      mix(q[1],q[2],.65),max(1,round(size*.042)))
            self.line(pts([(.38,-.69),(.39,-.47)]),mix(q[1],q[2],.53),
                      max(1,round(size*.041)))
        self.line(pts([(-.20,-1.60),(-.17,-1.73),(-.04,-1.78),(.12,-1.72),(.17,-1.60)]),
                  mix(metal,q[0],.25),max(1,round(size*.13)))

    def settled_grounds(self):
        """Bedrock and lichen compose around the visible foot, not over the menu."""
        rocks=(
            (28,428,18,9),(48,443,20,12),(137,429,15,7),(157,418,18,8),
            (184,401,12,7),(218,425,16,9),(345,439,23,10),(630,425,34,11),
            (651,398,21,11),(676,371,28,12),
        )
        for i,(x,y,w,h) in enumerate(rocks):
            self.occlusion([(x-w,y),(x+w*.76,y-h*.10),(x+w+3,y+h*.42),
                            (x+w*.45,y+h*.65),(x-w,y+h*.48)],softness=1.4,opacity=.49)
            self.face([(x-w,y-2),(x+w*.44,y-h*.17),(x+w*.72,y+h*.13),(x+w*.33,y+h*.52),
                      (x-w*.6,y+h*.35)],.25,seed=17791+i,sky=.15,detail=1.15,edge=.44)
            self.face([(x-w,y-2),(x-w*.53,y-h*.76),(x+w*.23,y-h*.94),
                       (x+w*.76,y-h*.56),(x+w*.71,y-h*.13),(x+w*.45,y+h*.02)],
                      .46+(i%3)*.026,seed=12571+i,sky=.26,detail=1.26,edge=.95)
            if i in (0,1,4,6,7,9):
                self.plant(x+w*.19,y-h*.58,4+w*.25,20455+i)
        # A split plinth under the foremost fungi gives their feet a shared
        # belonging. It terminates at a real dark crack with a worn upper lip.
        self.occlusion([(46,435),(133,437),(174,443),(166,451),(132,456),(50,452)],
                       softness=1.2,opacity=.43)
        self.face([(40,431),(63,421),(119,422),(143,429),(175,431),(172,441),
                   (119,449),(76,448),(41,443)],
                  .25,seed=91031,sky=.13,detail=1.20,edge=.49)
        self.face([(40,431),(59,417),(73,417),(113,413),(135,418),(144,424),
                   (175,430),(148,437),(111,442),(72,440),(50,436)],
                  .46,seed=91032,sky=.25,detail=1.55,edge=.94)
        # A thin wedge of near masonry ties the column to the stone plane.
        self.occlusion([(440,400),(484,407),(510,422),(500,441),(434,439),(412,428)],
                       softness=2.8,opacity=.45)
        self.face([(444,404),(479,409),(493,419),(487,427),(443,425),(423,419)],
                  .29,seed=44589,sky=.19,detail=1.3,edge=.53)

    def terrace_growth(self):
        """Two asymmetrical leafy clumps seated in existing joints."""
        leaves=self.p["leaves"]
        anchors=((11,442,34),(153,428,28),(685,430,28))
        for i,(x,y,h) in enumerate(anchors):
            r=random.Random(626+i)
            for j in range(3+i%2):
                side=(-1 if j%2 else 1)
                cx=x+side*(2+j*5)
                ey=y-h*r.uniform(.51,1.04)
                ex=cx+side*r.uniform(5,16)
                self.line([(cx,y),(cx+side*4,y-10),(ex-side*2,ey+3),(ex,ey)],
                          mix(leaves[0],leaves[1],.47),2)
                for z in range(2):
                    w=r.uniform(5,12)
                    lx=ex-side*float(z*4)
                    ly=ey+z*7
                    self.polygon([(lx-side*2,ly+4),(lx+side*w*.44,ly-2),
                                  (lx+side*w*.82,ly-6),(lx+side*w*1.02,ly-5),
                                  (lx+side*w*.72,ly+1),(lx+side*w*.26,ly+4)],
                                 leaves[2+(j%2)])
                    self.line([(lx,ly+3),(lx+side*w*.47,ly),(lx+side*w*.78,ly-3)],
                              mix(leaves[3],self.p["clouds"][1],.16))
        # Occasional small dark moss ovals below the side wall, not a tiled hedge.
        for i,(x,y,n) in enumerate(((4,375,8),(37,420,9),(142,423,11),(216,437,10))):
            self.plant(x,y,n,11101+i)

    def stage(self):
        self.terrace = True
        self.sky_field()
        self.skylight_clouds()
        self.floating(683,97,.45,110)
        self.skylight_grove()
        self.arch((738,143),107,82,19,(-13,9),541,True,slant=-.15)
        self.plain()
        self.arch((663,141),166,117,52,(-32,23),156,slant=-.21)
        # Near crag along the extreme right catches the sky through unequal breaks,
        # making the arch read as part of a substantial ruin.
        self.face([(706,-10),(719,-9),(718,348),(691,343),(690,284),(696,257),(689,220),
                   (702,191),(692,148),(701,118),(689,85),(701,46)],.248,
                  seed=6350,sky=.26,detail=1.43,edge=.8)
        self.steps()
        self.settled_grounds()
        self.terrace_growth()
        self.vines()
        self.warm_terrace()
        self.lantern_radiance(29,232,10)
        self.lantern_radiance(117,367,32)
        self.lit_step_bevels()
        self.fungi()
        self.lantern(29,232,10,True)
        self.lantern(117,367,32)
        return self.image

    def sunset_arch_card(self):
        """A low viewpoint looking at the free-standing arch against sunset."""
        self.lights=((40,136,39,.68),)
        self.sky_field(True)
        self.floating(76,88,.43,19)
        self.floating(275,64,.27,22)
        self.floating(291,106,.64,27)
        self.line([(160,100),(177,98),(191,98),(206,99),(226,97),(236,98)],self.p["cardAccent"],2)
        self.polygon([(0,96),(24,89),(50,91),(85,83),(126,93),(154,90),(203,100),(258,96),(320,111),
                      (320,self.h),(0,self.h)],self.hue(120,120,.23,.22))
        self.face([(0,117),(82,107),(160,111),(189,119),(320,109),(320,self.h),(0,self.h)],
                  .31,seed=31,sky=.39,pigment="puddle",edge=.8)
        for i,(x,y,w) in enumerate(((117,130,13),(203,137,16),(216,141,11),(225,149,17))):
            self.line([(x,y),(x+w*.49,y),(x+w*.7,y+1),(x+w,y+1)],
                      mix(self.p["puddle"][2],self.p["cardAccent"],.39+i*.08))
        self.face([(0,129),(60,122),(89,128),(112,144),(168,156),(148,self.h),(0,self.h)],.31,
                  seed=43,sky=.30,edge=.75)
        for i in range(5):
            y=126+i*7
            self.face([(-8,y+3),(48+i*7,y),(61+i*11,y+4),(-8,y+8)],.31+i*.033,
                      seed=46+i,sky=.46,warm=.48,edge=.9)
        self.arch((199,109),51,51,19,(-5,7),158,True)
        self.arch((213,114),49,55,21,(-9,9),157)
        for i in range(17):
            xx=i*16
            yy=139+((i*7)%16)
            c=mix(self.hue(xx,yy,.37,.28,pigment="puddle"),self.p["cardAccent"],.21)
            self.line([(xx,yy),(xx+5+i%6,yy),(xx+9+i%7,yy+1)],c,1+i%2)
        for i,(x,y,s) in enumerate([(4,125,17),(17,116,19),(38,106,11),(65,125,7),(146,123,10),
                                   (278,127,15),(304,121,20),(317,107,18),(219,61,7),(235,59,8)]):
            self.plant(x,y,s,850+i*34)
        self.lantern(40,136,8,True)
        return self.image

    def daylight_falls_card(self):
        """Waterfalls: long cyan-white verticals below a sage floating cliff."""
        self.lights=()
        self.sky_field(True)
        self.floating(33,90,.32,5101)
        self.floating(287,68,.49,5102)
        q=self.p
        self.polygon([(10,119),(74,120),(117,134),(178,139),(219,128),(247,131),
                      (320,111),(320,180),(0,180)],mix(q["puddle"][1],q["haze"],.41))
        self.face([(66,57),(84,42),(112,40),(141,31),(174,35),(187,31),(215,41),(249,64),
                   (243,88),(211,93),(205,113),(186,115),(168,131),(146,116),(119,121),
                   (96,107),(71,98),(57,77)],.40,seed=6012,sky=.31,detail=1.45,edge=.79)
        self.face([(62,61),(85,43),(110,40),(142,32),(173,36),(187,31),(214,43),(245,64),
                   (219,70),(182,62),(151,64),(133,59),(107,69),(90,72),(67,70)],
                  .59,seed=6011,sky=.48,pigment="leaves",detail=1.6,edge=.85)
        self.face([(73,72),(108,73),(128,67),(132,77),(105,88),(74,85),(64,78)],
                  .66,seed=6014,sky=.46,edge=.76)
        for i,fold in enumerate((
            [(71,86),(96,87),(117,83),(116,91),(96,96),(76,95)],
            [(131,73),(150,71),(164,66),(169,73),(150,83),(134,85)],
            [(188,78),(217,78),(238,74),(240,80),(224,88),(199,92),(186,88)],
            [(118,99),(145,96),(166,90),(167,98),(156,110),(128,113)],
        )):
            self.face(fold,.45+i%2*.085,seed=6066+i,sky=.37,detail=.89,edge=.53)
        for i,(x,y,w,h) in enumerate(((106,70,19,80),(166,62,31,104),(218,70,13,64))):
            c=mix(q["puddle"][2],q["cardAccent"],.51)
            crest=mix(q["clouds"][2],q["cardAccent"],.62)
            self.polygon([(x,y),(x+w,y),(x+w-1,y+h*.34),(x+w+2,y+h*.63),
                          (x+w+1,y+h),(x-4,y+h),(x-1,y+h*.67),(x+1,y+h*.30)],c)
            # Unequal bright streams with no horizontal stroke confused for a bridge.
            for j in range(4):
                xx=x+2+j*w*.22
                self.line([(xx,y+4+j*9),(xx-1,y+h*.48),(xx+1,y+h*.80),(xx-2,y+h-4)],
                          mix(c,crest,.54+(j%3)*.14),1+(i==1 and j==1))
            self.line([(x+3,y+1),(x+w*.61,y+1),(x+w*.77,y+2),(x+w-1,y+2)],crest)
            for k,(dx,dy) in enumerate(((-7,-3),(-4,-7),(3,-5),(9,-8),(15,-4))):
                tx,ty=x+w*.34+dx,y+h+dy
                self.d.point((round(tx),round(ty)),fill=mix(c,crest,.56+k*.07))
            self.face([(x-11,y+h),(x-2,y+h-7),(x+w*.55,y+h-9),(x+w+8,y+h-4),
                       (x+w+11,y+h+3),(x+w-5,y+h+7),(x+4,y+h+6)],.82,seed=554+i,
                      sky=.39,pigment="puddle",detail=.73,edge=.8)
        for i,(x,y,w) in enumerate(((95,157,31),(131,167,23),(152,170,45),(220,144,14),(177,176,34))):
            self.line([(x,y),(x+w*.66,y),(x+w,y+1)],
                      mix(q["puddle"][2],q["cardAccent"],.26+i*.055))
        for i,(x,y,z) in enumerate(((87,46,9),(135,36,8),(149,35,8),(212,42,12),(230,47,10))):
            self.plant(x,y,z,2401+i)
        return self.image

    def twilight_ruins_card(self):
        """Ruin skyline: a cluster of broken walls and narrow pointed piers."""
        self.lights=()
        self.sky_field(True)
        q=self.p
        self.floating(23,94,.31,1225)
        self.floating(275,103,.46,1227)
        self.face([(0,144),(73,136),(104,124),(151,128),(201,117),(258,124),(320,138),(320,180),(0,180)],
                  .27,seed=8588,sky=.27,detail=.88,edge=.44)
        self.face([(27,143),(52,135),(65,105),(57,101),(59,91),(68,86),(64,63),
                   (78,61),(83,77),(94,76),(96,106),(109,104),(116,125),(123,139)],
                  .43,seed=8551,sky=.28,detail=1.05,edge=.7)
        self.face([(116,141),(121,123),(132,115),(133,83),(143,79),(145,68),
                   (155,62),(152,35),(159,35),(161,47),(170,46),(171,71),(178,76),
                   (175,108),(185,112),(181,130),(198,139)],
                  .43,seed=8552,sky=.33,detail=1.45,edge=.84)
        self.face([(187,139),(188,121),(197,109),(196,78),(209,77),(211,61),(227,65),
                   (229,91),(239,88),(239,116),(256,112),(269,142)],
                  .48,seed=8553,sky=.40,detail=1.33,edge=.85)
        self.face([(62,63),(77,61),(80,67),(79,87),(72,86),(72,77),(66,78)],
                  .59,seed=8559,sky=.47,detail=.77,edge=.72)
        self.face([(86,89),(106,86),(117,88),(127,84),(143,83),(147,90),(139,96),
                   (121,94),(108,98),(98,94),(87,97)],.47,
                  seed=8556,sky=.33,detail=1.03,edge=.72)
        self.face([(147,68),(153,39),(158,44),(165,64),(162,83),(155,82)],
                  .59,seed=8554,sky=.47,detail=.78,edge=.88)
        for j,(x,y,w) in enumerate(((72,105,19),(96,109,26),(136,115,23),(197,96,23),(222,111,19))):
            self.line([(x,y),(x+w*.58,y-2),(x+w,y-2)],
                      mix(q["stone"][2],q["cardAccent"],.21+j%2*.09))
        self.face([(212,65),(225,66),(229,79),(220,80),(221,96),(214,96)],
                  .57,seed=8555,sky=.44,detail=.69,edge=.81)
        for i,(x,y,z) in enumerate(((54,139,17),(80,144,14),(113,138,10),(183,138,11),(256,140,12))):
            self.plant(x,y,z,781+i)
        for i,(x,y,w) in enumerate(((162,153,34),(119,157,31),(213,158,20),(191,163,40))):
            self.line([(x,y),(x+w*.4,y),(x+w*.5,y+1),(x+w,y+1)],
                      mix(q["puddle"][1],q["cardAccent"],.19+i*.04))
        return self.image

    def night_altar_card(self):
        """Moonlit planar altar. The inherited mystery lights only its top."""
        self.lights=()
        self.sky_field(True)
        q=self.p
        self.floating(36,77,.33,2078)
        self.floating(283,72,.25,2079)
        self.face([(0,116),(45,108),(86,113),(127,100),(173,107),(224,103),(267,116),(320,111),
                   (320,180),(0,180)],.23,seed=476,sky=.26,detail=1.21,edge=.57)
        blue=mix(q["cardAccent"],(164,145,240),.43)
        deep=mix(q["stone"][0],blue,.21)
        accent=mix(blue,(230,232,255),.35)
        self.face([(47,149),(127,132),(199,133),(270,151),(255,167),(165,174),(82,166)],.40,
                  seed=479,sky=.44,detail=1.21,edge=.87)
        self.face([(66,143),(119,120),(206,120),(248,140),(238,154),(164,164),(100,156)],.43,
                  seed=477,sky=.36,detail=1.33,edge=.71)
        self.face([(100,110),(126,100),(188,101),(222,110),(213,121),(195,124),
                   (194,137),(132,138),(132,125),(108,123)],.56,
                  seed=478,sky=.53,detail=1.2,edge=.95)
        self.face([(133,124),(194,123),(194,133),(134,135)],.43,
                  seed=481,sky=.42,detail=.92,edge=.58)
        self.line([(134,138),(192,138),(199,140),(220,140)],deep,2)
        self.polygon([(108,112),(130,103),(191,104),(213,112),(195,118),(132,119)],deep)
        self.line([(118,112),(133,107),(189,107),(204,112),(190,116),(135,116),(121,113)],
                  blue,2)
        self.line([(136,123),(159,123),(167,122),(191,123)],blue,2)
        # Raised, readable silhouette: a small diamond break and sparse circling air.
        self.polygon([(160,71),(177,90),(161,105),(143,90)],mix(deep,blue,.47))
        self.line([(160,73),(175,90),(161,104),(146,90),(160,73)],accent,2)
        self.line([(160,83),(168,91),(161,96),(154,90),(160,83)],accent,2)
        for x,y in ((120,91),(128,84),(143,73),(181,73),(194,89),(204,102)):
            self.d.point((x,y),fill=blue)
        for i,(x,y,z) in enumerate(((5,127,11),(26,136,18),(43,132,11),(275,128,14),(308,123,20))):
            self.plant(x,y,z,5988+i)
        return self.image

    def card(self):
        """Four site illustrations, each with a distinct subject and silhouette."""
        views={
            "day": self.daylight_falls_card,
            "sunset": self.sunset_arch_card,
            "twilight": self.twilight_ruins_card,
            "night": self.night_altar_card,
        }
        return views[self.mode]()


def export(mode, dest):
    dest.mkdir(parents=True,exist_ok=True)
    stage=Atelier(mode,(W,H)).stage()
    card=Atelier(mode,(320,180)).card()
    for image,suffix in [(stage,""),(card,"-card")]:
        image.save(dest/f"{mode}{suffix}.webp", "WEBP", lossless=True, method=6)


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--output", type=Path, default=DEST)
    parser.add_argument("modes", nargs="*", metavar="MODE")
    args=parser.parse_args()
    if invalid := set(args.modes)-set(MODES):
        parser.error(f"unknown modes: {sorted(invalid)}")
    for mode in args.modes or MODES:
        export(mode,args.output)


if __name__=="__main__":
    main()
