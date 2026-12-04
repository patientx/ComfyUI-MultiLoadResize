import { app } from "../../scripts/app.js";
import { api } from "../../scripts/api.js";

const COLS = 3;
const TILE_H = 148;
const TILE_GAP = 8;
const PAD_X = 12;
const RIGHT_OUT_PAD = 34; // room for the output labels
const TOP_MARGIN = 28; // below the resize_config input row
const MIN_NODE_W = 230;
const TILE_W_DEFAULT = 145;
const BTN_H = 24;
const BTN_GAP = 8;
const BTN_TOP_GAP = 6;
const BOTTOM_PAD = 12;
const OUTPUT_ROW_H = 20;
const MAX_SLOTS = 16; // keep in sync with MAX_SLOTS in multi_load_resize.py

// ---------- geometry ----------
function slotCount(node) {
    return Math.min(MAX_SLOTS, Math.max(1, Number(node.properties?.slotCount) || 1));
}

function colsFor(n) {
    return Math.min(COLS, Math.max(1, n));
}

function defaultWidthFor(n) {
    const cols = colsFor(n);
    return Math.max(
        MIN_NODE_W,
        PAD_X + RIGHT_OUT_PAD + cols * TILE_W_DEFAULT + (cols - 1) * TILE_GAP
    );
}

function minWidthFor(node) {
    const cols = colsFor(slotCount(node));
    return Math.max(MIN_NODE_W, PAD_X + RIGHT_OUT_PAD + cols * 100 + (cols - 1) * TILE_GAP);
}

function getTileRects(node) {
    const n = slotCount(node);
    const cols = colsFor(n);
    const nodeW = Math.max(node.size?.[0] || 0, minWidthFor(node));
    const usableW = Math.max(100, nodeW - PAD_X - RIGHT_OUT_PAD);
    const tileW = (usableW - TILE_GAP * (cols - 1)) / cols;
    const rects = [];
    for (let i = 0; i < n; i++) {
        const col = i % COLS;
        const row = Math.floor(i / COLS);
        rects.push({
            index: i,
            x: PAD_X + col * (tileW + TILE_GAP),
            y: TOP_MARGIN + row * (TILE_H + TILE_GAP),
            w: tileW,
            h: TILE_H,
        });
    }
    return rects;
}

// "no resize" toggle pill, top-right corner of a tile
function getRawRect(tile) {
    const w = 58;
    const h = 14;
    return { x: tile.x + tile.w - w - 4, y: tile.y + 3, w, h };
}

function gridHeight(n) {
    return Math.max(1, Math.ceil(n / COLS)) * (TILE_H + TILE_GAP);
}

function getButtonRects(node) {
    const n = slotCount(node);
    const nodeW = Math.max(node.size?.[0] || 0, minWidthFor(node));
    const y = TOP_MARGIN + gridHeight(n) + BTN_TOP_GAP;
    const totalW = nodeW - PAD_X * 2;
    const w = (totalW - BTN_GAP) / 2;
    return [
        { key: "add", label: "+ Add Image", x: PAD_X, y, w, h: BTN_H },
        { key: "remove", label: "\u2212 Remove Last", x: PAD_X + w + BTN_GAP, y, w, h: BTN_H },
    ];
}

function desiredHeight(node) {
    const n = slotCount(node);
    const content = TOP_MARGIN + gridHeight(n) + BTN_TOP_GAP + BTN_H + BOTTOM_PAD;
    const outputsNeed = 20 + n * OUTPUT_ROW_H + BOTTOM_PAD;
    return Math.max(content, outputsNeed);
}

function hitTest(rects, localPos) {
    for (const r of rects) {
        if (
            localPos[0] >= r.x &&
            localPos[0] <= r.x + r.w &&
            localPos[1] >= r.y &&
            localPos[1] <= r.y + r.h
        ) {
            return r;
        }
    }
    return null;
}

