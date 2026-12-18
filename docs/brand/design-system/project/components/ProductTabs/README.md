# ProductTabs

A row of large tabs under the hero stage that switches the product shown above it.

**Markup:** `vb-tabs` with `role="tablist"` holding up to three `button.vb-tab` elements with `role="tab"` and `aria-selected`. Each tab has `vb-tab__bar`, `vb-tab__icon`, `vb-tab__title` and `vb-tab__desc`. The selected tab gets an Encore red bar on top and an ink icon tile.

**You provide:** the panel id for `aria-controls`, a title of one or two words, a description of two short lines.

**Behavior:** tabs can rotate every 6 seconds. Grow the bar with `transform: scaleX()` to show time left. Stop rotation on hover, on focus and when reduced motion is on.
**Don't:** use more than three tabs here; move extra products to the nav.
