"use strict";

(function () {
  const form = document.querySelector("#log-form");
  const log = document.querySelector("#build-log");
  const editor = document.querySelector("#log-editor");
  const gutterNumbers = document.querySelector("#gutter-numbers");
  const gutterHighlight = document.querySelector("#gutter-highlight");
  const fileInput = document.querySelector("#log-file");
  const count = document.querySelector("#log-count");
  const clear = document.querySelector("#clear-log");
  const resetSample = document.querySelector("#reset-sample");
  const checkButton = document.querySelector("#check-log-btn");
  const feedback = document.querySelector("#input-feedback");
  const resultCard = document.querySelector("#result-card");
  const resultTitle = document.querySelector("#result-title");
  const status = document.querySelector("#result-status");
  const statusText = document.querySelector("#result-status-text");
  const emptyResult = document.querySelector("#result-empty");
  const emptySampleButton = document.querySelector("#empty-sample-btn");
  const loadingResult = document.querySelector("#result-loading");
  const loadingTitle = document.querySelector("#result-loading-title");
  const loadingText = document.querySelector("#result-loading-text");
  const errorResult = document.querySelector("#result-error");
  const errorTitle = document.querySelector("#result-error-title");
  const errorText = document.querySelector("#result-error-text");
  const errorEditorButton = document.querySelector("#error-action-editor");
  const errorSampleButton = document.querySelector("#error-action-sample");
  const resultContent = document.querySelector("#result-content");
  const themeToggle = document.querySelector("#theme-toggle");
  const coverageSummary = document.querySelector("#coverage-summary");
  const ruleCatalog = document.querySelector("#rule-catalog");
  const sampleButtons = Array.from(document.querySelectorAll("[data-sample]"));

  const SAMPLE_LABELS = {
    import: "Broken import",
    dependency: "Missing package",
    command: "Build script",
    lockfile: "Stale lockfile",
    environment: "Missing variable",
    ssr: "SSR error",
    tailwind: "Tailwind v4",
    multiple: "Multiple errors"
  };

  const REPORT_REVOKE_DELAY_MS = 10000;
  const GUTTER_PADDING_TOP_PX = 12;

  let inputVersion = 0;
  let analysisVersion = 0;
  let pendingAnalysis = null;
  let pendingAnalysisUsesRAF = false;
  let highlightTimer = null;
  let dragDepth = 0;
  let isReadingFile = false;
  let activeSampleKey = null;
  let activeLineNumber = null;
  let currentResult = null;
  let currentView = "empty";
  let lastLineCount = 1;
  let lastCheckMs = null;
  let redactSecretsEnabled = true;

  function element(tag, value, className) {
    const node = document.createElement(tag);
    if (value !== undefined) node.textContent = value;
    if (className) node.className = className;
    return node;
  }

  function nowMs() {
    if (window.performance && typeof window.performance.now === "function") {
      return window.performance.now();
    }
    return Date.now();
  }

  function applyTheme(theme) {
    const isDark = theme === "dark";
    const root = document.documentElement;
    if (root && typeof root.setAttribute === "function") {
      root.setAttribute("data-theme", isDark ? "dark" : "light");
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute("content", isDark ? "#0f1322" : "#f8f9fc");
    }
    if (themeToggle) {
      themeToggle.setAttribute("aria-pressed", isDark ? "true" : "false");
      themeToggle.setAttribute("aria-label", isDark ? "Switch to light theme" : "Switch to dark theme");
      const icon = themeToggle.querySelector ? themeToggle.querySelector(".theme-icon") : null;
      const label = themeToggle.querySelector ? themeToggle.querySelector(".theme-label") : null;
      if (icon) icon.textContent = isDark ? "☀" : "☾";
      if (label) label.textContent = isDark ? "Light" : "Dark";
    }
  }

  function initTheme() {
    if (!themeToggle) return;
    const media = typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-color-scheme: dark)")
      : null;
    let currentTheme = media && media.matches ? "dark" : "light";
    let userOverride = false;

    const syncUi = (theme) => {
      const isDark = theme === "dark";
      themeToggle.setAttribute("aria-pressed", isDark ? "true" : "false");
      themeToggle.setAttribute("aria-label", isDark ? "Switch to light theme" : "Switch to dark theme");
      const icon = themeToggle.querySelector ? themeToggle.querySelector(".theme-icon") : null;
      const label = themeToggle.querySelector ? themeToggle.querySelector(".theme-label") : null;
      if (icon) icon.textContent = isDark ? "☀" : "☾";
      if (label) label.textContent = isDark ? "Light" : "Dark";
    };

    syncUi(currentTheme);

    themeToggle.addEventListener("click", () => {
      userOverride = true;
      currentTheme = currentTheme === "dark" ? "light" : "dark";
      applyTheme(currentTheme);
    });

    if (media && typeof media.addEventListener === "function") {
      media.addEventListener("change", (event) => {
        if (userOverride) return;
        currentTheme = event.matches ? "dark" : "light";
        syncUi(currentTheme);
      });
    }
  }

  initTheme();

  function updateStatus(state, message) {
    status.dataset.state = state;
    statusText.textContent = message;
  }

  function announceInput(message, tone) {
    const text = message || "";
    feedback.textContent = text;
    feedback.dataset.tone = tone || "error";
    feedback.hidden = !text;
  }

  function setInputInvalid(invalid) {
    if (invalid) {
      log.setAttribute("aria-invalid", "true");
    } else {
      log.removeAttribute("aria-invalid");
    }
  }

  function setResultView(view) {
    currentView = view;
    emptyResult.hidden = view !== "empty";
    loadingResult.hidden = view !== "loading";
    errorResult.hidden = view !== "error";
    resultContent.hidden = view !== "diagnosis";
    resultCard.setAttribute("aria-busy", view === "loading" ? "true" : "false");
    if (view !== "diagnosis") {
      currentResult = null;
      resultContent.replaceChildren();
    }
  }

  function showLoadingState(title, message, statusLabel) {
    loadingTitle.textContent = title;
    loadingText.textContent = message;
    setResultView("loading");
    updateStatus("loading", statusLabel || "Checking…");
  }

  function showErrorState(title, message, options) {
    const opts = options || {};
    errorTitle.textContent = title;
    errorText.textContent = message;
    setResultView("error");
    updateStatus("error", opts.statusLabel || "Error");
    if (opts.focusResult) {
      errorTitle.focus();
    }
  }

  const diagnosticsApi = window.BuildClinic;
  const reportApi = window.BuildClinicReport;

  if (!diagnosticsApi || !reportApi) {
    checkButton.disabled = true;
    sampleButtons.forEach((button) => { button.disabled = true; });
    fileInput.disabled = true;
    emptySampleButton.disabled = true;
    errorSampleButton.hidden = true;
    errorEditorButton.hidden = true;
    announceInput("A local script failed to load. Reload the page to try again.", "error");
    showErrorState(
      "Diagnostic engine could not load",
      "A required local script did not finish loading. Reload the page to restore browser-only log checking."
    );
    return;
  }

  const { analyzeLog, sampleLogs, DIAGNOSTIC_RULES, MAX_LENGTH, MAX_FINDINGS } = diagnosticsApi;
  const {
    formatDiagnosisMarkdown,
    formatDiagnosisJson,
    formatDiagnosisPlainText,
    getReportFilename,
    getLineRange
  } = reportApi;

  const maxFindings = Number.isInteger(MAX_FINDINGS) ? MAX_FINDINGS : 8;

  if (Array.isArray(DIAGNOSTIC_RULES) && DIAGNOSTIC_RULES.length) {
    const groups = new Map();
    for (const rule of DIAGNOSTIC_RULES) {
      if (!groups.has(rule.category)) groups.set(rule.category, []);
      groups.get(rule.category).push(rule.label);
    }
    if (coverageSummary) {
      coverageSummary.textContent = DIAGNOSTIC_RULES.length + " diagnostic rules across " + groups.size + " categories";
    }
    if (ruleCatalog) {
      const nodes = [];
      for (const [category, labels] of groups.entries()) {
        const group = element("div", undefined, "rule-group");
        group.append(element("h3", category));
        const list = element("ul");
        for (const label of labels) {
          list.append(element("li", label));
        }
        group.append(list);
        nodes.push(group);
      }
      ruleCatalog.replaceChildren(...nodes);
    }
  }

  if (/Mac|iPhone|iPad/i.test(navigator.userAgent)) {
    const shortcutKey = document.querySelector("#shortcut-key");
    if (shortcutKey) shortcutKey.textContent = "⌘";
  }

  function updateGutterHighlight() {
    if (!gutterHighlight) return;
    if (!activeLineNumber || activeLineNumber < 1 || activeLineNumber > lastLineCount) {
      gutterHighlight.hidden = true;
      return;
    }
    const lineHeight = Number.parseFloat(getComputedStyle(log).lineHeight) || 20.8;
    const offsetTop = GUTTER_PADDING_TOP_PX + (activeLineNumber - 1) * lineHeight - (log.scrollTop || 0);
    gutterHighlight.hidden = false;
    if (gutterHighlight.style) {
      gutterHighlight.style.top = offsetTop + "px";
      gutterHighlight.style.height = lineHeight + "px";
    }
  }

  function updateGutter() {
    const lineCount = log.value ? log.value.split(/\r\n|\n|\r/).length : 1;
    if (gutterNumbers && lineCount !== lastLineCount) {
      const numbers = new Array(lineCount);
      for (let i = 0; i < lineCount; i += 1) {
        numbers[i] = i + 1;
      }
      gutterNumbers.textContent = numbers.join("\n");
    } else if (gutterNumbers && !gutterNumbers.textContent) {
      gutterNumbers.textContent = "1";
    }
    lastLineCount = lineCount;
    if (gutterNumbers && gutterNumbers.style) {
      gutterNumbers.style.transform = "translateY(" + (-(log.scrollTop || 0)) + "px)";
    }
    updateGutterHighlight();
  }

  function cancelPendingAnalysis() {
    analysisVersion += 1;
    if (pendingAnalysis !== null) {
      if (pendingAnalysisUsesRAF && typeof window.cancelAnimationFrame === "function") {
        window.cancelAnimationFrame(pendingAnalysis);
      } else {
        clearTimeout(pendingAnalysis);
      }
      pendingAnalysis = null;
      pendingAnalysisUsesRAF = false;
    }
  }

  function scheduleAnalysis(callback) {
    cancelPendingAnalysis();
    const version = analysisVersion;
    if (typeof window.requestAnimationFrame === "function") {
      pendingAnalysisUsesRAF = true;
      pendingAnalysis = window.requestAnimationFrame(() => {
        pendingAnalysis = null;
        pendingAnalysisUsesRAF = false;
        if (version === analysisVersion) callback();
      });
    } else {
      pendingAnalysisUsesRAF = false;
      pendingAnalysis = setTimeout(() => {
        pendingAnalysis = null;
        if (version === analysisVersion) callback();
      }, 0);
    }
  }

  function syncSampleControls() {
    const hasActiveSample = activeSampleKey !== null && Object.prototype.hasOwnProperty.call(sampleLogs, activeSampleKey);
    const exactMatch = hasActiveSample && log.value === sampleLogs[activeSampleKey];

    for (const button of sampleButtons) {
      const pressed = hasActiveSample && exactMatch && button.dataset.sample === activeSampleKey;
      button.setAttribute("aria-pressed", pressed ? "true" : "false");
    }

    if (hasActiveSample && !exactMatch) {
      const label = SAMPLE_LABELS[activeSampleKey] || activeSampleKey;
      resetSample.disabled = false;
      resetSample.setAttribute("aria-label", "Reset " + label + " sample log");
    } else {
      resetSample.disabled = true;
      resetSample.setAttribute("aria-label", "Reset sample log");
    }
  }

  function resetDiagnosis() {
    activeLineNumber = null;
    updateGutterHighlight();
    if (currentView === "empty" && status.dataset.state === "ready") return;
    setResultView("empty");
    updateStatus("ready", "Ready");
  }

  function updateCharacterCount() {
    const length = log.value.length;
    const lines = length ? log.value.split(/\r\n|\n|\r/).length : 0;
    count.textContent =
      lines.toLocaleString() + (lines === 1 ? " line" : " lines") +
      " · " +
      length.toLocaleString() + (length === 1 ? " character" : " characters");
    clear.disabled = length === 0;
    updateGutter();
  }

  function inputChanged(options) {
    const opts = options || {};
    cancelPendingAnalysis();
    inputVersion += 1;
    if (isReadingFile) {
      isReadingFile = false;
      checkButton.disabled = false;
    }
    if (!opts.keepSample) {
      activeSampleKey = null;
    }
    updateCharacterCount();
    syncSampleControls();
    setInputInvalid(false);
    if (!opts.keepFeedback) announceInput();
    resetDiagnosis();
  }

  function setLog(value, options) {
    log.value = value;
    inputChanged(options);
  }

  function pulseEditor() {
    editor.classList.remove("is-highlighted");
    void editor.offsetWidth;
    editor.classList.add("is-highlighted");
    if (highlightTimer !== null) clearTimeout(highlightTimer);
    highlightTimer = setTimeout(() => {
      editor.classList.remove("is-highlighted");
      highlightTimer = null;
    }, 1150);
  }

  function setActionStatus(node, message, tone) {
    node.textContent = message;
    node.dataset.tone = tone || "";
  }

  async function copyTextToClipboard(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch {
        // Fall through to legacy selection copy fallback.
      }
    }

    if (typeof document.execCommand !== "function") return false;
    const helper = document.createElement("textarea");
    helper.value = text;
    helper.setAttribute("readonly", "");
    helper.className = "visually-hidden";
    document.body.append(helper);
    try {
      helper.select();
      return Boolean(document.execCommand("copy"));
    } catch {
      return false;
    } finally {
      helper.remove();
    }
  }

  function downloadDiagnosisReport(format, result, actionStatus) {
    if (!result || (result.state !== "matched" && result.state !== "unknown")) {
      setActionStatus(actionStatus, "Run a log check before downloading a report.", "error");
      return;
    }

    if (typeof Blob !== "function" || !window.URL || typeof window.URL.createObjectURL !== "function") {
      setActionStatus(actionStatus, "Report download is unavailable in this browser. Use Copy diagnosis instead.", "error");
      return;
    }

    const isJson = format === "json";
    let url = null;
    try {
      const options = { redact: redactSecretsEnabled };
      const content = isJson
        ? formatDiagnosisJson(result, options)
        : formatDiagnosisMarkdown(result, options);
      const filename = getReportFilename(result, undefined, isJson ? "json" : "md");
      const mimeType = isJson ? "application/json;charset=utf-8" : "text/markdown;charset=utf-8";
      const report = new Blob([content], { type: mimeType });
      url = window.URL.createObjectURL(report);
      const link = element("a");
      link.href = url;
      link.download = filename;
      link.rel = "noopener";
      document.body.append(link);
      link.click();
      link.remove();
      const createdUrl = url;
      url = null;
      setTimeout(() => {
        if (typeof window.URL.revokeObjectURL === "function") {
          window.URL.revokeObjectURL(createdUrl);
        }
      }, REPORT_REVOKE_DELAY_MS);
      setActionStatus(
        actionStatus,
        "Downloaded " + filename + (redactSecretsEnabled ? " (secrets redacted)" : ""),
        "success"
      );
    } catch {
      if (url && typeof window.URL.revokeObjectURL === "function") {
        window.URL.revokeObjectURL(url);
      }
      setActionStatus(actionStatus, "Could not download the report. Use Copy diagnosis instead.", "error");
    }
  }

  function evidenceBlock(evidence, label) {
    const quote = element("blockquote", undefined, "evidence");
    const heading = element("div", undefined, "evidence-heading");
    const jump = element("button", "Show in log", "line-button");
    jump.type = "button";
    jump.setAttribute("aria-label", "Show line " + evidence.line + " in log");
    jump.addEventListener("click", () => {
      const range = getLineRange(log.value, evidence.line);
      activeLineNumber = evidence.line;
      log.focus();
      log.setSelectionRange(range.start, range.end);
      const lineHeight = Number.parseFloat(getComputedStyle(log).lineHeight) || 20.8;
      const lineIndex = Math.max(0, evidence.line - 1);
      log.scrollTop = Math.max(0, lineIndex * lineHeight - log.clientHeight / 2);
      log.scrollLeft = 0;
      updateGutter();
      pulseEditor();
    });
    heading.append(element("small", label), jump);
    quote.append(heading, element("code", evidence.text));
    return quote;
  }

  function commandBlock(code) {
    const wrapper = element("div", undefined, "command-block");
    const header = element("div", undefined, "command-header");
    const label = element("span", "Shell");
    const copyCmd = element("button", "Copy", "command-copy");
    copyCmd.type = "button";
    const firstLine = code.split(/\r\n|\n|\r/)[0].trim();
    copyCmd.setAttribute("aria-label", "Copy command: " + firstLine);
    let resetTimer = null;
    copyCmd.addEventListener("click", async () => {
      const ok = await copyTextToClipboard(code);
      copyCmd.textContent = ok ? "Copied" : "Copy failed";
      if (resetTimer !== null) clearTimeout(resetTimer);
      resetTimer = setTimeout(() => {
        copyCmd.textContent = "Copy";
        resetTimer = null;
      }, 2000);
    });
    header.append(label, copyCmd);

    const snippet = element("pre", undefined, "command-example");
    snippet.tabIndex = 0;
    snippet.setAttribute("aria-label", "Example command");
    snippet.append(element("code", code));

    wrapper.append(header, snippet);
    return wrapper;
  }

  function renderFinding(finding, matched, includeHeading) {
    const parts = [];
    if (finding.category) {
      parts.push(element("span", finding.category, "finding-category"));
    }
    if (includeHeading) parts.push(element("h4", finding.title));
    parts.push(element("p", finding.explanation));

    if (finding.evidence) {
      const label = (matched ? "Matched line " : "Possible error line ") + finding.evidence.line;
      parts.push(evidenceBlock(finding.evidence, label));
    }
    for (const related of finding.related || []) {
      parts.push(evidenceBlock(related, "Related line " + related.line));
    }

    const steps = element("ol", undefined, "fix-steps");
    finding.steps.forEach(({ title, text, code }) => {
      const item = element("li");
      item.append(element("strong", title), element("p", text));
      if (code) {
        item.append(commandBlock(code));
      }
      steps.append(item);
    });
    parts.push(element("h5", "Steps to try"), steps, element("h5", "How to verify"), element("p", finding.verify));
    return parts;
  }

  function showDiagnosis(result, options) {
    const opts = options || {};
    currentResult = result;
    activeLineNumber = result.evidence ? result.evidence.line : null;
    updateGutterHighlight();

    const matched = result.state === "matched";
    const parts = [];

    if (result.stats) {
      const metaParts = [
        result.stats.totalLines.toLocaleString() + (result.stats.totalLines === 1 ? " line scanned" : " lines scanned")
      ];
      if (lastCheckMs !== null) {
        metaParts.push("Checked locally in " + (lastCheckMs < 1 ? "<1" : lastCheckMs.toFixed(1)) + " ms");
      }
      if (result.stats.strippedAnsi) {
        metaParts.push("ANSI codes stripped");
      }
      const meta = element("div", undefined, "diagnosis-meta");
      for (const item of metaParts) {
        meta.append(element("span", item));
      }
      parts.push(meta);
    }

    parts.push(...renderFinding(result, matched, true));
    const additionalNodes = [];

    for (const finding of result.additional || []) {
      const details = element("details", undefined, "additional-finding");
      const summary = element("summary", finding.title + " · Line " + finding.evidence.line);
      const body = element("div", undefined, "additional-content");
      body.append(...renderFinding(finding, true, false));
      details.append(summary, body);
      additionalNodes.push(details);
      parts.push(details);
    }

    if (result.omitted) {
      parts.push(
        element(
          "p",
          "Showing the first " + maxFindings + " matches (" + result.omitted + " more omitted). Check a smaller section of the log to see later matches."
        )
      );
    }

    const exportOptions = element("div", undefined, "export-options");
    const redactLabel = element("label", undefined, "redact-toggle");
    const redactCheckbox = element("input");
    redactCheckbox.type = "checkbox";
    redactCheckbox.id = "redact-secrets";
    redactCheckbox.checked = redactSecretsEnabled;
    redactCheckbox.addEventListener("change", () => {
      redactSecretsEnabled = Boolean(redactCheckbox.checked);
    });
    redactLabel.append(redactCheckbox, element("span", "Redact likely secrets on copy / download"));
    exportOptions.append(redactLabel);
    parts.push(exportOptions);

    const actions = element("div", undefined, "result-actions");
    const actionStatus = element("p", "", "action-status");
    actionStatus.setAttribute("role", "status");
    actionStatus.setAttribute("aria-live", "polite");

    if (additionalNodes.length) {
      const toggle = element("button", "Expand all matches", "copy-button");
      toggle.type = "button";
      toggle.setAttribute("aria-expanded", "false");
      const syncToggle = () => {
        const allOpen = additionalNodes.every((item) => item.open);
        toggle.textContent = allOpen ? "Collapse all matches" : "Expand all matches";
        toggle.setAttribute("aria-expanded", allOpen ? "true" : "false");
      };
      toggle.addEventListener("click", () => {
        const expand = additionalNodes.some((item) => !item.open);
        additionalNodes.forEach((item) => { item.open = expand; });
        syncToggle();
      });
      additionalNodes.forEach((item) => item.addEventListener("toggle", syncToggle));
      actions.append(toggle);
    }

    const downloadMd = element("button", "Download .md", "copy-button");
    downloadMd.type = "button";
    downloadMd.setAttribute("aria-label", "Download Markdown report");
    downloadMd.addEventListener("click", () => {
      downloadDiagnosisReport("md", currentResult, actionStatus);
    });
    actions.append(downloadMd);

    const downloadJson = element("button", "Download .json", "copy-button");
    downloadJson.type = "button";
    downloadJson.setAttribute("aria-label", "Download JSON report");
    downloadJson.addEventListener("click", () => {
      downloadDiagnosisReport("json", currentResult, actionStatus);
    });
    actions.append(downloadJson);

    const copy = element("button", "Copy diagnosis", "copy-button");
    copy.type = "button";
    copy.addEventListener("click", async () => {
      const text = formatDiagnosisPlainText(currentResult, { redact: redactSecretsEnabled });
      const ok = text ? await copyTextToClipboard(text) : false;
      if (ok) {
        setActionStatus(
          actionStatus,
          "Copied diagnosis to clipboard" + (redactSecretsEnabled ? " (secrets redacted)." : "."),
          "success"
        );
      } else {
        setActionStatus(actionStatus, "Could not copy automatically. Select the diagnosis text to copy it.", "error");
      }
    });
    actions.append(copy, actionStatus);
    parts.push(actions);

    resultContent.replaceChildren(...parts);
    setResultView("diagnosis");
    const total = matched ? 1 + (result.additional?.length || 0) + (result.omitted || 0) : 0;
    updateStatus(result.state, total > 1 ? total + " matches" : matched ? "Match found" : "No match");
    if (opts.focusResult !== false) {
      resultTitle.focus();
    }
  }

  function checkLog(options) {
    const opts = options || {};
    if (isReadingFile) {
      announceInput("Wait for the current file to finish loading.", "info");
      return;
    }

    const text = log.value;
    if (!text.trim()) {
      cancelPendingAnalysis();
      setInputInvalid(true);
      announceInput("Paste a build log, open a text file, or choose a sample first.", "error");
      resetDiagnosis();
      log.focus();
      return;
    }

    if (text.length > MAX_LENGTH) {
      cancelPendingAnalysis();
      setInputInvalid(true);
      announceInput("Use a log of " + MAX_LENGTH.toLocaleString() + " characters or fewer.", "error");
      showErrorState(
        "Build log is too long",
        "Logs must be " + MAX_LENGTH.toLocaleString() + " characters or fewer. Paste a shorter excerpt around the failure.",
        { statusLabel: "Too long", focusResult: true }
      );
      return;
    }

    setInputInvalid(false);
    if (opts.feedbackMessage) {
      announceInput(opts.feedbackMessage, opts.feedbackTone || "info");
    } else {
      announceInput();
    }

    showLoadingState(
      "Checking your build log",
      "Scanning locally in your browser. Nothing is uploaded.",
      "Checking…"
    );

    scheduleAnalysis(() => {
      try {
        const started = nowMs();
        const result = analyzeLog(log.value);
        lastCheckMs = Math.max(0, nowMs() - started);

        if (result.state === "empty") {
          setInputInvalid(true);
          announceInput("Paste a build log, open a text file, or choose a sample first.", "error");
          resetDiagnosis();
          log.focus();
          return;
        }
        if (result.state === "too-long") {
          setInputInvalid(true);
          announceInput("Use a log of " + MAX_LENGTH.toLocaleString() + " characters or fewer.", "error");
          showErrorState(
            "Build log is too long",
            "Logs must be " + MAX_LENGTH.toLocaleString() + " characters or fewer. Paste a shorter excerpt around the failure.",
            { statusLabel: "Too long", focusResult: true }
          );
          return;
        }
        showDiagnosis(result, { focusResult: opts.focusResult !== false });
      } catch {
        lastCheckMs = null;
        showErrorState(
          "Could not analyze this log",
          "An unexpected error occurred while reading the log in your browser. Try checking a shorter excerpt or reload the page.",
          { statusLabel: "Error", focusResult: true }
        );
      }
    });
  }

  function loadSample(key, options) {
    if (!Object.prototype.hasOwnProperty.call(sampleLogs, key)) return;
    const opts = options || {};
    activeSampleKey = key;
    setLog(sampleLogs[key], { keepSample: true, keepFeedback: Boolean(opts.feedbackMessage) });
    checkLog({
      feedbackMessage: opts.feedbackMessage,
      feedbackTone: opts.feedbackTone || "info",
      focusResult: opts.focusResult
    });
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    checkLog();
  });

  form.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter" && event.target === log) {
      event.preventDefault();
      checkLog();
    }
  });

  log.addEventListener("input", () => {
    inputChanged({ keepSample: activeSampleKey !== null });
  });

  log.addEventListener("scroll", () => {
    if (gutterNumbers && gutterNumbers.style) {
      gutterNumbers.style.transform = "translateY(" + (-(log.scrollTop || 0)) + "px)";
    }
    updateGutterHighlight();
  });

  log.addEventListener("paste", (event) => {
    const pasted = event.clipboardData?.getData("text/plain").replace(/\r\n?/g, "\n");
    const selectionStart = typeof log.selectionStart === "number" ? log.selectionStart : log.value.length;
    const selectionEnd = typeof log.selectionEnd === "number" ? log.selectionEnd : log.value.length;
    const available = MAX_LENGTH - log.value.length + selectionEnd - selectionStart;
    if (pasted && pasted.length > available) {
      event.preventDefault();
      setInputInvalid(true);
      announceInput(
        "That paste exceeds the " + MAX_LENGTH.toLocaleString() + "-character limit. Copy a smaller section around the failure.",
        "error"
      );
    }
  });

  clear.addEventListener("click", () => {
    setLog("");
    announceInput("Log cleared.", "info");
    log.focus();
  });

  resetSample.addEventListener("click", () => {
    if (!activeSampleKey || !Object.prototype.hasOwnProperty.call(sampleLogs, activeSampleKey)) return;
    const label = SAMPLE_LABELS[activeSampleKey] || activeSampleKey;
    loadSample(activeSampleKey, {
      feedbackMessage: "Reset to " + label + " sample.",
      feedbackTone: "info"
    });
  });

  for (const button of sampleButtons) {
    button.addEventListener("click", () => {
      loadSample(button.dataset.sample);
    });
  }

  emptySampleButton.addEventListener("click", () => {
    loadSample("multiple");
  });

  errorEditorButton.addEventListener("click", () => {
    log.focus();
  });

  errorSampleButton.addEventListener("click", () => {
    loadSample("import");
  });

  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !event.target || typeof event.target.closest !== "function") return;
    const openDetails = event.target.closest("details[open]");
    if (openDetails) {
      openDetails.open = false;
      const summary = openDetails.querySelector("summary");
      if (summary) summary.focus();
    }
  });

  async function openLogFile(file) {
    cancelPendingAnalysis();
    const version = ++inputVersion;
    const fileLabel = file.name || "file";

    if (file.size > MAX_LENGTH * 4) {
      announceInput("This file is too large. Open a smaller text log around the failure.", "error");
      showErrorState(
        "File is too large",
        "Choose a plain text or .log excerpt under " + MAX_LENGTH.toLocaleString() + " characters.",
        { statusLabel: "Too large", focusResult: true }
      );
      return;
    }

    isReadingFile = true;
    checkButton.disabled = true;
    announceInput("Reading " + fileLabel + "…", "info");
    showLoadingState(
      "Reading log file",
      "Loading " + fileLabel + " locally in your browser. Nothing is uploaded.",
      "Loading…"
    );

    try {
      const value = await file.text();
      if (version !== inputVersion) return;

      isReadingFile = false;
      checkButton.disabled = false;

      if (value.includes("\0")) {
        announceInput("Choose a plain text or .log file saved as UTF-8.", "error");
        showErrorState(
          "Unsupported file format",
          "That file contains binary data. Open a plain text or .log file saved as UTF-8.",
          { statusLabel: "Invalid file", focusResult: true }
        );
        return;
      }

      if (value.length > MAX_LENGTH) {
        announceInput("This log exceeds " + MAX_LENGTH.toLocaleString() + " characters. Open a shorter excerpt.", "error");
        showErrorState(
          "File log is too long",
          "The file exceeds " + MAX_LENGTH.toLocaleString() + " characters. Open a shorter excerpt around the failure.",
          { statusLabel: "Too long", focusResult: true }
        );
        return;
      }

      setLog(value, { keepFeedback: true });
      announceInput(
        value.trim() ? "Loaded " + fileLabel + ". Select Check my build log to analyze." : fileLabel + " is empty. Paste a log or choose a sample.",
        "info"
      );
      log.focus();
    } catch {
      if (version !== inputVersion) return;
      isReadingFile = false;
      checkButton.disabled = false;
      announceInput("This file could not be opened. Paste the log directly instead.", "error");
      showErrorState(
        "File could not be read",
        "The browser could not read that file. Try choosing another .log or .txt file, or paste the output directly.",
        { statusLabel: "Read error", focusResult: true }
      );
    }
  }

  fileInput.addEventListener("change", () => {
    const [file] = fileInput.files || [];
    fileInput.value = "";
    if (file) openLogFile(file);
  });

  function clearDragState() {
    dragDepth = 0;
    editor.classList.remove("is-dragover");
  }

  editor.addEventListener("dragenter", (event) => {
    if (!event.dataTransfer?.types?.includes("Files")) return;
    event.preventDefault();
    dragDepth += 1;
    editor.classList.add("is-dragover");
  });

  editor.addEventListener("dragover", (event) => {
    if (!event.dataTransfer?.types?.includes("Files")) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    editor.classList.add("is-dragover");
  });

  editor.addEventListener("dragleave", () => {
    if (dragDepth > 0) dragDepth -= 1;
    if (dragDepth === 0) editor.classList.remove("is-dragover");
  });

  editor.addEventListener("drop", (event) => {
    clearDragState();
    const files = event.dataTransfer?.files;
    if (!files || !files.length) return;
    event.preventDefault();
    if (files.length !== 1) {
      announceInput("Open one log file at a time.", "error");
      return;
    }
    openLogFile(files[0]);
  });

  window.addEventListener("dragend", clearDragState);
  window.addEventListener("blur", clearDragState);

  updateCharacterCount();
  syncSampleControls();
  resetDiagnosis();
})();
