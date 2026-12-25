// Isometric gallery: view only, one folder per client under isometric/ (written by build_isometric_site.ps1)
const CLIENTS = { eden: "Eden", blackthorn: "Blackthorn" };
const DEFAULT_CLIENT = "blackthorn";
const TYPES = [
  { key: "all", label: "All", match: () => true },
  { key: "outdoor", label: "Outdoor", match: (t) => t === "Outdoor" },
  { key: "cities", label: "Cities", match: (t) => t === "Capitol" },
];
const REALMS = [
  { value: "all", label: "All realms" },
  { value: "Albion", label: "Albion" },
  { value: "Midgard", label: "Midgard" },
  { value: "Hibernia", label: "Hibernia" },
  { value: "All Realms", label: "Frontiers and shared" },
  { value: "Unlisted", label: "Unlisted" },
];
const SKELETON_TILES = 8;
const SEARCH_DELAY = 150;

const main = document.getElementById("main");
const state = { client: DEFAULT_CLIENT, type: "all", realm: "all", q: "" };
const cache = new Map();
let data = null;
let refs = {};

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (key === "class") {
      node.className = value;
    } else if (key === "text") {
      node.textContent = value;
    } else if (key.startsWith("on")) {
      node.addEventListener(key.slice(2), value);
    } else {
      node.setAttribute(key, value);
    }
  }
  node.append(...children);
  return node;
}

function normalize(text) {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

function readState() {
  const params = new URLSearchParams(location.search);
  const client = params.get("client");
  state.client = Object.hasOwn(CLIENTS, client) ? client : DEFAULT_CLIENT;
  const type = params.get("type");
  state.type = TYPES.some((t) => t.key === type) ? type : "all";
  const realm = params.get("realm");
  state.realm = REALMS.some((r) => r.value === realm) ? realm : "all";
  state.q = params.get("q") || "";
}

function writeUrl() {
  const params = new URLSearchParams();
  params.set("client", state.client);
  if (state.type !== "all") {
    params.set("type", state.type);
  }
  if (state.realm !== "all") {
    params.set("realm", state.realm);
  }
  if (state.q) {
    params.set("q", state.q);
  }
  try {
    history.replaceState(null, "", `?${params.toString()}`);
  } catch {
    // browsers rate limit history calls
  }
}

// { data } when the client has isometric views, { missing } when it has none yet, { error } otherwise
async function load(client) {
  if (cache.has(client)) {
    return cache.get(client);
  }
  let result;
  try {
    const response = await fetch(`isometric/${client}/zones.json`);
    if (response.status === 404) {
      result = { missing: true };
    } else if (!response.ok) {
      result = { error: true };
    } else {
      const json = await response.json();
      result = Array.isArray(json.zones) ? { data: json } : { error: true };
    }
  } catch {
    result = { error: true };
  }
  if (!result.error) {
    cache.set(client, result);
  }
  return result;
}

function realmMatches(zone) {
  if (state.realm === "all") {
    return true;
  }
  if (state.realm === "Unlisted") {
    return !zone.realm;
  }
  return zone.realm === state.realm;
}

function filterZones() {
  const query = normalize(state.q.trim());
  const base = data.zones.filter((z) => realmMatches(z) && (!query || normalize(z.name).includes(query) || z.id.includes(query)));
  const counts = Object.fromEntries(TYPES.map((t) => [t.key, base.filter((z) => t.match(z.type)).length]));
  const type = TYPES.find((t) => t.key === state.type);
  const shown = base.filter((z) => type.match(z.type)).sort((a, b) => a.id.localeCompare(b.id, "en", { numeric: true }));
  return { shown, counts };
}

function tile(zone) {
  const thumb = el("span", { class: "thumb thumb-iso" });
  const img = el("img", {
    src: `isometric/${state.client}/thumbs/z${zone.id}.webp`,
    width: "800",
    height: String(Math.round((800 * zone.height) / zone.width)),
    loading: "lazy",
    decoding: "async",
    alt: `Isometric view of ${zone.name}`,
  });
  img.addEventListener("error", () => {
    thumb.classList.add("missing");
    img.replaceWith(el("span", { text: zone.id }));
  });
  thumb.append(img);
  const meta = el("span", { class: "tile-meta" }, el("span", { text: zone.id }), el("span", { text: zone.type === "Capitol" ? "City" : "Outdoor" }));
  if (zone.realm) {
    meta.append(el("span", { text: zone.realm }));
  }
  return el("a", { class: "tile", href: `isometric-view.html?client=${state.client}&zone=${zone.id}` }, thumb, el("div", { class: "tile-name", text: zone.name }), meta);
}

function clientSwitch() {
  const buttons = Object.entries(CLIENTS).map(([key, label]) =>
    el("button", { class: "segment", type: "button", "aria-pressed": String(key === state.client), text: label, onclick: () => switchClient(key) }),
  );
  return el("div", { class: "segmented", role: "group", "aria-label": "Game client" }, ...buttons);
}

function buildCards() {
  refs.cards = TYPES.map((type) => {
    const value = el("span", { class: "value", text: "0" });
    const button = el(
      "button",
      {
        class: "card",
        type: "button",
        "aria-pressed": "false",
        onclick: () => {
          state.type = type.key;
          update();
        },
      },
      el("span", { class: "label", text: type.label }),
      value,
    );
    return { key: type.key, button, value };
  });
  return el("div", { class: "cards" }, ...refs.cards.map((c) => c.button));
}

function buildSelect() {
  const select = el("select", { class: "select", "aria-label": "Realm" }, ...REALMS.map((r) => el("option", { value: r.value, text: r.label })));
  select.value = state.realm;
  select.addEventListener("change", () => {
    state.realm = select.value;
    update();
  });
  return select;
}

function buildSearch() {
  const input = el("input", { class: "search", id: "find", type: "search", placeholder: "Name or id", autocomplete: "off", spellcheck: "false" });
  input.value = state.q;
  let timer = 0;
  input.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      state.q = input.value;
      update();
    }, SEARCH_DELAY);
  });
  return input;
}

