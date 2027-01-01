"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const {
  analyzeLog,
  sampleLogs,
  DIAGNOSTIC_RULES,
  MAX_LENGTH,
  MAX_FINDINGS
} = require("../public/assets/diagnostics.js");
const {
  LIVE_URL,
  redactSecrets,
  fenceCode,
  getReportFilename,
  formatDiagnosisMarkdown,
  formatDiagnosisJson,
  formatDiagnosisPlainText,
  getLineRange
} = require("../public/assets/report.js");

const ROOT = path.resolve(__dirname, "..");

test("DIAGNOSTIC_RULES metadata is frozen, unique, and covers 19 rules across 6 categories", () => {
  assert.equal(Object.isFrozen(DIAGNOSTIC_RULES), true);
  assert.equal(DIAGNOSTIC_RULES.length, 19);
  const ids = new Set(DIAGNOSTIC_RULES.map((r) => r.id));
  const categories = new Set(DIAGNOSTIC_RULES.map((r) => r.category));
  assert.equal(ids.size, 19);
  assert.equal(categories.size, 6);
  for (const rule of DIAGNOSTIC_RULES) {
    assert.ok(rule.id && rule.category && rule.label);
  }
});

test("analyzeLog handles empty, whitespace, and non-string inputs", () => {
  assert.deepEqual(analyzeLog(""), { state: "empty" });
  assert.deepEqual(analyzeLog("   \n\t\r\n  "), { state: "empty" });
  assert.deepEqual(analyzeLog(null), { state: "empty" });
  assert.deepEqual(analyzeLog(undefined), { state: "empty" });
  assert.deepEqual(analyzeLog(12345), { state: "empty" });
});

test("analyzeLog enforces MAX_LENGTH boundary", () => {
  const exact = "a".repeat(MAX_LENGTH);
  const over = "a".repeat(MAX_LENGTH + 1);
  assert.equal(analyzeLog(exact).state, "unknown");
  assert.deepEqual(analyzeLog(over), { state: "too-long" });
});

test("all 8 built-in sample logs match expected rules, categories, and line numbers", () => {
  const expectations = {
    import: { id: "unresolved-import", line: 6, title: "Local import could not be resolved" },
    dependency: { id: "unresolved-import", line: 4, title: "Package import could not be resolved" },
    command: { id: "missing-script", line: 3, title: "Build script is missing" },
    lockfile: { id: "lockfile", line: 2, title: "Lockfile needs an update" },
    environment: { id: "environment-variable", line: 3, title: "A required environment variable is missing" },
    ssr: { id: "ssr-browser-global", line: 5, title: "Browser-only global accessed during server rendering" },
    tailwind: { id: "postcss-tailwind", line: 3, title: "Tailwind CSS or PostCSS configuration mismatch" },
    multiple: { id: "typescript", line: 2, title: "TypeScript check failed", additionalCount: 2, relatedCount: 1 }
  };

  for (const [key, expected] of Object.entries(expectations)) {
    const result = analyzeLog(sampleLogs[key]);
    assert.equal(result.state, "matched", `sample "${key}" should match`);
    assert.equal(result.id, expected.id, `sample "${key}" rule id`);
    assert.equal(result.title, expected.title, `sample "${key}" title`);
    assert.ok(result.category, `sample "${key}" category`);
    assert.equal(result.evidence.line, expected.line, `sample "${key}" line number`);
    assert.ok(result.stats && result.stats.totalLines >= expected.line, `sample "${key}" stats`);
    assert.ok(Array.isArray(result.steps) && result.steps.length > 0, `sample "${key}" steps`);
    assert.ok(typeof result.verify === "string" && result.verify.length > 0, `sample "${key}" verify`);
    if (expected.additionalCount !== undefined) {
      assert.equal(result.additional.length, expected.additionalCount);
    }
    if (expected.relatedCount !== undefined) {
      assert.equal(result.related.length, expected.relatedCount);
    }
  }
});