// ---------- image helpers ----------
function imageViewUrl(filename) {
    if (!filename) return null;
    let clean = String(filename).replace(/\s+\(input\)$/i, "");
    let subfolder = "";
    const slash = clean.lastIndexOf("/");
    if (slash !== -1) {
        subfolder = clean.slice(0, slash);
        clean = clean.slice(slash + 1);
    }
    const params = new URLSearchParams({ filename: clean, type: "input" });
    if (subfolder) params.set("subfolder", subfolder);
    return `/view?${params.toString()}`;
}

function cachedThumb(node, filename) {
    if (!filename) return null;
    node._thumbCache = node._thumbCache || {};
    if (node._thumbCache[filename]) return node._thumbCache[filename];
    const url = imageViewUrl(filename);
    if (!url) return null;
    const img = new Image();
    img.onload = () => app.graph?.setDirtyCanvas?.(true, false);
    img.src = url;
    node._thumbCache[filename] = img;
    return img;
}

// ---------- widgets / choices ----------
function normalizeChoices(raw) {
    if (!Array.isArray(raw)) return [];
    return raw
        .map((v) =>
            typeof v === "object" && v !== null ? v.content ?? v.value ?? String(v) : String(v)
        )
        .filter((v) => v.length > 0);
}

// Both widgets are hidden: image_1 supplies the file list, slots_json carries the
// per-slot state ({file, raw}) to Python.
function baseWidget(node) {
    return (node.widgets || []).find((w) => w.name === "image_1");
}
function jsonWidget(node) {
    return (node.widgets || []).find((w) => w.name === "slots_json");
}

function hideWidget(w) {
    if (!w) return;
    w.hidden = true;
    w.computeSize = () => [0, 0];
}

function writeSlots(node) {
    const n = slotCount(node);
    const entries = [];
    for (let i = 1; i <= n; i++) {
        entries.push({
            file: node.properties?.[`slot_${i}`] || "",
            raw: !!node.properties?.[`raw_${i}`],
        });
    }
    const jw = jsonWidget(node);
    if (jw) jw.value = JSON.stringify(entries);
    const bw = baseWidget(node);
    if (bw && entries[0].file) bw.value = entries[0].file;
}

function refreshChoices(node) {
    const base = baseWidget(node);
    const fromWidget = normalizeChoices(base?.options?.values);
    if (fromWidget.length > 0) node._imageChoices = fromWidget;

    api.fetchApi("/object_info/MultiLoadResize")
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
            const raw = data?.MultiLoadResize?.input?.required?.image_1?.[0];
            const fromApi = normalizeChoices(raw);
            if (fromApi.length > 0) {
                node._imageChoices = fromApi;
                if (base) base.options = { ...(base.options || {}), values: [...fromApi] };
                app.graph?.setDirtyCanvas?.(true, false);
            }
        })
        .catch(() => {});

    return node._imageChoices || [];
}

// ---------- popup picker ----------
const MENU_W = 320;
const PREVIEW_W = 240;

function closePicker() {
    document.querySelectorAll(".mlr-picker-menu, .mlr-picker-preview").forEach((el) => el.remove());
}

