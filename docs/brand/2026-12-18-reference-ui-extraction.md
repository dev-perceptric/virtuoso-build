# Reference UI extraction (plane.so home page, 2026-12-18)

This note lists the layout and CSS patterns found in the plane.so home page markup. We use them as structure only. VirtuosoBuild uses its own colors, fonts, copy, motif and imagery (see `design-system/project/README.md`). Do not copy Plane's logo, wordmark, screenshots, copy or customer logos.

## Stack seen in the markup

- Next.js App Router with Turbopack, `next/image` with `srcset` from 640w to 3840w, Tailwind CSS v4 utility classes.
- Semantic token classes on top of Tailwind: `bg-layer-inverse`, `bg-layer-2`, `bg-layer-transparent`, `text-primary`, `text-secondary`, `text-on-color`, `border-strong`, `text-body-sm`, `text-h1`. A `dark` class on a single element flips its tokens.
- Two fonts: a geometric display face for headings and a neutral sans for everything else, each set as a CSS variable.

## Layout

| Pattern | Value seen | VirtuosoBuild token |
|---|---|---|
| Container | `max-w-336` (1344px), `2xl:max-w-384` (1536px) | `container-max`, `container-wide` |
| Gutters | `px-4` / `sm:px-8` / `xl:px-11` (16 / 32 / 44px) | `space-4`, `space-8`, `space-11` |
| Section padding | `py-20` (80px), `py-16` (64px) | `space-20`, `space-16` |
| Header to content | `space-y-11` (44px) | `space-11` |
| Grid gap | `gap-6` (24px) | `space-6` |
| Hero | centered on desktop, left on mobile; `pt-16 pb-20` | `vb-header--center` |
| Split header | `md:grid-cols-2`, intro offset `md:mt-5 md:pl-20` | SectionHeader, split variant |

## Section order on the page

1. Sticky nav (logo, 3 dropdowns, 2 links, 3 text actions, 1 filled CTA).
2. Hero: eyebrow, h1 with word-by-word reveal, one line, two buttons.
3. Product stage: screenshot inside a textured frame (`aspect-[1352/760]`, radius 20px, inset 3.25% sides and 8.4% top) with 3 tabs below it.
4. Logo cloud, 6 columns.
5. Dark band: AI section with 3 auto-rotating tabs that swap the image.
6. Proof grid: one image card, one wide quote card, 3 case-study cards.
7. Three-week migration timeline under a dashed ruler.
8. Feature grid: 2 large cards plus 4 small tiles.
9. Dark bands: self-hosting, mobile download.
10. Integrations cards, enterprise cards, developer cards.
11. Closing CTA on an image, footer with 6 link columns and a giant wordmark.

## Components and their CSS

- **Buttons:** `rounded-lg` (8px), `px-4 py-2` (nav: `px-3 py-1.5`), `font-medium`, `transition-colors`. Variants: inverse fill, layer-2 with strong border, transparent, link with arrow.
- **Eyebrow:** uppercase, 14–16px, medium, a single brand color.
- **Product tab:** `border-t`, `px-6 pt-7 pb-[30px]`, 24px icon tile (`rounded-md`), 2px top bar scaled with `scaleX` to show rotation time, hover fill.
- **Feature tile:** `rounded-xl`, `border-[0.5px]`, light gray fill, 40px icon box, `space-y-12` between icon and text.
- **Quote card:** `rounded-2xl`, `p-8`, 24px quote text at 150% leading, name and company with a 1px vertical rule.
- **Timeline:** `repeating-linear-gradient` tick ruler (1px every 16px), columns with `border-l`, check-icon lists.
- **Dark cards:** card fill one step lighter than the band, `border-[0.5px]` hairline.
- **Hover:** cards use `hover:scale-101` over 300ms; download cards `hover:scale-105`.
- **Motion:** h1 words animate in with delays from 80ms in 70ms steps; text and buttons fade after.
- **Accessibility:** skip link, `role="tablist"`/`tab` with `aria-selected` and `aria-controls`, `sr-only` copies of tab content.

## What we changed for VirtuosoBuild

- Warm paper and ink palette with one red (Encore) and one teal (Score) in place of cool grays and blue.
- Bricolage Grotesque and Instrument Sans in place of the reference fonts.
- 1px borders (0.5px hairlines vanish on many screens).
- Our own motif: the five-line staff with red notes.
- Reduced-motion handling for the word reveal and tab rotation.
