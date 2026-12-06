import json
import os

import numpy as np
import torch
from PIL import Image, ImageOps

import comfy.utils
import folder_paths

MAX_SLOTS = 16  # keep in sync with MAX_SLOTS in web/multi_load_resize.js

IMAGE_EXTENSIONS = {
    ".png", ".apng", ".jpg", ".jpeg", ".jpe", ".jfif", ".pjpeg", ".pjp", ".mpo",
    ".webp", ".avif", ".heic", ".heif", ".bmp", ".gif",
    ".tif", ".tiff", ".ico", ".jp2", ".j2k", ".tga",
}

DEFAULT_CONFIG = {
    "resize": True,
    "width": 1024,
    "height": 1024,
    "keep_proportion": True,
    "divisible_by": 8,
}


def _get_input_files() -> list[str]:
    if "input" in folder_paths.folder_names_and_paths:
        files = folder_paths.get_filename_list("input")
    else:
        input_dir = folder_paths.get_input_directory()
        os.makedirs(input_dir, exist_ok=True)
        files = [
            f for f in os.listdir(input_dir)
            if os.path.isfile(os.path.join(input_dir, f))
        ]
    return sorted(f for f in files if os.path.splitext(f)[1].lower() in IMAGE_EXTENSIONS)


def _round_divisible(value: float, div_by: int) -> int:
    if div_by <= 1:
        return max(1, int(round(value)))
    return max(div_by, int(round(value / div_by) * div_by))


def _compute_target_size(
    orig_w: int,
    orig_h: int,
    target_w: int,
    target_h: int,
    keep_proportion: bool,
    divisible_by: int,
) -> tuple[int, int]:
    if not keep_proportion:
        return (
            _round_divisible(target_w, divisible_by),
            _round_divisible(target_h, divisible_by),
        )
    scale = min(target_w / max(1, orig_w), target_h / max(1, orig_h))
    return (
        _round_divisible(orig_w * scale, divisible_by),
        _round_divisible(orig_h * scale, divisible_by),
    )


def _load_image_tensor(image_name: str) -> torch.Tensor:
    path = folder_paths.get_annotated_filepath(image_name)
    img = ImageOps.exif_transpose(Image.open(path))
    if img.mode != "RGB":
        img = img.convert("RGB")
    arr = np.array(img, dtype=np.float32) / 255.0
    return torch.from_numpy(arr)[None, ...]  # [1, H, W, C]


def _parse_slots(slots_json, kwargs) -> list[dict]:
    """Return [{"name": str, "raw": bool}, ...] from the hidden slots_json input."""
    try:
        data = json.loads(slots_json or "[]")
    except (ValueError, TypeError):
        data = []

    slots = []
    if isinstance(data, list):
        for entry in data[:MAX_SLOTS]:
            if isinstance(entry, dict):
                slots.append({"name": str(entry.get("file") or ""), "raw": bool(entry.get("raw"))})
            else:
                slots.append({"name": str(entry or ""), "raw": False})

    return slots or [{"name": str(kwargs.get("image_1") or ""), "raw": False}]


class MultiLoadResizeConfig:
    @classmethod
    def INPUT_TYPES(cls):
        return {
            "required": {
                "resize": ("BOOLEAN", {"default": True}),
                "width": ("INT", {"default": 1024, "min": 1, "max": 16384, "step": 1}),
                "height": ("INT", {"default": 1024, "min": 1, "max": 16384, "step": 1}),
                "keep_proportion": ("BOOLEAN", {"default": True}),
                "divisible_by": ("INT", {"default": 8, "min": 1, "max": 512, "step": 1}),
            }
        }

    RETURN_TYPES = ("RESIZE_CONFIG",)
    RETURN_NAMES = ("resize_config",)
    FUNCTION = "build_config"
    CATEGORY = "image/loaders"

    def build_config(self, resize, width, height, keep_proportion, divisible_by):
        return ({
            "resize": bool(resize),
            "width": int(width),
            "height": int(height),
            "keep_proportion": bool(keep_proportion),
            "divisible_by": max(1, int(divisible_by)),
        },)


