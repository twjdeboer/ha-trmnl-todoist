/*
 * trmnl-todoist-card  v2.2.0
 * Todoist tasks due today + overdue, for 1-bit e-ink (TRMNL OG, 800x480).
 * Two cards: trmnl-todoist-card (full screen, below) and trmnl-todoist-mini-card
 * (part of a screen, further down this file).
 * Data source: sensor.todoist_due from the TRMNL Todoist integration, which also
 * serves this file and loads it on every dashboard.
 * No dependencies. Task text is inserted with textContent only (no HTML injection).
 *
 * Right column: days overdue ("3d") or due time ("14:00").
 * Inverted chip = deadline reached: "DL" (deadline today) or "2d" (deadline 2 days ago).
 * Header shows "DL offline" when the sensor could not fetch deadlines.
 *
 * type: custom:trmnl-todoist-card
 * entity: sensor.todoist_due        # required
 * max_items: 10                     # number, or an input_number./number./sensor. entity id
 * title: Todo                       # header text; show_header: false hides the header
 * order: overdue_first              # overdue_first | today_first
 * overdue_sort: oldest              # oldest | newest (within each priority)
 * font_size: 20                     # px; base size, everything scales from it
 * strip_emoji: true                 # emoji dither to noise on 1-bit panels
 * empty_text: All caught up         # shown when nothing is due
 */
