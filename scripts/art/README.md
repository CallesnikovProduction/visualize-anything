# Settings atmosphere artwork

The four PNGs paint one original settings-panel atrium at native 576×360. Broad stone steps rise along the left frame, a cluster of amber lanterns reads beside the foreground treads, and a masonry arch opens onto distant floating terraces at the right. The foliage and wet paving frame a low-detail centre for the settings controls. No pixels from the visual references were used.

Four authored palette plates give the same space different light: sage/blue daylight, peach/ink sunset, indigo/rose twilight, and moonlit cobalt night. Treads take light differently from risers, and lanterns tint only their surrounding stone. The preview cards reuse these images. The art does not change the live game, camera, or outside modal backdrop.

Art-direction approach adapted from [Unslop by Damir Sokolovsky](https://github.com/heydamir/unslop/blob/main/skills/unslop/SKILL.md), CC BY 4.0. The artwork and generator are original to this project.

To regenerate, run `python scripts/art/paint_atmospheres.py` from the repository with Pillow (checked with 13.0.0). A mood name (`day`, `sunset`, `twilight`, or `night`) limits generation to one PNG. Assets are checked in; Python/Pillow are not needed at run time.

## Settings stage and separate vistas

Run `python scripts/art/paint_settings_stage.py` with Python 3 and Pillow
(tested with Pillow 13.0.0). The script produces four 704 × 452 pixel scene
plates and four independent 320 × 180 card compositions as lossless WebP at
`public/art/settings-stage/`. Add a mode positional argument to rebuild only
that theme, or `--output PATH` to compare outside the worktree. Set the
palette and distinct sky cues in `stage-profiles/`. The stage keeps one camera. Each thumbnail has its own composition:
daylight waterfalls, sunset arch, twilight ruins, and a moonlit altar.
They share architectural/palette vocabulary but never crop the stage.

The stage contains no UI, decoration perimeter, text, source screenshots or
external assets. Its quiet center, lower-left lamp and camera-facing arch
are deliberately keyed to dialog layout while remaining a continuous
environment behind the separately authored surfaces. Pixel geometry, lighting
and artwork are authored in the painter. The palette sources are hand-tuned.
Design method draws on [Unslop](https://github.com/heydamir/unslop) by
Damir Sokolovsky (CC BY 4.0); no third-party art or script is included.
