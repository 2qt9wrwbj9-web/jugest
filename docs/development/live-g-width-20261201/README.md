# Landscape live G input width — 2026-12-01
Base: production 4684a2627f5eeb9485ad40a9a850811ca83436a3.
Branch: work/live-g-width-20261201. Production deployment not authorized yet.

User screenshot showed truncated normal-game count. User preferred extending the input left into the unused gap, without changing counter or result widths. Localized CSS-only fix: use grid with max-content label and remaining-width input, 3px gap, reduced horizontal container padding, explicit full-width sizing, remove native number spinners, 16px tabular digits. No changes to calculation, inputs' data contract, event handlers, chart, other layouts or persistence.

Isolated production-shaped Chromium tests at 667×375, 844×390 (48/48/21 simulated safe insets), 874×402 (62/62/21 simulated safe insets), 932×430. Four values per screen: 1, 2711, 9999, 12345. All 16 number-width and value checks pass, and surrounding counter/result panel rectangles unchanged compared with previous G styles. Screenshots /tmp/jugest-live-g-width. Real Safari and keyboard not tested. Test helper reverses only the exact reviewed CSS suffix before legacy source protection checks. No production changes.
