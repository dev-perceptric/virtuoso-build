# Pixel fields and line figures

`fx.js` draws the plus-mark fields (`<canvas data-field="rise|pan|white|word">`) and the line figures (`<div class="hl" data-fig="keyboard">`). The look and the figures come from Xcalibruh. `hairline/` is its copy of Hairline (MIT, see `LICENSE`).

After a change here, rebuild the file the site loads, and raise its `?v=` number in `site/index.html`:

    npx esbuild@0.25.0 fx.js --bundle --minify --target=es2020 --legal-comments=inline --outfile=../../site/assets/js/fx.js
