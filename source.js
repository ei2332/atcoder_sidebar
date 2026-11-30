// ==UserScript==
// @name         AtCoder Sidebar
// @name:ja      AtCoder サイドバー
// @namespace    https://github.com/ei2332
// @version      2.0.0
// @description  Displays favorite-user standings and problem statistics on AtCoder contest pages.
// @description:ja AtCoderのコンテストページに、お気に入り順位表と問題統計を表示します。
// @match        https://atcoder.jp/contests/*
// @grant        GM_xmlhttpRequest
// @grant        GM_registerMenuCommand
// @connect      atcoder.jp
// @author       ei2332
// @license      MIT
// ==/UserScript==
"use strict";
(() => {
  // src/API.ts
  var API = class {
    static json(url) {
      return new Promise((resolve, reject) => {
        const fail = () => reject(new Error("\u9806\u4F4D\u8868\u306E\u901A\u4FE1\u306B\u5931\u6557\u3057\u307E\u3057\u305F"));
        GM_xmlhttpRequest({
          method: "GET",
          url,
          timeout: 3e4,
          onerror: fail,
          onabort: fail,
          ontimeout: fail,
          onload(response) {
            if (response.status < 200 || response.status >= 300) {
              reject(new Error("HTTP " + response.status));
              return;
            }
            try {
              resolve(JSON.parse(response.responseText));
            } catch (error) {
              reject(error);
            }
          }
        });
      });
    }
  };

  // src/ParsePage.ts
  var ParsePage = class {
    static parsed;
    static get info() {
      return this.parsed;
    }
    static init() {
      const profile = Array.from(document.querySelectorAll('a[href^="/users/"]')).find((link) => ["My Profile", "\u30DE\u30A4\u30D7\u30ED\u30D5\u30A3\u30FC\u30EB"].includes(link.textContent.trim()));
      this.parsed = Object.freeze({
        contestId: location.pathname.match(/^\/contests\/([^/]+)/)?.[1] ?? null,
        currentUser: profile?.pathname.slice("/users/".length) || null
      });
    }
  };

  // src/dom.ts
  function createElement(tagName, options = {}, children = []) {
    const element = document.createElement(tagName);
    if (options.className) element.className = options.className;
    if (options.text !== void 0) element.textContent = String(options.text);
    if (options.id) element.id = options.id;
    Object.entries(options.attributes || {}).forEach(([name, value]) => {
      element.setAttribute(name, String(value));
    });
    const childList = Array.isArray(children) ? children : [children];
    childList.filter(Boolean).forEach((child) => element.appendChild(child));
    return element;
  }
  function createMessage(text) {
    return createElement("div", { className: "acs-message", text });
  }

  // src/Storage.ts
  var Storage = class {
    static memory = /* @__PURE__ */ new Map();
    static get(key) {
      return this.memory.get(key);
    }
    static set(key, value) {
      this.memory.set(key, value);
    }
    static remove(key) {
      this.memory.delete(key);
    }
    static getPersistent(key) {
      try {
        return JSON.parse(localStorage.getItem("acs:" + key) ?? "null");
      } catch {
        return void 0;
      }
    }
    static setPersistent(key, value) {
      localStorage.setItem("acs:" + key, JSON.stringify(value));
    }
    static removePersistent(key) {
      localStorage.removeItem("acs:" + key);
    }
  };

  // src/Standings.ts
  function favorites() {
    const users = /* @__PURE__ */ new Set();
    try {
      const saved = JSON.parse(localStorage.getItem("fav") ?? "[]");
      if (Array.isArray(saved)) {
        for (const user of saved) if (typeof user === "string") users.add(user);
      }
    } catch {
    }
    if (ParsePage.info.currentUser) users.add(ParsePage.info.currentUser);
    return users;
  }
  function status(result) {
    if (result?.Status === 1) return "ac";
    if (result?.Pending) return "pending";
    return (result?.Count ?? 0) > 0 ? "wa" : "none";
  }
  function innerRating(rating, competitions) {
    const normalized = rating < 400 ? 400 * (1 - Math.log(400 / rating)) : rating;
    const adjustment = Math.sqrt(1 - 0.81 ** competitions) / (1 - 0.9 ** competitions) - 1;
    return normalized + 1200 * adjustment / (Math.sqrt(19) - 1);
  }
  var Standings = class {
    static events = new EventTarget();
    static get data() {
      return Storage.get("standings");
    }
    static update(raw) {
      const previous = this.data;
      const { currentUser } = ParsePage.info;
      const users = favorites();
      const rows = raw.StandingsData;
      const me = rows.find((row) => row.UserScreenName === currentUser);
      const taskMeta = raw.TaskInfo.map((task) => ({ name: task.TaskScreenName, assignment: task.Assignment }));
      const tasks = taskMeta.map((task) => {
        const entries = rows.filter((row) => !row.UserIsDeleted && row.TaskResults?.[task.name]);
        const result = (row) => row.TaskResults[task.name];
        const maximum = entries.reduce((score, row) => Math.max(score, result(row).Score), 0);
        const ratings = maximum > 0 ? entries.filter((row) => row.Competitions > 0 && result(row).Score === maximum).map((row) => innerRating(Math.max(1, row.Rating), row.Competitions)).sort((a, b) => a - b) : [];
        return {
          ...task,
          acCount: entries.filter((row) => result(row).Status === 1).length,
          ratings,
          solvedByCurrentUser: me?.TaskResults?.[task.name]?.Status === 1
        };
      });
      const standings = rows.filter((row) => !row.UserIsDeleted && users.has(row.UserScreenName)).map((row) => ({
        user: row.UserScreenName,
        rank: row.Rank,
        isCurrentUser: row.UserScreenName === currentUser,
        results: Object.fromEntries(taskMeta.map(({ name }) => [name, status(row.TaskResults?.[name])]))
      }));
      const judging = Object.values(me?.TaskResults ?? {}).some((result) => result?.Pending);
      const fixed = raw.Fixed === true;
      Storage.set("standings", { taskMeta, tasks, standings, judging, fixed });
      this.events.dispatchEvent(new CustomEvent("updated", { detail: { judging, fixed } }));
      if (judging !== (previous?.judging ?? false)) this.events.dispatchEvent(new Event(judging ? "judgeStart" : "judgeEnd"));
      if (fixed && !previous?.fixed) this.events.dispatchEvent(new Event("fixed"));
    }
  };

  // src/ProblemsHTML.ts
  var RATING_BANDS = [
    { label: "\u7070", minimum: -Infinity, color: "#808080" },
    { label: "\u8336", minimum: 400, color: "#804000" },
    { label: "\u7DD1", minimum: 800, color: "#008000" },
    { label: "\u6C34", minimum: 1200, color: "#00c0c0" },
    { label: "\u9752", minimum: 1600, color: "#0000ff" },
    { label: "\u9EC4", minimum: 2e3, color: "#c0c000" },
    { label: "\u6A59", minimum: 2400, color: "#ff8000" },
    { label: "\u8D64", minimum: 2800, color: "#ff0000" }
  ];
  function countValuesBelow(sortedValues, target) {
    let lower = -1;
    let upper = sortedValues.length;
    while (upper - lower > 1) {
      const middle = lower + upper >> 1;
      if (sortedValues[middle] < target) lower = middle;
      else upper = middle;
    }
    return upper;
  }
  function createRatingBar(ratings) {
    const bar = createElement("div", { className: "acs-rate-bar" });
    if (ratings.length < 100) {
      bar.style.opacity = "0.4";
      bar.title = "\u30B5\u30F3\u30D7\u30EB\u6570\u304C\u5C11\u306A\u3044\u305F\u3081\u7CBE\u5EA6\u304C\u4F4E\u3044\u53EF\u80FD\u6027\u304C\u3042\u308A\u307E\u3059";
    }
    RATING_BANDS.forEach((band, index) => {
      const lower = countValuesBelow(ratings, band.minimum);
      const upper = index + 1 < RATING_BANDS.length ? countValuesBelow(ratings, RATING_BANDS[index + 1].minimum) : ratings.length;
      const ratio = (upper - lower) / ratings.length;
      if (ratio <= 0) return;
      const segment = createElement("span");
      segment.style.width = `${ratio * 100}%`;
      segment.style.background = band.color;
      segment.title = `${band.label}: ${Math.round(ratio * 100)}%`;
      bar.appendChild(segment);
    });
    return bar;
  }
  var ProblemsHTML = class {
    static render() {
      const cache = Standings.data;
      const contestId = ParsePage.info.contestId;
      if (!cache?.tasks) return createMessage("\u30C7\u30FC\u30BF\u53D6\u5F97\u4E2D...");
      const table = createElement("table", { className: "acs-problems-table" });
      const headerRow = table.createTHead().insertRow();
      ["\u554F\u984C", "AC\u6570", "\u5185\u90E8\u30EC\u30FC\u30C8"].forEach((label) => {
        headerRow.appendChild(createElement("th", { text: label }));
      });
      const body = table.createTBody();
      cache.tasks.forEach((task) => {
        const row = body.insertRow();
        if (task.solvedByCurrentUser) row.classList.add("acs-solved-problem");
        const problemCell = row.insertCell();
        problemCell.className = "acs-problem-label";
        problemCell.appendChild(createElement("a", {
          text: task.assignment,
          attributes: { href: `/contests/${encodeURIComponent(contestId ?? "")}/tasks/${encodeURIComponent(task.name)}` }
        }));
        row.insertCell().textContent = `n=${task.acCount}`;
        const ratingCell = row.insertCell();
        const ratings = task.ratings;
        if (ratings.length > 0) ratingCell.appendChild(createRatingBar(ratings));
        else ratingCell.textContent = "-";
      });
      return table;
    }
  };

  // src/Settings.ts
  var defaults = { panelWidth: 340, panelHeight: 340, updateInterval: 30, pendingUpdateInterval: 5 };
  var keys = Object.keys(defaults);
  function valid(value) {
    return typeof value === "number" && Number.isFinite(value) && value > 0;
  }
  var Settings = class {
    static events = new EventTarget();
    static current = defaults;
    static get value() {
      return this.current;
    }
    static init() {
      const saved = Storage.getPersistent("config");
      const config = { ...defaults };
      if (saved && typeof saved === "object") {
        for (const key of keys) {
          const value = saved[key];
          if (valid(value)) config[key] = value;
        }
      }
      this.current = Object.freeze(config);
    }
    static save(config) {
      if (!keys.every((key) => valid(config[key]))) throw new Error("\u6B63\u306E\u6570\u5024\u3092\u5165\u529B\u3057\u3066\u304F\u3060\u3055\u3044");
      if (keys.every((key) => config[key] === this.current[key])) return;
      Storage.setPersistent("config", config);
      this.current = Object.freeze({ ...config });
      this.events.dispatchEvent(new Event("changed"));
    }
  };

  // src/Scheduler.ts
  var Scheduler = class {
    constructor(update) {
      this.update = update;
    }
    update;
    timer;
    running = false;
    failed = false;
    state = { judging: false, fixed: false };
    start() {
      Standings.events.addEventListener("updated", (event) => {
        this.state = event.detail;
      });
      let config = Settings.value;
      Settings.events.addEventListener("changed", () => {
        const previous = config;
        config = Settings.value;
        if (this.timer !== void 0 && !this.failed && (previous.updateInterval !== config.updateInterval || previous.pendingUpdateInterval !== config.pendingUpdateInterval)) {
          this.schedule();
        }
      });
      document.addEventListener("visibilitychange", () => {
        this.clear();
        if (!document.hidden) void this.run();
      });
      void this.run();
    }
    clear() {
      window.clearTimeout(this.timer);
      this.timer = void 0;
    }
    schedule() {
      this.clear();
      if (document.hidden || this.state.fixed) return;
      const config = Settings.value;
      const seconds = this.failed ? 10 : this.state.judging ? config.pendingUpdateInterval : config.updateInterval;
      this.timer = window.setTimeout(() => void this.run(), Math.min(2147483647, seconds * 1e3));
    }
    async run() {
      if (this.running || document.hidden || this.state.fixed) return;
      this.clear();
      this.running = true;
      try {
        await this.update();
        this.failed = false;
      } catch (error) {
        console.error("[AtCoder Sidebar]", error);
        this.failed = true;
      } finally {
        this.running = false;
        this.schedule();
      }
    }
  };

  // src/SettingHTML.ts
  var labels = {
    panelWidth: "\u30D1\u30CD\u30EB\u5E45 (px)",
    panelHeight: "\u30D1\u30CD\u30EB\u9AD8\u3055 (px)",
    updateInterval: "\u901A\u5E38\u6642\u306E\u66F4\u65B0\u9593\u9694 (\u79D2)",
    pendingUpdateInterval: "WJ\u6642\u306E\u66F4\u65B0\u9593\u9694 (\u79D2)"
  };
  var SettingHTML = class {
    static render() {
      const form = createElement("form", { id: "acs-settings-dialog" });
      const inputs = /* @__PURE__ */ new Map();
      for (const key of Object.keys(labels)) {
        const input = createElement("input", { attributes: {
          type: "number",
          step: "any",
          required: "",
          value: String(Settings.value[key])
        } });
        const label = createElement("label", { text: labels[key] }, [input]);
        form.append(createElement("div", { className: "acs-settings-row" }, [label]));
        inputs.set(key, input);
      }
      const message = createElement("output", { attributes: { "aria-live": "polite" } });
      form.append(createElement("button", {
        className: "acs-settings-save",
        text: "\u4FDD\u5B58",
        attributes: { type: "submit" }
      }), message);
      form.addEventListener("submit", (event) => {
        event.preventDefault();
        const config = { ...Settings.value };
        for (const [key, input] of inputs) config[key] = input.valueAsNumber;
        try {
          Settings.save(config);
          message.value = "\u4FDD\u5B58\u3057\u307E\u3057\u305F";
        } catch (error) {
          message.value = "\u4FDD\u5B58\u3067\u304D\u307E\u305B\u3093\u3067\u3057\u305F\u3002" + (error instanceof Error ? error.message : "");
        }
      });
      return form;
    }
  };

  // src/sidebar.css
  var sidebar_default = "#acs-sidebar.is-open ~ #fixed-server-timer,\nbody:has(#acs-sidebar.is-open) #fixed-server-timer {\n    display: none !important;\n}\n\n:root {\n    --acs-panel-width: 340px;\n    --acs-panel-height: 340px;\n}\n\n#acs-sidebar {\n    position: fixed;\n    right: calc(-1 * var(--acs-panel-width));\n    bottom: 0;\n    z-index: 9998;\n    display: flex;\n    flex-direction: column;\n    width: var(--acs-panel-width);\n    height: var(--acs-panel-height);\n    overflow: hidden;\n    background: #fff;\n    border: 1px solid #ccc;\n    border-bottom: 0;\n    border-radius: 6px 6px 0 0;\n    box-shadow: -2px -2px 12px rgba(0, 0, 0, 0.15);\n    transition: right 0.3s ease;\n}\n\n#acs-sidebar.is-open {\n    right: 0;\n}\n\n#acs-sidebar-toggle {\n    position: fixed;\n    right: 0;\n    bottom: 8px;\n    z-index: 9999;\n    padding: 12px 6px;\n    color: #fff;\n    font-size: 13px;\n    writing-mode: vertical-rl;\n    cursor: pointer;\n    background: #00a0e9;\n    border: 0;\n    border-radius: 4px 0 0 4px;\n    transition: right 0.3s ease;\n}\n\n#acs-sidebar-toggle.is-open {\n    right: var(--acs-panel-width);\n}\n\n#acs-tab-bar {\n    display: flex;\n    flex-shrink: 0;\n    align-items: center;\n    min-width: 0;\n    overflow-x: auto;\n    background: #f5f5f5;\n    border-bottom: 2px solid #00a0e9;\n}\n\n.acs-tab-button {\n    flex: 0 0 auto;\n    padding: 6px 14px;\n    margin-bottom: -2px;\n    color: #888;\n    font-size: 12px;\n    font-weight: bold;\n    white-space: nowrap;\n    cursor: pointer;\n    background: none;\n    border: 0;\n    border-bottom: 2px solid transparent;\n}\n\n.acs-tab-button.is-active {\n    color: #00a0e9;\n    background: #fff;\n    border-bottom-color: #00a0e9;\n}\n\n#acs-clock {\n    flex: 0 0 auto;\n    padding: 0 10px;\n    margin-left: auto;\n    color: #333;\n    font-size: 12px;\n    font-weight: bold;\n    font-variant-numeric: tabular-nums;\n    white-space: nowrap;\n}\n\n.acs-panel-content {\n    display: none;\n    flex: 1;\n    min-height: 0;\n    padding: 0 8px 8px;\n    overflow: auto;\n}\n\n.acs-panel-content.is-active {\n    display: block;\n}\n\n.acs-message {\n    padding: 16px;\n    color: #888;\n    font-size: 12px;\n    text-align: center;\n}\n\n.acs-problems-table {\n    width: 100%;\n    font-size: 11px;\n    table-layout: fixed;\n    border-collapse: collapse;\n}\n\n.acs-problems-table th {\n    padding: 3px 4px;\n    font-size: 10px;\n    text-align: center;\n    background: #f0f0f0;\n    border-bottom: 2px solid #ccc;\n}\n\n.acs-problems-table th:nth-child(1) { width: 36px; }\n.acs-problems-table th:nth-child(2) { width: 54px; }\n.acs-problems-table th:nth-child(3) { width: auto; }\n\n.acs-problems-table td {\n    padding: 3px 4px;\n    text-align: center;\n    vertical-align: middle;\n    border-bottom: 1px solid #eee;\n}\n\n.acs-problem-label a {\n    color: #00a0e9;\n    font-weight: bold;\n    text-decoration: none;\n}\n\n.acs-problem-label a:hover {\n    text-decoration: underline;\n}\n\n.acs-rate-bar {\n    display: flex;\n    width: 100%;\n    height: 10px;\n    overflow: hidden;\n    border-radius: 2px;\n}\n\n.acs-rate-bar > span {\n    display: block;\n    height: 100%;\n}\n\n.acs-standings-table {\n    font-size: 12px;\n    white-space: nowrap;\n    border-spacing: 0;\n    border-collapse: separate;\n}\n\n.acs-standings-table th,\n.acs-standings-table td {\n    padding: 4px 5px;\n    text-align: center;\n    border-bottom: 1px solid #eee;\n}\n\n.acs-standings-table thead th {\n    position: sticky;\n    top: 0;\n    z-index: 2;\n    background: #f0f0f0;\n    border-bottom: 2px solid #ccc;\n}\n\n.acs-sticky {\n    position: sticky;\n    z-index: 1;\n    background: #fff;\n}\n\n.acs-sticky-rank { left: 0; }\n.acs-sticky-user { left: 30px; }\n\nthead .acs-sticky {\n    z-index: 3;\n    background: #f0f0f0;\n}\n\n.acs-user {\n    width: 90px;\n    max-width: 90px;\n    overflow: hidden;\n    text-align: left !important;\n    text-overflow: ellipsis;\n}\n\n.acs-status-ac { color: #009900; font-weight: bold; }\n.acs-status-wa { color: #cc0000; }\n\n.acs-current-user td { background: #fff176 !important; }\n.acs-solved-problem td { background: #81c784 !important; }\n\n#acs-settings-dialog {\n    max-width: 300px;\n    padding: 20px;\n    background: #fff;\n    border-radius: 8px;\n    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);\n}\n\n#acs-settings-dialog h3 {\n    margin-top: 0;\n    font-size: 16px;\n}\n\n.acs-settings-row { margin-bottom: 12px; }\n\n.acs-settings-row label {\n    display: block;\n    margin-bottom: 4px;\n    color: #333;\n    font-size: 12px;\n    text-align: left;\n}\n\n.acs-settings-row input {\n    box-sizing: border-box;\n    width: 100%;\n    padding: 4px;\n    border: 1px solid #ccc;\n    border-radius: 4px;\n}\n\n.acs-settings-actions {\n    display: flex;\n    gap: 10px;\n    justify-content: flex-end;\n    margin-top: 20px;\n}\n\n.acs-settings-actions button {\n    padding: 6px 12px;\n    font-size: 12px;\n    cursor: pointer;\n    border-radius: 4px;\n}\n\n.acs-settings-cancel {\n    color: #333;\n    background: #eee;\n    border: 1px solid #ccc;\n}\n\n.acs-settings-save {\n    color: #fff;\n    background: #00a0e9;\n    border: 0;\n}\n";

  // src/InstanceSettings.ts
  var InstanceSettings = class {
    static get open() {
      return Storage.get("open") ?? false;
    }
    static set open(value) {
      Storage.set("open", value);
    }
    static get page() {
      return Storage.get("page");
    }
    static set page(value) {
      Storage.set("page", value);
    }
  };

  // src/Sidebar.ts
  var Sidebar = class {
    static pages = /* @__PURE__ */ new Map();
    static buttons = /* @__PURE__ */ new Map();
    static bar = createElement("div", { id: "acs-tab-bar" });
    static clock = createElement("span", { id: "acs-clock", text: "--:--:--" });
    static content = createElement("section", { className: "acs-panel-content is-active" });
    static panel = createElement("aside", { id: "acs-sidebar" });
    static toggle = createElement("button", {
      id: "acs-sidebar-toggle",
      text: "\u9806\u4F4D\u8868",
      attributes: { type: "button", "aria-label": "AtCoder Sidebar \u3092\u958B\u9589" }
    });
    static init() {
      document.head.append(createElement("style", { text: sidebar_default }));
      this.bar.append(this.clock);
      this.panel.append(this.bar, this.content);
      document.body.append(this.panel, this.toggle);
      this.toggle.addEventListener("click", () => this.setOpen(!InstanceSettings.open));
      const resize = () => {
        const style = document.documentElement.style;
        style.setProperty("--acs-panel-width", Settings.value.panelWidth + "px");
        style.setProperty("--acs-panel-height", Settings.value.panelHeight + "px");
      };
      resize();
      Settings.events.addEventListener("changed", resize);
      this.setOpen(false);
      this.syncClock();
    }
    static syncClock() {
      const source = document.getElementById("fixed-server-timer");
      if (!source) {
        window.setTimeout(() => this.syncClock(), 500);
        return;
      }
      const sync = () => {
        this.clock.textContent = source.textContent.trim() || "--:--:--";
      };
      sync();
      new MutationObserver(sync).observe(source, { subtree: true, childList: true, characterData: true });
    }
    static setOpen(open) {
      InstanceSettings.open = open;
      this.panel.classList.toggle("is-open", open);
      this.toggle.classList.toggle("is-open", open);
      this.toggle.setAttribute("aria-expanded", String(open));
    }
    static select(name) {
      const page = this.pages.get(name);
      if (!page) return;
      InstanceSettings.page = name;
      this.content.replaceChildren(page);
      for (const [label, button] of this.buttons) {
        button.classList.toggle("is-active", label === name);
        button.setAttribute("aria-selected", String(label === name));
      }
    }
    static updatePage(name, element) {
      if (!this.pages.has(name)) {
        const button = createElement("button", {
          className: "acs-tab-button",
          text: name,
          attributes: { type: "button", "aria-selected": "false" }
        });
        button.addEventListener("click", () => this.select(name));
        this.bar.insertBefore(button, this.clock);
        this.buttons.set(name, button);
      }
      this.pages.set(name, element);
      if (!InstanceSettings.page || InstanceSettings.page === name) this.select(name);
    }
  };

  // src/StandingsHTML.ts
  var StandingsHTML = class {
    static render() {
      const cache = Standings.data;
      if (!cache?.standings) return createMessage("\u30C7\u30FC\u30BF\u53D6\u5F97\u4E2D...");
      const taskMeta = cache.taskMeta || [];
      const table = createElement("table", { className: "acs-standings-table" });
      const headerRow = table.createTHead().insertRow();
      const fixedHeaders = [
        { label: "\u9806\u4F4D", className: "acs-sticky acs-sticky-rank", width: "30px" },
        { label: "\u30E6\u30FC\u30B6\u30FC", className: "acs-sticky acs-sticky-user acs-user", width: "90px" }
      ];
      fixedHeaders.forEach((header) => {
        const cell = createElement("th", { className: header.className, text: header.label });
        cell.style.width = header.width;
        headerRow.appendChild(cell);
      });
      taskMeta.forEach((task) => {
        const cell = createElement("th", { text: task.assignment });
        cell.style.width = "28px";
        headerRow.appendChild(cell);
      });
      const body = table.createTBody();
      if (cache.standings.length === 0) {
        const cell = body.insertRow().insertCell();
        cell.colSpan = 2 + taskMeta.length;
        cell.appendChild(createMessage("\u304A\u6C17\u306B\u5165\u308A\u30E6\u30FC\u30B6\u30FC\u304C\u3044\u307E\u305B\u3093"));
        return table;
      }
      cache.standings.forEach((standing) => {
        const row = body.insertRow();
        if (standing.isCurrentUser) row.classList.add("acs-current-user");
        const rank = row.insertCell();
        rank.className = "acs-sticky acs-sticky-rank";
        rank.textContent = String(standing.rank);
        const user = row.insertCell();
        user.className = "acs-sticky acs-sticky-user acs-user";
        user.textContent = standing.user;
        taskMeta.forEach((task) => {
          const cell = row.insertCell();
          const status2 = standing.results[task.name];
          if (status2 === "ac") {
            cell.className = "acs-status-ac";
            cell.textContent = "\u2713";
          } else if (status2 === "pending") {
            cell.textContent = "\u2026";
          } else if (status2 === "wa") {
            cell.textContent = "\u2717";
            cell.className = "acs-status-wa";
          } else {
            cell.textContent = "-";
          }
        });
      });
      return table;
    }
  };

  // src/Core.ts
  var Core = class {
    static scheduler;
    static start() {
      ParsePage.init();
      const { contestId } = ParsePage.info;
      if (!contestId || this.scheduler) return;
      Settings.init();
      Sidebar.init();
      this.renderStandings();
      Sidebar.updatePage("\u8A2D\u5B9A", SettingHTML.render());
      GM_registerMenuCommand("AtCoder Sidebar \u8A2D\u5B9A", () => {
        Sidebar.select("\u8A2D\u5B9A");
        Sidebar.setOpen(true);
      });
      this.scheduler = new Scheduler(async () => {
        const raw = await API.json("https://atcoder.jp/contests/" + encodeURIComponent(contestId) + "/standings/json");
        Standings.update(raw);
        this.renderStandings();
      });
      this.scheduler.start();
    }
    static renderStandings() {
      Sidebar.updatePage("\u9806\u4F4D\u8868", StandingsHTML.render());
      Sidebar.updatePage("\u96E3\u6613\u5EA6", ProblemsHTML.render());
    }
  };

  // src/main.ts
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => Core.start(), { once: true });
  } else {
    Core.start();
  }
})();