test("all 19 diagnostic rules match representative build errors", () => {
  const cases = [
    ["peer-dependency", "npm error code ERESOLVE\nnpm error ERESOLVE unable to resolve dependency tree"],
    ["lockfile", "YN0028: The lockfile would have been modified by this install"],
    ["runtime-version", "EBADENGINE Unsupported engine: required node >=20"],
    ["missing-script", 'error Couldn\'t find a script named "build".'],
    ["output-directory", 'Error: No Output Directory named "public" found after the Build completed.'],
    ["ssr-browser-global", "ReferenceError: document is not defined"],
    ["hydration-mismatch", "Error: Hydration failed because the initial UI does not match what was rendered on the server."],
    ["nextjs-dynamic-server", "Error: useSearchParams() should be wrapped in a suspense boundary at page \"/search\"."],
    ["postcss-tailwind", "Error: Unknown at rule @tailwind in src/index.css"],
    ["environment-variable", "Error: NEXT_PUBLIC_API_URL environment variable must be set"],
    ["typescript", "Type error: Property 'id' does not exist on type 'User'."],
    ["eslint-error", "  14:7  error  'unusedVar' is assigned a value but never used  no-unused-vars"],
    ["missing-export", "ERR_PACKAGE_PATH_NOT_EXPORTED: Package subpath './foo' is not exported"],
    ["unresolved-import", 'Failed to resolve module specifier "@/components/Button" from "src/App.tsx"'],
    ["unresolved-import", "Cannot find package '@scope/pkg/entry'"],
    ["command-not-found", "'vite' is not recognized as an internal or external command"],
    ["memory", "FATAL ERROR: Ineffective mark-compacts near heap limit Allocation failed - JavaScript heap out of memory"],
    ["disk-watchers", "Error: ENOSPC: System limit for number of file watchers reached"],
    ["git-submodule", "Submodule path 'packages/shared' not initialized"],
    ["syntax-error", "SyntaxError: Unexpected token '<' in src/App.jsx"]
  ];

  const seen = new Set();
  for (const [expectedId, input] of cases) {
    const result = analyzeLog(input);
    assert.equal(result.state, "matched", `expected match for ${expectedId}`);
    assert.equal(result.id, expectedId, `expected id ${expectedId} for: ${input}`);
    seen.add(expectedId);
  }
  assert.equal(seen.size, 19);
});

test("analyzeLog strips ANSI codes/timestamps, tracks stats, and skips wrappers/warnings", () => {
  const log = [
    "[2026-11-23T04:00:00Z] \u001b[33mnpm warn deprecated foo@1.0.0\u001b[0m",
    "12:34:56.789 \u001b[31mBuild failed\u001b[0m",
    "12:34:57.001 \u001b[31mMissing script: \"build\"\u001b[0m",
    'Error: Command "npm run build" exited with 1'
  ].join("\r\n");

  const result = analyzeLog(log);
  assert.equal(result.state, "matched");
  assert.equal(result.id, "missing-script");
  assert.equal(result.evidence.line, 3);
  assert.equal(result.stats.totalLines, 4);
  assert.equal(result.stats.nonEmptyLines, 4);
  assert.equal(result.stats.strippedAnsi, true);
  assert.ok(!result.evidence.text.includes("\u001b["));
});

test("analyzeLog returns unknown fallback and enforces excerpt truncation, dedupe, and MAX_FINDINGS", () => {
  const unknown = analyzeLog([
    "Starting build",
    "npm warn config production",
    "Error: Custom plugin exploded unexpectedly",
    'Error: Command "npm run build" exited with 1'
  ].join("\n"));
  assert.equal(unknown.state, "unknown");
  assert.equal(unknown.evidence.line, 3);

  const longResult = analyzeLog("SyntaxError: " + "x".repeat(700));
  assert.equal(longResult.evidence.text.length, 600);
  assert.ok(longResult.evidence.text.endsWith("…"));

  const multiLog = [
    "src/A.ts(1,1): error TS2322: bad A",
    "src/B.ts(1,1): error TS2322: bad B",
    "src/B.ts(1,1): error TS2322: bad B",
    "src/C.ts(1,1): error TS2322: bad C",
    'Missing script: "build"',
    "ERR_PNPM_OUTDATED_LOCKFILE lockfile out of date",
    "Missing required environment variable: API_KEY",
    "JavaScript heap out of memory",
    "SyntaxError: Unexpected token }",
    "ReferenceError: window is not defined",
    "Hydration failed because server HTML differed",
    "ENOSPC: no space left on device",
    "Submodule path 'vendor/lib' not initialized"
  ].join("\n");

  const multiResult = analyzeLog(multiLog);
  assert.equal(MAX_FINDINGS, 8);
  assert.equal(multiResult.related.length, 2);
  assert.equal(multiResult.additional.length, 7);
  assert.equal(multiResult.omitted, 2);
  assert.equal(multiResult.stats.matchCount, 10);
});

