<div align="center">

<img src="public/cellar-logo.png" width="72" height="72" alt="BuildClinic by Cellar logo">

# BuildClinic by Cellar

**Find the error. Fix the build.**

A zero-dependency, browser-only deployment log checker for React, Next.js, Vite, and Vercel build failures.

[Launch Live App](https://buildclinic.vercel.app/) · [Features](#features) · [Supported Rules](#supported-diagnostic-rules) · [Run Locally](#run-locally) · [Privacy & Security](#privacy--security-model) · [Report an Issue](https://github.com/suryandugy-glitch/buildclinic/issues)

</div>

---

Cellar builds focused tools that help developers diagnose and resolve problems across their software stack. **BuildClinic** is the first: paste a raw build log, drop a `.log`/`.txt` file, or load a sample scenario to pinpoint the exact failing line, follow step-by-step repair instructions with copyable shell commands, redact likely secrets, and export a clean Markdown or JSON diagnosis—**all strictly inside your browser tab**.

| At a glance | Value |
| --- | --- |
| **Live production URL** | [https://buildclinic.vercel.app/](https://buildclinic.vercel.app/) |
| **Source & issues** | [github.com/suryandugy-glitch/buildclinic](https://github.com/suryandugy-glitch/buildclinic) |
| **Stack** | Pure static HTML, CSS, and vanilla JavaScript (zero runtime dependencies, zero build step) |
| **Diagnostic engine** | 19 ordered rules across 6 categories (up to 8 distinct findings per check, 2 related lines each) |
| **Input limits** | 250,000 characters max (`MAX_LENGTH`); file picker rejects files larger than 1,000,000 bytes (`MAX_LENGTH × 4`) and binary files containing null bytes (`\0`) |
| **Privacy model** | Zero network calls (`connect-src 'none'`), zero analytics, zero cookies or browser storage |
| **Verification** | 19 built-in `node:test` tests + syntax checks via GitHub Actions CI |
| **License** | [MIT](LICENSE) © 2026 Suryandu Ganguly |

---

## Why BuildClinic?

Build failures on CI/CD hosts often bury the real error behind hundreds of lines of install noise, ANSI escape codes, timestamps, and generic wrappers like `Command "npm run build" exited with 1`. BuildClinic strips the noise locally in milliseconds so you can:

- **Skip straight to the cause** instead of scrolling raw logs manually.
- **Avoid leaking secrets**—nothing is uploaded, and likely tokens/passwords are redacted by default when copying or downloading reports.
- **Share structured fixes** in pull requests, Slack, or GitHub issues via Markdown, JSON, plain-text copy, or print-to-PDF.

---

## How it works

```mermaid
flowchart LR
    A["Input: Paste, Drop/Open .log/.txt, or Sample"] --> B["Validate UTF-8 & Size\n(≤ 250,000 chars)"]
    B --> C["Normalize Lines\nStrip ANSI & Timestamps"]
    C --> D["Skip Wrappers & Warnings\nTrack Generic Fallback"]
    D --> E["Match 19 Ordered Rules\n(6 Categories)"]
    E --> F["Group & Cap\n(≤ 8 Matches, ≤ 2 Related Lines)"]
    F --> G["Render Diagnosis\nGutter Highlight + Fix Recipes"]
    G --> H["Redact Secrets (Optional, ON)\nCopy · .md · .json · Print"]
```

1. **Line normalization:** Splits on `\r\n`, `\n`, or `\r`, strips ANSI escape sequences (recording whether ANSI codes were removed), and strips leading ISO/clock timestamps.
2. **Noise filtering:** Skips empty lines, `Running "..."` banners, package-manager warnings (`npm`/`pnpm`/`yarn warn`), and wrapper messages (`Build failed`, `Failed to compile.`, `Command ... exited with 1`), while saving the first meaningful generic failure line as a fallback when no specific rule matches.
3. **Rule evaluation:** Runs all 19 rules in deterministic priority order per line. For `unresolved-import`, findings are keyed per missing specifier so multiple broken imports appear separately; other rules group duplicate hits under one finding with up to 2 distinct related-line excerpts.
4. **Safe output:** Long excerpts are truncated at 600 characters with an ellipsis (`…`). Every DOM node is built with `document.createElement` and `textContent`—never `innerHTML`.

---

## Features

### Diagnosis & editor
- **19 diagnostic rules across 6 categories** with category tags, matched line numbers, step-by-step repair instructions, copyable shell commands, and verification steps.
- **Synced line-number gutter** aligned beside the `<textarea wrap="off">` editor, scrolling in lockstep with a highlighted band on the active error line.
- **Show in log** jumps straight to any matched or related line (handling LF, CRLF, and CR offsets accurately), selects the exact line, centers it vertically, highlights it in the gutter, and pulses the editor border (respecting `prefers-reduced-motion`).
- **Live telemetry** showing `lines · characters` in the editor footer, plus `lines scanned`, local execution time (`ms`), and an `ANSI codes stripped` indicator in the diagnosis header.
- **Drag-and-drop & file picker** for single UTF-8 `.log` or `.txt` files with drag-depth-safe visual highlighting and clear validation for multi-file drops, binary files, oversized files, and read errors.

### Samples & UI states
- **8 built-in interactive samples** with `aria-pressed` state tracking and a **Reset sample** action that unlocks whenever you edit a loaded sample—restoring the original text verbatim and re-running analysis.
- **Dedicated empty, loading, error, and diagnosis views** managed cleanly with `aria-busy` transitions and stale-request cancellation (editing or clearing cancels any in-flight file read or queued analysis frame).
- **Dynamic rule catalog** rendered straight from `DIAGNOSTIC_RULES` under **Supported errors → View full rule catalog**, ensuring documentation inside the UI never drifts from the engine.
- **Startup resilience:** If a local script fails to load, the UI disables form controls and displays a clear recoverable error panel instead of throwing an uncaught exception.

### Privacy-first exports
- **Secret redaction enabled by default** (`Redact likely secrets on copy / download`) across copied text, `.md`, and `.json` exports.
- **Structured Markdown (`.md`)** reports with dynamic code-fence sizing (logs containing triple backticks never break the output).
- **Structured JSON (`.json`)** reports ready for tooling, scripts, or issue templates.
- **Plain-text clipboard copy** using the Clipboard API with an automatic legacy `execCommand("copy")` fallback when unavailable (such as on `file://` URLs).
- **Per-command copy buttons** on every shell snippet inside repair steps.
- **Clean `@media print` stylesheet** that strips chrome, hero art, and input controls so browser print/Save-as-PDF produces a crisp report.

### Accessibility & responsive polish
- **Light & dark mode with zero storage:** Automatically matches `prefers-color-scheme: dark` and includes an in-memory **Dark / Light** toggle in the header that updates `<meta name="theme-color">` without writing to `localStorage` or cookies.
- **Complete keyboard navigation & focus rings:** Skip link targeting `#workspace`, high-contrast `:focus-visible` outlines across every control, disclosure, and scrollable `<pre tabindex="0">` command block, and `Escape` to collapse a focused `<details>` element and restore focus to its `<summary>`.
- **Live regions & error semantics:** Polite `role="status"` announcements for input/action feedback, `aria-busy` during checks/file reads, and `aria-invalid="true"` on invalid submissions.
- **Responsive breakpoints** (`940px`, `710px`, `480px`, `370px`): 3-col desktop → 2-col tablet → 1-col mobile coverage grid, `16px` mobile textarea font size to prevent iOS auto-zoom, larger mobile touch targets, non-clipping hero artwork, and coarse-pointer keyboard-hint hiding.

---

## Built-in sample scenarios

All 8 sample buttons live directly beneath the editor:

| Button label | Sample key | Matched rule ID | Matched line | Demonstrates |
| --- | --- | --- | :---: | --- |
| **Broken import** | `import` | `unresolved-import` | 6 | Case-sensitive relative path error (`./Navbar.jsx`) |
| **Missing package** | `dependency` | `unresolved-import` | 4 | Missing npm dependency (`axios`) |
| **Build script** | `command` | `missing-script` | 3 | Missing `build` script in `package.json` |
| **Stale lockfile** | `lockfile` | `lockfile` | 2 | `ERR_PNPM_OUTDATED_LOCKFILE` frozen install failure |
| **Missing variable** | `environment` | `environment-variable` | 3 | Missing `DATABASE_URL` during page data collection |
| **SSR error** | `ssr` | `ssr-browser-global` | 5 | `ReferenceError: window is not defined` during `next build` |
| **Tailwind v4** | `tailwind` | `postcss-tailwind` | 3 | Tailwind v3 → v4 `@tailwindcss/postcss` plugin change |
| **Multiple errors** | `multiple` | `typescript` (+2) | 2 | Multi-finding view with related line (`line 3`), `missing-export` (`line 4`), and `ssr-browser-global` (`line 5`) |

---

## Supported diagnostic rules

The engine evaluates **19 rules across 6 categories** in priority order (first matching rule per line wins):

| Category | Count | What is covered |
| --- | :---: | --- |
| **Imports & packages** | 4 | Peer dependency conflicts (`ERESOLVE`), stale lockfiles, missing exports, unresolved local/alias & package imports |
| **Frameworks & SSR** | 3 | Server-side browser globals (`window`, `document`, `localStorage`, etc.), hydration mismatches, Next.js static prerender & `useSearchParams()` Suspense |
| **Styling & tooling** | 1 | Missing `tailwindcss`, Tailwind v4 `@tailwindcss/postcss` migration errors, `@tailwind` syntax errors |
| **Build settings** | 4 | Node.js engine mismatches (`EBADENGINE`), missing scripts, missing output directories, missing executables/commands |
| **Code & linters** | 3 | TypeScript compiler errors (`error TS####:`, `Type error:`), fatal ESLint rule/config errors, syntax & JSX parsing errors |
| **System & environment** | 4 | Missing environment variables, JS heap out-of-memory limits, disk/watcher `ENOSPC` limits, Git submodule failures |

<details>
<summary><strong>View all 19 rules in exact evaluation order</strong></summary>

| # | Rule ID | Category | Pattern label |
| :---: | --- | --- | --- |
| 1 | `peer-dependency` | Imports & packages | Peer dependency conflicts (`ERESOLVE`) |
| 2 | `lockfile` | Imports & packages | Stale or out-of-sync lockfiles |
| 3 | `runtime-version` | Build settings | Node.js engine version mismatches |
| 4 | `missing-script` | Build settings | Missing `package.json` build scripts |
| 5 | `output-directory` | Build settings | Missing deployment output directory |
| 6 | `ssr-browser-global` | Frameworks & SSR | SSR browser-global reference errors |
| 7 | `hydration-mismatch` | Frameworks & SSR | React / Next.js hydration mismatches |
| 8 | `nextjs-dynamic-server` | Frameworks & SSR | Next.js static prerender & Suspense errors |
| 9 | `postcss-tailwind` | Styling & tooling | Tailwind CSS & PostCSS plugin errors |
| 10 | `environment-variable` | System & environment | Missing required environment variables |
| 11 | `typescript` | Code & linters | TypeScript compiler errors (`TS####`) |
| 12 | `eslint-error` | Code & linters | Fatal ESLint rule & config errors |
| 13 | `missing-export` | Imports & packages | Missing named/default module exports |
| 14 | `unresolved-import` | Imports & packages | Unresolved local & package imports |
| 15 | `command-not-found` | Build settings | Missing build executables / commands |
| 16 | `memory` | System & environment | JavaScript heap out-of-memory errors |
| 17 | `disk-watchers` | System & environment | Disk space & file watcher limits (`ENOSPC`) |
| 18 | `git-submodule` | System & environment | Git submodule initialization failures |
| 19 | `syntax-error` | Code & linters | Syntax & JSX parsing errors |

</details>

---

## Privacy & security model

BuildClinic is intentionally designed so sensitive CI/CD logs never leave the user's machine. See [SECURITY.md](SECURITY.md) for responsible disclosure via GitHub Security Advisories.

### Enforced HTTP headers ([`vercel.json`](vercel.json))

| Header | Value | Why it matters |
| --- | --- | --- |
| `Content-Security-Policy` | `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'none'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'` | Blocks all outbound `fetch`/XHR/WebSocket calls (`connect-src 'none'`), inline scripts/styles, external images/fonts, framing, and form submissions |
| `Referrer-Policy` | `no-referrer` | Prevents referrer URL leakage on outbound link clicks |
| `X-Content-Type-Options` | `nosniff` | Prevents MIME-type sniffing |

### Secret redaction (on copy / download)

When **Redact likely secrets on copy / download** is checked (default: **on**), `redactSecrets()` in `public/assets/report.js` replaces matched values with `[REDACTED]` locally before export:

| Pattern class | Examples masked |
| --- | --- |
| URL credentials | `postgres://user:pass@host/db`, `https://user:pass@host`, `mysql://`, `mongodb+srv://`, `redis://`, `amqp://` |
| Bearer tokens | `Authorization: Bearer <token>` |
| Known provider tokens | `ghp_…`, `gho_…`, `ghu_…`, `ghs_…`, `ghr_…`, `github_pat_…`, `sk-…`, `AKIA…`, `AIza…`, `xox[baprs]-…` |
| Secret key assignments | `SECRET`, `TOKEN`, `PASSWORD`, `PASSWD`, `API_KEY`, `AUTH_KEY`, `PRIVATE_KEY`, `CLIENT_SECRET`, `DATABASE_URL` (bare or prefixed, `=` or `:`) |

> [!NOTE]
> Redaction is conservative and best-effort to avoid mangling file paths and package names. Always review exported reports before posting them publicly. The raw text inside your editor is never altered.

---

## Export formats

Downloaded reports use sanitized UTC-dated filenames:

```text
buildclinic-diagnosis-<rule-id-or-no-match>-<YYYY-MM-DD>.md
buildclinic-diagnosis-<rule-id-or-no-match>-<YYYY-MM-DD>.json
```

Object URLs are revoked after 10 seconds inside `try/catch` cleanup, and download errors surface cleanly inline with guidance to use **Copy diagnosis** instead.

### Example JSON report shape

```json
{
  "tool": "BuildClinic by Cellar",
  "url": "https://buildclinic.vercel.app/",
  "state": "matched",
  "generated": "2027-01-01T12:00:00.000Z",
  "redacted": true,
  "privacy": "Analyzed locally in the browser; no log data was uploaded.",
  "totalMatches": 1,
  "omitted": 0,
  "stats": {
    "totalLines": 7,
    "nonEmptyLines": 7,
    "strippedAnsi": false,
    "matchCount": 1
  },
  "findings": [
    {
      "id": "unresolved-import",
      "category": "Imports & packages",
      "title": "Local import could not be resolved",
      "explanation": "The build could not locate ./Navbar.jsx from src/App.jsx.",
      "evidence": { "line": 6, "text": "Could not resolve \"./Navbar.jsx\" from \"src/App.jsx\"" },
      "related": [],
      "steps": [{ "title": "...", "text": "...", "code": "..." }],
      "verify": "..."
    }
  ]
}
```

---

## Keyboard shortcuts & controls

| Key / Control | Action |
| --- | --- |
| <kbd>Tab</kbd> (from page load) | Reveals the **Skip to log checker** link to jump straight to `#workspace` |
| <kbd>Ctrl</kbd> + <kbd>Enter</kbd> (<kbd>⌘</kbd> + <kbd>Enter</kbd> on macOS) | Submits the build log while focus is inside the editor |
| <kbd>Escape</kbd> | Closes a focused `<details>` panel (additional finding, rule catalog, or Quick guide) and returns focus to its `<summary>` |
| **Reset sample** | Restores the currently loaded sample verbatim after edits and re-runs diagnosis |
| **Clear** | Empties the editor, clears sample selection, resets the gutter and diagnosis panel, and returns focus to the editor |
| **Dark / Light** | Switches theme in memory without writing to browser storage |

---

## Run locally

BuildClinic requires no `npm install` or build step. Serving over `http://localhost` (instead of `file://`) enables the full Clipboard API.

**Option 1 — Python 3** (use `py` on Windows if `python` is unavailable):

```bash
python -m http.server 8000 --directory public
```

Open `http://localhost:8000`.

**Option 2 — Node.js:**

```bash
npx serve public
```

**Option 3 — Direct open:** Double-click `public/index.html` in any modern browser. Diagnosis, line jumping, downloads, and the legacy clipboard fallback all work offline.

---

## Verification & CI

### 1. Syntax checks

```bash
node --check public/assets/diagnostics.js
node --check public/assets/report.js
node --check public/assets/app.js
```

### 2. Automated test suite (zero dependencies, built-in `node:test`)

```bash
node --test --test-reporter=spec
```

The **19 automated tests** across [`tests/diagnostics.test.js`](tests/diagnostics.test.js) and [`tests/app.test.js`](tests/app.test.js) verify:

- `DIAGNOSTIC_RULES` integrity (frozen, 19 unique IDs across 6 categories).
- All 19 diagnostic rules and all 8 built-in samples (rule IDs, categories, titles, line numbers, related/additional matches, stats).
- Boundary conditions: empty/non-string input, `MAX_LENGTH` (`250,000`), excerpt truncation (`600`), related-line deduplication (`≤ 2`), `MAX_FINDINGS` (`8`), ANSI/timestamp stripping, and wrapper/warning skipping.
- Secret redaction (positive & negative cases), dynamic Markdown code fences, JSON schema validity, sanitized filenames, plain-text copy output, and LF/CRLF/CR `getLineRange`.
- Static contracts: strict CSP in `vercel.json`, zero inline `<script>` / `style=`, no forbidden runtime APIs (`fetch`, `XMLHttpRequest`, `WebSocket`, `sendBeacon`, `indexedDB`, `localStorage.`, `sessionStorage.`, `innerHTML`, `outerHTML`, `eval`, `document.write`), `rel="noopener"` on external links, manifest link, CI workflow, and consistent `https://buildclinic.vercel.app/` URL across all docs and static metadata.
- Simulated DOM UI flows: empty/loading/error transitions, dynamic rule catalog hydration, sample edit & reset, in-memory theme toggle, gutter line sync & highlight, CRLF **Show in log** selection, `.md`/`.json` redacted downloads & error recovery, legacy copy fallback, `Escape` closing disclosures, async file read errors/stale-read cancellation, and missing-module fallback.

### 3. GitHub Actions workflows

- [`.github/workflows/ci.yml`](.github/workflows/ci.yml) — Validates `vercel.json` and `public/index.html`, runs `node --check` on all 3 browser scripts, and executes `node --test --test-reporter=spec` on Node.js 22.
- [`.github/workflows/quality.yml`](.github/workflows/quality.yml) — Verifies required static entry points, Cellar branding, and live URL presence in `README.md`.

### 4. Manual browser QA checklist

1. Start a local server and visit `http://localhost:8000`.
2. Toggle **Dark** / **Light** mode in the header and confirm contrast in both editor/gutter and diagnosis cards.
3. Tab from the top of the page: verify **Skip to log checker** appears, every control shows a visible focus ring, and `Ctrl+Enter` / `⌘+Enter` runs the check.
4. Test **SSR error**, **Tailwind v4**, and **Multiple errors**; expand additional findings, click **Show in log**, and confirm gutter highlight aligns with the selected line.
5. Edit a line in any loaded sample, confirm **Reset sample** enables, click it, and verify the original sample is restored and re-checked.
6. Paste `API_KEY=demo123` with a known error, keep **Redact likely secrets on copy / download** enabled, download `.md` and `.json`, and confirm `demo123` is replaced with `[REDACTED]`.
7. Resize to ~375px width to verify single-column mobile layout, `16px` editor font size, and non-clipping header/hero artwork.
8. Inspect browser **Print Preview** to confirm only the diagnosis report prints cleanly.
9. Confirm DevTools **Network** and **Application → Storage** show zero external requests and zero stored data.

---

## Deploy to Vercel

1. Sign in to Vercel and select **Add New → Project**.
2. Import this repository with the repository root unchanged.
3. [`vercel.json`](vercel.json) configures a static deployment (`framework: null`, `buildCommand: ""`, `outputDirectory: "public"`) and attaches all security headers automatically.
4. No environment variables are required.

Useful Vercel references: [Git deployments](https://vercel.com/docs/git) · [Build configuration](https://vercel.com/docs/builds/configure-a-build) · [Custom domains](https://vercel.com/docs/domains/set-up-custom-domain)

---

## Repository structure

```text
buildclinic/
├── .github/workflows/
│   ├── ci.yml                # Syntax checks + node:test suite
│   └── quality.yml           # Entry-point, branding, and live-link check
├── public/
│   ├── assets/
│   │   ├── app.js            # UI controller, gutter, theme, exports, recovery
│   │   ├── diagnostics.js    # 19-rule engine, metadata, and 8 sample logs
│   │   ├── report.js         # Redaction, .md/.json/text exports, line ranges
│   │   └── styles.css        # Light/dark tokens, responsive grid, print CSS
│   ├── cellar-logo.png       # Cellar / BuildClinic icon
│   ├── index.html            # Semantic layout, SEO/OG metadata, UI shells
│   ├── robots.txt            # Crawler directives pointing to sitemap.xml
│   ├── site.webmanifest      # Web app manifest with canonical app ID
│   └── sitemap.xml           # XML sitemap for https://buildclinic.vercel.app/
├── tests/
│   ├── app.test.js           # DOM-harness tests for interactive UI flows
│   └── diagnostics.test.js   # Rule, report, redaction, CSP, and link tests
├── .gitignore                # Ignores .vercel/ and .env*
├── CHANGELOG.md              # Release history
├── LICENSE                   # MIT License
├── LIVE.md                   # Canonical production URL record
├── README.md                 # You are here
├── SECURITY.md               # Privacy summary & advisory reporting guide
└── vercel.json               # Static deploy config & strict CSP headers
```

---

## Contributing & license

- Open an issue or pull request on [GitHub](https://github.com/suryandugy-glitch/buildclinic). Keep changes dependency-free, preserve the browser-only privacy model and CSP, and run `node --test` plus the `node --check` commands before submitting.
- See [CHANGELOG.md](CHANGELOG.md) for release notes, [LIVE.md](LIVE.md) for the canonical deployment link, and [SECURITY.md](SECURITY.md) for reporting security issues privately.
- Released under the [MIT License](LICENSE) © 2026 Suryandu Ganguly.
