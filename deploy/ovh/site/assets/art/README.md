# Watercolor art

Drop the finished paintings into this folder with these exact names. The page picks them up on the next load. Until a file exists, its slot shows a soft painted wash instead (`assets/img/wash-*.svg` plus CSS gradients and grain), so the page always looks finished.

| File | Where it shows | Shape |
| --- | --- | --- |
| `hero.webp` | The big rounded panel at the top, behind the headline and the app window. Sky on top, land at the bottom. | Wide, about 2800 x 1800 |
| `agents.webp` | Behind the agent card in "Agents that get the job done". A meadow works well. | Wide, about 2400 x 1100 |
| `builder.webp` | Behind the flow builder card in "Simple by default". Rolling hills work well. | Wide, about 2400 x 1100 |
| `apps.webp` | Behind the grid of app logos in "600+ apps". | Wide, about 2400 x 800 |
| `cards.webp` | Shared by every small card in "Everything you need" and "One workspace". Each card shows a different crop. | Wide, about 2400 x 1200 |
| `cta.webp` | Behind the closing "Put your first automation to work" and the footer card. Sky on top, grass at the bottom. | Wide, about 2800 x 1600 |

Tips:

- Use WebP. Keep each file under about 400 KB.
- Leave calm, light space in the middle of `hero.webp` and `cta.webp`, since text sits there.
- Do not reuse paintings from other companies' sites.
- To use another file name or format, change the matching `--art-*` line near the top of `assets/css/site.css`.
- nginx serves a 1x1 transparent image for any missing file in this folder (see `deploy/ovh/site.nginx.conf`), so a missing painting never shows a 404 and the wash shows through. Art is cached for 1 hour, so a new painting shows up quickly.