function openPicker(node, slotNum, clientX, clientY) {
    const propKey = `slot_${slotNum}`;
    const choices = refreshChoices(node);
    const current = node.properties?.[propKey];

    closePicker();

    const menuH = Math.min(400, window.innerHeight - 20);
    const left = Math.max(8, Math.min(clientX, window.innerWidth - MENU_W - 8));
    const top = Math.max(8, Math.min(clientY, window.innerHeight - menuH - 8));

    const menu = document.createElement("div");
    menu.className = "mlr-picker-menu";
    Object.assign(menu.style, {
        position: "fixed",
        zIndex: "99999",
        background: "#1e2025",
        border: "1px solid #555e6b",
        borderRadius: "6px",
        padding: "4px",
        width: `${MENU_W}px`,
        maxHeight: `${menuH}px`,
        display: "flex",
        flexDirection: "column",
        boxShadow: "0 8px 24px rgba(0,0,0,0.65)",
        fontFamily: "sans-serif",
        fontSize: "12px",
        color: "#eef2f7",
        left: `${left}px`,
        top: `${top}px`,
    });

    const header = document.createElement("div");
    header.textContent = `Select i${slotNum}`;
    Object.assign(header.style, {
        padding: "4px 8px",
        fontSize: "11px",
        color: "#9aa4b2",
    });
    menu.appendChild(header);

    const search = document.createElement("input");
    search.type = "text";
    search.placeholder = "Type to filter\u2026";
    search.spellcheck = false;
    Object.assign(search.style, {
        margin: "0 4px 4px 4px",
        padding: "5px 8px",
        background: "#15171a",
        border: "1px solid #3b424d",
        borderRadius: "4px",
        color: "#eef2f7",
        fontSize: "12px",
        outline: "none",
    });
    menu.appendChild(search);

    const list = document.createElement("div");
    Object.assign(list.style, { overflowY: "auto", flex: "1 1 auto" });
    menu.appendChild(list);

    const preview = document.createElement("div");
    preview.className = "mlr-picker-preview";
    const placeRight = left + MENU_W + 8 + PREVIEW_W < window.innerWidth;
    Object.assign(preview.style, {
        position: "fixed",
        zIndex: "99999",
        width: `${PREVIEW_W}px`,
        background: "#1e2025",
        border: "1px solid #555e6b",
        borderRadius: "6px",
        padding: "6px",
        boxShadow: "0 8px 24px rgba(0,0,0,0.65)",
        fontFamily: "sans-serif",
        fontSize: "11px",
        color: "#9aa4b2",
        left: `${placeRight ? left + MENU_W + 8 : Math.max(8, left - PREVIEW_W - 8)}px`,
        top: `${top}px`,
        display: "none",
        pointerEvents: "none",
    });
    const pImg = document.createElement("img");
    Object.assign(pImg.style, {
        display: "block",
        maxWidth: "100%",
        maxHeight: "320px",
        margin: "0 auto 6px auto",
        borderRadius: "3px",
    });
    const pCap = document.createElement("div");
    Object.assign(pCap.style, { wordBreak: "break-all", textAlign: "center" });
    preview.appendChild(pImg);
    preview.appendChild(pCap);

    let shown = [];
    let items = [];
    let active = -1;
    let previewTimer = null;

    const rowBg = (i) =>
        i === active ? "#39485c" : shown[i] === current ? "#2d3a4b" : "transparent";

    function showPreview(filename) {
        clearTimeout(previewTimer);
        previewTimer = setTimeout(() => {
            if (!filename) {
                preview.style.display = "none";
                return;
            }
            pCap.textContent = filename;
            pImg.style.display = "block";
            pImg.onerror = () => {
                pImg.style.display = "none";
                pCap.textContent = `${filename} (no preview)`;
            };
            pImg.src = imageViewUrl(filename);
            preview.style.display = "block";
        }, 60);
    }

    function setActive(i, scroll) {
        if (!shown.length) {
            active = -1;
            showPreview(null);
            return;
        }
        active = Math.max(0, Math.min(shown.length - 1, i));
        items.forEach((el, idx) => (el.style.background = rowBg(idx)));
        if (scroll) items[active]?.scrollIntoView({ block: "nearest" });
        showPreview(shown[active]);
    }

    function pick(filename) {
        node.properties[propKey] = filename;
        writeSlots(node);
        app.graph?.setDirtyCanvas?.(true, true);
        closePicker();
        window.removeEventListener("mousedown", closeOnOutside, true);
    }

    function render(filterText) {
        const q = filterText.trim().toLowerCase();
        shown = q ? choices.filter((c) => c.toLowerCase().includes(q)) : [...choices];
        list.textContent = "";
        items = [];

        if (!shown.length) {
            const empty = document.createElement("div");
            empty.textContent = choices.length ? "No matches" : "No files in input folder";
            Object.assign(empty.style, { padding: "6px 8px", color: "#9aa4b2" });
            list.appendChild(empty);
            setActive(-1);
            return;
        }

        shown.forEach((filename, idx) => {
            const item = document.createElement("div");
            item.textContent = filename;
            Object.assign(item.style, {
                padding: "5px 8px",
                cursor: "pointer",
                borderRadius: "4px",
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
            });
            item.title = filename;
            item.addEventListener("mouseenter", () => setActive(idx, false));
            item.addEventListener("click", (ev) => {
                ev.preventDefault();
                ev.stopPropagation();
                pick(filename);
            });
            list.appendChild(item);
            items.push(item);
        });

        const cur = q ? -1 : shown.indexOf(current);
        setActive(cur >= 0 ? cur : 0, true);
    }

    search.addEventListener("input", () => render(search.value));
    search.addEventListener("keydown", (ev) => {
        ev.stopPropagation();
        if (ev.key === "ArrowDown") {
            ev.preventDefault();
            setActive(active + 1, true);
        } else if (ev.key === "ArrowUp") {
            ev.preventDefault();
            setActive(active - 1, true);
        } else if (ev.key === "Enter") {
            ev.preventDefault();
            if (active >= 0 && shown[active]) pick(shown[active]);
        } else if (ev.key === "Escape") {
            ev.preventDefault();
            closePicker();
            window.removeEventListener("mousedown", closeOnOutside, true);
        }
    });
    search.addEventListener("keyup", (ev) => ev.stopPropagation());

    function closeOnOutside(ev) {
        if (!menu.contains(ev.target)) {
            closePicker();
            window.removeEventListener("mousedown", closeOnOutside, true);
        }
    }

    document.body.appendChild(menu);
    document.body.appendChild(preview);
    render("");
    search.focus();
    setTimeout(() => window.addEventListener("mousedown", closeOnOutside, true), 50);
}

