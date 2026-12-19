# Sunset art slice

The settings stage is a stack of three static plates registered in a shared
704 × 452 coordinate space. Controls and the live world remain independent.
The other three atmospheres still use the existing stage and their own cards.

| Plate | Art / source | Served format |
| --- | --- | --- |
| Sky | Original ImageGen artwork directed from a textual brief. No supplied reference pixels or UI were used. | 704 × 452 opaque WebP |
| Middle silhouette | `distance.svg`, manually drawn by the Art Director to bridge the sky and near stone at a different depth and with smaller shapes. | 704 × 452 lossless alpha WebP |
| Terrace foreground | Original ImageGen artwork directed from a separate textual brief. The chipped arch, planting, stairs, lantern and mushrooms are painted together so the contacts and light stay attached to their geometry. True transparent air lets the first two plates show through. | 704 × 452 WebP with unmodified alpha |
| Sunset card | `cameo.svg`, separate manually drawn river viaduct, not a stage crop. | 320 × 180 lossless WebP |

Deployment serves the three WebPs under `public/art/settings-layers/sunset/`
(147,360 bytes combined) and the independent 6,714-byte
`public/art/settings-stage/sunset-card.webp`. Generated
master PNGs are kept outside the repository. Their 3:2 originals were sampled
to the registered art size with nearest-neighbor cropping centered on the
source. The middle silhouette and card are editable SVGs, captured against a
transparent background at native size and encoded to WebP. Normal builds do
not run an asset generator.

This composition adds no animation, WebGL passes or network dependencies.
The existing single-plate sunset remains the fallback until all three layers
decode. Their size is an incremental cost, not the entire menu download:
the 85,346-byte old picture may also be fetched when targeting Sunset.
