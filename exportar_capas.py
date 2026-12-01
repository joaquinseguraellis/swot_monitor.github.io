"""Export APRHI-PIHC shapefiles as GeoJSON in EPSG:4326 without changing the source files."""
import json
import warnings
from pathlib import Path

import geopandas as gpd

SOURCE = Path(r"C:\Users\joako\OneDrive\1 - Posgrado\Workspace\00 - Datos\Informacion Geoespacial\APRHI-PIHC")
OUTPUT = Path(__file__).parent / "capas.js"
TOLERANCE_M = 25

LAYER_ORDER = ["Unidades_de_gestion_hidrica", "Cuencas_interprovinciales", "Cuencas_Interprovinciales_en_Córdoba_1_1",
               "Subcuencas", "Subcuenca_Embalses", "Cuerpos_de_agua_naturales", "Embalses", "Cursos_de_agua_2021"]
COLORS = ["#7b3294", "#d95f02", "#e6ab02", "#1b9e77", "#666666", "#56b4e9", "#0072b2", "#08306b"]

warnings.filterwarnings("ignore")
files = sorted(SOURCE.rglob("*.shp"), key=lambda path: LAYER_ORDER.index(path.stem) if path.stem in LAYER_ORDER else 99)
layers = []
for index, path in enumerate(files):
    frame = gpd.read_file(path)
    frame = frame[frame.geometry.notna() & ~frame.geometry.is_empty]
    frame["geometry"] = frame.geometry.simplify(TOLERANCE_M, preserve_topology=True)
    frame = frame.to_crs(4326)
    frame["geometry"] = frame.geometry.set_precision(1e-5)
    geojson = json.loads(frame.to_json(drop_id=True))
    layers.append({
        "nombre": path.stem.replace("_", " "),
        "tipo": "linea" if "Line" in frame.geom_type.iloc[0] else "poligono",
        "color": COLORS[index % len(COLORS)],
        "datos": geojson,
    })
    print(path.stem, len(frame))

OUTPUT.write_text("const CAPAS = " + json.dumps(layers, ensure_ascii=False, separators=(",", ":")) + ";\n", encoding="utf-8")
print(f"{OUTPUT} {OUTPUT.stat().st_size / 1e6:.1f} MB")
