"""Native-pixel mineral clusters and grazing cuts on authored terrace faces.

The caller's face mask clips every stroke. No image input, screen post effect,
global palette shift, or full-frame blur is involved.
"""
from __future__ import annotations

import math
import random

from PIL import ImageDraw


def mix(a, b, amount):
    return tuple(round(c+(d-c)*amount) for c,d in zip(a,b))


class StoneFinish:
    """Weathering coheres along each face's carved edge rather than its box."""

    def __init__(self, pigments):
        self.rock, self.lit, self.moss = pigments

    def paint(self, face, mask, bounds, layer, seed, level, lit):
        left, top = bounds
        a, b = face[:2]
        run=math.dist(a,b)
        if run<9 or layer.width<9 or layer.height<7:
            return
        dx,dy=(b[0]-a[0])/run,(b[1]-a[1])/run
        nx,ny=-dy,dx
        pass_depth=min(layer.width,layer.height)
        r=random.Random(seed^0x59A187)
        d=ImageDraw.Draw(layer)

        def spot(x,y):
            return layer.getpixel((min(layer.width-1,max(0,x)),min(layer.height-1,max(0,y))))

        def cluster(x,y,w,h,tone):
            hull=((-w*.47,h*.25),(-w*.45,-h*.19),(-w*.18,-h*.27),
                  (-w*.12,-h*.50),(w*.02,-h*.46),(w*.17,-h*.35),
                  (w*.38,-h*.40),(w*.53,-h*.15),(w*.45,h*.23),
                  (w*.26,h*.32),(-w*.03,h*.28),(-w*.19,h*.46),(-w*.39,h*.38))
            d.polygon([(round(x+u*dx+v*nx),round(y+u*dy+v*ny)) for u,v in hull],fill=tone)

        density=min(44,max(2,int(layer.width*layer.height/357)))
        for i in range(density):
            x,y=r.randrange(layer.width),r.randrange(layer.height)
            if not mask.getpixel((x,y)):
                continue
            base=spot(x,y)
            w=r.uniform(4,min(24,max(6,run*.39)))
            h=r.uniform(2,min(8,max(3,pass_depth*.55)))
            mineral=r.random()
            if mineral<.42:
                tone=mix(base,self.rock,r.uniform(.20,.37)*(1+level*.16))
            elif mineral<.80:
                tone=mix(base,self.lit,r.uniform(.16,.32)*(.78+lit*.29))
            else:
                tone=mix(base,self.moss,r.uniform(.12,.24))
            cluster(x,y,w,h,tone)
            if mineral<.42 and i%3==0 and lit>.16:
                # Shell-shaped inclusions catch light on their upper strokes.
                cluster(x+nx,y+ny,max(3,w*.66),max(.8,h*.23),
                        mix(base,self.lit,.18+lit*.17))
        # Two or three interrupted shallow cuts, aligned to the physical edge.
        # Never outline a whole stone with a constant bright line.
        ax,ay=a[0]-left,a[1]-top
        for _ in range(min(6,max(2,int(run/22)))):
            t=r.uniform(.11,.82)
            x,y=round(ax+dx*run*t),round(ay+dy*run*t)
            k=r.uniform(1.5,4.6)
            for xx,yy in ((round(x+nx*k),round(y+ny*k)),(round(x-nx*k),round(y-ny*k))):
                if not (0<=xx<layer.width and 0<=yy<layer.height and mask.getpixel((xx,yy))):
                    continue
                base=spot(xx,yy)
                w=r.uniform(2.5,min(10,max(3,run*.2)))
                d.line([(xx,yy),(round(xx+dx*w*.53+nx),round(yy+dy*w*.53+ny)),
                        (round(xx+dx*w+nx*.7),round(yy+dy*w+ny*.7))],
                        fill=mix(base,self.lit,.21+lit*.25),width=1)
                break
