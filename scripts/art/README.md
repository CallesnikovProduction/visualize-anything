# Settings atmosphere artwork

The four PNGs paint one original settings-panel atrium at native 576×360. Broad stone steps rise along the left frame, a cluster of amber lanterns reads beside the foreground treads, and a masonry arch opens onto distant floating terraces at the right. The foliage and wet paving frame a low-detail centre for the settings controls. No pixels from the visual references were used.

Four authored palette plates give the same space different light: sage/blue daylight, peach/ink sunset, indigo/rose twilight, and moonlit cobalt night. Treads take light differently from risers, and lanterns tint only their surrounding stone. The preview cards reuse these images. The art does not change the live game, camera, or outside modal backdrop.

Art-direction approach adapted from [Unslop by Damir Sokolovsky](https://github.com/heydamir/unslop/blob/main/skills/unslop/SKILL.md), CC BY 4.0. The artwork and generator are original to this project.

To regenerate, run `python scripts/art/paint_atmospheres.py` from the repository with Pillow (checked with 13.0.0). A mood name (`day`, `sunset`, `twilight`, or `night`) limits generation to one PNG. Assets are checked in; Python/Pillow are not needed at run time.
