# Third-party writing skills

These skills were imported for the `writer` agent (`.claude/agents/writer.md`). Each folder keeps its upstream `LICENSE` (and `NOTICE` where the upstream has one).

| Skills | Upstream plugin | Author | License |
|---|---|---|---|
| `humanize-writing` | humanize-writing | Traction Studio | MIT |
| `humanizer` | humanizer | blader | MIT |
| `humanizer-en` | matematic-humanizer | Wieslaw Mazur / MateMatic Solutions | MIT |
| `brand-voice`, `copy-edit`, `copy-diagnose`, `copy-proof-check`, `landing-page-copy` | copywriting-kit | Sergey Skripko | MIT |
| `seo-aeo`, `seo-geo`, `seo-content`, `seo-schema`, `seo-competitor-pages`, `seo-programmatic`, `seo-page` | seo-aeo-geo-ultimate | Oegeyilmaz9 | Apache-2.0 |
| `content-brief`, `on-page-seo`, `ai-visibility`, `internal-linking` | searchfit-seo | SearchFit.ai | MIT |
| `content-creation`, `draft-content`, `brand-review` | marketing (knowledge-work plugins) | Anthropic | Apache-2.0 |

`.agents/CONNECTORS.md` comes from the marketing plugin, because `draft-content` and `brand-review` link to it.

The seo-aeo-geo-ultimate skills refer to suite scripts (`<suite-root>/scripts/...`) that aren't vendored here. The writer agent skips those optional bundle and validation steps.
