# Mobile landscape analysis layout (2026-12-01)

Base: d98d591696ce4c428e5356ab6564cb37eac6526c. No production deployment.

- Touch-capable landscape viewport, 568–999 CSS px wide, height <=500: left rail, safe-area-aware compact header, enlarged matrix viewport and right-side cell detail. Navigation retains 44px tap targets and scrolls when necessary.
- From 640px: individual judgement and comparison become two-column; parallel/group judgement uses input/output wrappers, rendered as display:contents outside landscape. Input values and results remain unchanged on viewport rotation. Smaller viewports keep single-column content. >=1000px retains existing desktop layout.
- Right-side matrix detail is an overlay, not a permanent split pane. Both columns use normal page scrolling. No engine, data collection, persistence, or forecast changes.
- Chromium mobile emulation: 667x375, 812x375, 844x390, 915x412, 932x430, all five complete scenario tests pass (judgement, rotation, invalidation, parallel/group, comparison, heatmap, navigation). No page errors or external requests. Portrait/desktop regression: 320,390,430,1440 widths, 29 screen visits each, all pass. Logs retained here. Captures stored under /tmp/jugest-landscape-release-evidence on VPS.
- Root suite 83/83 and VPS suite 570/570 passed on initial implementation; final CSS refinement retested with browser and preservation checks. Safari/WebKit and actual iOS notch/keyboard/rotation are not verified; isolated VPS lacks required WebKit libraries. Do not install system libraries or deploy without separate approval.
