/*
 * trmnl-todoist-card  v2.0.0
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
