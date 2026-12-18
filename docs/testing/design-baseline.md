# KW-101 · Visual baseline

18 December 2026 · a6c8c06. Fresh Chrome headless shell 157, local production build, sample data, default system appearance, DPR 1, 900 CSS pixels high. These are viewport captures with desktop input emulation. No physical device, assistive technology or pixel comparison testing.

| Width | Landing frame | Sample comparison | Library frame |
|---|---|---|---|
|320px|[Home](screenshots/home-320.png)|[Example](screenshots/example-320.png)|[Guest library](screenshots/library-320.png)|
|375px|[Home](screenshots/home-375.png)|[Example](screenshots/example-375.png)|[Guest library](screenshots/library-375.png)|
|768px|[Home](screenshots/home-768.png)|[Example](screenshots/example-768.png)|[Guest library](screenshots/library-768.png)|
|1280px|[Home](screenshots/home-1280.png)|[Example](screenshots/example-1280.png)|[Guest library](screenshots/library-1280.png)|

**Observed** document scroll width equalled viewport width in all 12 captures. This does not rule out clipped content or overflow inside tables. On /my-comparisons, Dark set data-theme to dark and body to #0d2233. Light set light and #f4faf9. System removed the attribute and resolved to #f4faf9. Reload persistence and dark appearance across other routes untested.

## Source reference

- **Brand** — preserve Kribwise spelling, house mark and both frames. app/layout.tsx loads local Inter 400/500/600/700 and Poppins 700. app/type.css uses fluid clamp sizes, body 1–1.1875rem and hero 2.25–4.75rem.
- **Landing and social pages** — app/site-frame.tsx and landing.css use bold Poppins headings, large rounded panels, cream and coloured surfaces and pill actions. Ink #12121b, blue #304ffe, yellow #ffda51, pink #ff79a8 and green #219c70. Retain illustrations and high-contrast accents.
- **Shared library frame** — packages/design-tokens/tokens.css and app/styles.css use a 78rem shell, 12px card radius, borders, 8px primary buttons and 44px action minimums. Light brand #006b60 on canvas #f4faf9, surface #ffffff, text #172b38. Dark brand #5eead4 on #0d2233, surface #173248, text #f4faf9. System follows prefers-color-scheme.
- **Forms and tables** — retain labelled inputs, selects, review checkboxes, inline validation, keyboard focus outline and wizard step indicators. Compare rent, bills, weeks and deposits with text alongside charts. Preserve horizontal scroll and sticky first column for narrow cost tables.
- **Navigation** — marketing header and footer coexist with root masthead, skip link and labelled mobile quick links. Mobile Groups opens demo, root Groups opens private mode. Mobile navigation excludes login, signup, auth return and onboarding.
- **Responsive thresholds** — styles.css includes 480, 540, 640, 700, 800, 850 and 1024px rules and quick navigation at width ≤760 with height ≥440. landing.css includes 360, 380, 480, 850/851 and 1100px. compare/compare.css includes 480, 600, 760 and 900px. Route-specific rules also apply.

Repeat at the same dimensions after font and image loading. Check long labels, table scrolling, focus, bottom navigation overlap, keyboard visibility, chart alternatives and both colour schemes before accepting visual changes.
