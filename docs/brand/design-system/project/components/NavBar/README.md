# NavBar

The sticky top bar on marketing pages with the wordmark, main links and the sign-in actions.

**Markup:** `vb-nav` > `vb-container` > `vb-nav__inner` with the `vb-wordmark`, `vb-nav__links` and `vb-nav__end`. Keep it `position: sticky; top: 0` at `nav-height` (64px).

**You provide:** up to five links and two end actions: a ghost "Log in" and a primary "Start building", both `vb-btn--sm`.

**Below 1024px:** hide the links and show a menu button that opens a sheet with `shadow-pop`.
**Don't:** add a second row or a colored nav background.