// ---------- slot sync ----------
function syncSlots(node, forceWidth = false) {
    node.properties = node.properties || {};
    const count = slotCount(node);
    node.properties.slotCount = count;
    const choices = node._imageChoices || [];

    for (let i = 1; i <= count; i++) {
        if (!node.properties[`slot_${i}`]) node.properties[`slot_${i}`] = choices[0] || "";
    }
    for (let i = count + 1; i <= MAX_SLOTS; i++) {
        delete node.properties[`slot_${i}`];
        delete node.properties[`raw_${i}`];
    }

    // Outputs: one per slot (i1..iN). Drop extras and duplicates, keeping linked ones.
    node.outputs = node.outputs || [];
    const keep = new Map();
    node.outputs.forEach((out, idx) => {
        const m = out?.name?.match(/^i(\d+)$/);
        if (!m) return;
        const n = Number(m[1]);
        const prev = keep.get(n);
        if (prev === undefined) keep.set(n, idx);
        else if (!node.outputs[prev].links?.length && out.links?.length) keep.set(n, idx);
    });
    for (let i = node.outputs.length - 1; i >= 0; i--) {
        const out = node.outputs[i];
        const m = out?.name?.match(/^i(\d+)$/);
        if (!m) continue;
        const n = Number(m[1]);
        if (n > count || keep.get(n) !== i) {
            if (out.links?.length) {
                for (const linkId of [...out.links]) app.graph?.removeLink?.(linkId);
            }
            node.removeOutput(i);
        }
    }
    for (let i = 1; i <= count; i++) {
        if (!node.outputs.some((o) => o.name === `i${i}`)) node.addOutput(`i${i}`, "IMAGE");
    }

    hideWidget(baseWidget(node));
    hideWidget(jsonWidget(node));
    writeSlots(node);
    resizeToFit(node, forceWidth);
}

function addSlot(node) {
    if (slotCount(node) >= MAX_SLOTS) return;
    refreshChoices(node);
    const cur = slotCount(node);
    const next = cur + 1;
    node.properties.slotCount = next;
    node.properties[`slot_${next}`] = (node._imageChoices || [])[0] || "";
    syncSlots(node, colsFor(next) !== colsFor(cur));
}

function removeSlot(node) {
    const cur = slotCount(node);
    if (cur <= 1) return;
    delete node.properties[`slot_${cur}`];
    node.properties.slotCount = cur - 1;
    syncSlots(node, colsFor(cur - 1) !== colsFor(cur));
}

