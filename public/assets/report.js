(function (root) {
  "use strict";

  const LINE_BREAK_PATTERN = /\r\n|\n|\r/;
  const GLOBAL_LINE_BREAK_PATTERN = /\r\n|\n|\r/g;
  const LIVE_URL = "https://buildclinic.vercel.app/";

  function redactSecrets(text) {
    return String(text ?? "")
      .replace(/(\b(?:https?|postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis|amqp):\/\/[^:\s/@]+:)([^@\s/]+)(@)/gi, "$1[REDACTED]$3")
      .replace(/(\bBearer\s+)([A-Za-z0-9._~+/=-]{8,})/gi, "$1[REDACTED]")
      .replace(/\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|sk-[A-Za-z0-9_-]{16,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{20,}|xox[baprs]-[A-Za-z0-9-]{10,})/g, "[REDACTED]")
      .replace(/(\b(?:[A-Z0-9_]*_)?(?:SECRET|TOKEN|PASSWORD|PASSWD|API_KEY|AUTH_KEY|PRIVATE_KEY|CLIENT_SECRET|DATABASE_URL)\b\s*[:=]\s*)("[^"]+"|'[^']+'|[^\s,;]+)/g, "$1[REDACTED]");
  }

  function applyRedaction(text, enabled) {
    return enabled ? redactSecrets(text) : String(text ?? "");
  }

  function fenceCode(content, language) {
    const text = String(content ?? "");
    const runs = text.match(/`+/g);
    const maxRun = runs ? runs.reduce((max, run) => Math.max(max, run.length), 0) : 0;
    const fence = "`".repeat(Math.max(3, maxRun + 1));
    const lang = language ? String(language).trim() : "";
    const body = text.replace(/\r\n|\r/g, "\n");
    return fence + lang + "\n" + body + "\n" + fence;
  }

  function indentLines(text, prefix) {
    return String(text ?? "")
      .split(LINE_BREAK_PATTERN)
      .map((line) => (line ? prefix + line : prefix.trimEnd()))
      .join("\n");
  }

  function slugify(value) {
    return String(value ?? "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40)
      .replace(/-+$/g, "");
  }

  function getReportFilename(result, date, extension) {
    const when = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
    const stamp = when.toISOString().slice(0, 10);
    const ext = extension === "json" ? "json" : "md";
    let slug = "report";
    if (result && result.state === "matched") {
      slug = slugify(result.id || result.title) || "match";
    } else if (result && result.state === "unknown") {
      slug = "no-match";
    }
    return "buildclinic-diagnosis-" + slug + "-" + stamp + "." + ext;
  }

  function sanitizeFinding(finding, shouldRedact) {
    return {
      id: finding.id || null,
      category: finding.category || null,
      title: finding.title,
      explanation: applyRedaction(finding.explanation, shouldRedact),
      evidence: finding.evidence
        ? { line: finding.evidence.line, text: applyRedaction(finding.evidence.text, shouldRedact) }
        : null,
      related: Array.isArray(finding.related)
        ? finding.related.map((item) => ({ line: item.line, text: applyRedaction(item.text, shouldRedact) }))
        : [],
      steps: Array.isArray(finding.steps)
        ? finding.steps.map((step) => ({
            title: step.title,
            text: applyRedaction(step.text, shouldRedact),
            ...(step.code ? { code: applyRedaction(step.code, shouldRedact) } : {})
          }))
        : [],
      verify: finding.verify || ""
    };
  }

  function formatMarkdownFinding(finding, heading, matched) {
    const sections = [heading];
    if (finding.category) {
      sections.push("*Category: " + finding.category + "*");
    }
    if (finding.explanation) sections.push(finding.explanation);

    if (finding.evidence) {
      const label = (matched ? "Matched line " : "Possible error line ") + finding.evidence.line;
      sections.push("### " + label + "\n\n" + fenceCode(finding.evidence.text, "text"));
    }

    for (const related of finding.related || []) {
      sections.push("### Related line " + related.line + "\n\n" + fenceCode(related.text, "text"));
    }

    if (Array.isArray(finding.steps) && finding.steps.length) {
      const stepBlocks = finding.steps.map((step, index) => {
        const lines = [
          (index + 1) + ". **" + step.title + "**",
          "   " + step.text
        ];
        if (step.code) {
          lines.push("", indentLines(fenceCode(step.code, "sh"), "   "));
        }
        return lines.join("\n");
      });
      sections.push("### Steps to try\n\n" + stepBlocks.join("\n\n"));
    }

    if (finding.verify) {
      sections.push("### How to verify\n\n" + finding.verify);
    }

    return sections.filter(Boolean).join("\n\n");
  }

  function formatDiagnosisMarkdown(result, options) {
    if (!result || (result.state !== "matched" && result.state !== "unknown")) {
      throw new Error("A completed diagnosis is required to build a report.");
    }

    const opts = options || {};
    const shouldRedact = Boolean(opts.redact);
    const when = opts.date instanceof Date && !Number.isNaN(opts.date.getTime()) ? opts.date : new Date();
    const matched = result.state === "matched";
    const additional = Array.isArray(result.additional) ? result.additional : [];
    const omitted = Number.isInteger(result.omitted) && result.omitted > 0 ? result.omitted : 0;
    const totalMatches = matched ? 1 + additional.length + omitted : 0;

    const meta = [
      "- **App:** [BuildClinic by Cellar](" + LIVE_URL + ")",
      "- **Status:** " + (matched ? (totalMatches === 1 ? "Match found" : totalMatches + " matches found") : "No supported error matched"),
      "- **Generated:** " + when.toISOString().slice(0, 10)
    ];
    if (result.stats && Number.isInteger(result.stats.totalLines)) {
      meta.push("- **Lines scanned:** " + result.stats.totalLines.toLocaleString());
    }
    meta.push("- **Secret redaction:** " + (shouldRedact ? "Enabled" : "Off"));
    meta.push("- **Privacy:** Analyzed locally in your browser. No log data was uploaded.");

    const primary = sanitizeFinding(result, shouldRedact);
    const blocks = [
      "# BuildClinic diagnosis",
      meta.join("\n"),
      formatMarkdownFinding(primary, "## " + primary.title, matched)
    ];

    additional.forEach((rawFinding, index) => {
      const finding = sanitizeFinding(rawFinding, shouldRedact);
      const lineSuffix = finding.evidence ? " (line " + finding.evidence.line + ")" : "";
      blocks.push(
        formatMarkdownFinding(
          finding,
          "## Additional match " + (index + 2) + ": " + finding.title + lineSuffix,
          true
        )
      );
    });

    if (omitted > 0) {
      blocks.push(
        "## Additional matches omitted\n\nShowing the first " +
        (1 + additional.length) +
        " matches (" +
        omitted +
        " more omitted). Check a smaller section of the log to inspect later matches."
      );
    }

    return blocks.join("\n\n") + "\n";
  }

  function formatDiagnosisJson(result, options) {
    if (!result || (result.state !== "matched" && result.state !== "unknown")) {
      throw new Error("A completed diagnosis is required to build a report.");
    }

    const opts = options || {};
    const shouldRedact = Boolean(opts.redact);
    const when = opts.date instanceof Date && !Number.isNaN(opts.date.getTime()) ? opts.date : new Date();
    const matched = result.state === "matched";
    const additional = Array.isArray(result.additional) ? result.additional : [];
    const omitted = Number.isInteger(result.omitted) && result.omitted > 0 ? result.omitted : 0;

    const payload = {
      tool: "BuildClinic by Cellar",
      url: LIVE_URL,
      state: result.state,
      generated: when.toISOString(),
      redacted: shouldRedact,
      privacy: "Analyzed locally in the browser; no log data was uploaded.",
      totalMatches: matched ? 1 + additional.length + omitted : 0,
      omitted,
      stats: result.stats || null,
      findings: [sanitizeFinding(result, shouldRedact)].concat(
        additional.map((finding) => sanitizeFinding(finding, shouldRedact))
      )
    };

    return JSON.stringify(payload, null, 2) + "\n";
  }

  function formatPlainTextFinding(finding, matched) {
    const sections = [
      finding.title + (finding.category ? " [" + finding.category + "]" : ""),
      finding.explanation
    ];

    if (finding.evidence) {
      const label = (matched ? "Matched line " : "Possible error line ") + finding.evidence.line;
      sections.push(label + " — " + finding.evidence.text);
    }

    for (const related of finding.related || []) {
      sections.push("Related line " + related.line + " — " + related.text);
    }

    if (Array.isArray(finding.steps) && finding.steps.length) {
      sections.push("Steps to try");
      finding.steps.forEach((step, index) => {
        sections.push((index + 1) + ". " + step.title + "\n" + step.text + (step.code ? "\n" + step.code : ""));
      });
    }

    if (finding.verify) {
      sections.push("How to verify\n" + finding.verify);
    }

    return sections.filter(Boolean).join("\n\n");
  }

  function formatDiagnosisPlainText(result, options) {
    if (!result || (result.state !== "matched" && result.state !== "unknown")) {
      return "";
    }

    const opts = options || {};
    const shouldRedact = Boolean(opts.redact);
    const matched = result.state === "matched";
    const blocks = [formatPlainTextFinding(sanitizeFinding(result, shouldRedact), matched)];
    const additional = Array.isArray(result.additional) ? result.additional : [];

    for (const finding of additional) {
      blocks.push(formatPlainTextFinding(sanitizeFinding(finding, shouldRedact), true));
    }

    if (Number.isInteger(result.omitted) && result.omitted > 0) {
      blocks.push(
        "Showing the first " +
        (1 + additional.length) +
        " matches. Check a smaller section of the log to see later matches."
      );
    }

    blocks.push("Generated with BuildClinic by Cellar — " + LIVE_URL);
    return blocks.join("\n\n");
  }

  function getLineRange(text, lineNumber) {
    const source = String(text ?? "");
    if (!source.length) return { start: 0, end: 0 };

    const target = Number.isInteger(lineNumber) && lineNumber > 0 ? lineNumber : 1;
    let currentLine = 1;
    let start = 0;
    const matcher = new RegExp(GLOBAL_LINE_BREAK_PATTERN.source, "g");
    let match;

    while ((match = matcher.exec(source)) !== null) {
      if (currentLine === target) {
        return { start, end: match.index };
      }
      start = match.index + match[0].length;
      currentLine += 1;
    }

    return { start, end: source.length };
  }

  const api = {
    LIVE_URL,
    redactSecrets,
    fenceCode,
    getReportFilename,
    formatDiagnosisMarkdown,
    formatDiagnosisJson,
    formatDiagnosisPlainText,
    getLineRange
  };

  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.BuildClinicReport = api;
  }
})(globalThis);
