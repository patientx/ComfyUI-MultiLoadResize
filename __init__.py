from .multi_load_resize import MultiLoadResize, MultiLoadResizeConfig

NODE_CLASS_MAPPINGS = {
    "MultiLoadResize": MultiLoadResize,
    "MultiLoadResizeConfig": MultiLoadResizeConfig,
}

NODE_DISPLAY_NAME_MAPPINGS = {
    "MultiLoadResize": "Multi Load & Resize",
    "MultiLoadResizeConfig": "Resize Settings",
}

WEB_DIRECTORY = "./web"

__all__ = ["NODE_CLASS_MAPPINGS", "NODE_DISPLAY_NAME_MAPPINGS", "WEB_DIRECTORY"]
