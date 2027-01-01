"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.resolve(__dirname, "..");

class FakeClassList {
  constructor() {
    this.set = new Set();
  }
  add(...names) { names.forEach((n) => this.set.add(n)); }
  remove(...names) { names.forEach((n) => this.set.delete(n)); }
  contains(name) { return this.set.has(name); }
}

class FakeElement {
  constructor(tagName = "div", id = "") {
    this.tagName = tagName.toUpperCase();
    this.id = id;
    this.className = "";
    this.classList = new FakeClassList();
    this.dataset = {};
    this.style = {};
    this.attributes = new Map();
    this.listeners = new Map();
    this.children = [];
    this.parentNode = null;
    this.hidden = false;
    this.disabled = false;
    this.checked = false;
    this.open = false;
    this.value = "";
    this.textContent = "";
    this.selectionStart = 0;
    this.selectionEnd = 0;
    this.scrollTop = 0;
    this.scrollLeft = 0;
    this.clientHeight = 192;
    this.offsetWidth = 300;
    this.files = [];
    this.tabIndex = 0;
    this.href = "";
    this.download = "";
    this.rel = "";
  }
  setAttribute(name, value) {
    this.attributes.set(name, String(value));
    if (name === "class") this.className = String(value);
  }
  getAttribute(name) {
    return this.attributes.has(name) ? this.attributes.get(name) : null;
  }
  removeAttribute(name) {
    this.attributes.delete(name);
  }
  addEventListener(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(fn);
  }
  async dispatch(type, event = {}) {
    const evt = {
      type,
      target: this,
      defaultPrevented: false,
      preventDefault() { this.defaultPrevented = true; },
      ...event
    };
    const handlers = this.listeners.get(type) || [];
    for (const fn of handlers) {
      await fn(evt);
    }
    return evt;
  }
  append(...nodes) {
    for (const node of nodes) {
      if (node && typeof node === "object") {
        node.parentNode = this;
        this.children.push(node);
      }
    }
  }
  replaceChildren(...nodes) {
    this.children = [];
    this.append(...nodes);
  }
  remove() {
    if (!this.parentNode) return;
    const idx = this.parentNode.children.indexOf(this);
    if (idx >= 0) this.parentNode.children.splice(idx, 1);
    this.parentNode = null;
  }
  focus() {
    if (this._ownerDocument) this._ownerDocument.activeElement = this;
  }
  setSelectionRange(start, end) {
    this.selectionStart = start;
    this.selectionEnd = end;
  }
  select() {
    this.selectionStart = 0;
    this.selectionEnd = this.value.length;
  }
  click() {
    if (this._ownerDocument && this._ownerDocument._onClick) {
      this._ownerDocument._onClick(this);
    }
  }
  querySelector(selector) {
    if (selector.startsWith(".")) {
      const cls = selector.slice(1);
      return this.querySelectorAll((el) => el.className.split(/\s+/).includes(cls))[0] || null;
    }
    if (selector === "summary") {
      return this.querySelectorAll((el) => el.tagName === "SUMMARY")[0] || null;
    }
    return null;
  }
  querySelectorAll(predicate) {
    const out = [];
    const walk = (node) => {
      for (const child of node.children) {
        if (predicate(child)) out.push(child);
        walk(child);
      }
    };
    walk(this);
    return out;
  }
}

