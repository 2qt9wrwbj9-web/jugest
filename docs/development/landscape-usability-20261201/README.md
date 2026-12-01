# Landscape usability v3 — 2026-12-01

Base: production 39b6eb99c3afda441e61629e998095ef6d07e0e2.
Branch: work/landscape-usability-20261201. Not approved for production deployment yet.

Design Foundry task-first refinement based on the independent visual/geometry audit in /tmp/jugest-ux-audit-20261201 (62 screen/state captures, synthetic 48 machines × 30 days).
- Store data: date, period, search, machine and density controls in one row at 640–999 CSS px; table spans the content width. Totals and machine breakdown remain below via scrolling. No changed color thresholds, data or filtering rules.
- Live judgement: small/BIG/REG evidence groups independently scroll and the first counter in each can be operated immediately. Counter buttons at least 44×44 CSS px. Existing result, context and record action remain.
- Compare: compact editable row and full four numeric fields; remove duplicate add-button presentation in landscape only. Existing ranking and deletion confirmation untouched.
- Group judgement: compact summary of all three relative data-fit comparisons. Reuses comparisonText, with ratio-focused summary and full percent/ratio/details retained below. No independent probability calculation or new evidence. Severe warnings retained.
- Single judgement: primary action outside input scroll area; invalid inputs retain access to errors.
- Record editing: basic and financial inputs side by side, sticky save/cancel; all fields, optional correction, tags and memo remain reachable.

Final task-based Chromium tests at 667×375, 874×402, 932×430: all passed. Visible matrix heights 187, 214, 242 px respectively (prior measured matrix heights 68 and 95 px at the first two widths). Five existing mobile landscape tests pass. Portrait/desktop 29 visits × four widths (320, 390, 430, 1440) pass. Root 83/83, VPS 570/570, 1152 full judgement outputs exact parity. One intermediate parallel-running browser trial failed on rotation at 915 px; final five-size rerun passed without changing that assertion. No real Safari or keyboard/safe-area device validation. Dense parallel input rows, additional counters, record fields and full group report still need internal/workspace scrolling. Store summary below matrix is a deliberate tradeoff; no claim of fully scroll-free workflow. PIA and unrelated screens not specifically redesigned. Captures /tmp/jugest-ux-v3-task and intermediate audit /tmp/jugest-ux-v3-refined.
No production changes. CSS and pure group report presentation only; exact approved edits reversed before legacy source-protection checks, no engine or persistence changes.
