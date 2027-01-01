(function (root) {
  "use strict";

  const MAX_LENGTH = 250000;
  const MAX_FINDINGS = 8;

  const CATEGORIES = {
    IMPORTS: "Imports & packages",
    FRAMEWORKS: "Frameworks & SSR",
    STYLING: "Styling & tooling",
    BUILD: "Build settings",
    CODE: "Code & linters",
    SYSTEM: "System & environment"
  };

  function importIssue(match) {
    const specifier = match[1];
    const importer = match[2];
    if (/^(?:\.{1,2}\/|\/|~\/|@\/|#)/.test(specifier)) {
      const relative = /^\.{1,2}\//.test(specifier);
      return {
        title: "Local import could not be resolved",
        explanation: "The build could not locate " + specifier + (importer ? " from " + importer : "") + ".",
        steps: [
          {
            title: "Find the import",
            text: importer
              ? "Open " + importer + " and find the import for " + specifier + "."
              : "Find " + specifier + " in the project. Start with the importing file or directory listed near the error."
          },
          {
            title: "Check the path and filename",
            text: relative
              ? "Resolve the path from the importing file’s folder. Compare each folder name, the extension, and the capitalization. For example, if the file is src/navbar.jsx and App.jsx is beside it, import './navbar.jsx'. A Windows or macOS build can miss a casing mismatch that fails on a case-sensitive Linux host."
              : "Check what the prefix resolves to in your bundler or framework and confirm the resulting file exists. For TypeScript projects, compare tsconfig.json paths with the bundler’s alias settings."
          },
          {
            title: "Check which files are tracked",
            text: "Run these from the repository root. Check the spelling of the target path in tracked files. If the file only exists locally, add it to Git and check ignore rules if it is missing from status.",
            code: "git status --short\ngit ls-files"
          },
          {
            title: "Fix a case-only rename if needed",
            text: "To keep the name already on disk, update the import. To change the tracked filename’s capitalization on Windows, use a temporary name first.",
            code: "git mv src/navbar.jsx src/Navbar-temp.jsx\ngit mv src/Navbar-temp.jsx src/Navbar.jsx"
          },
          {
            title: "Check the app root and generated files",
            text: "If the path and casing match, check that the deploy is building the expected app folder and commit. If the imported file is generated, make sure its generation step runs before the build."
          }
        ],
        verify: "Run the production build from a clean checkout of the fixed commit. Push it and confirm the new deployment builds that commit."
      };
    }

    return {
      title: "Package import could not be resolved",
      explanation: "The build could not resolve " + specifier + ". The app workspace may be missing the package, or the imported entry point may be unavailable.",
      steps: [
        { title: "Identify the package", text: "Check the spelling and the part before any internal path. For a scoped import such as @scope/library/widget, the package name is @scope/library." },
        { title: "Check the app’s package.json", text: "Look in the workspace that imports the package. For npm projects, list the top-level dependencies from that workspace.", code: "npm ls --depth=0" },
        { title: "Install a missing dependency", text: "If the package is absent, add it using the project’s package manager and commit both the manifest and lockfile.", code: "npm install axios" },
        { title: "Check the import path for the installed version", text: "If the dependency is already installed, check that its version exposes the imported path. Update the import to a documented entry point or use a compatible package version." }
      ],
      verify: "Run a clean install from the committed lockfile, then run the host’s production build command."
    };
  }

  const rules = [
    {
      id: "peer-dependency",
      category: CATEGORIES.IMPORTS,
      label: "Peer dependency conflicts (ERESOLVE)",
      pattern: /\bERESOLVE\b.*(?:unable|could not|dependency|resolve)|\bcould not resolve dependency:|\bconflicting peer dependency:/i,
      title: "Conflicting package versions",
      explanation: "npm could not satisfy the package versions requested by your dependencies.",
      steps: [
        { title: "Read the conflicting versions", text: "Find the Found, Could not resolve dependency, and peer lines. Note the installed version and the range the dependent package accepts." },
        { title: "Choose compatible versions", text: "Check whether a newer version of the dependent package supports your installed version. Otherwise select a supported version of the shared dependency or replace the dependent package." },
        { title: "Update the lockfile", text: "Install the chosen versions with your package manager and review the package.json and lockfile changes together." }
      ],
      verify: "For an npm project, run npm ci and then npm run build from a clean checkout with the updated lockfile."
    },
    {
      id: "lockfile",
      category: CATEGORIES.IMPORTS,
      label: "Stale or out-of-sync lockfiles",
      pattern: /\bERR_PNPM_OUTDATED_LOCKFILE\b|\bYN0028\b|\b(?:can only install packages when|make sure).{0,80}\b(?:package\.json|lockfile)\b.{0,130}\bin sync\b|\blockfile\b.{0,130}\b(?:out of sync|would have been modified)\b|\bfrozen-lockfile\b.{0,120}\b(?:not up to date|not present)\b/i,
      title: "Lockfile needs an update",
      explanation: "The install failed because it would change the lockfile or the expected lockfile is missing.",
      steps: [
        { title: "Check the package manager", text: "Match the package manager and version used by CI. Confirm that the selected deployment root has access to the project’s intended lockfile." },
        { title: "Regenerate using the project’s package manager", text: "Install from the workspace root using the normal local install command, such as npm install or pnpm install. Review why the manifest and lockfile changed." },
        { title: "Commit both files", text: "Commit the manifest and the updated lockfile together, then deploy the commit containing both." }
      ],
      verify: "Run the same frozen install used by CI (for example, npm ci or pnpm install --frozen-lockfile) to confirm they agree."
    },
    {
      id: "runtime-version",
      category: CATEGORIES.BUILD,
      label: "Node.js engine version mismatches",
      pattern: /\b(?:EBADENGINE|Unsupported engine)\b|\b(?:requires?|unsupported|invalid)\b.{0,55}\bNode\.?js version\b|\bNode\.?js version\b.{0,75}\b(?:is unsupported|is not supported|is required|is required to)\b/i,
      title: "Node.js version may be incompatible",
      explanation: "The log reports a Node.js or package engine requirement. Check the accompanying required and current versions.",
      steps: [
        { title: "Compare local and deployed versions", text: "Compare the versions printed in the deployment log with the versions in your terminal.", code: "node --version\nnpm --version" },
        { title: "Find the required version", text: "Read the package’s Required and Current lines. Check package.json engines and any version file (.nvmrc, .node-version) your repository uses." },
        { title: "Align the project and host", text: "Choose a supported Node.js version that meets the project and dependency requirements. Update the host’s Node.js setting and project pin together." }
      ],
      verify: "Run a clean install and production build with the chosen runtime and confirm the next deployment reports the expected version."
    },
    {
      id: "missing-script",
      category: CATEGORIES.BUILD,
      label: "Missing package.json build scripts",
      pattern: /\bMissing script:\s*["']?([\w:.-]+)|\bCouldn't find a script named\s+["']([\w:.-]+)["']/i,
      title: "Build script is missing",
      explanation: (match) => "The log points to a missing script named " + (match[1] || match[2]) + ".",
      steps: [
        { title: "Check the project root", text: "Open the package.json in the directory selected by your host. In a monorepo, confirm the right workspace folder is configured." },
        { title: "List the scripts that exist", text: "Run this from the app’s directory and compare the list with the host’s Build Command.", code: "npm run" },
        { title: "Add the script or correct the host command", text: "Use the script your project defines. For a Vite project missing its production script, add \"build\": \"vite build\" under scripts." }
      ],
      verify: "Run the exact deployment build command from the configured root and confirm it exits with code 0."
    },
    {
      id: "output-directory",
      category: CATEGORIES.BUILD,
      label: "Missing deployment output directory",
      pattern: /\bNo Output Directory named\b|\bMissing public directory\b|\b(?:specified|configured) output directory\b.{0,120}\b(?:does not exist|was not found|is missing)\b/i,
      title: "Deployment output directory is missing",
      explanation: "The host could not find the directory it was configured to publish after the build.",
      steps: [
        { title: "Find the real output folder", text: "Run the same build locally and inspect the generated folder. For Vite, dist is the default unless build.outDir overrides it." },
        { title: "Check the deployment root", text: "Confirm the output folder is relative to the app directory selected by the host. Compare repository config with dashboard overrides." },
        { title: "Correct the output setting", text: "Use the folder created by the build, or clear an unnecessary override to use the framework preset. For a static site without a build, point to the folder containing index.html." }
      ],
      verify: "Run a fresh build and confirm the configured directory contains the expected output before redeploying."
    },
    {
      id: "ssr-browser-global",
      category: CATEGORIES.FRAMEWORKS,
      label: "SSR browser-global reference errors",
      pattern: /\bReferenceError:\s*(window|document|localStorage|sessionStorage|navigator|location|HTMLElement)\s+is not defined\b/i,
      title: "Browser-only global accessed during server rendering",
      explanation: (match) => "Code executed on the server or during static prerendering referenced `" + match[1] + "`, which only exists in the browser.",
      steps: [
        { title: "Locate the server-executed reference", text: "Open the file shown in the stack trace immediately below the ReferenceError and search for the referenced browser global." },
        { title: "Move browser code into a client lifecycle", text: "In React, move reads or writes into useEffect. In Next.js App Router, add \"use client\" at the top of the component file and still guard initial render access." },
        { title: "Guard module-level code", text: "Avoid reading window, document, or storage at module top level. Wrap unavoidable checks with typeof window !== \"undefined\"." }
      ],
      verify: "Run the production build again and confirm static generation completes without ReferenceError."
    },
    {
      id: "hydration-mismatch",
      category: CATEGORIES.FRAMEWORKS,
      label: "React / Next.js hydration mismatches",
      pattern: /\bHydration failed because\b|\bText content does not match server-rendered HTML\b|\bThere was an error while hydrating\b|\bHydration completed but contains mismatches\b/i,
      title: "Server and client HTML did not match",
      explanation: "React received different markup or text during client hydration than what was rendered on the server.",
      steps: [
        { title: "Look for nondeterministic values", text: "Check for Date.now(), new Date().toLocaleString(), Math.random(), or browser-only branches rendered directly in JSX." },
        { title: "Check invalid HTML nesting", text: "Verify there are no <p> tags inside <p>, block elements inside <p>, or interactive buttons/links nested inside each other." },
        { title: "Defer client-only output until mounted", text: "Render a deterministic placeholder on the server and update browser-specific text inside useEffect after mount." }
      ],
      verify: "Rebuild and load the page in production mode with DevTools open; confirm zero hydration warnings or errors."
    },
    {
      id: "nextjs-dynamic-server",
      category: CATEGORIES.FRAMEWORKS,
      label: "Next.js static prerender & Suspense errors",
      pattern: /\bDynamic server usage:\b|\buseSearchParams\(\)\s+should be wrapped in a suspense boundary\b|\bRoute\s+["']?[^\s"']{1,120}["']?\s+couldn't be rendered statically\b/i,
      title: "Next.js route could not be statically prerendered",
      explanation: "A route used request-time APIs (such as cookies, headers, or uncached searchParams) while Next.js tried to prerender it statically.",
      steps: [
        { title: "Check the failing route and hook", text: "Find the route path printed near the error and check whether it uses cookies(), headers(), searchParams, or useSearchParams()." },
        { title: "Wrap useSearchParams in Suspense", text: "If the error mentions useSearchParams(), move that component inside a <Suspense fallback={null}> boundary so the rest of the page can prerender." },
        { title: "Mark genuinely dynamic routes explicitly", text: "If the route must read request-time data on every load, export const dynamic = \"force-dynamic\" from that route file." }
      ],
      verify: "Run next build locally and verify the failing route builds cleanly as either static or dynamic."
    },
    {
      id: "postcss-tailwind",
      category: CATEGORIES.STYLING,
      label: "Tailwind CSS & PostCSS plugin errors",
      pattern: /\bCannot find module ['"]tailwindcss['"]|\btrying to use [`'"]?tailwindcss[`'"]? directly as a PostCSS plugin\b|\bUnknown at rule @tailwind\b|\b@tailwindcss\/postcss\b|\bPostCSS plugin\b.{0,90}\brequires PostCSS\b/i,
      title: "Tailwind CSS or PostCSS configuration mismatch",
      explanation: "The CSS build failed due to a missing Tailwind/PostCSS plugin or a Tailwind v3 vs v4 configuration mismatch.",
      steps: [
        { title: "Check the installed Tailwind version", text: "Verify which major version of tailwindcss is installed in package.json and lockfile.", code: "npm ls tailwindcss postcss" },
        { title: "Match PostCSS plugin setup to v4 or v3", text: "For Tailwind v4, install @tailwindcss/postcss and use it in postcss.config instead of tailwindcss directly. Replace @tailwind base/components/utilities directives with @import \"tailwindcss\";.", code: "npm install -D @tailwindcss/postcss" },
        { title: "Keep plugins in dependencies used during build", text: "Ensure CSS build packages are declared in the workspace running the build and are installed by CI." }
      ],
      verify: "Run the production build and confirm stylesheets compile without PostCSS or Tailwind errors."
    },
    {
      id: "environment-variable",
      category: CATEGORIES.SYSTEM,
      label: "Missing required environment variables",
      pattern: /\bMissing (?:required )?environment variable(?:s)?\s*:?\s+.+|\benvironment variable\b.{0,140}\b(?:is (?:missing|required|not set|undefined)|must be set)\b/i,
      title: "A required environment variable is missing",
      explanation: "The build explicitly reports that it needs an environment variable that was unavailable.",
      steps: [
        { title: "Check the variable name", text: "Compare the exact spelling in the error with the code and any .env.example file. Check whether the variable is needed at build time or runtime." },
        { title: "Set it in the affected environment", text: "Add the value in your hosting project’s Preview or Production environment settings. A local .env file explains why builds only pass locally." },
        { title: "Keep server secrets server-side", text: "Never expose private keys with frontend prefixes such as VITE_ or NEXT_PUBLIC_." }
      ],
      verify: "Create a new deployment for the affected environment and confirm the missing-variable error is gone."
    },
    {
      id: "typescript",
      category: CATEGORIES.CODE,
      label: "TypeScript compiler errors (TS####)",
      pattern: /\berror TS\d{4,5}:|\bType error:\s+\S/i,
      title: "TypeScript check failed",
      explanation: "A TypeScript error stopped the build. The compiler message describes the expected type or signature.",
      steps: [
        { title: "Go to the reported file and line", text: "Compare the expected and actual types. Note the TS error code, prop name, or function signature in the surrounding lines." },
        { title: "Fix the mismatch at its source", text: "Align the value with the declared type or narrow optional values before using them rather than silencing the check." },
        { title: "Run the project’s type check", text: "Verify types across the workspace without emitting build output.", code: "npx tsc --noEmit" }
      ],
      verify: "Confirm the type check passes, then run the production build to catch any separate bundler errors."
    },
    {
      id: "eslint-error",
      category: CATEGORIES.CODE,
      label: "Fatal ESLint rule & config errors",
      pattern: /\bESLint found too many warnings\b|\bFailed to load config\b.{0,90}\bto extend from\b|\bESLint:\s*\S|^\s*\d+:\d+\s+error\s+\S.{0,180}\s[@\w/-]+\s*$/i,
      title: "ESLint check failed",
      explanation: "A lint error or missing ESLint config caused the production build or lint step to exit.",
      steps: [
        { title: "Inspect the reported file, line, and rule", text: "Open the file at the line:column shown and read the rule name at the end of the line (for example, no-unused-vars or react-hooks/exhaustive-deps)." },
        { title: "Fix the code or config issue", text: "Resolve the rule violation cleanly. If ESLint failed to load a config, verify the referenced plugin/config package is installed in devDependencies." },
        { title: "Run the lint script locally", text: "Re-run the project’s linter before pushing.", code: "npm run lint" }
      ],
      verify: "Confirm linting passes with zero errors, then run the production build."
    },
    {
      id: "missing-export",
      category: CATEGORIES.IMPORTS,
      label: "Missing named/default module exports",
      pattern: /\bis not exported by\b|\bdoes not provide an export named\b|\bexport ['"][^'"]{1,100}['"] (?:was not found|is not exported)\b|\bERR_PACKAGE_PATH_NOT_EXPORTED\b/i,
      title: "Imported export is unavailable",
      explanation: "The module was found, but the requested export or package entry point is unavailable.",
      steps: [
        { title: "Compare the import and export", text: "Check whether the source uses a named export (with braces) or a default export (without braces)." },
        { title: "Check re-exports and package entry points", text: "If importing through an index barrel file, confirm it re-exports the symbol. For packages, check exports in the installed version." },
        { title: "Update the importing file", text: "Correct the symbol or entry path and update any other imports relying on the same removed export." }
      ],
      verify: "Run the production build and confirm the reported import resolves without an export error."
    },
    {
      id: "unresolved-import",
      category: CATEGORIES.IMPORTS,
      label: "Unresolved local & package imports",
      pattern: /\b(?:Can't resolve|Cannot resolve|Could not resolve|failed to resolve import|Could not load|Cannot find (?:module|package)|Failed to resolve module specifier)\s+['"]([^'"\r\n]{1,260})['"](?:\s+(?:from|imported by)\s+['"]([^'"\r\n]{1,260})['"])?/i,
      make: importIssue
    },
    {
      id: "command-not-found",
      category: CATEGORIES.BUILD,
      label: "Missing build executables / commands",
      pattern: /(?:\b[\w./@-]+:\s*(?:command )?not found\b|\bis not recognized as an internal or external command\b|\bERR_PNPM_RECURSIVE_EXEC_FIRST_FAIL\b|\bcould not determine executable to run\b)/i,
      title: "Build executable could not start",
      explanation: "The shell or package runner could not locate the program required by the build command.",
      steps: [
        { title: "Find the missing program", text: "Read the line before or after the error and compare the missing executable with the script in package.json." },
        { title: "Declare the tool locally", text: "If the command works locally because it is globally installed, add it to the workspace’s dependencies or devDependencies." },
        { title: "Review the deployment install", text: "Verify the host installs in the right directory and includes devDependencies required by the build." }
      ],
      verify: "Install dependencies in a clean checkout and run the deployment build command from the configured root."
    },
    {
      id: "memory",
      category: CATEGORIES.SYSTEM,
      label: "JavaScript heap out-of-memory errors",
      pattern: /\bJavaScript heap out of memory\b|\bReached heap limit\b|\bAllocation failed - process out of memory\b|\bFATAL ERROR:\s*Ineffective mark-compacts near heap limit\b/i,
      title: "Build ran out of JavaScript heap memory",
      explanation: "Node.js ran out of heap memory while running a build step.",
      steps: [
        { title: "Identify the build stage", text: "Check which step ran immediately before the error. Look for unusually large assets, generated JSON, or heavy source map plugins." },
        { title: "Reduce peak memory", text: "Avoid bundling large static datasets, trim unnecessary plugins, or split heavy tasks. Adjust one setting at a time." },
        { title: "Check the host’s memory budget", text: "Confirm the host’s available RAM before raising Node’s heap limit with --max-old-space-size." }
      ],
      verify: "Run a production build under the intended host limits and confirm it completes reliably."
    },
    {
      id: "disk-watchers",
      category: CATEGORIES.SYSTEM,
      label: "Disk space & file watcher limits (ENOSPC)",
      pattern: /\bENOSPC\b.{0,120}\b(?:no space left|System limit for number of file watchers)\b|\bSystem limit for number of file watchers reached\b/i,
      title: "Disk space or file watcher limit reached",
      explanation: "The environment ran out of free disk space or hit the OS inotify limit for watched files.",
      steps: [
        { title: "Distinguish disk full vs watcher limit", text: "Check whether the message says \"no space left on device\" (disk) or \"number of file watchers reached\" (inotify)." },
        { title: "Clear unused build caches", text: "Delete stale build artifacts, old caches, or unused dependencies when disk space is full." },
        { title: "Exclude large folders from watchers", text: "For watcher limits on Linux, ignore node_modules/.git/dist in watcher config or avoid running watch mode in CI." }
      ],
      verify: "Run the build cleanly once space or watcher headroom is restored."
    },
    {
      id: "git-submodule",
      category: CATEGORIES.SYSTEM,
      label: "Git submodule initialization failures",
      pattern: /\bSubmodule path\b.{0,120}\b(?:not initialized|failed)\b|\bfatal:\s*(?:clone of|unable to access).{0,120}submodule\b|\bFailed to clone submodule\b/i,
      title: "Git submodule could not be initialized",
      explanation: "The deployment could not fetch or check out a Git submodule referenced by the repository.",
      steps: [
        { title: "Check submodule URLs and access", text: "Open .gitmodules and verify the submodule URL is reachable without interactive credentials from the build host." },
        { title: "Confirm the pinned commit exists", text: "Verify the commit hash recorded in the parent repository has been pushed to the submodule remote." },
        { title: "Re-sync submodules locally", text: "Test initializing submodules cleanly before redeploying.", code: "git submodule update --init --recursive" }
      ],
      verify: "Clone into a fresh folder with recursive submodules and run the production build."
    },
    {
      id: "syntax-error",
      category: CATEGORIES.CODE,
      label: "Syntax & JSX parsing errors",
      pattern: /\b(?:SyntaxError:|Unexpected token\b|Parsing error:)\s*\S/i,
      title: "Source code could not be parsed",
      explanation: "The compiler or parser stopped at code it could not read.",
      steps: [
        { title: "Read the lines around the error", text: "Open the reported file and inspect the indicated line and preceding lines for an unmatched quote, bracket, comma, or JSX tag." },
        { title: "Check the parser and file extension", text: "Confirm the file extension matches its syntax (.jsx/.tsx for JSX) and that the bundler transformer handles it." },
        { title: "Inspect generated inputs", text: "If the error points to generated code or JSON, inspect the upstream generator or input data." }
      ],
      verify: "Run the project’s production build again and confirm the parser passes the reported file."
    }
  ];

  const DIAGNOSTIC_RULES = Object.freeze(
    rules.map((rule) => Object.freeze({
      id: rule.id,
      category: rule.category,
      label: rule.label
    }))
  );

  const sampleLogs = {
    import: [
      'Running "vercel build"',
      'Running "npm run build"',
      "vite building for production...",
      "✓ 38 modules transformed.",
      "✗ Build failed",
      'Could not resolve "./Navbar.jsx" from "src/App.jsx"',
      'Error: Command "npm run build" exited with 1'
    ].join("\n"),
    dependency: [
      'Running "npm run build"',
      "Creating an optimized production build...",
      "Failed to compile.",
      "Module not found: Error: Can't resolve 'axios' in '/vercel/path0/src'",
      'Error: Command "npm run build" exited with 1'
    ].join("\n"),
    command: [
      'Running "vercel build"',
      'Running "npm run build"',
      'npm error Missing script: "build"',
      "npm error To see a list of scripts, run: npm run",
      'Error: Command "npm run build" exited with 1'
    ].join("\n"),
    lockfile: [
      "Running pnpm install --frozen-lockfile",
      "ERR_PNPM_OUTDATED_LOCKFILE Cannot install with frozen-lockfile because pnpm-lock.yaml is not up to date with package.json"
    ].join("\n"),
    environment: [
      'Running "npm run build"',
      "Collecting page data",
      "Error: Missing required environment variable: DATABASE_URL",
      'Error: Command "npm run build" exited with 1'
    ].join("\n"),
    ssr: [
      'Running "next build"',
      "Collecting page data ...",
      "Generating static pages (4/12)",
      "Error occurred prerendering page \"/dashboard\".",
      "ReferenceError: window is not defined",
      "    at ThemeBanner (src/components/ThemeBanner.tsx:9:24)",
      'Error: Command "npm run build" exited with 1'
    ].join("\n"),
    tailwind: [
      'Running "npm run build"',
      "vite building for production...",
      "[vite:css] It looks like you're trying to use `tailwindcss` directly as a PostCSS plugin.",
      "The PostCSS plugin has moved to a separate package (@tailwindcss/postcss).",
      'Error: Command "npm run build" exited with 1'
    ].join("\n"),
    multiple: [
      'Running "npm run build"',
      "src/App.tsx(18,7): error TS2322: Type 'string' is not assignable to type 'number'.",
      "src/Settings.tsx(12,3): error TS2322: Type 'string' is not assignable to type 'number'.",
      '"NavLink" is not exported by "src/components/Nav.jsx", imported by "src/App.jsx".',
      "ReferenceError: localStorage is not defined",
      'Error: Command "npm run build" exited with 1'
    ].join("\n")
  };

  const genericFailure = /(?:\b(?:fatal|error)(?:[:! ]|\[[^\]]+\])|\bfailed\b|\bexited with (?:code )?[1-9]\d*\b)/i;
  const wrapperFailure = /^(?:[✗×]\s*)?(?:build failed\b|failed to compile\.?$|command .{1,400} exited with (?:code )?\d+\b|during build:?$)/i;
  const ansiSequence = /\x1B(?:\][^\x07\x1B]*(?:\x07|\x1B\\)|\[[0-?]*[ -/]*[@-~])/g;
  const timePrefix = /^(?:\[(?:\d{4}-\d{2}-\d{2}[ T])?\d{2}:\d{2}:\d{2}(?:[.,]\d+)?Z?\]|\d{2}:\d{2}:\d{2}(?:[.,]\d+)?Z?)\s+/;

  function analyzeLog(input) {
    if (typeof input !== "string" || !input.trim()) return { state: "empty" };
    if (input.length > MAX_LENGTH) return { state: "too-long" };

    const lines = input.split(/\r\n|\n|\r/);
    const matches = new Map();
    let nonEmptyLines = 0;
    let strippedAnsi = false;
    let fallback;

    for (const [index, line] of lines.entries()) {
      const cleaned = line.replace(ansiSequence, "");
      if (cleaned !== line) strippedAnsi = true;
      const excerpt = cleaned.trim();
      const content = excerpt.replace(timePrefix, "");
      if (!content) continue;
      nonEmptyLines += 1;

      const evidence = { line: index + 1, text: excerpt.length > 600 ? excerpt.slice(0, 599) + "…" : excerpt };
      const normalized = content.replace(/^(?:(?:npm\s+)?(?:error|fatal)[:!]?\s+)+/i, "");
      const wrapper = wrapperFailure.test(normalized);

      if (genericFailure.test(content) && (!fallback || fallback.wrapper)) {
        fallback = { evidence, wrapper };
      }

      if (wrapper || /^Running ["']/i.test(normalized) || /^(?:(?:npm|pnpm|yarn)\s+)?warn(?:ing)?[\s:]/i.test(content)) continue;
      for (const rule of rules) {
        const match = rule.pattern.exec(content);
        if (!match) continue;
        const target = rule.id === "unresolved-import" ? match[1] : "";
        const key = rule.id + ":" + target;
        let group = matches.get(key);
        if (!group) {
          group = { rule, match, evidence, related: [] };
          matches.set(key, group);
        } else if (group.related.length < 2 && group.evidence.text !== evidence.text &&
                   !group.related.some((item) => item.text === evidence.text)) {
          group.related.push(evidence);
        }
        break;
      }
    }

    const stats = {
      totalLines: lines.length,
      nonEmptyLines,
      strippedAnsi,
      matchCount: matches.size
    };

    const findings = Array.from(matches.values()).slice(0, MAX_FINDINGS).map(({ rule, match, evidence, related }) => {
      const details = rule.make ? rule.make(match) : {
        title: rule.title,
        explanation: typeof rule.explanation === "function" ? rule.explanation(match) : rule.explanation,
        steps: rule.steps,
        verify: rule.verify
      };
      return {
        id: rule.id,
        category: rule.category,
        evidence,
        related,
        ...details
      };
    });

    if (findings.length) {
      return {
        state: "matched",
        stats,
        ...findings[0],
        additional: findings.slice(1),
        omitted: matches.size - findings.length
      };
    }

    return {
      state: "unknown",
      category: "Unmatched",
      stats,
      evidence: fallback?.evidence,
      title: "No supported error matched",
      explanation: "A generic failure message often appears after the actual error. A fuller log gives the checker more context.",
      steps: [
        { title: "Find the failing stage", text: "Identify whether installation, compilation, linting, tests, or artifact upload failed. Copy the lines from the start of that stage through the first error." },
        { title: "Look for specific clues", text: "Find the first line naming a file, dependency, setting, or error code. Expand raw build output if the host shows only an exit code." },
        { title: "Reproduce using the deployment settings", text: "Use the same commit, project directory, runtime version, and package manager. Run install and build separately to isolate the failure." }
      ],
      verify: "Check the fuller log again once you have the first specific error."
    };
  }

  const api = {
    analyzeLog,
    sampleLogs,
    DIAGNOSTIC_RULES,
    MAX_LENGTH,
    MAX_FINDINGS
  };
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.BuildClinic = api;
  }
})(globalThis);