function createHarness(options = {}) {
  const byId = new Map();
  const sampleButtons = [];
  const docListeners = new Map();
  const metaTheme = new FakeElement("meta");
  metaTheme.setAttribute("content", "#f8f9fc");

  const doc = {
    activeElement: null,
    documentElement: new FakeElement("html"),
    body: new FakeElement("body"),
    _onClick: options.onAnchorClick || null,
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, []);
      docListeners.get(type).push(fn);
    },
    async dispatch(type, event = {}) {
      for (const fn of docListeners.get(type) || []) {
        await fn(event);
      }
    },
    createElement(tag) {
      const el = new FakeElement(tag);
      el._ownerDocument = doc;
      return el;
    },
    querySelector(selector) {
      if (selector === 'meta[name="theme-color"]') return metaTheme;
      if (selector.startsWith("#")) return byId.get(selector.slice(1)) || null;
      return null;
    },
    querySelectorAll(selector) {
      if (selector === "[data-sample]") return sampleButtons;
      return [];
    },
    execCommand: options.execCommand
  };
  doc.body._ownerDocument = doc;

  const make = (id, tag = "div") => {
    const el = new FakeElement(tag, id);
    el._ownerDocument = doc;
    byId.set(id, el);
    return el;
  };

  [
    ["log-form", "form"],
    ["build-log", "textarea"],
    ["log-editor", "div"],
    ["gutter-numbers", "pre"],
    ["gutter-highlight", "div"],
    ["log-file", "input"],
    ["log-count", "span"],
    ["clear-log", "button"],
    ["reset-sample", "button"],
    ["check-log-btn", "button"],
    ["shortcut-key", "kbd"],
    ["input-feedback", "p"],
    ["result-card", "section"],
    ["result-title", "h3"],
    ["result-status", "span"],
    ["result-status-text", "span"],
    ["result-empty", "div"],
    ["empty-sample-btn", "button"],
    ["result-loading", "div"],
    ["result-loading-title", "h4"],
    ["result-loading-text", "p"],
    ["result-error", "div"],
    ["result-error-title", "h4"],
    ["result-error-text", "p"],
    ["error-action-editor", "button"],
    ["error-action-sample", "button"],
    ["result-content", "div"],
    ["theme-toggle", "button"],
    ["coverage-summary", "p"],
    ["rule-catalog", "div"]
  ].forEach(([id, tag]) => make(id, tag));

  const themeIcon = new FakeElement("span");
  themeIcon.className = "theme-icon";
  const themeLabel = new FakeElement("span");
  themeLabel.className = "theme-label";
  byId.get("theme-toggle").append(themeIcon, themeLabel);

  for (const key of ["import", "dependency", "command", "lockfile", "environment", "ssr", "tailwind", "multiple"]) {
    const btn = new FakeElement("button");
    btn._ownerDocument = doc;
    btn.dataset.sample = key;
    sampleButtons.push(btn);
  }

  const rafQueue = [];
  const createdBlobs = [];
  const revokedUrls = [];
  const timers = [];

  const urlApi = {
    createObjectURL(blob) {
      if (options.throwOnCreateObjectURL) throw new Error("URL failed");
      const url = "blob:mock/" + (createdBlobs.length + 1);
      createdBlobs.push({ url, blob });
      return url;
    },
    revokeObjectURL(url) {
      revokedUrls.push(url);
    }
  };

  class MockBlob {
    constructor(parts, init) {
      this.parts = parts;
      this.type = init?.type || "";
    }
  }

  const context = {
    console,
    performance: { now: () => 10 },
    navigator: {
      userAgent: "Windows",
      clipboard: options.clipboard
    },
    matchMedia: () => ({ matches: Boolean(options.prefersDark), addEventListener() {} }),
    document: doc,
    Blob: options.disableBlob ? undefined : MockBlob,
    URL: urlApi,
    getComputedStyle: () => ({ lineHeight: "20.8px" }),
    setTimeout: (fn, delay) => {
      const entry = { fn, delay, cancelled: false };
      timers.push(entry);
      return entry;
    },
    clearTimeout: (entry) => {
      if (entry) entry.cancelled = true;
    },
    requestAnimationFrame: (fn) => {
      const entry = { fn, cancelled: false };
      rafQueue.push(entry);
      return entry;
    },
    cancelAnimationFrame: (entry) => {
      if (entry) entry.cancelled = true;
    },
    addEventListener() {},
    removeEventListener() {}
  };
  context.window = context;
  context.globalThis = context;

  vm.createContext(context);
  for (const file of ["diagnostics.js", "report.js", "app.js"]) {
    const src = fs.readFileSync(path.join(ROOT, "public/assets", file), "utf8");
    vm.runInContext(src, context, { filename: file });
  }

  function flushRAF() {
    while (rafQueue.length) {
      const job = rafQueue.shift();
      if (!job.cancelled) job.fn();
    }
  }

  function findButtonsByText(root, text) {
    return root.querySelectorAll((el) => el.tagName === "BUTTON" && el.textContent === text);
  }

  return {
    el: (id) => byId.get(id),
    doc,
    metaTheme,
    sampleButtons,
    createdBlobs,
    revokedUrls,
    timers,
    flushRAF,
    findButtonsByText
  };
}

