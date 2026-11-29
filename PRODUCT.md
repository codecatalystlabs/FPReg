# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Facility staff** (nurses, midwives, records assistants; roles `facility_user`, `facility_admin`) record each family planning visit. Confirmed by the owner on 2026-11-29: data entry happens on an even mix of facility PCs and tablets or phones, so every screen has to work with a mouse and keyboard and with touch.
- **Reviewers and district biostatisticians** check submissions and the monthly report for their facilities or district.
- **Ministry of Health superadmins** manage facilities, users and audit logs, and push monthly aggregates to DHIS2.

## Product Purpose

A digital version of the Uganda Ministry of Health HMIS MCH 007 Integrated Family Planning Register (print version July 2024). Staff capture one register row per client visit; the system assigns client numbers, applies the paper form's skip logic, and aggregates entries into the monthly family planning report that is synced to DHIS2. Success is a complete, correct register entry captured quickly, and a monthly report that matches the register.

## Positioning

It mirrors the official paper register column for column (the entry form cites the register's column numbers), so staff trained on the paper form can use it without relearning the data model, and its monthly totals map directly onto the national DHIS2 dataset.

## Operating Context

- Entry form sections follow the paper register: visit information, client information, visit type and history, counselling, FP methods provided, post-pregnancy FP, LARC removal, other services, referral and remarks.
- Client identifiers: facility-prefixed client numbers (for example `DHC261117008`), National ID numbers (NIN), phone numbers. These are read aloud, copied and searched, so digits and letters must not be confusable.
- Monthly report: methods by visit type (new users, revisits) by age group (<15, 15-19, 20-24, 25-49, 50+).
- Age is recorded as one of those age groups, chosen from a dropdown on the entry form (owner, 2026-11-29); female clients stop at 25-49. Entries captured earlier with an exact age keep it and were given their group. The list lives in `App.AGE_GROUPS` (web) and `models.AgeGroups` (server).
- The client's name is optional on the entry form (owner, 2026-11-29). Screens show "Name not recorded" and identify such entries by client number.
- List pages (Submissions, Audit logs, Users, Facilities) share one filter module, FilterKit (`web/static/js/filters.js`, `web/static/css/filters.css`): search with type-to-filter suggestions, date presets, removable chips, a drawer with a live count, saved views and paging, all kept in the URL. New list pages should describe their filters to it rather than build their own.
- Audit log: every sign-in, record view, create, update, delete, account change and DHIS2 sync is logged with who, when, where from and, for changes, each field's old and new value. A superadmin sees everything, a district biostatistician their district, a facility admin their own facility.
- DHIS2 sync is triggered manually per facility and month.
- A separate React Native app in `mobile/` exists; this document covers the web app in `web/`.

## Capabilities and Constraints

- Go (Gin) server renders HTML templates in `web/templates`; Bootstrap 5.3 base, vanilla JS, no build step.
- Fonts and icons are self-hosted under `web/static` so the app works without third-party font CDNs.
- `BASE_PATH` lets the app run under a sub-path behind a reverse proxy; asset URLs must honour it.
- Role-based visibility is applied client-side through `admin-only`, `superadmin-only` and related classes.
- The official Ministry of Health seal ("MOH Logo - New", supplied by the owner on 2026-11-29) is the brand mark: `web/static/img/moh-logo-*.png`, used in the sidebar, the mobile top bar, the sign-in page and the favicon. Still undecided: whether a Ministry colour standard must be applied.

## Brand Commitments

- Product name in the UI: "FP Register"; formal name "HMIS MCH 007 Integrated Family Planning Register"; footer attribution "Ministry of Health · Uganda".
- Colour: the owner asked on 2026-11-29 for "a very nice blue color like the facebook color" with "a proper theme" (this replaced an earlier request for a green theme made the same day). Of two variations shown, the owner chose the bright one ("A is better").
- The owner does not want colour on the navigation bar: no coloured header or sidebar band (2026-11-29).
- Typeface: Public Sans for the entire platform, at the owner's request (2026-11-29).
- Dashboard charts: the owner asked on 2026-11-29 for more charts that "must look exactly as powerbi visuals". Charts follow Power BI's default theme (its data colours, regular-weight titles, round legend markers, dotted gridlines, flat square marks, white tooltip) inside the app's own cards, and keep Public Sans. Styles are in `web/static/css/visuals.css`, drawing code in `web/static/js/visuals.js`.

## Evidence on Hand

- Seeded demo data in the local database (demo health centres II, III and IV, sample registrations, sample users).
- `dhis2_mapping.csv` and `internal/service/dhis2_mapping_official.csv` for the DHIS2 dataset mapping.
- Sign-in background photograph: a Reproductive Health Uganda community health worker with a young mothers' group in Apac (2014), by Jonathan Torgovnik/Getty Images/Images of Empowerment, CC BY-NC 4.0, full model release (`web/static/img/login-bg-*.webp`; source: imagesofempowerment.org, image `full_release_rhu_2079`). The on-page credit is a licence requirement and must stay; the licence allows non-commercial use only.
- No other photography, and no testimonials or usage statistics. Do not invent them.

## Product Principles

1. The register is the source of truth: labels, order and codes follow HMIS MCH 007.
2. Entry speed and accuracy beat visual novelty; a nurse should finish a visit record without hunting.
3. Numbers must be unambiguous: identifiers and counts are always easy to read and compare.
4. One interface for PC, tablet and phone; nothing depends on hover or a wide screen.
5. Show data state honestly: empty, loading, error and sync status are always visible.

## Accessibility & Inclusion

WCAG 2.1 AA contrast, full keyboard operation, labelled controls, visible focus, touch targets of at least 44px on touch devices, and `prefers-reduced-motion` respected.
