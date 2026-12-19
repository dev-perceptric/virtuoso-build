# Watercolor art

Drop the finished paintings into this folder with these exact names. The page picks them up on the next load. Until a file exists, its slot shows a soft painted wash instead (CSS gradients run through the `#wc` watercolor filter, plus grain), so the page always looks finished.

| File | Where it shows | Shape |
| --- | --- | --- |
| `hero.webp` | The rounded panel under the headline, behind the app window | Wide, about 2400 x 1300 |
| `cta.webp` | Behind the closing "Put your first automation to work" | Wide, about 2400 x 1100 |

Tips:

- Use WebP. Keep each file under about 400 KB.
- Leave calm, light space in the middle of `cta.webp`, since text sits there. The bottom of `hero.webp` is mostly covered by the app window.
- To use another file name or format, change the matching `--art-*` line near the top of `assets/css/site.css`.
- nginx serves a 1x1 transparent image for any missing file in this folder (see `deploy/ovh/site.nginx.conf`), so a missing painting never shows a 404 and the wash shows through. Art is cached for 1 hour.