function resizeToFit(node, forceWidth = false) {
    const minW = minWidthFor(node);
    const w = forceWidth ? defaultWidthFor(slotCount(node)) : Math.max(node.size?.[0] || 0, minW);
    const h = desiredHeight(node);
    node.size = [w, h];
    node.setSize([w, h]);
    app.graph?.setDirtyCanvas?.(true, true);
}

function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    if (typeof ctx.roundRect === "function") {
        ctx.roundRect(x, y, w, h, r);
        return;
    }
    const rad = Math.min(r, w / 2, h / 2);
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
}

// ---------- extension ----------
app.registerExtension({
    name: "MultiLoadResize.Grid",

    async beforeRegisterNodeDef(nodeType, nodeData) {
        if (nodeData.name !== "MultiLoadResize") return;

        nodeType.prototype.computeSize = function (out) {
            const w = minWidthFor(this);
            const h = desiredHeight(this);
            if (Array.isArray(out)) {
                out[0] = w;
                out[1] = h;
                return out;
            }
            return [w, h];
        };

        const origCreated = nodeType.prototype.onNodeCreated;
        nodeType.prototype.onNodeCreated = function () {
            const r = origCreated?.apply(this, arguments);

            const base = baseWidget(this);
            this._imageChoices = normalizeChoices(base?.options?.values);

            this.properties = this.properties || {};
            if (!this.properties.slotCount) this.properties.slotCount = 1;
            if (!this.properties.slot_1) {
                this.properties.slot_1 = base?.value || this._imageChoices[0] || "";
            }

            // Tiles, toggles and buttons share one hit-test so clicks always match what is drawn.
            this.onMouseDown = function (e, localPos) {
                if (e.button !== 0) return false;

                for (const b of getButtonRects(this)) {
                    if (hitTest([b], localPos)) {
                        if (b.key === "add") addSlot(this);
                        else removeSlot(this);
                        return true;
                    }
                }

                const tiles = getTileRects(this);
                for (const t of tiles) {
                    if (hitTest([getRawRect(t)], localPos)) {
                        const k = `raw_${t.index + 1}`;
                        this.properties[k] = !this.properties[k];
                        writeSlots(this);
                        app.graph?.setDirtyCanvas?.(true, true);
                        return true;
                    }
                }

                const hit = hitTest(tiles, localPos);
                if (hit) {
                    openPicker(this, hit.index + 1, e.clientX, e.clientY);
                    return true;
                }
                return false;
            };

            this.onMouseMove = function (e, localPos) {
                let key = null;
                const b = getButtonRects(this).find((rc) => hitTest([rc], localPos));
                if (b) key = b.key;
                else {
                    const tiles = getTileRects(this);
                    const rawHit = tiles.find((t) => hitTest([getRawRect(t)], localPos));
                    if (rawHit) key = `raw${rawHit.index}`;
                    else {
                        const t = hitTest(tiles, localPos);
                        if (t) key = `tile${t.index}`;
                    }
                }
                if (key !== this._hoverKey) {
                    this._hoverKey = key;
                    app.graph?.setDirtyCanvas?.(true, false);
                }
            };

            this.onMouseLeave = function () {
                if (this._hoverKey) {
                    this._hoverKey = null;
                    app.graph?.setDirtyCanvas?.(true, false);
                }
            };

            syncSlots(this, true);
            refreshChoices(this);
            return r;
        };

        const origConfigure = nodeType.prototype.onConfigure;
        nodeType.prototype.onConfigure = function () {
            const r = origConfigure?.apply(this, arguments);
            const fromBase = normalizeChoices(baseWidget(this)?.options?.values);
            if (fromBase.length > 0) this._imageChoices = fromBase;

            this.properties = this.properties || {};
            syncSlots(this);
            refreshChoices(this);
            return r;
        };

        const origDrawForeground = nodeType.prototype.onDrawForeground;
        nodeType.prototype.onDrawForeground = function (ctx) {
            origDrawForeground?.apply(this, arguments);
            if (this.flags?.collapsed) return;

            const rects = getTileRects(this);
            const maxChars = Math.max(12, Math.floor((rects[0]?.w || 140) / 6.5));

            ctx.save();
            for (const r of rects) {
                const slotNum = r.index + 1;
                const fileVal = this.properties?.[`slot_${slotNum}`] || "(none)";
                const label =
                    fileVal.length > maxChars ? `\u2026${fileVal.slice(-(maxChars - 1))}` : fileVal;

                ctx.fillStyle = "#26292e";
                ctx.strokeStyle = "#555d68";
                ctx.lineWidth = 1;
                roundRect(ctx, r.x, r.y, r.w, r.h, 6);
                ctx.fill();
                ctx.stroke();

                const img = cachedThumb(this, fileVal);
                if (img && img.complete && img.naturalWidth > 0) {
                    const pad = 4;
                    const topH = 14;
                    const botH = 14;
                    const boxW = r.w - pad * 2;
                    const boxH = r.h - topH - botH - pad * 2;
                    if (boxW > 4 && boxH > 4) {
                        const s = Math.min(boxW / img.naturalWidth, boxH / img.naturalHeight);
                        const dw = Math.max(1, img.naturalWidth * s);
                        const dh = Math.max(1, img.naturalHeight * s);
                        ctx.drawImage(
                            img,
                            r.x + pad + (boxW - dw) / 2,
                            r.y + pad + topH + (boxH - dh) / 2,
                            dw,
                            dh
                        );
                    }
                }

                ctx.fillStyle = "#9aa4b2";
                ctx.font = "10px sans-serif";
                ctx.textAlign = "left";
                ctx.textBaseline = "alphabetic";
                ctx.fillText(`i${slotNum} \u25BE`, r.x + 6, r.y + 12);

                ctx.fillStyle = "#eef2f7";
                ctx.fillText(label, r.x + 6, r.y + r.h - 5);

                const isRaw = !!this.properties?.[`raw_${slotNum}`];
                if (isRaw) {
                    ctx.strokeStyle = "#d9a441";
                    ctx.lineWidth = 1.5;
                    roundRect(ctx, r.x, r.y, r.w, r.h, 6);
                    ctx.stroke();
                } else if (this._hoverKey === `tile${r.index}`) {
                    ctx.strokeStyle = "#7aa2f7";
                    ctx.lineWidth = 1.5;
                    roundRect(ctx, r.x, r.y, r.w, r.h, 6);
                    ctx.stroke();
                }

                const pr = getRawRect(r);
                const pHover = this._hoverKey === `raw${r.index}`;
                ctx.fillStyle = isRaw ? "#d9a441" : pHover ? "#3a3f47" : "#1f2226";
                ctx.strokeStyle = isRaw ? "#d9a441" : pHover ? "#7aa2f7" : "#555d68";
                ctx.lineWidth = 1;
                roundRect(ctx, pr.x, pr.y, pr.w, pr.h, 7);
                ctx.fill();
                ctx.stroke();
                ctx.fillStyle = isRaw ? "#1b1608" : "#9aa4b2";
                ctx.font = "10px sans-serif";
                ctx.textAlign = "center";
                ctx.textBaseline = "middle";
                ctx.fillText("no resize", pr.x + pr.w / 2, pr.y + pr.h / 2 + 0.5);
                ctx.textAlign = "left";
                ctx.textBaseline = "alphabetic";
            }

            const canRemove = slotCount(this) > 1;
            const canAdd = slotCount(this) < MAX_SLOTS;
            for (const b of getButtonRects(this)) {
                const disabled = (b.key === "remove" && !canRemove) || (b.key === "add" && !canAdd);
                const hover = this._hoverKey === b.key && !disabled;
                ctx.fillStyle = hover ? "#3a3f47" : "#2b2f35";
                ctx.strokeStyle = hover ? "#7aa2f7" : "#555d68";
                ctx.lineWidth = 1;
                roundRect(ctx, b.x, b.y, b.w, b.h, 5);
                ctx.fill();
                ctx.stroke();
                ctx.fillStyle = disabled ? "#6b7380" : "#eef2f7";
                ctx.font = "12px sans-serif";
                ctx.textAlign = "center";
                ctx.textBaseline = "middle";
                ctx.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2 + 1);
            }
            ctx.restore();
        };
    },
});