function clearFilters() {
  state.type = "all";
  state.realm = "all";
  state.q = "";
  refs.select.value = "all";
  refs.search.value = "";
  update();
}

function update() {
  writeUrl();
  if (!data) {
    return;
  }
  const { shown, counts } = filterZones();
  for (const card of refs.cards) {
    card.button.setAttribute("aria-pressed", String(card.key === state.type));
    card.value.textContent = String(counts[card.key]);
  }
  refs.count.textContent = `Showing ${shown.length} of ${data.zones.length}`;
  refs.grid.replaceChildren();
  if (!shown.length) {
    refs.grid.append(el("div", { class: "notice" }, el("p", { text: "No isometric view matches these filters." }), el("button", { class: "link", type: "button", text: "Clear filters", onclick: clearFilters })));
    return;
  }
  refs.grid.append(...shown.map(tile));
}

function intro() {
  return el(
    "p",
    { class: "sub iso-intro" },
    "Zones and capital cities seen at an angle, rendered from the game client files at 4096 px. These views are for looking only: they are not part of the map packs and do not go into the game or the launcher.",
  );
}

async function render() {
  refs = {};
  const client = state.client;
  const title = el("div", { class: "title-row" }, el("div", {}, el("h1", { text: "Isometric views" }), clientSwitch(), intro()));
  const body = el("div");
  main.replaceChildren(title, body);
  writeUrl();
  const grid = el("div", { class: "grid grid-iso" });
  for (let i = 0; i < SKELETON_TILES; i++) {
    grid.append(el("div", { class: "skeleton skeleton-iso" }));
  }
  body.append(grid);
  const result = await load(client);
  if (state.client !== client) {
    return;
  }
  data = null;
  if (result.missing) {
    body.replaceChildren(el("p", { class: "dl-empty", text: `Isometric views for ${CLIENTS[client]} are not ready yet.` }));
    return;
  }
  if (result.error) {
    body.replaceChildren(el("div", { class: "notice" }, el("p", { text: `Couldn't load the ${CLIENTS[client]} isometric views.` }), el("button", { class: "link", type: "button", text: "Retry", onclick: render })));
    return;
  }
  data = result.data;
  refs.count = el("p", { class: "count", "aria-live": "polite" });
  refs.grid = grid;
  refs.select = buildSelect();
  refs.search = buildSearch();
  const find = el("div", { class: "find" }, el("label", { for: "find", text: "Find a zone" }), refs.search);
  const filters = el("div", { class: "filters" }, buildCards(), refs.select, find);
  const head = el("div", { class: "maps-head" }, el("h2", { text: `${CLIENTS[client]} zones and cities` }), refs.count);
  body.replaceChildren(filters, head, grid);
  update();
}

function switchClient(client) {
  if (client === state.client) {
    return;
  }
  state.client = client;
  render().then(() => main.querySelector(".segment[aria-pressed='true']")?.focus());
}

function start() {
  readState();
  const bar = document.getElementById("bar");
  const markScroll = () => bar.classList.toggle("scrolled", window.scrollY > 0);
  window.addEventListener("scroll", markScroll, { passive: true });
  markScroll();
  render();
}

start();
