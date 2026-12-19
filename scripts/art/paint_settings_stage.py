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
        self.image.paste(layer,(x0,y0),mask)

    def occlusion(self, points, *, softness, opacity, tint=None):
        """Feather only a defined cast/contact shadow; never the full raster."""
        mask=Image.new("L", self.image.size)
        ImageDraw.Draw(mask).polygon(grid(points),fill=round(255*opacity))
        if softness:
            mask=mask.filter(ImageFilter.GaussianBlur(softness))
        c=tint if tint is not None else self.p["stone"][0]
        self.image.paste(c, (0,0,self.w,self.h), mask)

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
                amount=(.54*main+.19*small)*power
                if amount<=.002:
                    continue
                here=p[x,y]
                # Let deep cracks catch a little bounce without washing them out.
                diffuse=.60+.40*CLAMP(((here[0]+here[1]+here[2])/3-18)/45)
                p[x,y]=mix(here,amber,amount*diffuse)

    def back_wall_relief(self):
        """Subdued stepped ledges beneath the title, not a crop or frame."""
        # Individual broad clefts share one sloping top, with shallow undersides.
        # The darkest indigo above stays quiet enough for the native type.
        for i, face in enumerate((
            [(7,37),(77,34),(124,40),(182,38),(217,46),(211,51),(166,49),(127,54),(48,49),(8,52)],
            [(14,73),(55,68),(91,74),(148,71),(201,80),(232,77),(257,87),(248,91),(196,87),(152,93),(105,83),(52,85),(11,82)],
            [(14,108),(51,102),(115,113),(153,109),(190,116),(232,110),(273,118),(271,126),(219,124),(176,127),(97,123),(47,117),(14,121)],
            [(32,143),(83,137),(122,142),(176,139),(226,146),(253,144),(272,152),(260,161),(213,157),(171,161),(119,154),(79,155),(32,152)],
        )):
            muted=(.151,.171,.172,.158)[i]
            self.face(face,muted,seed=51301+i*31,sky=.085,detail=.94,edge=.38)
        # Sparse bridge cracks run through two planes rather than repeating
        # one brick pattern. They remain only a few values off the rock.
        for pts in (
            [(88,37),(91,43),(86,53),(87,61),(82,64)],
            [(193,76),(196,79),(195,88),(198,95),(190,99)],
            [(111,109),(116,114),(113,122),(116,129),(111,137)],
            [(244,146),(249,151),(245,156),(245,166)],
        ):
            self.line(pts,self.hue(*pts[0],.109,.073))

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
        if q["moon"]:
            # The cut-out keeps the actual original pixel sky, never a flat disc on it.
            mx,my=(194,25) if small else (594,69)
            radius=4 if small else 8
            mask=Image.new("L", (2*radius+1,2*radius+1))
            md=ImageDraw.Draw(mask)
            md.ellipse((0,0,2*radius,2*radius),fill=255)
            md.ellipse((radius*.52,-radius*.22, radius*2.31,radius*1.49),fill=0)
            lit=mix(q["cardAccent"],(222,248,255),.76)
            self.image.paste(lit,(mx-radius,my-radius,mx+radius+1,my+radius+1),mask)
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

    def arch(self, center, rx, ry, thickness, perspective, seed, behind=False):
        """Different depths for front, underside and fractured radial construction."""
        cx,cy=center; sx,sy=perspective
        rr=random.Random(seed)
        total=13 if rx>150 else 11
        angles=[0] + [math.pi*(i+rr.uniform(-.34,.34))/total for i in range(1,total)] + [math.pi]
        def pt(a,RX,RY,dx=0,dy=0):
            return (cx-math.cos(a)*RX+dx, cy-math.sin(a)*RY+dy)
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
                y=cy+i*thickness*.56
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
        # A succession of quiet floor planes; the masonry and recess are not tied to UI edges.
        self.polygon([(0,0),(571,0),(532,116),(524,199),(505,262),(704,352),
                      (704,H),(0,H)], self.hue(190,175,.08))
        # Coloured lichen mortar carries some light across the floor joints.
        self.face([(0,230),(325,230),(509,251),(704,353),(704,H),(0,H)],
                  .121,seed=87822,warm=.33,sky=.07,detail=.18)
        backdrop=[(-20,0),(289,0),(319,35),(301,76),(310,114),(289,153),(305,205),(356,248),(343,294),(0,363)]
        self.face(backdrop,.135,seed=11227,sky=.079,detail=1.38)
        self.face([(198,0),(322,0),(391,122),(384,221),(414,295),(280,319),(288,197),(249,147)],
                  .114,seed=35,sky=.076,detail=1.09)
        self.face([(316,0),(428,0),(411,62),(433,112),(410,179),(435,266),(415,315),(384,256),
                   (377,154),(357,113)],.165,seed=212,sky=.13,detail=.8)
        self.back_wall_relief()
        # Broad penumbra along canopy, separate from the sharp masonry silhouettes.
        self.occlusion([(-20,-20),(194,-16),(154,39),(130,74),(107,130),(69,172),
                        (15,185),(-19,193)],softness=10,opacity=.39)
        self.occlusion([(102,-22),(305,-20),(340,39),(317,79),(289,104),
                        (243,65),(120,60)],softness=13,opacity=.18)
        # The existing recess meets a thin, dim edge of masonry beside the near
        # arch. Only the bevel reads, never a new bright strip in the title slot.
        for i, bevel in enumerate((
            [(425,61),(438,58),(447,62),(454,70),(448,76),(432,74)],
            [(434,76),(447,77),(454,74),(460,81),(453,93),(442,93)],
            [(443,95),(456,94),(459,88),(467,90),(460,105),(449,111)],
            [(445,114),(458,109),(467,103),(471,108),(460,128),(449,131)],
        )):
            self.face(bevel,.143+i*.022,seed=42381+i,sky=.14,detail=.52,edge=.44)
        # Long, interrupted brow ribs belong to the overhang, not to a
        # centered framing rectangle. Inset joints and reflected light give mass.
        self.face([(314,-20),(528,-20),(549,12),(518,36),(468,39),(432,26),(391,30),(363,12)],
                  .295,seed=36117,sky=.29,detail=1.44,edge=.7)
        self.face([(360,11),(392,26),(432,22),(467,37),(519,32),(507,46),(463,54),
                   (421,37),(386,39),(356,20)],.21,seed=28026,sky=.22,detail=1.4,edge=.70)
        self.face([(456,-10),(552,-10),(573,9),(557,16),(518,25),(491,14),(462,17)],
                  .355,seed=28032,sky=.25,detail=1.3,edge=.95)
        for i in range(7):
            y=30+i*33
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
                anchors.append(anchors[-1]+ra.uniform(57,163))
            for j,(left,right) in enumerate(zip(anchors,anchors[1:])):
                ax=horizon[0]+left*spans[0]; bx=horizon[0]+right*spans[0]
                dx=horizon[0]+left*spans[1]; cx=horizon[0]+right*spans[1]
                if ax > W+50 and dx > W+50 or bx < -25 and cx < -25:
                    continue
                bottom=yb-ra.uniform(1.4,4.8)
                cut=ra.uniform(1,6)
                p=[(ax+2,ya+1),(bx-2.6,ya+1),(cx-1,bottom-cut),
                   (cx-cut-2,bottom),(dx+3,bottom),(dx+1,bottom-cut)]
                # At the lamp's flat landing, stone variation stays limited
                # to mineral texture; never darkening successive rows like steps.
                flat_apron=CLAMP((275-(ax+bx+dx+cx)*.25)/145)*CLAMP((yb-297)/82)
                v=ra.uniform(.20,.34)+(i/len(planes))*.055
                v=v*(1-flat_apron)+.306*flat_apron
                self.face(p,v,seed=31531+i*89+j,sky=.158 if j%3==0 else .094,
                          edge=.64*(1-flat_apron*.58))
                if (i*11+j)%4==0 and i>1:
                    self.face([(ax+8,ya+4),(bx-14,ya+5),(cx-22,yb-12),
                               (dx+18,yb-8),(dx+22,yb-13)],v-.11,seed=i*55+j,
                              sky=.14,warm=.46,pigment="puddle",detail=.38)
        r=random.Random(980)
        for i in range(36):
            yy=r.uniform(384,450); xx=r.uniform(10,690)
            if yy<426 and 240<xx<440:
                continue
            c=self.hue(xx,yy,r.uniform(.25,.42),.08, .47, "leaves")
            self.line([(xx,yy),(xx+r.uniform(3,11),yy-1),(xx+r.uniform(12,22),yy-2)],c,r.randrange(1,3))

    def steps(self):
        # Authored perspective landings: alternate sizes, tapering and vertical mass.
        outlines=[
          ((-20,175),(23,179),(51,191),(-18,197)),
          ((-12,194),(28,198),(70,218),(-27,226)),
          ((-15,217),(41,222),(95,239),(-32,255)),
          ((-19,242),(56,249),(123,268),(-29,289)),
          ((-12,272),(72,279),(151,301),(-31,326)),
          ((-16,309),(92,316),(177,336),(-38,370)),
          ((-22,342),(122,350),(211,375),(-40,421)),
          ((-25,386),(159,395),(246,423),(-39,476)),
        ]
        r=random.Random(93)
        for i,(a,b,c,d) in enumerate(outlines):
            thickness=[7,10,13,15,20,22,24,28][i]
            a,b,c,d=(a,b,c,d)
            # split lip along the receding right edge, not a strip drawn across the whole frame
            rightTop=(b[0]+(c[0]-b[0])*.49,b[1]+(c[1]-b[1])*.5)
            self.face([rightTop,c,(c[0]+5,c[1]+thickness),(rightTop[0]+1,rightTop[1]+thickness-3)],
                      .24+i*.014,seed=1602+i,sky=.12,warm=.81,edge=.58)
            self.face([c,d,(d[0],d[1]+thickness), (c[0]+5,c[1]+thickness)],
                      .145+i*.013,seed=1804+i,sky=.12,warm=.64,edge=.48)
            ay=a[1]; bx=b[0]
            for j,(u,v) in enumerate(zip([0,.29,.56,.80],[.29,.56,.80,1])):
                ul=u+r.uniform(.004,.021)
                vr=v-r.uniform(.006,.020)
                def lerp(A,B,t): return (A[0]+(B[0]-A[0])*t,A[1]+(B[1]-A[1])*t)
                p0,p1,p2,p3=lerp(d,c,ul),lerp(d,c,vr),lerp(a,b,vr),lerp(a,b,ul)
                level=.33+i*.026+r.uniform(.015,.10)
                # The two broad near faces are one landing under the fixture.
                # Keep the darker side/riser at the actual outside of the stair.
                if i>=6:
                    level=.47+(level-.47)*.24
                self.face([p0,p1,p2,p3],level,seed=8098+i*17+j,sky=.155,detail=1.6,
                          edge=.69 if i>=6 else 1.26)
                if j%2==0 and 3<=i<=5:
                    self.face([(p0[0]+3,p0[1]-3),(p1[0]-8,p1[1]-4),
                        (p2[0]-3,p2[1]+9),(p3[0]+14,p3[1]+5)],.12,
                        seed=2782+i*18+j,sky=.19,warm=.75,pigment="puddle",detail=.43)
            if i in (4,5,6):
                # Small contact beneath the lip. The amber treads stay untouched.
                low=d[1]+thickness-2
                high=c[1]+thickness-2
                self.occlusion([(d[0],low),(c[0]+4,high),
                                (c[0]+3,high+2),(d[0]+2,low+3)],
                               softness=.85,opacity=.19)
            # Incidental pieces and plants pushed up against the side, never uniformly across steps.
            if i>1:
                for k in range(2+i%3):
                    xx=c[0]+r.uniform(-1,19);yy=c[1]+r.uniform(-6,8)
                    self.plant(xx,yy,2.0+i*.68,2729+i*43+k,color="leaves")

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
        records=[(12,-10,111,15),(32,-14,70,9),(66,-15,53,8),(185,-14,36,9),(466,-11,80,13),
                 (503,-20,105,11),(538,-9,80,15),(553,-5,73,9),(647,-14,74,14),
                 (680,-35,149,17),(708,-17,118,11)]
        for i,(x,y,length,density) in enumerate(records):
            r=random.Random(973+i)
            pts=[(x,y)]
            for k in range(1,7):
                step=length*k/6
                pts.append((x+math.sin(k*.89+i)*5+r.uniform(-4,5), y+step))
            self.line(pts,self.hue(x,y,.20,.08,.18,"leaves"),2)
            for j in range(density):
                t=r.uniform(.05,1); idx=min(5,int(t*6))
                yy=y+t*length
                xx=pts[idx][0]+r.uniform(-5,6)
                size=(3.5+r.random()*6)*(1-t*.66)
                self.plant(xx,yy,size,335+i*119+j)
        for i,(x,y,s) in enumerate([(15,427,18),(29,423,15),(60,438,12),(84,428,17),(163,433,7),
                                   (214,438,13),(698,410,27),(680,421,17),(707,362,23),(659,444,19)]):
            self.plant(x,y,s,683+i*73)

    def fungi(self,x,y,size,seed):
        r=random.Random(seed)
        for i in range(4):
            sx=x+r.uniform(-1.8,1.8)*size; sy=y+r.uniform(-.4,1.65)*size
            w=size*r.uniform(.85,1.45);hh=size*r.uniform(.35,.68)
            c=self.hue(sx,sy,.53,.07,.37,"foil")
            self.line([(sx+.1*w,sy+hh*.65),(sx,sy+hh*1.8)],self.hue(sx,sy,.45,.08,.28,"foil"),max(1,int(size*.22)))
            self.polygon([(sx-w,sy),(sx-w*.57,sy-hh*.49),(sx,sy-hh),(sx+w*.53,sy-hh*.66),
                          (sx+w,sy),(sx+w*.38,sy+hh*.37),(sx-w*.51,sy+hh*.29)],c)
            self.line([(sx-w*.45,sy-hh*.31),(sx-.06*w,sy-hh*.54),(sx+w*.41,sy-hh*.34)],
                      self.hue(sx,sy,.92,.11,.43,"foil"))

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
        poly([(-.23,-.22),(.13,-.22),(.18,-.48),(.03,-.58),(-.03,-.83),(-.17,-.68),(-.17,-.51),(-.29,-.45)],q[2])
        self.line(pts([(-.09,-.16),(-.07,-1.09)]),copper,max(1,round(size*.095)))
        self.line(pts([(-.64,-.29),(.27,-.25),(.59,-.35)]),copper,max(1,round(size*.076)))
        poly([(-.77,-1.15),(-.53,-1.35),(-.32,-1.42),(-.22,-1.56),(.10,-1.58),(.27,-1.45),
              (.53,-1.40),(.72,-1.16),(.32,-1.10),(-.37,-1.14)],metal)
        self.line(pts([(-.64,-1.21),(-.43,-1.41),(-.21,-1.48),(.10,-1.51)]),
                  copper,max(1,round(size*.11)))
        self.line(pts([(-.20,-1.60),(-.17,-1.73),(-.04,-1.78),(.12,-1.72),(.17,-1.60)]),
                  mix(metal,q[0],.25),max(1,round(size*.13)))

    def stage(self):
        self.terrace = True
        self.sky_field()
        self.floating(571,110,1.44,18)
        self.floating(676,127,.89,82)
        self.floating(682,79,.46,110)
        self.arch((729,134),113,85,24,(-9,10),541,True)
        self.plain()
        self.arch((670,153),167,135,57,(-26,24),156)
        # Near crag along the extreme right catches the sky through unequal breaks,
        # making the arch read as part of a substantial ruin.
        self.face([(706,-10),(719,-9),(718,348),(691,343),(690,284),(696,257),(689,220),
                   (702,191),(692,148),(701,118),(689,85),(701,46)],.248,
                  seed=6350,sky=.26,detail=1.43,edge=.8)
        self.steps()
        self.vines()
        self.fungi(39,423,8,58)
        self.fungi(15,402,6,14)
        self.warm_terrace()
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
