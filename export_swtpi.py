"""Render SWTPI.tif as a web-mercator PNG using the colour ramp of SWTPI.qml."""
import argparse
import json
import xml.etree.ElementTree as ET
from pathlib import Path

import numpy as np
import rasterio
from PIL import Image
from rasterio.enums import Resampling
from rasterio.warp import calculate_default_transform, reproject, transform_bounds

parser = argparse.ArgumentParser()
parser.add_argument('--raster', default='SWTPI.tif')
parser.add_argument('--style', default='SWTPI.qml')
parser.add_argument('--output', default='swtpi.png')
parser.add_argument('--metadata', default='swtpi.js')
parser.add_argument('--max-size', type=int, default=4800)
args = parser.parse_args()

root = ET.parse(args.style).getroot()
shader = root.find('.//colorrampshader')
items = sorted(
    (float(i.get('value')), i.get('color')) for i in shader.findall('item')
)
stops = np.array([v for v, _ in items])
colors = np.array([[int(c[k:k + 2], 16) for k in (1, 3, 5)] for _, c in items], dtype=float)
opacity = float(root.find('.//rasterrenderer').get('opacity'))

with rasterio.open(args.raster) as src:
    dst_crs = 'EPSG:3857'
    transform, width, height = calculate_default_transform(
        src.crs, dst_crs, src.width, src.height, *src.bounds
    )
    scale = max(width, height) / args.max_size
    if scale > 1:
        transform = transform * transform.scale(scale, scale)
        width, height = int(width / scale), int(height / scale)
    data = np.full((height, width), np.nan, dtype='float32')
    reproject(
        rasterio.band(src, 1), data, src_nodata=src.nodata, dst_nodata=np.nan,
        dst_transform=transform, dst_crs=dst_crs, resampling=Resampling.average
    )
    west, south, east, north = rasterio.transform.array_bounds(height, width, transform)
    bounds = transform_bounds(dst_crs, 'EPSG:4326', west, south, east, north)

valid = np.isfinite(data)
filled = np.where(valid, data, stops[0])
rgba = np.zeros((height, width, 4), dtype='uint8')
for channel in range(3):
    rgba[..., channel] = np.interp(filled, stops, colors[:, channel]).round()
rgba[..., 3] = np.where(valid, 255, 0)
Image.fromarray(rgba, 'RGBA').save(args.output, optimize=True)

metadata = {
    'bounds': [[bounds[1], bounds[0]], [bounds[3], bounds[2]]],
    'opacity': opacity,
    'stops': [{'value': float(v), 'color': c} for v, c in items],
}
Path(args.metadata).write_text(
    'const SWTPI = ' + json.dumps(metadata, indent=2) + ';\n', encoding='utf-8'
)
print(f'{args.output}: {width}x{height}, {Path(args.output).stat().st_size / 1e6:.2f} MB, bounds={metadata["bounds"]}')