test("redactSecrets masks common credentials while preserving normal log text", () => {
  const raw = [
    "DATABASE_URL=postgres://admin:supersecret@db.example.com:5432/app",
    "Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.payload.sig",
    "Token: ghp_1234567890abcdefghij1234567890",
    "OpenAI key: sk-abcdefghijklmnopqrstuvwx",
    "API_KEY=\"my-private-key-value\"",
    'Could not resolve "./Navbar.jsx" from "src/App.jsx"'
  ].join("\n");

  const redacted = redactSecrets(raw);
  assert.ok(!redacted.includes("supersecret"));
  assert.ok(!redacted.includes("eyJhbGciOiJIUzI1NiJ9"));
  assert.ok(!redacted.includes("ghp_1234567890"));
  assert.ok(!redacted.includes("sk-abcdefghijklmnopqrstuvwx"));
  assert.ok(!redacted.includes("my-private-key-value"));
  assert.match(redacted, /Could not resolve "\.\/Navbar\.jsx" from "src\/App\.jsx"/);
});

test("report helpers generate safe Markdown, JSON, filenames, and plain text", () => {
  assert.equal(fenceCode("plain line", "text"), "```text\nplain line\n```");
  assert.equal(fenceCode("has ``` inside", "text"), "````text\nhas ``` inside\n````");

  const result = analyzeLog('Error: DATABASE_URL=postgres://u:secretpw@host/db\nMissing required environment variable: DATABASE_URL');
  const fixedDate = new Date("2027-01-01T12:00:00Z");

  assert.equal(getReportFilename(result, fixedDate, "md"), "buildclinic-diagnosis-environment-variable-2027-01-01.md");
  assert.equal(getReportFilename(result, fixedDate, "json"), "buildclinic-diagnosis-environment-variable-2027-01-01.json");

  const md = formatDiagnosisMarkdown(result, { date: fixedDate, redact: true });
  assert.ok(md.startsWith("# BuildClinic diagnosis\n"));
  assert.ok(md.includes(LIVE_URL));
  assert.match(md, /- \*\*Secret redaction:\*\* Enabled/);
  assert.match(md, /- \*\*Lines scanned:\*\* 2/);
  assert.match(md, /\*Category: System & environment\*/);

  const json = JSON.parse(formatDiagnosisJson(result, { date: fixedDate, redact: true }));
  assert.equal(json.tool, "BuildClinic by Cellar");
  assert.equal(json.url, LIVE_URL);
  assert.equal(json.redacted, true);
  assert.equal(json.state, "matched");
  assert.equal(json.findings.length, 1);
  assert.equal(json.findings[0].category, "System & environment");

  const secretMulti = analyzeLog("DATABASE_URL=postgres://u:secretpw@host/db\nMissing script: \"build\"");
  const redactedJson = formatDiagnosisJson(secretMulti, { date: fixedDate, redact: true });
  assert.ok(!redactedJson.includes("secretpw"));

  assert.throws(() => formatDiagnosisMarkdown({ state: "empty" }));
  assert.throws(() => formatDiagnosisJson({ state: "empty" }));

  const plain = formatDiagnosisPlainText(result, { redact: true });
  assert.match(plain, /\[System & environment\]/);
  assert.ok(plain.includes(LIVE_URL));
  assert.equal(formatDiagnosisPlainText(null), "");
});

test("getLineRange handles LF, CRLF, CR, empty input, and clamping", () => {
  assert.deepEqual(getLineRange("", 1), { start: 0, end: 0 });
  assert.deepEqual(getLineRange("a\nb\nc", 1), { start: 0, end: 1 });
  assert.deepEqual(getLineRange("a\nb\nc", 2), { start: 2, end: 3 });
  assert.deepEqual(getLineRange("a\nb\nc", 3), { start: 4, end: 5 });
  assert.deepEqual(getLineRange("a\r\nb\r\nc", 2), { start: 3, end: 4 });
  assert.deepEqual(getLineRange("a\rb\rc", 2), { start: 2, end: 3 });
  assert.deepEqual(getLineRange("only", 99), { start: 0, end: 4 });
  assert.deepEqual(getLineRange("a\nb", 0), { start: 0, end: 1 });
});

