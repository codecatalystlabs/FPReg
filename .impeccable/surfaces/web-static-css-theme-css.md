---
version: 1
slug: "web-static-css-theme-css"
primary_target: "web/static/css/theme.css"
related_targets: ["web/templates/partials.html","web/templates/dashboard.html","web/static/css/visuals.css","web/static/js/visuals.js","web/static/css/filters.css","web/static/js/filters.js","web/templates/audit_logs.html","web/static/js/audit.js"]
---

# Surface brief: app shell and all authenticated screens

Scope: every template in `web/templates` through `web/static/css/theme.css`; the dashboard is rebuilt in `dashboard.html` and `web/static/js/dashboard.js`. Mode: Operate.
Audience and job: facility staff recording family planning visits on PCs, tablets and phones; reviewers and MoH admins checking submissions and the monthly report.
Constraints: Public Sans everywhere; Facebook-like blue; no colour on the navigation bar (owner, 2026-11-29). Keep screens and behaviour of the 23 Nov 2026 redesign outside the dashboard.
Unresolved: owner sign-off on this revision; DESIGN.md is written after sign-off. The independent finish review has not run.

## Direction contract

THESIS: Blue is spent on what you act on and what today looks like, never on chrome. Refuses both the coloured app bar and the grey screen with one accent.

OWN-WORLD: #F0F2F5 canvas with header and sidebar sitting directly on it; white cards lifted by a single 1px shadow, no borders; #0866FF for primary actions, the active nav disc and the dashboard Today card; round icon discs, pill chips and segmented filters; Public Sans 400 to 700.

STORY: Staff see today's count first, how the fortnight has gone, which methods were provided, and can reach any client from the header search.

FIRST VIEWPORT: Left navigation 240px on the canvas; header row with title, search pill, facility chip and New entry. Dashboard: blue Today card (count, new/revisit split) beside a 14-day stacked column chart; below, a "Service statistics" section whose period slicer scopes four KPI cards and the charts under it (trend line, sex donut, age group columns, method bars, counseling bars, HTS columns, facility bars for multi-facility roles), then today's latest entries.

DASHBOARD VISUALS (owner, 2026-11-29): charts "must look exactly as powerbi visuals". Inside the app's cards every chart follows Power BI's default theme: data colours #118DFF, #12239E, #E66C37, #6B007B; inks #252423 and #605E5C; regular-weight 16px titles; legend title plus round markers; dotted gridlines; flat square marks with 20% inner padding; outside donut labels with leader lines; white tooltip; tile slicer with a dark selected tile; centred card callouts. Visit type keeps blue (new users) and navy (revisits) in every visual. Typeface stays Public Sans (`--pbi-font`). The Today card keeps the brand blue.

LIST PAGES (owner, 2026-11-29: "a reusable module for advanced filters ... reuse it anywhere"): Submissions, Audit logs, Users and Facilities mount FilterKit. One toolbar shape everywhere: pill search (typing offers matching filters), date button, optional segmented quick choice, Filters (drawer with live count; F opens it), Views (saved views, copy link). Active filters are blue pill chips; a chip's label reopens its control. Audit log rows open in place to a Before/After table and the request details; under 768px each audit entry is a stacked block instead of a table row.

FORM: Brief-pinned direction (the owner picked variation A, Facebook's product language, then removed the colour bar). seed:a2688840ee026352

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
