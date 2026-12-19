"""Pack authored plates from local PNG masters. Does not generate artwork."""

from argparse import ArgumentParser
from hashlib import sha256
from io import BytesIO
from pathlib import Path

from PIL import Image, ImageOps

SIZE = (704, 452)
CARD_SIZE = (320, 180)
THEMES = ("day", "twilight", "night")
BUDGET = 180_000


def read_png(path, mode):
    with Image.open(path) as image:
        if image.format != "PNG":
            raise ValueError(f"{path.name}: expected a PNG master")
        return image.convert(mode)


def pack(image, *, quality=None):
    args = {"lossless": True} if quality is None else {"quality": quality}
    with BytesIO() as out:
        image.save(out, format="WEBP", method=6, **args)
        return out.getvalue()


def registered(raw):
    if raw.width * 2 != raw.height * 3:
        raise ValueError(f"Expected 3:2 scene, got {raw.size}")
    return ImageOps.fit(raw, SIZE, method=Image.Resampling.NEAREST)


def roll_off_day_sky(sky):
    # A broad, gentle cool-blue shade behind the small white heading. This is
    # baked only into the daylight sky; it never dims the limestone or falls.
    shaded = sky.load()
    for y in range(SIZE[1]):
        for x in range(SIZE[0]):
            w = max(0, 1 - x / 390) * max(0, 1 - y / 230)
            if w:
                r, g, b = shaded[x, y]
                shaded[x, y] = (round(r * (1 - .27*w)), round(g * (1 - .22*w)), round(b * (1 - .12*w)))
    return sky


def remove_twilight_matte(foreground):
    # The source has neutral white air, including high-alpha matte on tower
    # edges. Neutral white is removed only in the air and upper railing;
    # fade the matte correction continuously before the reflective paving.
    # Amber flames and violet highlights are chromatic and are retained.
    alpha=foreground.getchannel("A").point([
        round(a * max(0, min(1, (a - 32) / 64))) for a in range(256)
    ])
    mask=alpha.load()
    pixels=foreground.load()
    for y in range(388):
        air=max(0,min(1,(388-y)/34))
        for x in range(SIZE[0]):
            r,g,b,_=pixels[x,y]
            lo,hi=min(r,g,b),max(r,g,b)
            white=max(0,min(1,(lo-218)/16))
            neutral=max(0,min(1,(24-(hi-lo))/12))
            mask[x,y]=round(mask[x,y]*(1-air*white*neutral))
    return alpha


def exact_alpha(payload, original):
    with Image.open(BytesIO(payload)) as encoded:
        return encoded.getchannel("A").tobytes() == original.getchannel("A").tobytes()


def render_theme(source, target, theme):
    sky_file=source / f"sky-{theme}.png"
    near_file=source / f"near-{theme}.png"
    sky=registered(read_png(sky_file, "RGB"))
    if theme == "day":
        sky=roll_off_day_sky(sky)
    foreground=registered(read_png(near_file, "RGBA"))
    alpha=foreground.getchannel("A")
    if theme == "twilight":
        alpha=remove_twilight_matte(foreground)
        foreground.putalpha(alpha)
    minimum_air = .18 if theme == "twilight" else .22
    if alpha.getextrema()[1] < 248 or alpha.histogram()[0] < foreground.width * foreground.height * minimum_air:
        raise ValueError(f"{theme}: source does not meet visible-stone and genuine-air alpha requirements")

    distance=read_png(source / f"{theme}-distance.png", "RGBA")
    card=read_png(source / f"{theme}-card.png", "RGBA")
    if distance.size != SIZE or card.size != CARD_SIZE:
        raise ValueError(f"{theme}: wrong native SVG raster size")

    far=pack(distance)
    background=pack(sky, quality=88 if theme == "twilight" else 91)
    for q in (91, 88, 85, 83, 80, 77, 74):
        near=pack(foreground, quality=q)
        if len(near) + len(far) + len(background) <= BUDGET:
            break
    else:
        raise ValueError(f"{theme}: cannot fit the layer budget with approved quality")
    if not exact_alpha(near, foreground) or not exact_alpha(far, distance):
        raise ValueError(f"{theme}: pack must preserve cutout alpha")

    output=target / "settings-layers" / theme
    output.mkdir(parents=True, exist_ok=True)
    for kind, payload in (("sky", background), ("distance", far), ("foreground", near)):
        (output / f"{kind}.webp").write_bytes(payload)
    thumbnail=pack(card)
    (target / "settings-stage" / f"{theme}-card.webp").write_bytes(thumbnail)

    print(f"{theme}: sky {len(background)} B, distance {len(far)} B, foreground {len(near)} B (q={q}), "
          f"card {len(thumbnail)} B; alpha 0 {alpha.histogram()[0]/(SIZE[0]*SIZE[1]):.1%}")
    for path in (sky_file, near_file):
        print(f"  {path.name} raw PNG SHA256 {sha256(path.read_bytes()).hexdigest()}")


if __name__ == "__main__":
    parser=ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("target", type=Path)
    parser.add_argument("--theme", action="append", choices=THEMES)
    options=parser.parse_args()
    for name in options.theme or THEMES:
        render_theme(options.source, options.target, name)
