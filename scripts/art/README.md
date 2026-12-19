# Settings atmosphere artwork

The four PNGs have one original native 480×270 ruin camera. The dark tower and amber lantern on the left, curved wet flagstones at the bottom, near and far arches, distant floating shelves, and pond are fixed across all looks. Geometry and weather remain separately editable. The provided concept informed the pixel aesthetic and lighting, never supplied pixels.

Each mood has its own authored palette and sky-mark plate: daylight (azure and turquoise), sunset (copper and plum), twilight (violet and rose), and night (ink and cobalt). The plate changes both sky and in-scene surface colours, not a tint over the final scene. The large near-left lamp and the arch reveal are sized to remain readable when sampled as small preference cards. The PNGs have no embedded title, UI controls, or labels.

To regenerate, run `python scripts/art/paint_atmospheres.py` from the repository using Pillow (checked with 13.0.0). A mood name (`day`, `sunset`, `twilight`, or `night`) limits regeneration to that PNG. PNGs are already checked in; Python/Pillow are not required at app run time.
