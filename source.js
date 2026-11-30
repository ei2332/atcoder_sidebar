// ==UserScript==
// @name         AtCoder Sidebar
// @name:ja      AtCoder サイドバー
// @namespace    https://github.com/ei2332
// @version      2.2.0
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
    static json(url, timeout) {
      return new Promise((resolve, reject) => {
        const fail = () => reject(new Error("\u9806\u4F4D\u8868\u306E\u901A\u4FE1\u306B\u5931\u6557\u3057\u307E\u3057\u305F"));
        GM_xmlhttpRequest({
          method: "GET",
          url,
          timeout,
          onerror: fail,
          onabort: fail,
          ontimeout: () => reject(new DOMException("\u9806\u4F4D\u8868\u306E\u53D6\u5F97\u671F\u9650\u3092\u8D85\u3048\u307E\u3057\u305F", "TimeoutError")),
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
    static get(key2) {
      return this.memory.get(key2);
    }
    static set(key2, value) {
      this.memory.set(key2, value);
    }
    static remove(key2) {
      this.memory.delete(key2);
    }
    static getPersistent(key2) {
      try {
        return JSON.parse(localStorage.getItem("acs:" + key2) ?? "null");
      } catch {
        return void 0;
      }
    }
    static setPersistent(key2, value) {
      localStorage.setItem("acs:" + key2, JSON.stringify(value));
    }
    static removePersistent(key2) {
      localStorage.removeItem("acs:" + key2);
    }
  };

  // src/difficulty.ts
  function defaultInnerRating(contestId) {
    const match = /^(abc|arc|agc)(\d{3,})$/i.exec(contestId);
    if (!match) return 800;
    const number = Number(match[2]);
    switch (match[1].toLowerCase()) {
      case "abc":
        return number >= 430 ? 1200 : 800;
      case "arc":
        return number >= 104 ? 1e3 : 1600;
      default:
        return number >= 34 ? 1200 : 1600;
    }
  }
  function predictDifficulty(ratings, accepted) {
    if (accepted <= 100 || accepted > ratings.length) return null;
    let low = -1e4;
    let high = 1e4;
    if (accepted < ratings.length) {
      while (high - low > 1) {
        const mid = Math.floor((low + high) / 2);
        const expected = ratings.reduce((sum, r) => sum + 1 / (1 + 6 ** ((mid - r) / 400)), 0);
        if (expected < accepted) high = mid;
        else low = mid;
      }
    }
    const display = accepted === ratings.length ? 0 : Math.round(low >= 400 ? low : 400 * Math.exp(low / 400 - 1));
    return { inner: low, display };
  }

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
    static process(raw) {
      const { currentUser } = ParsePage.info;
      const users = favorites();
      const rows = raw.StandingsData;
      const fallback = defaultInnerRating(ParsePage.info.contestId ?? "");
      const useOld = raw.Fixed === true && rows.some((row) => Number(row.OldRating) > 0);
      const participants = rows.filter((row) => !row.UserIsDeleted && row.TaskResults && (Number(row.TotalResult?.Count) > 0 || Object.values(row.TaskResults).some((r) => r && (r.Score > 0 || Number(r.Count) > 0 || Number(r.Failure) > 0 || r.Pending))));
      const participantRatings = participants.map((row) => {
        const rating = Number(useOld ? row.OldRating : row.Rating);
        return Number.isFinite(rating) && rating > 0 && Number.isFinite(row.Competitions) && row.Competitions > 0 ? innerRating(rating, row.Competitions) : fallback;
      });
      const me = rows.find((row) => row.UserScreenName === currentUser);
      const taskMeta = raw.TaskInfo.map((task) => ({ name: task.TaskScreenName, assignment: task.Assignment }));
      const tasks = taskMeta.map((task) => {
        const entries = rows.filter((row) => !row.UserIsDeleted && row.TaskResults?.[task.name]);
        const result = (row) => row.TaskResults[task.name];
        const maximum = entries.reduce((score, row) => Math.max(score, result(row).Score), 0);
        const ratings = maximum > 0 ? entries.filter((row) => row.Competitions > 0 && result(row).Score === maximum).map((row) => innerRating(Math.max(1, row.Rating), row.Competitions)).sort((a, b) => a - b) : [];
        const accepted = maximum > 0 ? entries.filter((row) => result(row).Score === maximum).length : 0;
        return {
          ...task,
          acCount: entries.filter((row) => result(row).Status === 1).length,
          ratings,
          prediction: predictDifficulty(participantRatings, accepted),
          solvedByCurrentUser: me?.TaskResults?.[task.name]?.Status === 1
        };
      });
      const standings = rows.filter((row) => !row.UserIsDeleted && users.has(row.UserScreenName)).map((row) => ({
        user: row.UserScreenName,
        rank: row.Rank,
        isCurrentUser: row.UserScreenName === currentUser,
        rating: Number.isFinite(row.Rating) ? row.Rating : 0,
        results: Object.fromEntries(taskMeta.map(({ name }) => [name, status(row.TaskResults?.[name])]))
      })).sort((a, b) => a.rank - b.rank || b.rating - a.rating || a.user.localeCompare(b.user, "en"));
      const judging = Object.values(me?.TaskResults ?? {}).some((result) => result?.Pending);
      const fixed = raw.Fixed === true;
      return { taskMeta, tasks, standings, judging, fixed };
    }
    static apply(data) {
      const previous = this.data;
      const { judging, fixed } = data;
      Storage.set("standings", data);
      this.events.dispatchEvent(new CustomEvent("updated", { detail: { judging, fixed } }));
      if (judging !== (previous?.judging ?? false)) this.events.dispatchEvent(new Event(judging ? "judgeStart" : "judgeEnd"));
      if (fixed && !previous?.fixed) this.events.dispatchEvent(new Event("fixed"));
    }
  };

  // src/Settings.ts
  var defaults = { panelWidth: 340, panelHeight: 340, updateInterval: 30, pendingUpdateInterval: 5 };
  var initialConfig = { ...defaults, accentColor: "#00a0e9", hidePageClock: true, showDifficulty: true };
  function validColor(value) {
    return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);
  }
  var keys = Object.keys(defaults);
  function valid(value) {
    return typeof value === "number" && Number.isFinite(value) && value > 0;
  }
  var Settings = class {
    static events = new EventTarget();
    static current = initialConfig;
    static get value() {
      return this.current;
    }
    static pollInterval(judging) {
      const key2 = judging ? "pendingUpdateInterval" : "updateInterval";
      const saved = Storage.getPersistent("config");
      const seconds = saved?.[key2];
      return 1e3 * (valid(seconds) ? seconds : this.current[key2]);
    }
    static init() {
      const saved = Storage.getPersistent("config");
      const config = { ...initialConfig };
      if (saved && typeof saved === "object") {
        if ("showDifficulty" in saved && typeof saved.showDifficulty === "boolean") {
          config.showDifficulty = saved.showDifficulty;
        }
        if ("hidePageClock" in saved && typeof saved.hidePageClock === "boolean") {
          config.hidePageClock = saved.hidePageClock;
        }
        for (const key2 of keys) {
          const value = saved[key2];
          if (valid(value)) config[key2] = value;
        }
        if ("accentColor" in saved && validColor(saved.accentColor)) config.accentColor = saved.accentColor;
      }
      this.current = Object.freeze(config);
    }
    static save(config) {
      if (!keys.every((key2) => valid(config[key2]))) throw new Error("\u6B63\u306E\u6570\u5024\u3092\u5165\u529B\u3057\u3066\u304F\u3060\u3055\u3044");
      if (!validColor(config.accentColor)) throw new Error("\u6709\u52B9\u306ARGB\u8272\u3092\u9078\u629E\u3057\u3066\u304F\u3060\u3055\u3044");
      if (Object.keys(initialConfig).every((key2) => config[key2] === this.current[key2])) return;
      Storage.setPersistent("config", config);
      this.current = Object.freeze({ ...config });
      this.events.dispatchEvent(new Event("changed"));
    }
  };

  // src/ratingBands.ts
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

  // src/ProblemsHTML.ts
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
  function createRatingBar(ratings, predictedInner) {
    const bar = createElement("div", { className: "acs-rate-bar" });
    if (ratings.length < 100) {
      bar.classList.add("is-low-sample");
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
    if (predictedInner !== void 0) {
      const percentile = 100 * countValuesBelow(ratings, predictedInner) / ratings.length;
      const marker = createElement("span", { className: "acs-difficulty-marker", attributes: { "aria-hidden": "true" } });
      marker.style.left = Math.max(1, Math.min(99, percentile)) + "%";
      bar.appendChild(marker);
    }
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
        const prediction = Settings.value.showDifficulty ? task.prediction : null;
        if (ratings.length > 0) ratingCell.appendChild(createRatingBar(ratings, prediction?.inner));
        else ratingCell.textContent = "-";
        if (prediction) ratingCell.appendChild(createElement("div", { text: "\u63A8\u5B9A\u96E3\u6613\u5EA6 " + prediction.display }));
      });
      return table;
    }
  };

  // src/Scheduler.ts
  var Scheduler = class {
    constructor(sync, fetch, display) {
      this.sync = sync;
      this.fetch = fetch;
      this.display = display;
    }
    sync;
    fetch;
    display;
    timer;
    running = false;
    pending = false;
    displayed;
    interval(data) {
      return Settings.pollInterval(data.judging);
    }
    start() {
      const wake = () => void this.run();
      this.sync.subscribe(wake);
      let config = Settings.value;
      Settings.events.addEventListener("changed", () => {
        const previous = config;
        config = Settings.value;
        if (previous.updateInterval !== config.updateInterval || previous.pendingUpdateInterval !== config.pendingUpdateInterval) {
          void this.sync.reschedule((data) => this.interval(data)).then(wake, wake);
        }
      });
      wake();
    }
    async run() {
      if (this.running) {
        this.pending = true;
        return;
      }
      this.running = true;
      window.clearTimeout(this.timer);
      let next;
      try {
        const claim = await this.sync.claim();
        let state = claim.state;
        this.show(state.snapshot);
        if (claim.lease) {
          const { lease } = claim;
          let outcome;
          try {
            const remaining = lease.deadline - Date.now();
            if (remaining <= 0) throw new DOMException("\u671F\u9650\u5207\u308C", "TimeoutError");
            const data = await this.fetch(remaining);
            outcome = Date.now() >= lease.deadline ? "timeout" : { data, interval: this.interval(data) };
          } catch (error) {
            outcome = error instanceof DOMException && error.name === "TimeoutError" ? "timeout" : "error";
            console.warn("[AtCoder Sidebar]", error);
          }
          state = await this.sync.finish(lease, outcome);
          this.show(state.snapshot);
        }
        if (!state.snapshot?.data.fixed || state.owner || state.retrying) next = state.next;
      } catch (error) {
        console.error("[AtCoder Sidebar]", error);
        next = Date.now() + 1e4;
      } finally {
        this.running = false;
        if (this.pending) {
          this.pending = false;
          next = Date.now();
        }
        if (next !== void 0) {
          this.timer = window.setTimeout(() => void this.run(), Math.min(2147483647, Math.max(0, next - Date.now())));
        }
      }
    }
    show(snapshot) {
      if (snapshot && snapshot.id !== this.displayed) {
        this.display(snapshot.data);
        this.displayed = snapshot.id;
      }
    }
  };

  // src/TabSync.ts
  var initialAllowance = 5e3;
  var fixedCacheLifetime = 30 * 6e4;
  var TabSync = class {
    constructor(key2) {
      this.key = key2;
      this.channel = new BroadcastChannel(key2);
      this.database = new Promise((resolve, reject) => {
        const request = indexedDB.open("acs-tab-sync-v1", 1);
        request.onupgradeneeded = () => request.result.createObjectStore("contests");
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    }
    key;
    channel;
    database;
    subscribe(wake) {
      this.channel.onmessage = wake;
    }
    // Keep network and standings processing outside the lock. Resolve only after commit.
    async transaction(change) {
      const db = await this.database;
      return navigator.locks.request(this.key, () => new Promise((resolve, reject) => {
        const tx = db.transaction("contests", "readwrite");
        const store = tx.objectStore("contests");
        const read = store.get(this.key);
        let state;
        read.onsuccess = () => {
          state = read.result ?? { next: 0, allowance: initialAllowance };
          if (change(state)) store.put(state, this.key);
        };
        tx.oncomplete = () => resolve(state);
        tx.onabort = () => reject(tx.error ?? new Error("\u9806\u4F4D\u8868\u306E\u540C\u671F\u306B\u5931\u6557\u3057\u307E\u3057\u305F"));
      }));
    }
    async claim() {
      let lease;
      const state = await this.transaction((record) => {
        const now = Date.now();
        if (record.next > now) return false;
        if (record.snapshot?.data.fixed && now - record.snapshot.saved < fixedCacheLifetime) return false;
        record.owner = crypto.randomUUID();
        record.next = now + record.allowance;
        lease = { id: record.owner, deadline: record.next };
        return true;
      });
      return { state, lease };
    }
    async finish(lease, outcome) {
      let notify = false;
      const state = await this.transaction((record) => {
        const owns = record.owner === lease.id && record.next === lease.deadline;
        if (outcome === "timeout") {
          record.allowance = Math.min(3e4, record.allowance + 5e3);
        } else if (!owns) return false;
        if (!owns) return true;
        delete record.owner;
        const now = Date.now();
        notify = true;
        record.retrying = typeof outcome === "string";
        if (typeof outcome === "object") {
          record.snapshot = { id: lease.id, saved: now, data: outcome.data };
          record.next = now + outcome.interval;
          record.allowance = Math.max(3e3, record.allowance - 1e3);
        } else {
          record.next = outcome === "timeout" ? now : now + 1e4;
        }
        return true;
      });
      if (notify) this.channel.postMessage("updated");
      return state;
    }
    async reschedule(interval) {
      let changed = false;
      await this.transaction((record) => {
        if (record.owner || record.retrying || !record.snapshot || record.snapshot.data.fixed) return false;
        record.next = record.snapshot.saved + interval(record.snapshot.data);
        return changed = true;
      });
      if (changed) this.channel.postMessage("updated");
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
    static open() {
      if (document.querySelector("#acs-settings-dialog[open]")) return;
      const dialog = createElement("dialog", {
        id: "acs-settings-dialog",
        attributes: { "aria-labelledby": "acs-settings-title" }
      });
      const form = createElement("form");
      form.append(createElement("h3", { id: "acs-settings-title", text: "AtCoder Sidebar \u8A2D\u5B9A" }));
      const inputs = /* @__PURE__ */ new Map();
      for (const key2 of Object.keys(labels)) {
        const input = createElement("input", { attributes: {
          type: "number",
          step: "any",
          required: "",
          value: String(Settings.value[key2])
        } });
        const label = createElement("label", { text: labels[key2] }, [input]);
        form.append(createElement("div", { className: "acs-settings-row" }, [label]));
        inputs.set(key2, input);
      }
      function colorInput(label, value) {
        const input = createElement("input", { attributes: { type: "color", value } });
        form.append(createElement("div", { className: "acs-settings-row" }, [
          createElement("label", { text: label + " " }, [input])
        ]));
        return input;
      }
      const accent = colorInput("\u30A2\u30AF\u30BB\u30F3\u30C8\u8272", Settings.value.accentColor);
      const hideClock = createElement("input", { attributes: { type: "checkbox" } });
      hideClock.checked = Settings.value.hidePageClock;
      const clockLabel = createElement("label", {}, [
        hideClock,
        document.createTextNode(" \u30B5\u30A4\u30C9\u30D0\u30FC\u3092\u958B\u3044\u3066\u3044\u308B\u9593\u306F AtCoder \u672C\u4F53\u306E\u6642\u8A08\u3092\u96A0\u3059")
      ]);
      form.append(createElement("div", { className: "acs-settings-row" }, [clockLabel]));
      const showDifficulty = createElement("input", { attributes: { type: "checkbox" } });
      showDifficulty.checked = Settings.value.showDifficulty;
      form.append(createElement("fieldset", { className: "acs-settings-row" }, [
        createElement("legend", { text: "\u4E88\u6E2C\u6A5F\u80FD" }),
        createElement("label", {}, [showDifficulty, document.createTextNode(" \u554F\u984C\u306E\u63A8\u5B9A\u96E3\u6613\u5EA6\u3092\u8868\u793A")]),
        createElement("small", { text: "\u203B \u4E88\u6E2C\u5024\u306F\u76EE\u5B89\u3067\u3059\u3002\u6B63\u78BA\u6027\u306F\u4FDD\u8A3C\u3055\u308C\u307E\u305B\u3093\u3002" })
      ]));
      const message = createElement("output", { attributes: { "aria-live": "polite" } });
      const cancel = createElement("button", {
        className: "acs-settings-cancel",
        text: "\u30AD\u30E3\u30F3\u30BB\u30EB",
        attributes: { type: "button" }
      });
      cancel.addEventListener("click", () => dialog.close());
      const save = createElement("button", {
        className: "acs-settings-save",
        text: "\u4FDD\u5B58",
        attributes: { type: "submit" }
      });
      form.append(message, createElement("div", { className: "acs-settings-actions" }, [cancel, save]));
      form.addEventListener("submit", (event) => {
        event.preventDefault();
        const config = {
          ...Settings.value,
          hidePageClock: hideClock.checked,
          accentColor: accent.value,
          showDifficulty: showDifficulty.checked
        };
        for (const [key2, input] of inputs) config[key2] = input.valueAsNumber;
        try {
          Settings.save(config);
          dialog.close();
        } catch (error) {
          message.value = "\u4FDD\u5B58\u3067\u304D\u307E\u305B\u3093\u3067\u3057\u305F\u3002" + (error instanceof Error ? error.message : "");
        }
      });
      dialog.append(form);
      dialog.addEventListener("close", () => dialog.remove(), { once: true });
      document.body.append(dialog);
      dialog.showModal();
    }
  };

  // src/sidebar.css
  var sidebar_default = 'body:has(#acs-sidebar.is-open.acs-hide-clock) #fixed-server-timer {\n    display: none !important;\n}\n\n:root {\n    --acs-bg: #fff;\n    --acs-ink: #333;\n    --acs-surface: color-mix(in srgb, var(--acs-bg) 94%, var(--acs-ink));\n    --acs-panel-width: 340px;\n    --acs-panel-height: 340px;\n    --acs-drawer-width: min(var(--acs-panel-width), calc(100vw - 44px));\n    --acs-drawer-height: min(var(--acs-panel-height), calc(100vh - 44px));\n}\n\n#acs-sidebar {\n    position: fixed;\n    z-index: 9998;\n    display: flex;\n    flex-direction: column;\n    box-sizing: border-box;\n    color: var(--acs-ink);\n    width: var(--acs-drawer-width);\n    height: var(--acs-drawer-height);\n    overflow: hidden;\n    background: var(--acs-bg);\n    border: 1px solid #ccc;\n    border-radius: var(--acs-corners);\n    box-shadow: -2px -2px 12px rgba(0, 0, 0, 0.15);\n    transform: translate(var(--acs-slide-x, 0), var(--acs-slide-y, 0));\n    visibility: hidden;\n    transition: transform 0.3s ease, visibility 0s 0.3s;\n}\n\n#acs-sidebar.is-open {\n    transform: none;\n    visibility: visible;\n    transition-delay: 0s;\n}\n\n#acs-sidebar-toggle {\n    position: fixed;\n    z-index: 9999;\n    width: max-content;\n    height: max-content;\n    white-space: nowrap;\n    padding: 12px 6px;\n    color: var(--acs-accent-ink);\n    font-size: 13px;\n    writing-mode: vertical-rl;\n    cursor: grab;\n    touch-action: none;\n    user-select: none;\n    background: var(--acs-accent);\n    border: 0;\n    border-radius: var(--acs-corners);\n    transition: transform 0.3s ease;\n}\n\n#acs-sidebar[data-edge="left"], #acs-sidebar-toggle[data-edge="left"] {\n    left: 0;\n    --acs-corners: 0 5px 5px 0;\n    --acs-slide-x: -100%;\n    --acs-open-x: var(--acs-drawer-width);\n}\n#acs-sidebar[data-edge="right"], #acs-sidebar-toggle[data-edge="right"] {\n    right: 0;\n    --acs-corners: 5px 0 0 5px;\n    --acs-slide-x: 100%;\n    --acs-open-x: calc(-1 * var(--acs-drawer-width));\n}\n#acs-sidebar[data-edge="left"], #acs-sidebar[data-edge="right"],\n#acs-sidebar-toggle[data-edge="left"], #acs-sidebar-toggle[data-edge="right"] {\n    top: var(--acs-along);\n    translate: 0 var(--acs-offset);\n}\n#acs-sidebar[data-edge="top"], #acs-sidebar-toggle[data-edge="top"] {\n    top: 0;\n    --acs-corners: 0 0 5px 5px;\n    --acs-slide-y: -100%;\n    --acs-open-y: var(--acs-drawer-height);\n}\n#acs-sidebar[data-edge="bottom"], #acs-sidebar-toggle[data-edge="bottom"] {\n    bottom: 0;\n    --acs-corners: 5px 5px 0 0;\n    --acs-slide-y: 100%;\n    --acs-open-y: calc(-1 * var(--acs-drawer-height));\n}\n#acs-sidebar[data-edge="top"], #acs-sidebar[data-edge="bottom"],\n#acs-sidebar-toggle[data-edge="top"], #acs-sidebar-toggle[data-edge="bottom"] {\n    left: var(--acs-along);\n    translate: var(--acs-offset) 0;\n}\n#acs-sidebar-toggle[data-edge="top"], #acs-sidebar-toggle[data-edge="bottom"] {\n    writing-mode: horizontal-tb;\n    padding: 6px 12px;\n}\n#acs-sidebar-toggle.is-open {\n    cursor: pointer;\n    transform: translate(var(--acs-open-x, 0), var(--acs-open-y, 0));\n}\n#acs-sidebar-toggle.is-dragging {\n    inset: var(--acs-drag-y) auto auto var(--acs-drag-x);\n    transition: none;\n    transform: none;\n    translate: none;\n    cursor: grabbing;\n}\n\n#acs-tab-bar {\n    display: flex;\n    flex-shrink: 0;\n    align-items: center;\n    min-width: 0;\n    overflow-x: auto;\n    background: var(--acs-surface);\n    border-bottom: 2px solid var(--acs-accent);\n}\n\n.acs-tab-button {\n    flex: 0 0 auto;\n    padding: 6px 14px;\n    margin-bottom: -2px;\n    color: var(--acs-ink);\n    font-size: 12px;\n    font-weight: bold;\n    white-space: nowrap;\n    cursor: pointer;\n    background: none;\n    border: 0;\n    border-bottom: 2px solid transparent;\n}\n\n.acs-tab-button.is-active {\n    color: var(--acs-accent-ink);\n    background: var(--acs-accent);\n    border-bottom-color: var(--acs-accent);\n}\n\n#acs-clock {\n    flex: 0 0 auto;\n    padding: 0 10px;\n    margin-left: auto;\n    color: var(--acs-ink);\n    font-size: 12px;\n    font-weight: bold;\n    font-variant-numeric: tabular-nums;\n    white-space: nowrap;\n}\n\n.acs-panel-content {\n    display: none;\n    flex: 1;\n    min-height: 0;\n    padding: 0 8px 8px;\n    overflow: auto;\n}\n\n.acs-panel-content.is-active {\n    display: block;\n}\n\n.acs-message {\n    padding: 16px;\n    color: var(--acs-ink);\n    font-size: 12px;\n    text-align: center;\n}\n\n.acs-problems-table {\n    width: 100%;\n    font-size: 11px;\n    table-layout: fixed;\n    border-collapse: collapse;\n}\n\n.acs-problems-table th {\n    padding: 3px 4px;\n    font-size: 10px;\n    text-align: center;\n    background: var(--acs-surface);\n    border-bottom: 2px solid #ccc;\n}\n\n.acs-problems-table th:nth-child(1) { width: 36px; }\n.acs-problems-table th:nth-child(2) { width: 54px; }\n.acs-problems-table th:nth-child(3) { width: auto; }\n\n.acs-problems-table td {\n    padding: 3px 4px;\n    text-align: center;\n    vertical-align: middle;\n    border-bottom: 1px solid #eee;\n}\n\n.acs-problem-label a {\n    color: inherit;\n    font-weight: bold;\n    text-decoration: underline var(--acs-accent) 2px;\n}\n\n.acs-problem-label a:hover {\n    text-decoration: underline;\n}\n\n.acs-rate-bar {\n    position: relative;\n    display: flex;\n    width: 100%;\n    height: 10px;\n    overflow: hidden;\n    border-radius: 2px;\n}\n\n.acs-rate-bar > span {\n    display: block;\n    height: 100%;\n}\n\n.acs-rate-bar.is-low-sample > span:not(.acs-difficulty-marker) { opacity: 0.4; }\n.acs-difficulty-marker {\n    position: absolute;\n    top: 0;\n    width: 2px;\n    background: #111;\n    box-shadow: 0 0 0 1px white;\n    transform: translateX(-50%);\n}\n\n.acs-standings-table {\n    font-size: 12px;\n    white-space: nowrap;\n    border-spacing: 0;\n    border-collapse: separate;\n}\n\n.acs-standings-table th,\n.acs-standings-table td {\n    padding: 4px 5px;\n    text-align: center;\n    border-bottom: 1px solid #eee;\n}\n\n.acs-standings-table thead th {\n    position: sticky;\n    top: 0;\n    z-index: 2;\n    background: var(--acs-surface);\n    border-bottom: 2px solid #ccc;\n}\n\n.acs-sticky {\n    position: sticky;\n    z-index: 1;\n    background: var(--acs-bg);\n}\n\n.acs-sticky-rank { left: 0; }\n.acs-sticky-user { left: 30px; }\n\nthead .acs-sticky {\n    z-index: 3;\n    background: var(--acs-surface);\n}\n\n.acs-user {\n    width: 90px;\n    max-width: 90px;\n    overflow: hidden;\n    text-align: left !important;\n    text-overflow: ellipsis;\n}\n\n.acs-status-ac { color: #009900; font-weight: bold; }\n.acs-status-wa { color: #cc0000; }\n\n.acs-current-user td, .acs-solved-problem td { color: #222; }\n.acs-current-user td { background: #fff176 !important; }\n.acs-solved-problem td { background: #81c784 !important; }\n\n#acs-settings-dialog {\n    width: 300px;\n    max-width: calc(100vw - 32px);\n    border: 0;\n    margin: auto;\n    padding: 20px;\n    background: #fff;\n    border-radius: 8px;\n    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);\n}\n\n#acs-settings-dialog::backdrop {\n    background: rgba(0, 0, 0, 0.5);\n}\n\n#acs-settings-dialog h3 {\n    margin-top: 0;\n    font-size: 16px;\n}\n\n.acs-settings-row { margin-bottom: 12px; }\n\n.acs-settings-row label {\n    display: block;\n    margin-bottom: 4px;\n    color: #333;\n    font-size: 12px;\n    text-align: left;\n}\n\n.acs-settings-row input[type="number"] {\n    box-sizing: border-box;\n    width: 100%;\n    padding: 4px;\n    border: 1px solid #ccc;\n    border-radius: 4px;\n}\n\n.acs-settings-actions {\n    display: flex;\n    gap: 10px;\n    justify-content: flex-end;\n    margin-top: 20px;\n}\n\n.acs-settings-actions button {\n    padding: 6px 12px;\n    font-size: 12px;\n    cursor: pointer;\n    border-radius: 4px;\n}\n\n.acs-settings-cancel {\n    color: #333;\n    background: #eee;\n    border: 1px solid #ccc;\n}\n\n.acs-settings-save {\n    color: #fff;\n    background: #00a0e9;\n    border: 0;\n}\n';

  // src/dock.ts
  var edges = ["right", "left", "bottom", "top"];
  var key = "drawer-position";
  function readPosition() {
    const saved = Storage.getPersistent(key);
    if (saved?.edge && edges.includes(saved.edge) && typeof saved.fraction === "number" && Number.isFinite(saved.fraction) && saved.fraction >= 0 && saved.fraction <= 1) {
      return { edge: saved.edge, fraction: saved.fraction };
    }
    return { edge: "right", fraction: 1 };
  }
  function attachDock(button, panel, toggle) {
    let position = readPosition();
    let drag;
    let suppressClick = false;
    const place = () => {
      for (const element of [button, panel]) {
        element.dataset.edge = position.edge;
        element.style.setProperty("--acs-along", position.fraction * 100 + "%");
        element.style.setProperty("--acs-offset", -position.fraction * 100 + "%");
      }
    };
    place();
    button.addEventListener("pointerdown", (event) => {
      if (drag || !event.isPrimary || event.button !== 0) return;
      suppressClick = false;
      if (button.getAttribute("aria-expanded") === "true") return;
      const rect = button.getBoundingClientRect();
      drag = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        dx: event.clientX - rect.left,
        dy: event.clientY - rect.top,
        moved: false
      };
      button.setPointerCapture(event.pointerId);
    });
    button.addEventListener("pointermove", (event) => {
      if (!drag || drag.id !== event.pointerId) return;
      if (!drag.moved && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 5) return;
      drag.moved = true;
      button.classList.add("is-dragging");
      const viewport = document.documentElement;
      const left = Math.max(0, Math.min(event.clientX - drag.dx, viewport.clientWidth - button.offsetWidth));
      const top = Math.max(0, Math.min(event.clientY - drag.dy, viewport.clientHeight - button.offsetHeight));
      button.style.setProperty("--acs-drag-x", left + "px");
      button.style.setProperty("--acs-drag-y", top + "px");
    });
    button.addEventListener("pointerup", (event) => {
      if (!drag || drag.id !== event.pointerId) return;
      suppressClick = drag.moved;
      drag = void 0;
      button.classList.remove("is-dragging");
      if (!suppressClick) return;
      const width = document.documentElement.clientWidth;
      const height = document.documentElement.clientHeight;
      const x = event.clientX, y = event.clientY;
      const distance = { left: x, right: width - x, top: y, bottom: height - y };
      const edge = edges.reduce((best, next) => distance[next] < distance[best] ? next : best, position.edge);
      const vertical = edge === "left" || edge === "right";
      button.dataset.edge = edge;
      const size = vertical ? button.offsetHeight : button.offsetWidth;
      const travel = (vertical ? height : width) - size;
      const fraction = travel > 0 ? ((vertical ? y : x) - size / 2) / travel : 0;
      position = { edge, fraction: Math.max(0, Math.min(1, fraction)) };
      place();
      try {
        Storage.setPersistent(key, position);
      } catch (error) {
        console.warn("[AtCoder Sidebar] \u30DC\u30BF\u30F3\u4F4D\u7F6E\u3092\u4FDD\u5B58\u3067\u304D\u307E\u305B\u3093\u3067\u3057\u305F", error);
      }
    });
    const cancel = (event) => {
      if (drag?.id !== event.pointerId) return;
      suppressClick = drag.moved;
      drag = void 0;
      button.classList.remove("is-dragging");
    };
    button.addEventListener("pointercancel", cancel);
    button.addEventListener("lostpointercapture", cancel);
    button.addEventListener("click", (event) => {
      if (!suppressClick || event.detail === 0) toggle();
      suppressClick = false;
    });
  }

  // src/Sidebar.ts
  function contrastingText(rgb) {
    const linear = (start) => {
      const channel = parseInt(rgb.slice(start, start + 2), 16) / 255;
      return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    };
    const luminance = 0.2126 * linear(1) + 0.7152 * linear(3) + 0.0722 * linear(5);
    return luminance > 0.179 ? "#000" : "#fff";
  }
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
    static session;
    static init(session) {
      this.session = session;
      document.head.append(createElement("style", { text: sidebar_default }));
      this.bar.append(this.clock);
      this.panel.append(this.bar, this.content);
      document.body.append(this.panel, this.toggle);
      attachDock(this.toggle, this.panel, () => session.setOpen(!session.open));
      const applySettings = () => {
        const style = document.documentElement.style;
        style.setProperty("--acs-panel-width", Settings.value.panelWidth + "px");
        style.setProperty("--acs-panel-height", Settings.value.panelHeight + "px");
        const { accentColor } = Settings.value;
        style.setProperty("--acs-accent", accentColor);
        style.setProperty("--acs-accent-ink", contrastingText(accentColor));
        this.panel.classList.toggle("acs-hide-clock", Settings.value.hidePageClock);
      };
      applySettings();
      Settings.events.addEventListener("changed", applySettings);
      const applySession = () => {
        this.setOpen(session.open);
        this.select(session.page);
      };
      session.addEventListener("changed", applySession);
      applySession();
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
      this.panel.classList.toggle("is-open", open);
      this.toggle.classList.toggle("is-open", open);
      this.toggle.setAttribute("aria-expanded", String(open));
      this.toggle.title = open ? "\u30AF\u30EA\u30C3\u30AF\u3067\u9589\u3058\u308B" : "\u30AF\u30EA\u30C3\u30AF\u3067\u958B\u304F\u3001\u30C9\u30E9\u30C3\u30B0\u3067\u4F4D\u7F6E\u3092\u5909\u66F4";
    }
    static select(name) {
      const page = this.pages.get(name);
      if (!page) return;
      if (this.content.firstChild !== page) this.content.replaceChildren(page);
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
        button.addEventListener("click", () => this.session.select(name));
        this.bar.insertBefore(button, this.clock);
        this.buttons.set(name, button);
      }
      this.pages.set(name, element);
      if (this.session.page === name) this.select(name);
    }
  };

  // src/SidebarSession.ts
  var sessionKey = "acs:sidebar-session:v1";
  function newer(candidate, current) {
    if (!candidate || typeof candidate !== "object") return false;
    const field = candidate;
    return typeof field.value === typeof current.value && typeof field.writer === "string" && typeof field.time === "number" && Number.isSafeInteger(field.time) && (field.time > current.time || field.time === current.time && field.writer > current.writer);
  }
  var SidebarSession = class extends EventTarget {
    fields = {
      open: { value: false, time: 0, writer: "" },
      page: { value: "\u9806\u4F4D\u8868", time: 0, writer: "" }
    };
    writer = crypto.randomUUID();
    channel;
    scope;
    constructor(contest, user) {
      super();
      this.scope = JSON.stringify([contest, user]);
      try {
        const saved = JSON.parse(sessionStorage.getItem(sessionKey) ?? "null");
        if (saved?.scope === this.scope) this.merge(saved.fields);
      } catch {
      }
      this.save();
      this.connect();
      window.addEventListener("pagehide", () => {
        this.channel?.close();
        this.channel = void 0;
      });
      window.addEventListener("pageshow", () => {
        if (!this.channel) this.connect();
      });
      document.addEventListener("resume", () => this.requestState());
    }
    get open() {
      return this.fields.open.value;
    }
    get page() {
      return this.fields.page.value;
    }
    setOpen(value) {
      this.change("open", value);
    }
    select(value) {
      this.change("page", value);
    }
    connect() {
      this.channel = new BroadcastChannel(sessionKey + ":" + this.scope);
      this.channel.onmessage = ({ data }) => {
        if (data?.type !== "hello" && data?.type !== "state") return;
        this.merge(data.fields);
        if (data.type === "hello") this.channel?.postMessage({ type: "state", fields: this.fields });
      };
      this.requestState();
    }
    requestState() {
      this.channel?.postMessage({ type: "hello", fields: this.fields });
    }
    change(key2, value) {
      const time = Math.max(Date.now(), this.fields[key2].time + 1);
      const fields = { [key2]: { value, time, writer: this.writer } };
      this.merge(fields);
      this.channel?.postMessage({ type: "state", fields });
    }
    merge(fields) {
      if (!fields || typeof fields !== "object") return;
      let changed = false;
      if (newer(fields.open, this.fields.open)) {
        this.fields.open = fields.open;
        changed = true;
      }
      if (newer(fields.page, this.fields.page) && ["\u9806\u4F4D\u8868", "\u96E3\u6613\u5EA6"].includes(fields.page.value)) {
        this.fields.page = fields.page;
        changed = true;
      }
      if (changed) {
        this.save();
        this.dispatchEvent(new Event("changed"));
      }
    }
    save() {
      try {
        sessionStorage.setItem(sessionKey, JSON.stringify({ scope: this.scope, fields: this.fields }));
      } catch {
      }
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
        user.style.color = standing.rating > 0 ? RATING_BANDS[Math.min(Math.floor(standing.rating / 400), RATING_BANDS.length - 1)].color : "#000";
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
      Sidebar.init(new SidebarSession(contestId, ParsePage.info.currentUser));
      this.renderStandings();
      GM_registerMenuCommand("AtCoder Sidebar \u8A2D\u5B9A", () => SettingHTML.open());
      Settings.events.addEventListener("changed", () => Sidebar.updatePage("\u96E3\u6613\u5EA6", ProblemsHTML.render()));
      const sync = new TabSync("acs:standings:v2:" + JSON.stringify([contestId, ParsePage.info.currentUser]));
      this.scheduler = new Scheduler(sync, async (timeout) => {
        const raw = await API.json("https://atcoder.jp/contests/" + encodeURIComponent(contestId) + "/standings/json", timeout);
        return Standings.process(raw);
      }, (data) => {
        Standings.apply(data);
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
