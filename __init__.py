from .multi_load_resize import MultiLoadResize, MultiLoadResizeConfig, ResizeToMegapixels

NODE_CLASS_MAPPINGS = {
    "MultiLoadResize": MultiLoadResize,
    "MultiLoadResizeConfig": MultiLoadResizeConfig,
    "ResizeToMegapixels": ResizeToMegapixels,
}

NODE_DISPLAY_NAME_MAPPINGS = {
    "MultiLoadResize": "Multi Load & Resize",
    "MultiLoadResizeConfig": "Resize Settings",
    "ResizeToMegapixels": "Resize to Megapixels",
}

WEB_DIRECTORY = "./web"

__all__ = ["NODE_CLASS_MAPPINGS", "NODE_DISPLAY_NAME_MAPPINGS", "WEB_DIRECTORY"]