// Everything below is defined by defineTrmnlCards(), called at the end of this file.
// The body is not indented, to keep the history of the cards readable.
function defineTrmnlCards() {
const CARD_TAG = "trmnl-todoist-card";
const LIMIT_MAX = 50;

const EMOJI_RE =
  /[\p{Extended_Pictographic}\p{Regional_Indicator}\u{1F3FB}-\u{1F3FF}\u200D\uFE0E\uFE0F\u20E3]/gu;

function cleanText(value, stripEmoji) {
  let s = String(value ?? "");
  s = s.replace(/\[([^\]]*)\]\((?:[^()\s]|\([^)]*\))*\)/g, "$1"); // [text](url) -> text
  s = s.replace(/(\*\*|__)(.+?)\1/g, "$2");                         // **bold**
  s = s.replace(/`([^`]*)`/g, "$1");                                // `code`
  if (stripEmoji) s = s.replace(EMOJI_RE, "");
  return s.replace(/\s+/g, " ").trim();
}

// Newest overdue first, keeping the sensor's priority order (stable sort).
function newestFirst(tasks) {
  const prio = (t) => (Number.isInteger(t.priority) ? t.priority : 4);
  return [...tasks].reverse().sort((a, b) => prio(a) - prio(b));
}

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}

const STYLE = `
  :host { display: block; }
  ha-card {
    display: block; overflow: hidden;
    background: #fff; color: #000;
    border: none; border-radius: 0; box-shadow: none;
  }
  .wrap {
    font-family: var(--ha-font-family-body, Roboto, "Helvetica Neue", Arial, sans-serif);
    font-size: var(--fs, 20px); line-height: 1.2;
    background: #fff; color: #000;
  }
  header {
    display: flex; align-items: baseline; justify-content: space-between; gap: 1em;
    padding: 4px 8px 5px; border-bottom: 3px solid #000;
  }
  h1 { margin: 0; font-size: 1.1em; font-weight: 800; text-transform: uppercase; letter-spacing: .04em; }
  .sum { font-size: .8em; font-weight: 700; white-space: nowrap; }
  h2 {
    display: flex; justify-content: space-between; margin: 0;
    padding: 2px 8px; font-size: .75em; font-weight: 800;
    text-transform: uppercase; letter-spacing: .1em;
  }
  /* Overdue: inverted bar. Today: outlined bar. Distinguishable without colour or grey. */
  .overdue h2 { background: #000; color: #fff; }
  .today h2 { border-top: 2px solid #000; border-bottom: 2px solid #000; }
  header + .today h2 { border-top: none; }
  ul { list-style: none; margin: 0; padding: 0; }
  li {
    display: flex; align-items: center; gap: .45em;
    padding: .2em 8px; border-bottom: 1px solid #000;
  }
  li:last-child { border-bottom: none; }
  /* Marker: filled square = overdue, hollow square = today. */
  .box { flex: 0 0 auto; width: var(--box, 12px); height: var(--box, 12px); border: 2px solid #000; box-sizing: border-box; }
  .overdue .box { background: #000; }
  .title { flex: 1 1 auto; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-weight: 500; }
  .overdue .title { font-weight: 700; }
  .proj {
    flex: 0 1 auto; max-width: 34%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    font-size: .72em; font-weight: 600; text-transform: uppercase; letter-spacing: .03em;
  }
  .due { flex: 0 0 3.3em; text-align: right; font-size: .82em; font-weight: 800; font-variant-numeric: tabular-nums; }
  /* Deadline reached: white on black. */
  .dl { display: inline-block; padding: 0 .3em; background: #000; color: #fff; }
  .more { padding: 2px 8px; border-top: 2px solid #000; text-align: right; font-size: .72em; font-weight: 700; }
  .msg { padding: 1em 8px; text-align: center; font-weight: 700; }
`;

class TrmnlTodoistCard extends HTMLElement {
  static getStubConfig() {
    return { entity: "sensor.todoist_due", max_items: 10 };
  }

  setConfig(config) {
    if (!config || typeof config.entity !== "string") {
      throw new Error("entity is required (e.g. sensor.todoist_due)");
    }
    const mi = config.max_items ?? 10;
    if (!(typeof mi === "number" || (typeof mi === "string" && mi.includes(".")))) {
      throw new Error("max_items must be a number or an entity id");
    }
    if (config.order && !["overdue_first", "today_first"].includes(config.order)) {
      throw new Error("order must be overdue_first or today_first");
    }
    if (config.overdue_sort && !["oldest", "newest"].includes(config.overdue_sort)) {
      throw new Error("overdue_sort must be oldest or newest");
    }
    this._config = {
      title: "Todo",
      show_header: true,
      empty_text: "All caught up",
      order: "overdue_first",
      overdue_sort: "oldest",
      font_size: 20,
      strip_emoji: true,
      ...config,
      max_items: mi,
    };
    if (!this.shadowRoot) {
      const root = this.attachShadow({ mode: "open" });
      const style = document.createElement("style");
      style.textContent = STYLE;
      this._card = document.createElement("ha-card");
      root.append(style, this._card);
    }
    this._sig = null;
    if (this._hass) this._render();
  }

  set hass(hass) {
    this._hass = hass;
    if (!this._config) return;
    // Re-render only when our entity or the limit entity changed (hass is set on every state change).
    const lim = typeof this._config.max_items === "string" ? hass.states[this._config.max_items] : null;
    const st = hass.states[this._config.entity];
    if (this._sig && this._sig[0] === st && this._sig[1] === lim) return;
    this._sig = [st, lim];
    this._render();
  }

  getCardSize() {
    return Math.ceil((this._limit() + 3) / 1.6);
  }

  getGridOptions() {
    return { columns: "full", min_columns: 6 };
  }

  _limit() {
    let v = this._config?.max_items ?? 10;
    if (typeof v === "string") v = parseFloat(this._hass?.states[v]?.state);
    v = Math.round(Number(v));
    return Number.isFinite(v) ? Math.min(Math.max(v, 1), LIMIT_MAX) : 10;
  }

  _render() {
    const c = this._config;
    const wrap = el("div", "wrap");
    const fs = Number(c.font_size) || 20;
    wrap.style.setProperty("--fs", `${fs}px`);
    wrap.style.setProperty("--box", `${Math.round(fs * 0.6)}px`); // whole px: crisp edges
    this._card.replaceChildren(wrap);

    const st = this._hass.states[c.entity];
    if (!st) {
      wrap.append(el("div", "msg", `Entity not found: ${c.entity}`));
      return;
    }
    const a = st.attributes || {};
    const unavailable = st.state === "unavailable" || st.state === "unknown";
    let overdueAll = Array.isArray(a.overdue) ? [...a.overdue] : [];
    const todayAll = Array.isArray(a.today) ? a.today : [];
    if (c.overdue_sort === "newest") overdueAll = newestFirst(overdueAll);
    const nOver = Number.isFinite(+a.overdue_count) ? +a.overdue_count : overdueAll.length;
    const nToday = Number.isFinite(+a.today_count) ? +a.today_count : todayAll.length;

    if (c.show_header) {
      const h = el("header");
      h.append(el("h1", null, c.title || "Todo"));
      if (!unavailable) {
        const dlOff = a.deadlines_ok === false ? " · DL offline" : "";
        h.append(el("span", "sum", `${nOver} overdue · ${nToday} today${dlOff}`));
      }
      wrap.append(h);
    }
    if (unavailable) {
      wrap.append(el("div", "msg", "Todoist unavailable"));
      return;
    }
    if (nOver + nToday === 0) {
      wrap.append(el("div", "msg", c.empty_text));
      return;
    }

    // Fill rows in section order up to the limit.
    const sections = [
      { key: "overdue", label: "Overdue", items: overdueAll, total: nOver },
      { key: "today", label: "Today", items: todayAll, total: nToday },
    ];
    if (c.order === "today_first") sections.reverse();
    let budget = this._limit();
    let shown = 0;
    for (const s of sections) {
      const take = s.items.slice(0, Math.max(budget, 0));
      budget -= take.length;
      shown += take.length;
      if (!take.length) continue;

      const sec = el("section", s.key);
      const h2 = el("h2");
      h2.append(el("span", null, s.label), el("span", null, String(s.total)));
      const ul = el("ul");
      for (const t of take) {
        const li = el("li");
        const ago = (n) => (n > 99 ? "99d+" : `${n}d`);
        const days = Number(t.days) || 0;
        const dlDays = Number.isInteger(t.dl_days) ? t.dl_days : null;
        const due = el("span", "due");
        if (dlDays !== null) {
          due.append(el("span", "dl", dlDays === 0 ? "DL" : ago(dlDays)));
        } else {
          due.textContent = s.key === "overdue" ? ago(days) : t.time || "";
        }
        li.append(
          el("span", "box"),
          el("span", "title", cleanText(t.summary, c.strip_emoji) || "(untitled)"),
          el("span", "proj", cleanText(t.project, c.strip_emoji)),
          due,
        );
        ul.append(li);
      }
      sec.append(h2, ul);
      wrap.append(sec);
    }
    const hidden = nOver + nToday - shown;
    if (hidden > 0) wrap.append(el("div", "more", `+${hidden} more`));
  }
}

if (!customElements.get(CARD_TAG)) customElements.define(CARD_TAG, TrmnlTodoistCard);
window.customCards = window.customCards || [];
if (!window.customCards.some((x) => x.type === CARD_TAG)) {
  window.customCards.push({
    type: CARD_TAG,
    name: "TRMNL Todoist",
    description: "Todoist tasks due today and overdue, 1-bit e-ink layout",
  });
}

/*
 * trmnl-todoist-mini-card
 * Compact list for part of a TRMNL OG screen: a quadrant (400x240), a column of
 * a three-column layout, or anything else. Title and task names only: no
 * sections, dates or projects. Fills the height its dashboard slot gives it and
 * fits as many rows as that height allows; when there are more tasks than rows,
 * the last row lists the rest in short form.
 * Filled marker = overdue, hollow = today. Small diamond after the name =
 * deadline today or passed.
 *
 * type: custom:trmnl-todoist-mini-card
 * entity: sensor.todoist_due        # required
 * title: Todo                       # header text
 * show_count: true                  # total in the header
 * height: auto                      # auto: fill the slot (240px where the slot
 *                                   # sets no height), or a fixed height in px
 * font_size: 16                     # px; 16 fits 9 rows in 240px, 20 in 480px
 * order: overdue_first              # overdue_first | today_first
 * overdue_sort: oldest              # oldest | newest (within each priority)
 * strip_emoji: true
 * empty_text: All caught up         # shown when nothing is due
 */
const MINI_TAG = "trmnl-todoist-mini-card";

const MINI_STYLE = `
  /* height: 100% takes the slot's height when it has one; otherwise the content's. */
  :host { display: block; height: 100%; overflow: hidden; }
  ha-card {
    display: block; height: 100%; overflow: hidden;
    background: #fff; color: #000;
    border: none; border-radius: 0; box-shadow: none;
  }
  .wrap {
    font-family: var(--ha-font-family-body, Roboto, "Helvetica Neue", Arial, sans-serif);
    font-size: var(--fs); line-height: 1;
    height: var(--h); overflow: hidden; box-sizing: border-box;
    background: #fff; color: #000;
  }
  header {
    display: flex; align-items: center; justify-content: space-between; gap: 1em;
    height: var(--hh); box-sizing: border-box; padding: 0 6px; border-bottom: 2px solid #000;
  }
  h1 { margin: 0; font-size: .9em; font-weight: 800; text-transform: uppercase; letter-spacing: .06em; }
  .n { font-size: .85em; font-weight: 800; font-variant-numeric: tabular-nums; }
  ul { list-style: none; margin: 0; padding: 0; }
  li {
    display: flex; align-items: center; gap: 6px;
    height: var(--rh); box-sizing: border-box; padding: 0 6px; border-bottom: 1px solid #000;
  }
  li:last-child { border-bottom: none; }
  .box { flex: none; width: var(--box); height: var(--box); border: 2px solid #000; box-sizing: border-box; }
  .over .box { background: #000; }
  .t { flex: 0 1 auto; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-weight: 600; }
  /* Deadline today or passed: small diamond after the name. */
  .dl { flex: none; width: var(--dl); height: var(--dl); background: #000; transform: rotate(45deg); margin: 0 3px; }
  .rest .cnt { flex: none; padding: 2px 4px; background: #000; color: #fff; font-size: .8em; font-weight: 800; }
  .rest .t { flex: 1 1 auto; font-size: .82em; font-weight: 600; }
  .msg { padding: 1em 6px; text-align: center; font-weight: 700; }
`;

// First few words of a title, for the summary row.
function shortTitle(s, maxWords = 3, maxChars = 18) {
  const words = s.split(" ");
  let out = "";
  for (const w of words.slice(0, maxWords)) {
    const next = out ? `${out} ${w}` : w;
    if (out && next.length > maxChars) break;
    out = next;
  }
  return out.length < s.length ? `${out}…` : out;
}

class TrmnlTodoistMiniCard extends HTMLElement {
  static getStubConfig() {
    return { entity: "sensor.todoist_due" };
  }

  setConfig(config) {
    if (!config || typeof config.entity !== "string") {
      throw new Error("entity is required (e.g. sensor.todoist_due)");
    }
    if (config.order && !["overdue_first", "today_first"].includes(config.order)) {
      throw new Error("order must be overdue_first or today_first");
    }
    if (config.overdue_sort && !["oldest", "newest"].includes(config.overdue_sort)) {
      throw new Error("overdue_sort must be oldest or newest");
    }
    if (config.height !== undefined && config.height !== "auto" && !(Number(config.height) > 0)) {
      throw new Error("height must be auto or a number of px");
    }
    this._config = {
      title: "Todo",
      show_count: true,
      empty_text: "All caught up",
      height: "auto",
      font_size: 16,
      order: "overdue_first",
      overdue_sort: "oldest",
      strip_emoji: true,
      ...config,
    };
    if (!this.shadowRoot) {
      const root = this.attachShadow({ mode: "open" });
      const style = document.createElement("style");
      style.textContent = MINI_STYLE;
      this._card = document.createElement("ha-card");
      root.append(style, this._card);
    }
    this._st = null;
    if (this._hass) this._render();
  }

  connectedCallback() {
    // Re-fit when the slot's height changes (layout, screen size, other cards).
    this._ro = this._ro || new ResizeObserver(() => {
      const h = Math.round(this.getBoundingClientRect().height);
      if (h > 0 && h !== this._slotH) {
        this._slotH = h;
        if (this._hass && this._config?.height === "auto") this._render();
      }
    });
    this._ro.observe(this);
  }

  disconnectedCallback() {
    this._ro?.disconnect();
  }

  set hass(hass) {
    this._hass = hass;
    if (!this._config) return;
    const st = hass.states[this._config.entity];
    if (this._st === st) return;
    this._st = st;
    this._render();
  }

  getCardSize() {
    return Math.ceil((Number(this._config?.height) || 240) / 50);
  }

  getGridOptions() {
    return { columns: 6, min_columns: 3 };
  }

  _render() {
    const c = this._config;
    // Whole-pixel geometry so borders stay crisp on 1-bit.
    const fs = Math.max(Number(c.font_size) || 16, 8);
    // auto: the slot's height. Without a slot height the host takes the content's
    // height, so the first render (240px) is measured back and stays put.
    const wanted = c.height === "auto" ? this._slotH || 240 : Number(c.height);
    const height = Math.max(Math.floor(wanted), Math.round(fs * 2.8));
    const hh = Math.round(fs * 1.4);
    const rows = Math.max(Math.floor((height - hh) / Math.round(fs * 1.4)), 1);
    const rh = Math.floor((height - hh) / rows); // spread spare pixels over the rows
    const wrap = el("div", "wrap");
    for (const [k, v] of [["fs", fs], ["h", height], ["hh", hh], ["rh", rh],
      ["box", Math.round(fs * 0.55)], ["dl", Math.round(fs * 0.4)]]) {
      wrap.style.setProperty(`--${k}`, `${v}px`);
    }
    this._card.replaceChildren(wrap);

    const st = this._hass.states[c.entity];
    const a = st?.attributes || {};
    const unavailable = !st || st.state === "unavailable" || st.state === "unknown";
    let overdue = (Array.isArray(a.overdue) ? [...a.overdue] : []).map((t) => ({ ...t, over: true }));
    const today = Array.isArray(a.today) ? a.today : [];
    if (c.overdue_sort === "newest") overdue = newestFirst(overdue);
    const nOver = Number.isFinite(+a.overdue_count) ? +a.overdue_count : overdue.length;
    const nToday = Number.isFinite(+a.today_count) ? +a.today_count : today.length;
    const total = nOver + nToday;
    const tasks = c.order === "today_first" ? [...today, ...overdue] : [...overdue, ...today];

    const h = el("header");
    h.append(el("h1", null, c.title || "Todo"));
    if (c.show_count && !unavailable) h.append(el("span", "n", String(total)));
    wrap.append(h);
    if (!st) {
      wrap.append(el("div", "msg", `Entity not found: ${c.entity}`));
      return;
    }
    if (unavailable) {
      wrap.append(el("div", "msg", "Todoist unavailable"));
      return;
    }
    if (total === 0) {
      wrap.append(el("div", "msg", c.empty_text));
      return;
    }

    // All tasks fit: one row each. Otherwise the last row summarises the rest. The
    // sensor lists at most 50 per section, so the totals can exceed the names given.
    const full = Math.min(tasks.length, total <= rows ? rows : rows - 1);
    const ul = el("ul");
    for (const t of tasks.slice(0, full)) {
      const li = el("li", t.over ? "over" : null);
      li.append(el("span", "box"), el("span", "t", cleanText(t.summary, c.strip_emoji) || "(untitled)"));
      if (Number.isInteger(t.dl_days)) li.append(el("span", "dl"));
      ul.append(li);
    }
    if (total > full) {
      const rest = tasks.slice(full).map((t) => shortTitle(cleanText(t.summary, c.strip_emoji) || "?"));
      const li = el("li", "rest");
      li.append(el("span", "cnt", `+${total - full}`), el("span", "t", rest.join(" · ") || "more"));
      ul.append(li);
    }
    wrap.append(ul);
  }
}

if (!customElements.get(MINI_TAG)) customElements.define(MINI_TAG, TrmnlTodoistMiniCard);
if (!window.customCards.some((x) => x.type === MINI_TAG)) {
  window.customCards.push({
    type: MINI_TAG,
    name: "TRMNL Todoist Mini",
    description: "Compact Todoist list for a quarter of a TRMNL screen",
  });
}

/* ==========================================================================
 * Dashboard cards: columns layout, climate, agenda, parcels.
 * Same 1-bit style as the mini card. Each card fits its rows to the height of
 * its slot, like the mini card, except the parcels card, which is as tall as
 * its rows and disappears when there are no parcels.
 * ========================================================================== */

const TILE_STYLE = `
  :host { display: block; height: 100%; overflow: hidden; }
  :host([natural]) { height: auto; }
  :host([hidden]) { display: none; }
  ha-card {
    display: block; height: 100%; overflow: hidden;
    background: #fff; color: #000;
    border: none; border-radius: 0; box-shadow: none;
  }
  .wrap {
    font-family: var(--ha-font-family-body, Roboto, "Helvetica Neue", Arial, sans-serif);
    font-size: var(--fs); line-height: 1;
    height: var(--h); overflow: hidden; box-sizing: border-box;
    background: #fff; color: #000;
  }
  header {
    display: flex; align-items: center; justify-content: space-between; gap: .5em;
    height: var(--hh); box-sizing: border-box; padding: 0 6px; border-bottom: 2px solid #000;
  }
  h1 { margin: 0; font-size: .9em; font-weight: 800; text-transform: uppercase; letter-spacing: .06em;
       white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .n { font-size: .85em; font-weight: 800; font-variant-numeric: tabular-nums; }
  ul { list-style: none; margin: 0; padding: 0; }
  li {
    display: flex; align-items: center; gap: 6px;
    height: var(--rh); box-sizing: border-box; padding: 0 6px; border-bottom: 1px solid #000;
  }
  li:last-child { border-bottom: none; }
  .t { flex: 1 1 auto; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-weight: 600; }
  .v { flex: none; text-align: right; font-weight: 700; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .inv { background: #000; color: #fff; padding: 1px 4px; font-weight: 800; }
  .rest .cnt { flex: none; padding: 2px 4px; background: #000; color: #fff; font-size: .8em; font-weight: 800; }
  .rest .t { font-size: .82em; }
  .msg { padding: 1em 6px; text-align: center; font-weight: 700; }
`;

/** Base for cards that fit rows to their slot's height (see the mini card). */
class TrmnlTile extends HTMLElement {
  static defaults = {};

  setConfig(config) {
    if (!config) throw new Error("Invalid configuration");
    this._validate(config);
    if (config.height !== undefined && config.height !== "auto" && !(Number(config.height) > 0)) {
      throw new Error("height must be auto or a number of px");
    }
    this._config = { height: "auto", font_size: 16, show_header: true, ...this.constructor.defaults, ...config };
    if (!this.shadowRoot) {
      const root = this.attachShadow({ mode: "open" });
      const style = document.createElement("style");
      style.textContent = TILE_STYLE + (this.constructor.extraStyle || "");
      this._card = document.createElement("ha-card");
      root.append(style, this._card);
    }
    this._sig = null;
    this._configChanged?.();
    if (this._hass) this._render();
  }

  _validate() {}

  connectedCallback() {
    this._ro = this._ro || new ResizeObserver(() => {
      const h = Math.round(this.getBoundingClientRect().height);
      if (h > 0 && h !== this._slotH) {
        this._slotH = h;
        if (this._hass && this._config?.height === "auto" && !this.hasAttribute("natural")) this._render();
      }
    });
    this._ro.observe(this);
  }

  disconnectedCallback() {
    this._ro?.disconnect();
  }

  set hass(hass) {
    this._hass = hass;
    if (!this._config) return;
    const sig = this._signature(hass);
    if (this._sig && sig.length === this._sig.length && sig.every((x, i) => x === this._sig[i])) return;
    this._sig = sig;
    this._render();
  }

  get hass() {
    return this._hass;
  }

  /** Values whose change needs a re-render (compared by identity). */
  _signature() {
    return [];
  }

  getCardSize() {
    return Math.ceil((Number(this._config?.height) || 240) / 50);
  }

  getGridOptions() {
    return { columns: 6, min_columns: 3 };
  }

  /**
   * Whole-pixel geometry: header height, and rows that fit the slot.
   * rowsWanted: exactly that many rows (natural height). spreadOver: fill the slot
   * with that many rows when they fit, up to twice the normal row height.
   */
  _frame(rowsWanted, spreadOver) {
    const c = this._config;
    const fs = Math.max(Number(c.font_size) || 16, 8);
    const hh = c.show_header ? Math.round(fs * 1.4) : 0;
    const minRh = Math.round(fs * 1.4);
    let height;
    if (rowsWanted !== undefined) {
      height = hh + Math.max(rowsWanted, 0) * minRh;
    } else {
      const wanted = c.height === "auto" ? this._slotH || 240 : Number(c.height);
      height = Math.max(Math.floor(wanted), hh + minRh);
    }
    const rows = Math.max(Math.floor((height - hh) / minRh), 1);
    let rh = rowsWanted !== undefined ? minRh : Math.floor((height - hh) / rows);
    if (spreadOver && spreadOver <= rows) rh = Math.min(Math.floor((height - hh) / spreadOver), minRh * 2);
    const wrap = el("div", "wrap");
    for (const [k, v] of [["fs", fs], ["h", height], ["hh", hh], ["rh", rh]]) {
      wrap.style.setProperty(`--${k}`, `${v}px`);
    }
    this._card.replaceChildren(wrap);
    return { wrap, rows, fs };
  }

  _header(wrap, title, right) {
    if (!this._config.show_header) return;
    const h = el("header");
    h.append(el("h1", null, title));
    if (right) h.append(right);
    wrap.append(h);
  }

  /** Last row: "+N" and the start of the remaining names. */
  _restRow(count, names) {
    const li = el("li", "rest");
    li.append(el("span", "cnt", `+${count}`), el("span", "t", names.map((n) => shortTitle(n)).join(" · ") || "more"));
    return li;
  }
}

/* --------------------------------------------------------------------------
 * Time helpers. Everything is shown in Home Assistant's timezone, not the
 * browser's: the TRMNL screenshot browser may run in UTC.
 * ------------------------------------------------------------------------ */

function haTimeZone(hass) {
  return hass?.config?.time_zone || Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/** "YYYY-MM-DD" of an instant in a timezone. */
function dayKey(date, tz) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" })
    .format(date);
}

function addDays(key, n) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

function hhmm(date, tz) {
  return new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .format(date);
}

/** "Today", "Tomorrow" or "Fri 20 Dec" for a day key, relative to today's key. */
function dayLabel(key, todayKey, short = false) {
  if (key === todayKey) return "Today";
  if (key === addDays(todayKey, 1)) return short ? "Tmrw" : "Tomorrow";
  const [y, m, d] = key.split("-").map(Number);
  const opts = short ? { weekday: "short", day: "numeric" } : { weekday: "short", day: "numeric", month: "short" };
  return new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", ...opts }).format(new Date(Date.UTC(y, m - 1, d, 12)));
}

/* --------------------------------------------------------------------------
 * trmnl-columns-card: side-by-side columns at exact pixel sizes, with a black
 * line between them. In each column one card (fill, default the first) takes
 * the height the others leave.
 * ------------------------------------------------------------------------ */
const COLUMNS_TAG = "trmnl-columns-card";

const COLUMNS_STYLE = `
  :host { display: block; }
  .cols { display: flex; background: #fff; overflow: hidden; height: var(--h);
          box-sizing: border-box; padding-top: var(--pad); }
  .col { flex: var(--w) 1 0; min-width: 0; display: flex; flex-direction: column; overflow: hidden; }
  .col + .col { border-left: var(--line) solid #000; }
  .cell { flex: none; min-height: 0; }
  .cell.fill { flex: 1 1 0; }
  .cell > * { display: block; height: 100%; }
`;

class TrmnlColumnsCard extends HTMLElement {
  setConfig(config) {
    if (!config || !Array.isArray(config.columns) || !config.columns.length) {
      throw new Error("columns is required: a list of { cards: [...] }");
    }
    for (const col of config.columns) {
      if (!col || !Array.isArray(col.cards) || !col.cards.length) {
        throw new Error("each column needs cards: [...]");
      }
    }
    this._config = { height: 480, line: 2, padding_top: 6, ...config };
    if (!this.shadowRoot) {
      const root = this.attachShadow({ mode: "open" });
      const style = document.createElement("style");
      style.textContent = COLUMNS_STYLE;
      this._root = el("div", "cols");
      root.append(style, this._root);
    }
    this._build();
  }

  _build() {
    const c = this._config;
    const h = c.height === "auto" ? "100%" : `${Number(c.height) || 480}px`;
    this._root.style.setProperty("--h", h);
    this._root.style.setProperty("--line", `${Math.max(Number(c.line) || 0, 0)}px`);
    this._root.style.setProperty("--pad", `${Math.max(Number(c.padding_top) || 0, 0)}px`);
    this._children = [];
    const cols = c.columns.map((col) => {
      const colEl = el("div", "col");
      colEl.style.setProperty("--w", String(Number(col.width) || 1));
      const fill = Number.isInteger(col.fill) ? col.fill : 0;
      col.cards.forEach((cardConfig, i) => {
        const cell = el("div", i === fill ? "cell fill" : "cell");
        const child = this._createCard(cardConfig);
        if (i !== fill) child.setAttribute("natural", "");
        cell.append(child);
        colEl.append(cell);
        this._children.push(child);
      });
      return colEl;
    });
    this._root.replaceChildren(...cols);
    if (this._hass) this.hass = this._hass;
  }

  _createCard(cardConfig) {
    const type = String(cardConfig?.type || "");
    if (type.startsWith("custom:")) {
      const tag = type.slice(7);
      const card = document.createElement(tag);
      const init = () => {
        try {
          card.setConfig(cardConfig);
        } catch (err) {
          card.replaceWith(this._error(err.message, cardConfig));
        }
        if (this._hass) card.hass = this._hass;
      };
      if (customElements.get(tag)) init();
      else customElements.whenDefined(tag).then(init);
      return card;
    }
    // Built-in cards come from Home Assistant's card helpers.
    const holder = el("div");
    (window.loadCardHelpers ? window.loadCardHelpers() : Promise.reject(new Error("no card helpers")))
      .then((helpers) => {
        const card = helpers.createCardElement(cardConfig);
        if (this._hass) card.hass = this._hass;
        this._children = this._children.map((x) => (x === holder ? card : x));
        holder.replaceWith(card);
      })
      .catch((err) => holder.replaceWith(this._error(err.message, cardConfig)));
    return holder;
  }

  _error(message, cardConfig) {
    return el("div", null, `Card error (${cardConfig?.type}): ${message}`);
  }

  set hass(hass) {
    this._hass = hass;
    for (const child of this._children || []) {
      if (child.tagName !== "DIV") child.hass = hass;
    }
  }

  getCardSize() {
    return Math.ceil((Number(this._config?.height) || 480) / 50);
  }

  getGridOptions() {
    return { columns: "full" };
  }
}

/* --------------------------------------------------------------------------
 * trmnl-climate-card: temperature, humidity and CO2 per room. Rooms are Home
 * Assistant areas, with their icons. Temperature and humidity come from the
 * sensors selected in each area's settings; without a selection, from the
 * sensors of that kind in the area or on a device in it (averaged). CO2 at or
 * above co2_threshold is shown white on black. A flame marks rooms that are
 * heating: below their setpoint, or with a heating device that is on.
 * ------------------------------------------------------------------------ */
const CLIMATE_TAG = "trmnl-climate-card";
const CLIMATE_KINDS = { temperature: "t", humidity: "h", carbon_dioxide: "c" };

/** Entity-id style slug of a name: "Guest room" -> "guest_room". */
function slugify(name) {
  return String(name).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
}

/** Home Assistant's icon element; black, sized in px. */
function haIcon(icon, size) {
  const i = document.createElement("ha-icon");
  i.icon = icon;
  i.setAttribute("icon", icon);
  i.style.setProperty("--mdc-icon-size", `${size}px`);
  return i;
}

class TrmnlClimateCard extends TrmnlTile {
  static defaults = {
    title: "Climate", co2_threshold: 1000, exclude_areas: [], exclude_floors: [], exclude_entities: [],
    show_icons: true, setpoint_entity: "input_number.temp_{area}_target", heating_entities: [],
  };

  // Rows and the header share one grid in px, so the labels sit over their values.
  static extraStyle = `
    li, header.grid {
      display: grid; grid-template-columns: minmax(0, 1fr) var(--fw) var(--tw) var(--hw) var(--cw); column-gap: 6px;
    }
    header.grid .lbl { font-size: .62em; font-weight: 800; letter-spacing: .04em; text-align: right; }
    li.rest { display: flex; }
    .v.c { justify-self: end; }
    .room { display: flex; align-items: center; gap: 4px; min-width: 0; }
    .ico { flex: none; width: var(--is); height: var(--is); display: flex; align-items: center; justify-content: center; }
    ha-icon { color: #000; --icon-primary-color: #000; display: flex; }
    .heat { display: flex; justify-content: center; }
  `;

  static getStubConfig() {
    return { exclude_areas: [] };
  }

  _validate(config) {
    for (const key of ["areas", "exclude_areas", "exclude_floors", "exclude_entities", "heating_entities"]) {
      if (config[key] !== undefined && !Array.isArray(config[key])) throw new Error(`${key} must be a list`);
    }
    if (config.setpoint_entity !== undefined && config.setpoint_entity !== null
      && typeof config.setpoint_entity !== "string") {
      throw new Error("setpoint_entity must be an entity id pattern, e.g. input_number.temp_{area}_target");
    }
  }

  _configChanged() {
    this._roomsFor = null;
  }

  /** Rooms and their entity ids; recomputed when the registries change. */
  _rooms(hass) {
    const key = [hass.areas, hass.devices, hass.entities, hass.floors];
    if (this._roomsFor && this._roomsFor.every((x, i) => x === key[i])) return this._roomsCache;
    const c = this._config;
    const norm = (s) => String(s).trim().toLowerCase();
    const areas = hass.areas || {};
    const floors = hass.floors || {};
    const excludedAreas = new Set(c.exclude_areas.map(norm));
    const excludedFloors = new Set(c.exclude_floors.map(norm));
    const skipEntity = new Set(c.exclude_entities);
    const extraHeaters = new Set(c.heating_entities);
    const found = new Map(); // area id -> { t, h, c, heaters }
    const slot = (areaId) => {
      if (!found.has(areaId)) found.set(areaId, { t: [], h: [], c: [], heaters: [] });
      return found.get(areaId);
    };
    for (const [eid, e] of Object.entries(hass.entities || {})) {
      if (skipEntity.has(eid)) continue;
      const areaId = e.area_id || hass.devices?.[e.device_id]?.area_id;
      if (!areaId) continue;
      if (extraHeaters.has(eid) || (eid.startsWith("climate.") && !e.hidden)) {
        slot(areaId).heaters.push(eid);
        continue;
      }
      if (!eid.startsWith("sensor.") || e.hidden || e.entity_category) continue;
      const kind = CLIMATE_KINDS[hass.states[eid]?.attributes?.device_class];
      if (kind) slot(areaId)[kind].push(eid);
    }
    const chosen = (eid) => (eid && !skipEntity.has(eid) ? [eid] : null);
    let rooms = Object.values(areas)
      .filter((a) => {
        if (excludedAreas.has(norm(a.area_id)) || excludedAreas.has(norm(a.name || ""))) return false;
        const floor = a.floor_id ? floors[a.floor_id] : null;
        return !(a.floor_id && (excludedFloors.has(norm(a.floor_id)) || excludedFloors.has(norm(floor?.name || ""))));
      })
      .map((a) => {
        const f = found.get(a.area_id) || { t: [], h: [], c: [], heaters: [] };
        const pattern = c.setpoint_entity;
        const setpoints = pattern
          ? [...new Set([a.area_id, slugify(a.name || "")].map((id) => pattern.replaceAll("{area}", id)))]
          : [];
        return {
          id: a.area_id,
          name: a.name || a.area_id,
          icon: a.icon || null,
          // The sensors selected in the area's settings win, as on Home Assistant's own area cards.
          t: chosen(a.temperature_entity_id) || f.t,
          h: chosen(a.humidity_entity_id) || f.h,
          c: f.c,
          heaters: f.heaters,
          setpoints,
        };
      })
      .filter((r) => r.t.length || r.h.length || r.c.length);
    if (c.areas) {
      const order = c.areas.map(norm);
      const pos = (r) => {
        const i = order.findIndex((o) => o === norm(r.id) || o === norm(r.name));
        return i < 0 ? Infinity : i;
      };
      rooms = rooms.filter((r) => pos(r) !== Infinity).sort((a, b) => pos(a) - pos(b));
    } else {
      rooms.sort((a, b) => a.name.localeCompare(b.name));
    }
    this._roomsFor = key;
    this._roomsCache = rooms;
    return rooms;
  }

  _signature(hass) {
    const rooms = this._rooms(hass);
    return [
      ...rooms.flatMap((r) => [...r.t, ...r.h, ...r.c, ...r.heaters, ...r.setpoints].map((eid) => hass.states[eid])),
      ...this._roomsFor,
    ];
  }

  _avg(eids) {
    const vals = eids.map((eid) => parseFloat(this._hass.states[eid]?.state)).filter(Number.isFinite);
    return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
  }

  /** Below the room's setpoint, or a heating device in it is heating. */
  _heating(room, temp) {
    const states = this._hass.states;
    const setpoint = room.setpoints.map((eid) => parseFloat(states[eid]?.state)).find(Number.isFinite);
    if (setpoint !== undefined && temp !== null && temp < setpoint) return true;
    return room.heaters.some((eid) => {
      const st = states[eid];
      if (!st) return false;
      if (eid.startsWith("climate.")) {
        const a = st.attributes || {};
        if (a.hvac_action) return a.hvac_action === "heating";
        return st.state === "heat" && Number(a.current_temperature) < Number(a.temperature);
      }
      return ["on", "heat", "heating"].includes(st.state);
    });
  }

  _render() {
    const c = this._config;
    const rooms = this._rooms(this._hass);
    const { wrap, rows, fs } = this._frame(undefined, rooms.length);
    const hasCo2 = rooms.some((r) => r.c.length);
    const icons = c.show_icons && rooms.some((r) => r.icon);
    const iconSize = Math.round(fs * 1.15);
    const heating = rooms.map((r) => this._heating(r, this._avg(r.t)));
    const flameSize = Math.round(fs * 0.95);
    wrap.style.setProperty("--fw", heating.some(Boolean) ? `${flameSize}px` : "0px");
    wrap.style.setProperty("--tw", `${Math.round(fs * 2.8)}px`);
    wrap.style.setProperty("--hw", `${Math.round(fs * 1.6)}px`);
    wrap.style.setProperty("--cw", hasCo2 ? `${Math.round(fs * 2.8)}px` : "0px");
    wrap.style.setProperty("--is", `${iconSize}px`);
    if (c.show_header) {
      const unit = rooms.flatMap((r) => r.t).map((eid) => this._hass.states[eid]?.attributes?.unit_of_measurement)
        .find(Boolean) || "°C";
      const h = el("header", "grid");
      h.append(el("h1", null, c.title), el("span"), el("span", "lbl", unit), el("span", "lbl", "%"),
        el("span", "lbl", hasCo2 ? "CO₂" : ""));
      wrap.append(h);
    }
    if (!rooms.length) {
      wrap.append(el("div", "msg", "No rooms with climate sensors"));
      return;
    }
    const ul = el("ul");
    const full = rooms.length <= rows ? rooms.length : rows - 1;
    rooms.slice(0, full).forEach((r, i) => {
      const t = this._avg(r.t);
      const h = this._avg(r.h);
      const co2 = this._avg(r.c);
      const li = el("li");
      const room = el("span", "room");
      if (icons) {
        const box = el("span", "ico");
        if (r.icon) box.append(haIcon(r.icon, iconSize));
        room.append(box);
      }
      room.append(el("span", "t", r.name));
      const heat = el("span", "heat");
      if (heating[i]) heat.append(haIcon("mdi:fire", flameSize));
      const co2El = el("span", "v c", co2 === null ? "" : String(Math.round(co2)));
      if (co2 !== null && co2 >= Number(c.co2_threshold)) co2El.classList.add("inv");
      li.append(
        room,
        heat,
        el("span", "v", t === null ? (r.t.length ? "–" : "") : `${t.toFixed(1)}°`),
        el("span", "v", h === null ? (r.h.length ? "–" : "") : String(Math.round(h))),
        co2El,
      );
      ul.append(li);
    });
    if (full < rooms.length) ul.append(this._restRow(rooms.length - full, rooms.slice(full).map((r) => r.name)));
    wrap.append(ul);
  }
}

/* --------------------------------------------------------------------------
 * trmnl-agenda-card: calendar events from now until the end of `days` days,
 * under a header for each day; a day without events says so. Events that have
 * ended drop off. Without `entities`, all
 * calendars except Todoist's (its tasks are on the todo cards already).
 * ------------------------------------------------------------------------ */
const AGENDA_TAG = "trmnl-agenda-card";

class TrmnlAgendaCard extends TrmnlTile {
  static defaults = {
    title: "Agenda", days: 3, refresh_interval: 300, exclude_entities: [],
    done_text: "All done for today", empty_text: "Nothing planned",
  };

  static extraStyle = `
    .day { height: var(--rh); box-sizing: border-box; display: flex; align-items: flex-end; padding: 0 6px 2px;
           font-size: .72em; font-weight: 800; text-transform: uppercase; letter-spacing: .08em;
           border-bottom: 2px solid #000; }
    .when { flex: none; width: calc(var(--fs) * 2.9); font-size: .85em; font-weight: 800;
            font-variant-numeric: tabular-nums; }
    .when.small { font-size: .6em; letter-spacing: .02em; white-space: nowrap; }
    li.none .t { font-weight: 500; font-style: italic; }
  `;

  static getStubConfig() {
    return {};
  }

  _validate(config) {
    if (config.entities !== undefined && !Array.isArray(config.entities)) throw new Error("entities must be a list");
    if (config.days !== undefined && !(Number(config.days) >= 1)) throw new Error("days must be 1 or more");
  }

  _configChanged() {
    this._events = null;
    this._loaded = false;
    this._fetching = null;
    if (this.isConnected && this._hass) this._fetch();
  }

  connectedCallback() {
    super.connectedCallback();
    // Refetch every refresh_interval; re-render every minute so ended events drop off.
    this._timers = [
      setInterval(() => this._fetch(), Math.max(Number(this._config?.refresh_interval) || 300, 60) * 1000),
      setInterval(() => this._hass && this._render(), 60 * 1000),
    ];
    if (this._hass && this._config && !this._loaded) this._fetch();
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    (this._timers || []).forEach(clearInterval);
  }

  set hass(hass) {
    const first = !this._hass;
    super.hass = hass;
    if (first && this._config) this._fetch();
  }

  get hass() {
    return this._hass;
  }

  _signature() {
    return [this._events];
  }

  _calendars() {
    const c = this._config;
    if (c.entities) return c.entities;
    const skip = new Set(c.exclude_entities);
    return Object.keys(this._hass.states).filter(
      (eid) => eid.startsWith("calendar.") && !skip.has(eid) && this._hass.entities?.[eid]?.platform !== "todoist",
    );
  }

  async _fetch() {
    if (!this._hass || !this._config || this._fetching) return;
    const now = new Date();
    const end = new Date(now.getTime() + (Number(this._config.days) + 1) * 86400000);
    const q = `start=${encodeURIComponent(now.toISOString())}&end=${encodeURIComponent(end.toISOString())}`;
    this._fetching = Promise.all(
      this._calendars().map((eid) =>
        this._hass.callApi("GET", `calendars/${eid}?${q}`).then(
          (events) => ({ ok: true, events: Array.isArray(events) ? events : [] }),
          () => ({ ok: false, events: [] }),
        ),
      ),
    );
    try {
      const results = await this._fetching;
      if (results.length && results.every((r) => !r.ok) && this._loaded) return; // keep the last good list
      this._failed = results.length > 0 && results.every((r) => !r.ok);
      this._events = results.flatMap((r) => r.events);
      this._loaded = true;
      this._render();
    } finally {
      this._fetching = null;
    }
  }

  /** Events still to come or under way, with a day key and sort key, in HA's timezone. */
  _upcoming() {
    const tz = haTimeZone(this._hass);
    const now = new Date();
    const today = dayKey(now, tz);
    const lastDay = addDays(today, Number(this._config.days) - 1);
    const out = [];
    for (const ev of this._events || []) {
      const s = ev.start || {};
      const e = ev.end || {};
      let item;
      if (s.date) {
        const endDate = e.date || addDays(s.date, 1); // all-day end is exclusive
        if (endDate <= today) continue;
        item = { day: s.date < today ? today : s.date, sort: "", when: "All day", allDay: true };
      } else if (s.dateTime) {
        const start = new Date(s.dateTime);
        const finish = e.dateTime ? new Date(e.dateTime) : start;
        if (finish <= now) continue;
        const ongoing = start <= now;
        item = {
          day: ongoing ? today : dayKey(start, tz),
          sort: ongoing ? "00:00" : hhmm(start, tz),
          when: ongoing ? "now" : hhmm(start, tz),
          allDay: false,
        };
      } else {
        continue;
      }
      if (item.day > lastDay) continue;
      out.push({ ...item, summary: cleanText(ev.summary, true) || "(no title)" });
    }
    out.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : Number(b.allDay) - Number(a.allDay)
      || (a.sort < b.sort ? -1 : a.sort > b.sort ? 1 : 0)));
    return { items: out, today, lastDay };
  }

  _render() {
    const c = this._config;
    const { wrap, rows } = this._frame();
    this._header(wrap, c.title);
    if (!this._loaded) return;
    if (this._failed) {
      wrap.append(el("div", "msg", "Calendar unavailable"));
      return;
    }
    const { items, today, lastDay } = this._upcoming();
    // Every day gets a header; a day without events gets one line saying so.
    const lines = [];
    for (let day = today; day <= lastDay; day = addDays(day, 1)) {
      lines.push({ head: dayLabel(day, today) });
      const events = items.filter((it) => it.day === day);
      if (!events.length) lines.push({ none: day === today ? c.done_text : c.empty_text });
      for (const ev of events) lines.push({ ev });
    }
    // Too many lines: the last row summarises the events that did not fit.
    let shown = lines;
    if (lines.length > rows) {
      const fits = lines.slice(0, rows);
      const hidden = items.length - fits.filter((l) => l.ev).length;
      shown = hidden > 0 ? lines.slice(0, rows - 1) : fits;
      while (shown.length && shown[shown.length - 1].head) shown.pop(); // no header without its lines
    }
    const shownEvents = shown.filter((l) => l.ev).length;
    const ul = el("ul");
    for (const l of shown) {
      if (l.head) {
        ul.append(el("li", "day", l.head));
        continue;
      }
      const li = el("li", l.none ? "none" : null);
      if (l.none) li.append(el("span", "when"), el("span", "t", l.none));
      else li.append(el("span", l.ev.allDay ? "when small" : "when", l.ev.when), el("span", "t", l.ev.summary));
      ul.append(li);
    }
    if (shownEvents < items.length) {
      ul.append(this._restRow(items.length - shownEvents, items.slice(shownEvents).map((i) => i.summary)));
    }
    wrap.append(ul);
  }
}

/* --------------------------------------------------------------------------
 * trmnl-parcels-card: active parcels from the Parcel Tracker integration
 * (sensor.parcel_tracker_active_parcels, attribute parcels). As tall as its
 * rows; hidden when there are none.
 * ------------------------------------------------------------------------ */
const PARCELS_TAG = "trmnl-parcels-card";
const PARCEL_SHORT = { new: "New", info: "Label", transit: "Transit", out: "Today", point: "Pick up", problem: "Problem" };

class TrmnlParcelsCard extends TrmnlTile {
  static defaults = { entity: "sensor.parcel_tracker_active_parcels", title: "Parcels", max_items: 5 };

  // A rule above the title, so it reads as its own section under the agenda.
  static extraStyle = `
    .wrap { border-top: 2px solid #000; height: calc(var(--h) + 2px); }
  `;

  static getStubConfig() {
    return {};
  }

  connectedCallback() {
    this.setAttribute("natural", "");
    super.connectedCallback();
  }

  _signature(hass) {
    return [hass.states[this._config.entity]];
  }

  /** Right-hand label: pickup and problems inverted, else when it is expected. */
  _status(p, today) {
    if (p.status === "point" || p.status === "problem") return { text: PARCEL_SHORT[p.status], inv: true };
    if (p.status === "out") {
      const win = /\b(\d{1,2}:\d{2})\s*[-–]\s*(\d{1,2}:\d{2})\b/.exec(p.eta || "");
      return { text: win ? `${win[1]}–${win[2]}` : "Today", inv: false };
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(p.expected || "")) return { text: dayLabel(p.expected, today, true), inv: false };
    return { text: PARCEL_SHORT[p.status] || "", inv: false };
  }

  _render() {
    const c = this._config;
    this.setAttribute("natural", "");
    const st = this._hass.states[c.entity];
    const parcels = Array.isArray(st?.attributes?.parcels)
      ? st.attributes.parcels.filter((p) => p && p.status !== "delivered")
      : [];
    if (!parcels.length) {
      this.hidden = true;
      this._card.replaceChildren();
      return;
    }
    this.hidden = false;
    const max = Math.max(Number(c.max_items) || 5, 1);
    const full = parcels.length <= max ? parcels.length : max - 1;
    const { wrap } = this._frame(full + (full < parcels.length ? 1 : 0));
    this._header(wrap, c.title, el("span", "n", String(parcels.length)));
    const today = dayKey(new Date(), haTimeZone(this._hass));
    const ul = el("ul");
    for (const p of parcels.slice(0, full)) {
      const s = this._status(p, today);
      const li = el("li");
      li.append(
        el("span", "t", cleanText(p.sender || p.carrier || p.id, true) || "Parcel"),
        el("span", s.inv ? "v inv" : "v", s.text),
      );
      ul.append(li);
    }
    if (full < parcels.length) {
      const rest = parcels.slice(full);
      ul.append(this._restRow(rest.length, rest.map((p) => cleanText(p.sender || p.carrier || "", true) || "?")));
    }
    wrap.append(ul);
  }
}

for (const [tag, cls, name, description] of [
  [COLUMNS_TAG, TrmnlColumnsCard, "TRMNL Columns", "Side-by-side columns for a TRMNL screen"],
  [CLIMATE_TAG, TrmnlClimateCard, "TRMNL Climate", "Temperature, humidity and CO2 per room, 1-bit"],
  [AGENDA_TAG, TrmnlAgendaCard, "TRMNL Agenda", "Upcoming calendar events, 1-bit"],
  [PARCELS_TAG, TrmnlParcelsCard, "TRMNL Parcels", "Active parcels from Parcel Tracker, 1-bit"],
]) {
  if (!customElements.get(tag)) customElements.define(tag, cls);
  if (!window.customCards.some((x) => x.type === tag)) window.customCards.push({ type: tag, name, description });
}
}

// Home Assistant's frontend loads this file next to its own app code. When the app
// starts, it may replace window.customElements (and HTMLElement) with a scoped
// registry polyfill; elements defined before that are invisible to dashboards, and
// classes declared before it cannot be constructed. So on Home Assistant's own page
// wait until the app has defined <home-assistant>. Anywhere else, define at once.
const haLoading = Boolean(window.customPanelJS || document.querySelector("home-assistant"))
  && !customElements.get("home-assistant");
if (haLoading) customElements.whenDefined("home-assistant").then(defineTrmnlCards);
else defineTrmnlCards();