test("initial empty state, rule catalog hydration, sample loading, edit, and sample reset flow", async () => {
  const h = createHarness();
  assert.equal(h.el("result-empty").hidden, false);
  assert.equal(h.el("clear-log").disabled, true);
  assert.equal(h.el("reset-sample").disabled, true);
  assert.equal(h.el("log-count").textContent, "0 lines · 0 characters");
  assert.equal(h.el("coverage-summary").textContent, "19 diagnostic rules across 6 categories");
  assert.equal(h.el("rule-catalog").children.length, 6);

  const importBtn = h.sampleButtons.find((b) => b.dataset.sample === "import");
  await importBtn.dispatch("click");

  assert.equal(h.el("result-loading").hidden, false);
  assert.equal(h.el("result-card").getAttribute("aria-busy"), "true");
  assert.equal(importBtn.getAttribute("aria-pressed"), "true");
  assert.equal(h.el("gutter-numbers").textContent, "1\n2\n3\n4\n5\n6\n7");

  h.flushRAF();
  assert.equal(h.el("result-content").hidden, false);
  assert.equal(h.el("result-status").dataset.state, "matched");
  assert.equal(h.el("gutter-highlight").hidden, false);

  // Editing sample resets diagnosis and enables Reset sample.
  h.el("build-log").value += "\n// edited line";
  await h.el("build-log").dispatch("input");
  assert.equal(h.el("result-empty").hidden, false);
  assert.equal(h.el("gutter-highlight").hidden, true);
  assert.equal(importBtn.getAttribute("aria-pressed"), "false");
  assert.equal(h.el("reset-sample").disabled, false);

  await h.el("reset-sample").dispatch("click");
  assert.equal(h.el("reset-sample").disabled, true);
  assert.equal(importBtn.getAttribute("aria-pressed"), "true");
  h.flushRAF();
  assert.equal(h.el("result-content").hidden, false);

  // Clearing resets editor, gutter, and controls.
  await h.el("clear-log").dispatch("click");
  assert.equal(h.el("build-log").value, "");
  assert.equal(h.el("gutter-numbers").textContent, "1");
  assert.equal(h.el("clear-log").disabled, true);
  assert.equal(h.el("reset-sample").disabled, true);
});

test("in-memory theme toggle switches data-theme, aria state, and theme-color without storage", async () => {
  const h = createHarness({ prefersDark: false });
  const toggle = h.el("theme-toggle");
  assert.equal(toggle.getAttribute("aria-pressed"), "false");

  await toggle.dispatch("click");
  assert.equal(h.doc.documentElement.getAttribute("data-theme"), "dark");
  assert.equal(toggle.getAttribute("aria-pressed"), "true");
  assert.equal(h.metaTheme.getAttribute("content"), "#0f1322");

  await toggle.dispatch("click");
  assert.equal(h.doc.documentElement.getAttribute("data-theme"), "light");
  assert.equal(toggle.getAttribute("aria-pressed"), "false");
  assert.equal(h.metaTheme.getAttribute("content"), "#f8f9fc");
});