class MultiLoadResize:
    @classmethod
    def INPUT_TYPES(cls):
        files = _get_input_files()
        return {
            "required": {
                # Only used by the frontend as the source of the file list.
                "image_1": (files, {"default": files[0] if files else ""}),
            },
            "optional": {
                "resize_config": ("RESIZE_CONFIG",),
                # Hidden by the frontend. JSON list of {"file": str, "raw": bool}, one per slot.
                "slots_json": ("STRING", {"default": "[]"}),
            },
        }

    # Declared at full size: the server validates links against RETURN_TYPES
    # before execute() runs. The frontend only shows as many outputs as slots.
    RETURN_TYPES = ("IMAGE",) * MAX_SLOTS
    RETURN_NAMES = tuple(f"i{i + 1}" for i in range(MAX_SLOTS))
    FUNCTION = "execute"
    CATEGORY = "image/loaders"

    @classmethod
    def VALIDATE_INPUTS(cls, **kwargs):
        for slot in _parse_slots(kwargs.get("slots_json"), kwargs):
            name = slot["name"]
            if name and not folder_paths.exists_annotated_filepath(name):
                return f"Invalid image file: {name}"
        return True

    @classmethod
    def IS_CHANGED(cls, **kwargs):
        parts = []
        for i, slot in enumerate(_parse_slots(kwargs.get("slots_json"), kwargs)):
            name = slot["name"]
            if not name:
                continue
            flag = "raw" if slot["raw"] else "resize"
            path = folder_paths.get_annotated_filepath(name)
            if os.path.exists(path):
                parts.append(f"{i}:{name}:{flag}:{os.path.getmtime(path)}:{os.path.getsize(path)}")
            else:
                parts.append(f"{i}:{name}:{flag}:missing")
        return "|".join(parts)

    def execute(self, resize_config=None, slots_json="[]", **kwargs):
        cfg = {**DEFAULT_CONFIG, **(resize_config or {})}
        resize = bool(cfg["resize"])
        width = int(cfg["width"])
        height = int(cfg["height"])
        keep_proportion = bool(cfg["keep_proportion"])
        divisible_by = max(1, int(cfg["divisible_by"]))

        outputs = []
        for slot in _parse_slots(slots_json, kwargs):
            name = slot["name"]
            if name and folder_paths.exists_annotated_filepath(name):
                tensor = _load_image_tensor(name)
            else:
                tensor = torch.zeros((1, 64, 64, 3), dtype=torch.float32)

            if slot["raw"]:
                outputs.append(tensor)
                continue

            _, h, w, _ = tensor.shape
            if resize:
                out_w, out_h = _compute_target_size(w, h, width, height, keep_proportion, divisible_by)
            else:
                out_w = _round_divisible(w, divisible_by)
                out_h = _round_divisible(h, divisible_by)

            if (out_w, out_h) != (w, h):
                nchw = tensor.movedim(-1, 1)
                nchw = comfy.utils.common_upscale(nchw, out_w, out_h, "bilinear", "disabled")
                tensor = nchw.movedim(1, -1)

            outputs.append(tensor)

        # Pad so every declared output index exists; unlinked padding is never read.
        blank = torch.zeros((1, 64, 64, 3), dtype=torch.float32)
        outputs += [blank] * (MAX_SLOTS - len(outputs))
        return tuple(outputs)

class ResizeToMegapixels:
    @classmethod
    def INPUT_TYPES(cls):
        return {
            "required": {
                "image": ("IMAGE",),
                "megapixels": ("FLOAT", {"default": 1.0, "min": 0.01, "max": 64.0, "step": 0.01}),
                "multiple": ("INT", {"default": 8, "min": 1, "max": 512, "step": 1}),
            }
        }

    RETURN_TYPES = ("IMAGE", "INT", "INT")
    RETURN_NAMES = ("image", "width", "height")
    FUNCTION = "execute"
    CATEGORY = "image/loaders"

    def execute(self, image, megapixels, multiple):
        _, h, w, _ = image.shape
        scale = ((float(megapixels) * 1024 * 1024) / (w * h)) ** 0.5
        out_w = _round_divisible(w * scale, multiple)
        out_h = _round_divisible(h * scale, multiple)

        if (out_w, out_h) != (w, h):
            nchw = image.movedim(-1, 1)
            nchw = comfy.utils.common_upscale(nchw, out_w, out_h, "lanczos", "disabled")
            image = nchw.movedim(1, -1)

        return (image, out_w, out_h)        
