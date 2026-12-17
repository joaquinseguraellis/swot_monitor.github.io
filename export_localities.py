"""Export the local government point shapefile for the map search."""

import argparse
import json
from pathlib import Path

import geopandas as gpd


ROOT = Path(__file__).resolve().parent
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--source", type=Path, default=ROOT / "shp" / "gobiernoslocales_2022MPoint.shp")
parser.add_argument("--output", type=Path, default=ROOT / "localities.js")
args = parser.parse_args()

data = gpd.read_file(args.source, encoding="ISO-8859-1")
if data.crs is None:
    raise ValueError("Locality geometries have no CRS")
data = data.to_crs("EPSG:4326")
records = []
ids = set()
for row in data.itertuples():
    if row.geometry is None or row.geometry.is_empty or row.geometry.geom_type != "MultiPoint" or len(row.geometry.geoms) != 1:
        raise ValueError(f"Expected one point for local government {row.gid}")
    if not all(isinstance(value, str) and value.strip() for value in (row.nam, row.nam_prov, row.tgl)):
        raise ValueError(f"Missing name, province or type for local government {row.gid}")
    if row.gid in ids:
        raise ValueError(f"Duplicate local government ID: {row.gid}")
    ids.add(row.gid)
    point = row.geometry.geoms[0]
    if not (-180 <= point.x <= 180 and -90 <= point.y <= 90):
        raise ValueError(f"Invalid coordinates for local government {row.gid}")
    records.append({
        "id": int(row.gid),
        "name": row.nam.strip(),
        "province": row.nam_prov.strip(),
        "type": row.tgl.strip(),
        "lat": round(point.y, 6),
        "lng": round(point.x, 6),
    })
if not records:
    raise ValueError("No local government points found")
args.output.write_text(
    "const LOCALITIES = " + json.dumps(records, ensure_ascii=False, separators=(",", ":"), allow_nan=False) + ";\n",
    encoding="utf-8",
)
print(f"Exported {len(records)} local governments to {args.output}")
