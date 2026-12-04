# ComfyUI Multi Load & Resize

A ComfyUI custom node that loads several images in one node and resizes them with shared settings. Each image gets its own output, and any image can bypass resizing.

The idea for this node is based on the **Load & Resize Image** node from [KJNodes](https://github.com/kijai/ComfyUI-KJNodes) by kijai, extended to load multiple images in a single node.

<img width="1055" height="610" alt="image" src="https://github.com/user-attachments/assets/0f75d41d-396e-480d-855e-2b2a7435a706" />


## Features

- **Multiple images, one node.** Add or remove image slots with the **+ Add Image** / **− Remove Last** buttons (1–16 slots). The node shows exactly one output per slot: `i1`, `i2`, …
- **Thumbnail grid.** Each slot shows a preview of its image and filename. Click a tile to change the image.
- **Searchable picker.** Type to filter the file list, use ↑ / ↓ and Enter to select, Esc to close. A preview of the highlighted file is shown next to the list.
- **Shared resize settings.** Connect the optional **Resize Settings** node to control the target size for every image at once.
- **Per-image bypass.** The **no resize** pill on a tile outputs that image exactly as loaded, ignoring all resize settings.
- **Image files only.** The picker lists only image formats (no audio or video files).
- **Compact layout.** The node width adapts to the number of tile columns.

## Installation

### Manual

```bash
cd ComfyUI/custom_nodes
git clone https://github.com/<your-username>/ComfyUI-MultiLoadResize.git
```

Restart ComfyUI and reload the browser page.

No extra Python dependencies are required beyond what ComfyUI already ships with.

## Nodes

### Multi Load & Resize

Category: `image/loaders`

| Input | Type | Description |
| --- | --- | --- |
| `resize_config` | `RESIZE_CONFIG` (optional) | Output of the **Resize Settings** node. If not connected, the defaults below are used. |

| Output | Type | Description |
| --- | --- | --- |
| `i1` … `iN` | `IMAGE` | One output per slot, in slot order. |

Images are loaded from ComfyUI's `input` folder.

### Resize Settings

Category: `image/loaders`

| Setting | Default | Description |
| --- | --- | --- |
| `resize` | on | Master switch. When off, images keep their size apart from the `divisible_by` rounding. |
| `width` | 1024 | Target width. |
| `height` | 1024 | Target height. |
| `keep_proportion` | on | On: scale each image to fit inside `width` × `height`, preserving aspect ratio. Off: stretch to exactly `width` × `height`. |
| `divisible_by` | 8 | Round the final width and height to a multiple of this value (1 = no rounding). |

Resizing uses bilinear interpolation. With `keep_proportion` on, images are scaled to fit the target box, so smaller images are scaled up as well.

Without a **Resize Settings** node connected, the node behaves as if it had the defaults above (resize on, 1024 × 1024, keep proportion, divisible by 8).

## Usage

1. Add **Multi Load & Resize** (`image/loaders`).
2. Click a tile to pick an image. Type in the search box to filter the list.
3. Press **+ Add Image** for more slots. Each slot adds one output.
4. *(Optional)* Add **Resize Settings** and connect it to `resize_config`.
5. *(Optional)* Click **no resize** on any tile to keep that image at its original size.

## Supported formats

`png`, `apng`, `jpg`, `jpeg`, `jpe`, `jfif`, `pjpeg`, `pjp`, `mpo`, `webp`, `avif`, `heic`, `heif`, `bmp`, `gif`, `tif`, `tiff`, `ico`, `jp2`, `j2k`, `tga`

A format appearing in the list does not guarantee it can be decoded; that depends on your Pillow installation. For example, AVIF needs a recent Pillow (or `pillow-avif-plugin`) and HEIC/HEIF needs `pillow-heif`. To add an extension to the list, edit `IMAGE_EXTENSIONS` in `multi_load_resize.py`.

## Behavior notes

- EXIF orientation is applied on load.
- Images are converted to RGB, so transparency is dropped.
- Animated images (GIF, APNG, animated WebP) load their first frame only.
- If a selected file no longer exists, that slot outputs a 64 × 64 black image (validation reports the missing file when queuing).
- The maximum number of slots is 16.
- The node re-runs when any selected file, its modification time, or its **no resize** setting changes.

## Compatibility

The slot grid, buttons and toggles are drawn on the canvas, so they target the classic LiteGraph canvas renderer. The newer Vue-based "Nodes 2.0" renderer is not supported.

## Troubleshooting

**The node looks wrong or old after updating.**
Fully restart ComfyUI and hard-refresh the browser (Ctrl+Shift+R). If it persists, open DevTools → Network, tick *Disable cache*, and reload. ComfyUI loads every `.js` file in the `web` folder, so make sure only one copy of `multi_load_resize.js` exists.

**A node saved by an older version shows wrong outputs.**
Delete it and add a fresh **Multi Load & Resize** node.

**An image shows in the list but fails to load.**
Your Pillow installation probably lacks a decoder for that format (see *Supported formats*).

## Project structure

```
ComfyUI-MultiLoadResize/
├── __init__.py             # node registration
├── multi_load_resize.py    # backend nodes
├── web/
│   └── multi_load_resize.js  # frontend: slot grid, picker, buttons
└── README.md
```

## Credits

Inspired by the **Load & Resize Image** node in [ComfyUI-KJNodes](https://github.com/kijai/ComfyUI-KJNodes) by kijai.

## License

Add your license here (for example MIT) and include a `LICENSE` file.
