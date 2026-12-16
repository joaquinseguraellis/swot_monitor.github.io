"""Build a web map index for the lagoon JSON files and their reference geometries."""
import argparse
import json
import math
from datetime import datetime
from pathlib import Path

import geopandas as gpd


ROOT = Path(__file__).resolve().parent
DEFAULT_BODIES = Path(r"C:\Users\joako\OneDrive\1 - Posgrado\Workspace\04 - SWOT\shp\max_extent\max_extent.shp")


def parse_time(value):
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def optional_number(value, name):
    if value is not None and (isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value)):
        raise ValueError(f"Invalid {name}: {value!r}")
    return value


def export(lagoons, bodies_path, output):
    files = sorted(lagoons.glob("*.json"), key=lambda path: int(path.stem))
    if not files:
        raise ValueError(f"No lagoon JSON files found in {lagoons}")
    records = {}
    for path in files:
        data = json.loads(path.read_text(encoding="utf-8"))
        body_id = int(path.stem)
        if data["id"] != body_id:
            raise ValueError(f"ID does not match filename: {path}")
        observations = data["series"]
        if not observations:
            raise ValueError(f"No observations in {path}")
        seen = set()
        for item in observations:
            key = (item["cycle"], item["pass_number"])
            if key in seen:
                raise ValueError(f"Duplicate cycle and pass in {path}: {key}")
            seen.add(key)
            parse_time(item["time"])
            optional_number(item["detected_area_ha"], "detected area")
            optional_number(item["wse_mean_m"], "level")
        curve = data["dem_curve"]
        if not curve["level_m"] or len(curve["level_m"]) != len(curve["area_ha"]):
            raise ValueError(f"Invalid DEM curve in {path}")
        for value in curve["level_m"] + curve["area_ha"]:
            if optional_number(value, "curve value") is None:
                raise ValueError(f"Missing DEM curve value in {path}")
        latest = max(observations, key=lambda item: parse_time(item["time"]))
        # Maximum observed detected area over the whole series
        max_area = max((item["detected_area_ha"] for item in observations
                        if item["detected_area_ha"] is not None), default=None)
        previous = next((item for item in observations if item["pass_number"] == latest["pass_number"]
                         and item["cycle"] == latest["cycle"] - 1), None)

        def change(field):
            if previous is None or latest[field] is None or previous[field] is None:
                return None
            return latest[field] - previous[field]

        records[body_id] = {
            "id": body_id, "time": latest["time"], "cycle": latest["cycle"],
            "pass": latest["pass_number"], "area_ha": latest["detected_area_ha"],
            "max_area_ha": max_area,
            "area_pct_max": None if latest["detected_area_ha"] is None or not max_area
            else round(100 * latest["detected_area_ha"] / max_area, 2),
            "level_m": latest["wse_mean_m"], "level_status": latest["level_status"],
            "area_change_ha": change("detected_area_ha"), "level_change_m": change("wse_mean_m"),
            "previous_time": previous["time"] if previous else None,
        }

    bodies = gpd.read_file(bodies_path)
    if bodies.crs is None:
        raise ValueError("Reference geometries have no CRS")
    if not set(records).issubset(bodies.index):
        raise ValueError("Some JSON IDs do not exist in the reference geometries")
    selected = bodies.loc[sorted(records), ["geometry"]].copy()
    if selected.geometry.isna().any() or selected.geometry.is_empty.any() or not selected.geometry.is_valid.all():
        raise ValueError("Missing or invalid reference geometry")
    selected = selected.to_crs(4326)
    selected.geometry = selected.geometry.simplify(0.00005, preserve_topology=True).set_precision(0.00001)
    features = json.loads(selected.to_json())["features"]
    for feature in features:
        body_id = int(feature.pop("id"))
        feature["properties"] = records[body_id]
    collection = {"type": "FeatureCollection", "features": features}
    output.write_text("const LAGOON_INDEX = " + json.dumps(
        collection, ensure_ascii=False, separators=(",", ":"), allow_nan=False
    ) + ";\n", encoding="utf-8")
    print(f"Exported {len(features)} lagoons to {output}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--lagoons", type=Path, default=ROOT / "lagoons")
    parser.add_argument("--bodies", type=Path, default=DEFAULT_BODIES)
    parser.add_argument("--output", type=Path, default=ROOT / "lagoon_index.js")
    args = parser.parse_args()
    export(args.lagoons, args.bodies, args.output)
