# GoFurry brand assets

The symbol uses the four original paths and their transform from [`logo-mini.svg`](../../src/assets/logo-mini.svg), which match the legacy navigation SVG. The embedded Potrace credit is retained. The legacy repository carries the notice `Copyright (c) 2026 福狼`. Its branding terms apply to the GoFurry mark. [Legacy symbol](https://github.com/gofurry/gofurry-nav-site/blob/0b0df139f3c85d1238160a6f0ee2cbd007736c6d/apps/cn/nav-web/app/assets/svgs/logo-mini.svg) · [Legacy license](https://github.com/gofurry/gofurry-nav-site/blob/0b0df139f3c85d1238160a6f0ee2cbd007736c6d/LICENSE) · [Branding terms](https://github.com/gofurry/gofurry-nav-site/blob/0b0df139f3c85d1238160a6f0ee2cbd007736c6d/LICENSING.md#gofurry-branding)

The OG and favicon use the legacy icon's orange `#E5583D` artwork and light peach `#FFDEC2` background. The standalone symbol and horizontal artwork use the same orange on transparent backgrounds. [Legacy icon PNG](https://github.com/gofurry/gofurry-nav-site/blob/0b0df139f3c85d1238160a6f0ee2cbd007736c6d/apps/cn/nav-web/public/logo-mini.png)

The English wordmark uses Nunito ExtraBold 800 from Google Fonts (`Nunito[wght].ttf`, version 3.602). FontTools converted the glyphs to paths after HarfBuzz shaping and pair-by-pair optical spacing adjustments. Copyright 2014 The Nunito Project Authors, SIL Open Font License 1.1. [Nunito source](https://github.com/google/fonts/tree/cc39c4c2c304bc368c9b7c311ea2bcc6013299fe/ofl/nunito) · [Nunito license](nunito-OFL.txt) · [Tool4Furry composition reference](https://github.com/librecosta/tool4furry/tree/a14429a384b2cd7df6fc475f5a30642560a368fa/public/brand)

Treat `logo-mini.svg` as the source for symbol geometry. Keep its paths and transform in sync across the three SVGs, and reuse the same wordmark outlines in the horizontal artwork and OG master. The favicon places the symbol at 78 px visible width on a 96 px circular backplate and centers it by its visible bounds. After editing the OG master, export the PNG at the SVG's native 1200 × 630 size with resvg. The current PNG was exported with `resvg-py==0.5.0`.

About reuses the [LibreCosta Admin monochrome mark](https://github.com/librecosta/admin/blob/f68fcc3/apps/web/public/brand/librecosta-monochrome-cutout.svg) as a theme-colored SVG mask.

The [Tool4Furry symbol](https://github.com/librecosta/tool4furry/blob/a14429a384b2cd7df6fc475f5a30642560a368fa/public/brand/tool4furry-symbol.svg) uses the upstream vector paths and the [Tool4Furry BSD notice](../License/tool4furry-editorial-links.txt).
