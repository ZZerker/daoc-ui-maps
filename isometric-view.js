const CLIENTS = { eden: "Eden", blackthorn: "Blackthorn" };
const DEFAULT_CLIENT = "blackthorn";
// one zoom step past 1:1, so single pixels of the 4096 px image can be checked
const EXTRA_ZOOM = 1;
const BOUNDS_PADDING = 0.15;

const params = new URLSearchParams(location.search);
const client = Object.hasOwn(CLIENTS, params.get("client")) ? params.get("client") : DEFAULT_CLIENT;
const zoneId = params.get("zone") || "";
const listUrl = `isometric.html?client=${client}`;

const mapEl = document.getElementById("map");
const nameEl = document.getElementById("zone-name");
const lineEl = document.getElementById("zone-line");
const bodyEl = document.getElementById("panel-body");
document.getElementById("map-back").href = listUrl;
document.querySelector('.bar-nav a[href="isometric.html"]').href = listUrl;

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

function showMessage(text, retry) {
  const parts = [el("p", { text })];
  if (retry) {
    parts.push(el("button", { class: "link", type: "button", text: "Retry", onclick: retry }));
  }
  parts.push(el("a", { class: "link", href: listUrl, text: "Back to all isometric views" }));
  bodyEl.replaceChildren(el("div", { class: "notice-block", role: "alert" }, ...parts));
}

function zoneHref(zone) {
  return `isometric-view.html?client=${client}&zone=${zone.id}`;
}

function startViewer(zone, zones) {
  const bounds = [
    [0, 0],
    [zone.height, zone.width],
  ];
  const padX = zone.width * BOUNDS_PADDING;
  const padY = zone.height * BOUNDS_PADDING;
  const map = L.map(mapEl, {
    crs: L.CRS.Simple,
    zoomControl: false,
    attributionControl: false,
    keyboard: true,
    zoomSnap: 0.25,
    zoomDelta: 0.5,
    maxZoom: EXTRA_ZOOM,
    maxBounds: [
      [-padY, -padX],
      [zone.height + padY, zone.width + padX],
    ],
    maxBoundsViscosity: 0.8,
  });
  L.control.zoom({ position: "topleft", zoomInTitle: "Zoom in", zoomOutTitle: "Zoom out" }).addTo(map);
  mapEl.setAttribute("aria-label", `Isometric view of ${zone.name}`);

  const fitMin = () => {
    map.setMinZoom(-10);
    map.setMinZoom(map.getBoundsZoom(bounds));
  };
  map.invalidateSize();
  fitMin();
  map.fitBounds(bounds);
  map.on("resize", fitMin);
  requestAnimationFrame(() => {
    map.invalidateSize();
    fitMin();
    map.fitBounds(bounds, { animate: false });
  });

  // the thumbnail shows at once, the full image replaces it when loaded
  const base = `isometric/${client}`;
  L.imageOverlay(`${base}/thumbs/z${zone.id}.webp`, bounds, { interactive: false, alt: "", className: "iso-layer" }).addTo(map);
  const status = el("p", { class: "alert-line", role: "status", text: "Loading the full resolution image." });
  const full = L.imageOverlay(`${base}/full/z${zone.id}.webp`, bounds, { interactive: false, alt: "", className: "iso-layer" }).addTo(map);
  full.on("load", () => status.replaceChildren());
  full.on("error", () => {
    status.replaceChildren(el("span", { text: "Couldn't load the full resolution image, showing the preview." }));
  });

  lineEl.replaceChildren(el("span", { text: `Zone ${zone.id}` }), el("span", { text: zone.realm || "Unlisted" }), el("span", { text: zone.type === "Capitol" ? "City" : "Outdoor" }));
  const index = zones.findIndex((z) => z.id === zone.id);
  const prev = zones[(index - 1 + zones.length) % zones.length];
  const next = zones[(index + 1) % zones.length];
  const nav = el(
    "div",
    { class: "iso-nav" },
    el("a", { class: "pill-outline", href: zoneHref(prev), "aria-label": `Previous: ${prev.name}`, text: "Previous" }),
    el("a", { class: "pill-outline", href: zoneHref(next), "aria-label": `Next: ${next.name}`, text: "Next" }),
  );
  const about = el(
    "p",
    { class: "meta iso-about" },
    `${CLIENTS[client]} client, ${zone.width} x ${zone.height} px. For viewing only: isometric views are not part of the map packs.`,
  );
  const maps = el("a", { class: "link", href: `viewer.html?client=${client}&zone=${zone.id}`, text: "Open the flat map of this zone" });
  bodyEl.replaceChildren(
    status,
    nav,
    el("p", { class: "meta", text: `${index + 1} of ${zones.length}` }),
    about,
    maps,
    el("p", { class: "credit" }, el("span", { text: "Display by " }), el("a", { class: "link", href: "vendor/leaflet/LICENSE", text: "Leaflet (BSD-2)" })),
  );
}

async function start() {
  bodyEl.replaceChildren(el("div", { class: "skeleton-line" }), el("div", { class: "skeleton-line short" }));
  let list;
  try {
    const response = await fetch(`isometric/${client}/zones.json`);
    if (!response.ok) {
      throw new Error(String(response.status));
    }
    list = await response.json();
    if (!Array.isArray(list.zones)) {
      throw new Error("zones.json has no zones");
    }
  } catch {
    nameEl.textContent = "Isometric view";
    showMessage(`Couldn't load the ${CLIENTS[client]} isometric views.`, start);
    return;
  }
  const zones = list.zones.filter((z) => z && typeof z.id === "string").sort((a, b) => a.id.localeCompare(b.id, "en", { numeric: true }));
  const zone = zones.find((z) => z.id === zoneId);
  if (!zone || !Number.isFinite(zone.width) || !Number.isFinite(zone.height)) {
    nameEl.textContent = "View not found";
    document.title = "View not found, DAoC UI maps";
    showMessage(`Zone ${zoneId} has no ${CLIENTS[client]} isometric view.`);
    return;
  }
  nameEl.textContent = zone.name;
  document.title = `${zone.name}, isometric view, DAoC UI maps`;
  if (typeof L === "undefined") {
    showMessage(`Couldn't load the view of ${zone.name}.`, () => location.reload());
    return;
  }
  startViewer(zone, zones);
}

start();
