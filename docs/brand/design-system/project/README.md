VirtuosoBuild is an AI builder that makes a site for a small business and then helps it find customers. The brand should feel like a skilled craftsperson at work: warm paper, sharp black ink and one bold red. Read this page before you build any VirtuosoBuild marketing page, email or app screen.

## Brand idea

- **Name:** always one word, capital V and capital B: **VirtuosoBuild**. Never "Virtuoso Build", "VB" in public copy or "virtuosobuild" outside URLs.
- **Promise:** "Other AI builders make you a site. VirtuosoBuild gets it customers." Use this line as written in hero sections and sales decks.
- **Motif, the staff:** five thin horizontal lines with a few Encore red dots on them, like a line of sheet music. It stands for skill and rhythm. Use it as a small accent above headings, in the CTA band (`CtaBand`) and in loading states. Draw lines in `line` (or `line-night` on dark) and dots in `brand`.

## Logo and wordmark

There is no drawn logo yet. Until one exists, set the wordmark in type: `Virtuoso` in `ink` plus `Build` in `brand`, display family at weight 700, letter spacing -0.02em (class `vb-wordmark`). Leave clear space equal to the height of the V on all sides. On night bands, `Virtuoso` turns `night-ink` and `Build` stays `brand`. Do not stretch, outline or add effects to it.

## Voice and copy

- Write for a busy owner of a small business. Use plain words a 9th grader knows. Keep sentences under 20 words.
- Talk to the reader as "you". Call the company "we" only in legal and support copy.
- Use sentence case for headings, buttons and nav ("Start building", not "Start Building"). Eyebrows are the one uppercase style.
- Lead with a result the reader cares about: "Get your first booking this week" beats "AI-powered booking engine".
- Give real numbers when we have them ("150 apps", "30 credits a month"). Never invent stats or quotes.
- No emoji in product or marketing copy. No exclamation marks in headings.
- Button labels are verb phrases of one to three words: "Start building", "Publish", "Buy credits".
- Avoid hype words: "revolutionary", "seamless", "unleash", "game-changing", "supercharge".

Real examples:

> **Your site, with customers.** VirtuosoBuild writes the posts, ranks the pages and sends the launch emails while you run the business.

> **Bookings.** Customers pick a time and pay up front.

## Color

Two themes, light and dark. Light is the default for marketing pages. The app follows the user's setting.

- Page ground is `paper`. Cards and the nav sit on `raised`. Feature tiles and hover fills use `sunken`.
- Set all headings and body copy in `ink` and secondary copy in `ink-muted`. Both pass 4.5:1 on `paper`, `raised` and `sunken` in both themes.
- **Encore red (`brand`)** is the one loud color. Spend it on the wordmark's "Build", the active tab bar, the staff dots and money actions (`vb-btn--brand`). For red text use `brand-text`, which reads at 4.5:1 or better on every light ground. Put `on-brand` text on a `brand` fill.
- **Score teal (`accent`)** marks AI and agent features and plain links. Use `accent-tint` behind AI chips with `ink` text.
- **Night bands:** alternate light sections with `night` sections to give long pages rhythm, about one in three. Inside a night band use `night-ink`, `night-muted`, `night-raised` cards, `line-night` borders and `accent-night` eyebrows. Add the class `vb-night` and buttons switch on their own.
- **Status:** `success`, `warning` and `danger` always come with a word or an icon. Never show status by color alone.
- No gradients. Flat fills only.

## Type

Three families, all on Google Fonts (VirtuosoBuild mirrors them to its CDN in production):

- **Display:** Bricolage Grotesque, weight 600. Used for `display`, `h2`, `h3`, `h4` and the wordmark.
- **Sans:** Instrument Sans, weights 400 to 600. Used for all body text, buttons, nav and forms.
- **Mono:** JetBrains Mono for code, domains, IDs and credit counts.

Scale (desktop, then phone): `display` 72px (44px), `h2` 48px (34px), `h3` 32px, `h4` 24px, `body-lg` 20px, `title` 18px, `body` 16px, `body-sm` 14px, `caption` 12px, `eyebrow` 13px uppercase with 0.12em tracking. Headings use tight leading (1.0 to 1.25) and negative tracking. Body text uses 1.5 to 1.55 leading. One `display` per page.

## Layout and spacing

- Content sits in a container of `container-max` (1344px) that grows to `container-wide` (1536px) on very large screens. Side gutters: `space-4` on phones, `space-8` on tablets, `space-11` from 1280px (class `vb-container`).
- Sections have `space-20` padding top and bottom on desktop and `space-16` on phones (class `vb-section`).
- Inside a section: `SectionHeader`, then `space-11` (44px), then the content. Grids use a `space-6` (24px) gap.
- Center the hero and the closing CTA. Left-align most other sections, or split them: heading on the left half, intro copy on the right half.
- Keep centered intro copy within `measure` (640px).

Standard page order for a marketing page: `NavBar`, hero (eyebrow, display heading, one line, two buttons), product stage with `ProductTabs`, `LogoCloud`, a night band about AI and agents, proof (`QuoteCard` and case study cards), how it works (`StepTimeline`), `FeatureCard` grid, a second night band, `CtaBand`, footer.

## Shape, borders and depth

- Radii: `radius-md` (8px) for buttons and inputs, `radius-lg` (12px) for cards, `radius-xl` (20px) for the hero stage, quote cards and the CTA band, `radius-pill` for badges.
- Prefer 1px `line` borders over shadows. Use `shadow-card` only for cards that float over an image, and `shadow-pop` for menus and sheets.
- Product screenshots sit in a `radius-xl` frame on a `sunken` stage, inset 3% from the sides and 8% from the top so the screen looks like it rests on a desk.

## Motion

- Hero heading words fade up one by one, 70ms apart, starting at 80ms (classes `vb-reveal` and `vb-word`). The intro and buttons fade in after the last word.
- Buttons and tabs change color over 150ms. Cards that link somewhere may scale to 1.01 on hover over 300ms.
- `ProductTabs` may auto-rotate every 6 seconds with a growing bar.
- When reduced motion is on, show everything in its final state and stop auto-rotation.

## Focus and accessibility

- Every control shows a solid 2px `focus` ring with a 2px offset (inset 2px on tabs). On night bands it uses `accent-night`. Both meet 3:1 on the grounds they land on.
- Text pairs in this system meet 4.5:1 in both themes. Inputs and the secondary button use `line-strong` borders, which meet 3:1.
- Add a "Skip to content" link as the first focusable item on every page.

## Iconography

- Use Lucide icons (lucide.dev), line style, 2px stroke, round caps, sized 16px in buttons, 20px in feature tiles and 14px in tab tiles. Color them with `currentColor`.
- No emoji, no filled or duotone icons, no 3D illustrations.
- Product imagery is real VirtuosoBuild screens. Do not use stock photos of people at laptops.

## Components

`Button`, `SectionHeader`, `FeatureCard`, `ProductTabs`, `LogoCloud`, `QuoteCard`, `StepTimeline`, `NavBar`, `CtaBand` and `Badge`. Each has its own guide and live preview. Their classes live in `components/bundle.css` and all values come from `tokens.css`.
