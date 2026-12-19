# Settings art — Day, Twilight, Night

The accepted Sunset assets are unchanged; see [their source notes](../settings-sunset/README.md).
Each atmosphere is a separately directed illustration, not a grade over one scene.

| Theme | Independent sky and near plate | Authored middle distance and independent card |
| --- | --- | --- |
| Day | Original ImageGen artwork: high blue cumulus, a limestone aqueduct with separated falls, wet lit paths and fresh green foliage. | Airy unfinished spillway, and a separate island-waterfalls composition from farther away. |
| Twilight | Original ImageGen artwork: a lilac cloud front, broken Gothic towers, rain-polished steps and a small flame. | Broken watchline, and a separate painterly skyline of ruined towers from below. |
| Night | Original ImageGen artwork: small crescent in midnight blue, colder green growth, an elevated cyan altar and one amber lantern. | Subtle contrasting ridges, and a centered altar viewed from low frontal steps. |

The three pairs of original 3:2 ImageGen PNGs were generated from text only,
without any supplied reference image, text/logo or UI pixels. The Art Director
then independently authored the middle and card SVGs committed here. Generation
and art delivery are separate: the PNG masters remain in private staging, while
native-size WebPs are committed under `public/art/settings-layers/<theme>/`
and `public/art/settings-stage/`. No generated images are fetched from the
network at runtime.

## Repacking existing masters

Prepare an input folder with `{near,sky}-{day,twilight,night}.png`, gathered
from the retained masters. Run from the repo root:

```sh
npm ci
CHROMIUM_EXECUTABLE=/path/to/chromium node scripts/art/settings-atmospheres/rasterize-svg.mjs /private/art-input
python scripts/art/settings-atmospheres/pack.py /private/art-input public/art
```

The second command requires Pillow with WebP support. The packer registers the
3:2 images at 704 × 452, removes a neutral white matte limited to Twilight sky edges, preserving amber and lilac lighting with a continuous falloff above the pavement,
checks actual cutouts and bit-for-bit packed alpha,
keeps the three served layers under 180,000 bytes per new theme and writes
the independent 320 × 180 cards. It adds a gentle baked shade only to the Day
sky under the title, not the physical stones, foliage, water or the other themes.
Both tools are optional authoring utilities; the ordinary application build
only copies the shipped images.

On initial world load the existing small cards may preload, but no decorative
stage layers are requested before opening settings. The current theme shows
its original stand-in while layers prepare. One late theme never replaces a
newer one, and a failed layer keeps the old full stage. The mask positions and
pixel-size registration do not move controls. All new art is static, with no
shader, animation or parallax added.