test("SSR and Tailwind samples match and Show in log updates CRLF range and gutter", async () => {
  const h = createHarness();
  await h.sampleButtons.find((b) => b.dataset.sample === "ssr").dispatch("click");
  h.flushRAF();
  assert.equal(h.el("result-status").dataset.state, "matched");

  await h.sampleButtons.find((b) => b.dataset.sample === "tailwind").dispatch("click");
  h.flushRAF();
  assert.equal(h.el("result-status").dataset.state, "matched");

  h.el("build-log").value = 'line one\r\nMissing script: "build"\r\nline three';
  await h.el("build-log").dispatch("input");
  await h.el("log-form").dispatch("submit");
  h.flushRAF();

  const [jumpBtn] = h.findButtonsByText(h.el("result-content"), "Show in log");
  await jumpBtn.dispatch("click");
  assert.equal(h.el("build-log").selectionStart, 10);
  assert.equal(h.el("build-log").selectionEnd, 33);
  assert.equal(h.el("log-editor").classList.contains("is-highlighted"), true);
  assert.equal(h.el("gutter-highlight").hidden, false);
});

test("Markdown & JSON downloads redact secrets by default and handle errors gracefully", async () => {
  const anchors = [];
  const h = createHarness({
    onAnchorClick: (anchor) => { anchors.push(anchor); }
  });
  h.el("build-log").value = 'API_KEY=supersecretvalue123\nMissing script: "build"';
  await h.el("build-log").dispatch("input");
  await h.el("log-form").dispatch("submit");
  h.flushRAF();

  const [mdBtn] = h.findButtonsByText(h.el("result-content"), "Download .md");
  const [jsonBtn] = h.findButtonsByText(h.el("result-content"), "Download .json");
  await mdBtn.dispatch("click");
  await jsonBtn.dispatch("click");

  assert.equal(anchors.length, 2);
  assert.match(anchors[0].download, /^buildclinic-diagnosis-missing-script-\d{4}-\d{2}-\d{2}\.md$/);
  assert.match(anchors[1].download, /^buildclinic-diagnosis-missing-script-\d{4}-\d{2}-\d{2}\.json$/);
  assert.equal(h.createdBlobs[0].blob.type, "text/markdown;charset=utf-8");
  assert.equal(h.createdBlobs[1].blob.type, "application/json;charset=utf-8");
  const parsedJson = JSON.parse(h.createdBlobs[1].blob.parts.join(""));
  assert.equal(parsedJson.redacted, true);
  assert.ok(!JSON.stringify(parsedJson).includes("supersecretvalue123"));

  const revokeTimers = h.timers.filter((t) => t.delay === 10000);
  assert.equal(revokeTimers.length, 2);
  revokeTimers.forEach((t) => t.fn());
  assert.equal(h.revokedUrls.length, 2);

  // Error path when createObjectURL fails.
  const failing = createHarness({ throwOnCreateObjectURL: true });
  await failing.sampleButtons.find((b) => b.dataset.sample === "import").dispatch("click");
  failing.flushRAF();
  const [failBtn] = failing.findButtonsByText(failing.el("result-content"), "Download .json");
  await failBtn.dispatch("click");
  const failStatus = failing.el("result-content").querySelectorAll((el) => el.className === "action-status")[0];
  assert.equal(failStatus.dataset.tone, "error");
  assert.match(failStatus.textContent, /Could not download/);
});

test("copy diagnosis fallback, empty/oversized submit, and Ctrl+Enter work cleanly", async () => {
  let execCalled = false;
  const h = createHarness({
    clipboard: undefined,
    execCommand: (cmd) => {
      execCalled = cmd === "copy";
      return true;
    }
  });

  await h.el("log-form").dispatch("submit");
  assert.equal(h.el("build-log").getAttribute("aria-invalid"), "true");

  h.el("build-log").value = "x".repeat(250001);
  await h.el("build-log").dispatch("input");
  await h.el("log-form").dispatch("submit");
  assert.equal(h.el("result-error").hidden, false);

  h.el("build-log").value = 'npm error Missing script: "build"';
  await h.el("build-log").dispatch("input");
  await h.el("log-form").dispatch("keydown", { ctrlKey: true, key: "Enter", target: h.el("build-log") });
  h.flushRAF();

  const [copyBtn] = h.findButtonsByText(h.el("result-content"), "Copy diagnosis");
  await copyBtn.dispatch("click");
  assert.equal(execCalled, true);
  const statusNode = h.el("result-content").querySelectorAll((el) => el.className === "action-status")[0];
  assert.equal(statusNode.dataset.tone, "success");
});

