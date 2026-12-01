"""Export SWOT polygons, level indicators and time series without changing source data.

Run: python exportar_lagunas.py
The NetCDF input is large and processing may take several minutes.
"""
import json
import warnings
from pathlib import Path

import geopandas as gpd
import netCDF4 as nc
import numpy as np
import pandas as pd

SWOT = Path(r"C:\Users\joako\OneDrive\1 - Posgrado\Workspace\04 - SWOT")
NC_PATH = SWOT / "output" / "wse_water_shapes_10_ha.nc"
SHP_PATH = SWOT / "shp" / "water_shapes" / "water_shapes.shp"
OUTPUT = Path(__file__).parent / "lagunas.js"

MIN_AREA_HA = 10
MAX_HEIGHT, MIN_DENSITY, MAX_STD = 300, 3, 0.2
SIMPLIFY_M = 15
CHUNK = 250
EPOCH = pd.Timestamp("2024-01-01")

warnings.filterwarnings("ignore")

polygons = gpd.read_file(SHP_PATH).to_crs(5346)
polygons["area_ha"] = polygons.area * 1e-4
polygons = polygons[polygons["area_ha"] >= MIN_AREA_HA]
print("polygons:", len(polygons))

dataset = nc.Dataset(NC_PATH)
polygon_ids = dataset["polygon"][:].data
assert len(polygon_ids) == len(polygons) and (polygon_ids == polygons.index.to_numpy()).all(), "polygon IDs do not match NetCDF"

time = pd.to_datetime(
    nc.num2date(dataset["time"][:], dataset["time"].units, only_use_cftime_datetimes=False, only_use_python_datetimes=True)
)
time_count = len(time)
time_rows, polygon_rows, value_rows = [], [], []
for start in range(0, time_count, CHUNK):
    end = min(start + CHUNK, time_count)
    get = lambda variable: np.ma.filled(dataset[variable][start:end, :].astype("float64"), np.nan)
    mean, std, count, area = get("mean"), get("std"), get("count"), get("area_ha")
    with np.errstate(invalid="ignore", divide="ignore"):
        valid = (mean < MAX_HEIGHT) & (count / area > MIN_DENSITY) & (std < MAX_STD) & np.isfinite(mean)
    time_index, polygon_index = np.nonzero(valid)
    time_rows.append(time_index + start)
    polygon_rows.append(polygon_index)
    value_rows.append(mean[valid])
    print(f"{end}/{time_count}", end="\r")
dataset.close()

observations = pd.DataFrame({
    "t": np.concatenate(time_rows), "p": np.concatenate(polygon_rows), "v": np.concatenate(value_rows),
})
observations["date"] = time[observations["t"].to_numpy()]
print("\nvalid observations:", len(observations), " polygons with data:", observations["p"].nunique())

observations["month"] = observations["date"].dt.to_period("M").dt.to_timestamp()
monthly = observations.groupby(["month", "p"])["v"].mean().unstack("p")
monthly = monthly.reindex(pd.date_range(monthly.index.min(), monthly.index.max(), freq="MS"))
monthly = monthly.reindex(columns=range(len(polygons)))

reference = monthly.index[-1]
level = lambda date: monthly.loc[date] if date in monthly.index else pd.Series(np.nan, index=monthly.columns)
current = level(reference)
properties = pd.DataFrame({
    "area_ha": polygons["area_ha"].to_numpy().round(1),
    "wse_m": current,
    "d_month_m": current - level(reference - pd.DateOffset(months=1)),
    "d_3m_m": current - level(reference - pd.DateOffset(months=3)),
    "d_yoy_m": current - level(reference - pd.DateOffset(years=1)),
    "pctile": monthly.rank(pct=True).loc[reference] * 100,
    "n_months": monthly.notna().sum(),
}).round(3)
properties.index = polygons.index

with_data = polygons.index[np.isin(np.arange(len(polygons)), observations["p"].unique())]
geometry = polygons.loc[with_data, ["geometry"]].copy()
geometry["geometry"] = geometry.geometry.simplify(SIMPLIFY_M, preserve_topology=True)
geometry = geometry.to_crs(4326)
geometry["geometry"] = geometry.geometry.set_precision(1e-5)
features = []
for polygon_id, shape in geometry.geometry.items():
    attributes = {"id": int(polygon_id)}
    for key, value in properties.loc[polygon_id].items():
        if pd.notna(value):
            attributes[key] = float(value) if key != "n_months" else int(value)
    features.append({"type": "Feature", "properties": attributes, "geometry": json.loads(gpd.GeoSeries([shape]).to_json())["features"][0]["geometry"]})

monthly_change = monthly - monthly.shift(1)
yearly_change = monthly - monthly.shift(12)
months = ((monthly.index - EPOCH).days).tolist()
series = {}
for polygon in observations["p"].unique():
    series[int(polygon_ids[polygon])] = [
        [round(float(value), 3) if pd.notna(value) else None for value in monthly_change[polygon]],
        [round(float(value), 3) if pd.notna(value) else None for value in yearly_change[polygon]],
    ]

def value_range(column, quantile=0.95):
    return round(float(properties[column].abs().quantile(quantile)), 2)

metadata = {
    "ref_month": reference.strftime("%Y-%m"),
    "epoch": EPOCH.strftime("%Y-%m-%d"),
    "meses": months,
    "rango": {"d_month_m": value_range("d_month_m"), "d_3m_m": value_range("d_3m_m"), "d_yoy_m": value_range("d_yoy_m")},
    "wse": [round(float(properties["wse_m"].quantile(quantile)), 1) for quantile in (0.02, 0.98)],
}
dump = lambda value: json.dumps(value, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
OUTPUT.write_text(
    f"const LAGUNAS_META = {dump(metadata)};\n"
    f"const LAGUNAS = {dump({'type': 'FeatureCollection', 'features': features})};\n"
    f"const LAGUNAS_SERIES = {dump(series)};\n",
    encoding="utf-8",
)
print(metadata)
print(f"{OUTPUT} {OUTPUT.stat().st_size / 1e6:.1f} MB")