test("privacy, CSP, CI workflow, and static HTML contracts stay intact", () => {
  const vercel = JSON.parse(fs.readFileSync(path.join(ROOT, "vercel.json"), "utf8"));
  const csp = vercel.headers[0].headers.find((h) => h.key === "Content-Security-Policy")?.value || "";
  assert.match(csp, /connect-src 'none'/);
  assert.match(csp, /script-src 'self'/);
  assert.match(csp, /style-src 'self'/);
  assert.match(csp, /object-src 'none'/);
  assert.equal(vercel.outputDirectory, "public");

  const ci = fs.readFileSync(path.join(ROOT, ".github/workflows/ci.yml"), "utf8");
  assert.match(ci, /node --test/);
  assert.match(ci, /node --check public\/assets\/diagnostics\.js/);

  const html = fs.readFileSync(path.join(ROOT, "public/index.html"), "utf8");
  assert.ok(!/<script(?![^>]*\bsrc=)/i.test(html), "no inline script tags");
  assert.ok(!/\sstyle="/i.test(html), "no inline style attributes");
  assert.ok(html.includes('<link rel="manifest" href="./site.webmanifest">'));
  assert.ok(html.includes(`<link rel="canonical" href="${LIVE_URL}">`));
  assert.ok(html.includes(`<meta property="og:url" content="${LIVE_URL}">`));
  assert.ok(html.includes(`<meta property="og:image" content="${LIVE_URL}cellar-logo.png">`));
  assert.ok(html.includes(`<meta name="twitter:image" content="${LIVE_URL}cellar-logo.png">`));
  assert.ok(html.includes('id="theme-toggle"'));
  assert.ok(html.includes('id="gutter-numbers"'));
  assert.ok(html.includes('id="reset-sample"'));
  assert.ok(html.includes('id="result-loading"'));
  assert.ok(html.includes('id="result-error"'));
  assert.ok(html.includes('id="result-empty"'));
  assert.ok(html.includes('id="rule-catalog"'));
  assert.ok(html.includes('class="quick-guide"'));
  assert.ok(html.indexOf('class="quick-guide"') < html.indexOf("</main>"));

  // Verify canonical live link is consistently implemented across docs and static metadata.
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "public/site.webmanifest"), "utf8"));
  assert.equal(manifest.id, LIVE_URL);
  for (const relPath of [
    "README.md",
    "LIVE.md",
    "CHANGELOG.md",
    "SECURITY.md",
    "public/robots.txt",
    "public/sitemap.xml"
  ]) {
    const content = fs.readFileSync(path.join(ROOT, relPath), "utf8");
    assert.ok(content.includes(LIVE_URL), `${relPath} must reference ${LIVE_URL}`);
  }

  const sampleAttrs = Array.from(html.matchAll(/data-sample="([^"]+)"/g), (m) => m[1]);
  assert.equal(sampleAttrs.length, Object.keys(sampleLogs).length);
  for (const key of sampleAttrs) {
    assert.ok(Object.prototype.hasOwnProperty.call(sampleLogs, key), `unknown sample key: ${key}`);
  }

  for (const match of html.matchAll(/<a[^>]+href="https?:\/\/[^"]+"[^>]*>/gi)) {
    assert.match(match[0], /rel="[^"]*noopener[^"]*"/i, `external link needs rel=noopener: ${match[0]}`);
  }

  const forbiddenRuntimeApis = /\b(?:fetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon|indexedDB|innerHTML|outerHTML|eval\s*\(|document\.write)|\b(?:localStorage|sessionStorage)\s*[.[]/;
  for (const filename of ["diagnostics.js", "report.js", "app.js"]) {
    const src = fs.readFileSync(path.join(ROOT, "public/assets", filename), "utf8");
    assert.ok(!forbiddenRuntimeApis.test(src), `${filename} must not use network, storage, or unsafe DOM APIs`);
  }
});
