# Button

Buttons start an action or move to a new page; pick one variant by how much the action matters.

**Variants (class `vb-btn` plus one modifier):**

| Modifier | When to use |
|---|---|
| `vb-btn--primary` | The one main action in a section, such as "Start building". Ink fill. Use at most one per group. |
| `vb-btn--brand` | Paid or money moments only: "Upgrade", "Buy credits", "Publish". Encore red fill. |
| `vb-btn--secondary` | The second action next to a primary, such as "See an example". |
| `vb-btn--ghost` | Nav items and toolbar actions. |
| `vb-btn--link` | Inline "Read the docs" links. End the label with an arrow icon. |

Add `vb-btn--sm` in the nav and dense toolbars. Inside a `vb-night` band the primary and secondary buttons flip their colors on their own.

**You provide:** an `<a>` for navigation or a `<button>` for actions, the label, and an optional 16px icon after the text.

**Do:** write labels as a short verb phrase in sentence case ("Start building", "Book a demo"). Keep the primary on the left.
**Don't:** put two primary or two brand buttons side by side. Never use red fill for delete; destructive actions use `vb-btn--secondary` with `danger` text in a confirm dialog.