test("Escape closes open details and focuses its summary", async () => {
  const h = createHarness();
  const details = new FakeElement("details");
  details.open = true;
  const summary = new FakeElement("summary");
  summary._ownerDocument = h.doc;
  details.append(summary);

  await h.doc.dispatch("keydown", {
    key: "Escape",
    target: { closest: (sel) => (sel === "details[open]" ? details : null) }
  });
  assert.equal(details.open, false);
  assert.equal(h.doc.activeElement, summary);
});

test("file loading shows loading state, handles errors, and cancels stale reads", async () => {
  const flushMicrotasks = () => new Promise((resolve) => setImmediate(resolve));
  const h = createHarness();

  h.el("log-file").files = [{ name: "bad.bin", size: 10, text: async () => "abc\0def" }];
  await h.el("log-file").dispatch("change");
  await flushMicrotasks();
  assert.equal(h.el("result-error").hidden, false);
  assert.match(h.el("result-error-title").textContent, /Unsupported file format/);

  h.el("log-file").files = [{ name: "huge.log", size: 1_500_000, text: async () => "" }];
  await h.el("log-file").dispatch("change");
  await flushMicrotasks();
  assert.equal(h.el("result-error").hidden, false);
  assert.match(h.el("result-error-title").textContent, /File is too large/);

  h.el("log-file").files = [{ name: "broken.log", size: 20, text: async () => { throw new Error("read fail"); } }];
  await h.el("log-file").dispatch("change");
  await flushMicrotasks();
  assert.equal(h.el("result-error").hidden, false);
  assert.match(h.el("result-error-title").textContent, /could not be read/i);

  let resolveRead;
  h.el("log-file").files = [{
    name: "deploy.log",
    size: 40,
    text: () => new Promise((resolve) => { resolveRead = resolve; })
  }];
  await h.el("log-file").dispatch("change");
  assert.equal(h.el("result-loading").hidden, false);
  assert.equal(h.el("check-log-btn").disabled, true);
  resolveRead('Missing script: "build"');
  await flushMicrotasks();
  assert.equal(h.el("check-log-btn").disabled, false);
  assert.equal(h.el("build-log").value, 'Missing script: "build"');

  let resolveStale;
  h.el("log-file").files = [{
    name: "stale.log",
    size: 40,
    text: () => new Promise((resolve) => { resolveStale = resolve; })
  }];
  await h.el("log-file").dispatch("change");
  h.el("build-log").value = "manual user edit";
  await h.el("build-log").dispatch("input");
  resolveStale("stale content");
  await flushMicrotasks();
  assert.equal(h.el("build-log").value, "manual user edit");
  assert.equal(h.el("check-log-btn").disabled, false);
});

test("missing diagnostics module displays recoverable error state instead of throwing", () => {
  const byId = new Map();
  const doc = {
    activeElement: null,
    documentElement: new FakeElement("html"),
    body: new FakeElement("body"),
    addEventListener() {},
    createElement: (tag) => new FakeElement(tag),
    querySelector: (selector) => byId.get(selector.slice(1)) || null,
    querySelectorAll: () => []
  };
  [
    "log-form", "build-log", "log-editor", "gutter-numbers", "gutter-highlight",
    "log-file", "log-count", "clear-log", "reset-sample", "check-log-btn",
    "input-feedback", "result-card", "result-title", "result-status",
    "result-status-text", "result-empty", "empty-sample-btn", "result-loading",
    "result-loading-title", "result-loading-text", "result-error",
    "result-error-title", "result-error-text", "error-action-editor",
    "error-action-sample", "result-content"
  ].forEach((id) => byId.set(id, new FakeElement("div", id)));

  const ctx = { console, navigator: { userAgent: "Windows" }, document: doc, addEventListener() {}, removeEventListener() {} };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, "public/assets/app.js"), "utf8"), ctx, { filename: "app.js" });

  assert.equal(byId.get("check-log-btn").disabled, true);
  assert.equal(byId.get("result-error").hidden, false);
  assert.match(byId.get("result-error-title").textContent, /could not load/i);
});
