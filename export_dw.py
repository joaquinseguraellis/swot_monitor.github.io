"""Render the water classes of the Dynamic World mosaic as a web-mercator PNG."""
import argparse
import json
from pathlib import Path

import numpy as np
import rasterio
from PIL import Image
from rasterio.enums import Resampling
from rasterio.warp import calculate_default_transform, reproject, transform_bounds
from rasterio.windows import Window

parser = argparse.ArgumentParser()
parser.add_argument('--raster', default='dw_roi_20261214.tif')
parser.add_argument('--output', default='dw_water.png')
parser.add_argument('--metadata', default='dw_water.js')
parser.add_argument('--factor', type=int, default=3)
args = parser.parse_args()

CLASSES = {0: 'Agua', 3: 'Vegetación inundada'}
COLORS = {0: (31, 120, 180), 3: (90, 190, 160)}

with rasterio.open(args.raster) as src:
    f = args.factor
    height, width = src.height // f, src.width // f
    # 1 = water, 2 = flooded vegetation; block-wise "any" so small lagoons survive decimation
    coarse = np.zeros((height, width), dtype='uint8')
    step = 512 * f
    for row in range(0, height * f, step):
        rows = min(step, height * f - row)
        block = src.read(1, window=Window(0, row, width * f, rows)) # type: ignore
        shaped = block.reshape(rows // f, f, width, f)
        water = (shaped == 0).any(axis=(1, 3))
        flooded = (shaped == 3).any(axis=(1, 3))
        out = np.where(flooded, 2, 0).astype('uint8')
        out[water] = 1
        coarse[row // f:row // f + rows // f] = out
    src_transform = src.transform * src.transform.scale(f, f)
    dst_transform, dw, dh = calculate_default_transform(
        src.crs, 'EPSG:3857', width, height, *rasterio.transform.array_bounds(height, width, src_transform) # type: ignore
    )
    projected = np.zeros((dh, dw), dtype='uint8')
    reproject(
        coarse, projected, src_transform=src_transform, src_crs=src.crs,
        dst_transform=dst_transform, dst_crs='EPSG:3857', resampling=Resampling.nearest
    )
    west, south, east, north = rasterio.transform.array_bounds(dh, dw, dst_transform) # type: ignore
    bounds = transform_bounds('EPSG:3857', 'EPSG:4326', west, south, east, north)
    tags = src.tags()

palette = [0, 0, 0, 31, 120, 180, 90, 190, 160] + [0] * (256 - 3) * 3
image = Image.fromarray(projected, 'P')
image.putpalette(palette)
image.save(args.output, optimize=True, transparency=0)

metadata = {
    'bounds': [[bounds[1], bounds[0]], [bounds[3], bounds[2]]],
    'start': tags.get('start_time_utc'),
    'end': tags.get('end_time_utc'),
    'classes': [{'label': CLASSES[k], 'color': '#%02x%02x%02x' % COLORS[k]} for k in CLASSES],
}
Path(args.metadata).write_text('const DW_WATER = ' + json.dumps(metadata, indent=2) + ';\n', encoding='utf-8')
print(f'{args.output}: {dw}x{dh}, {Path(args.output).stat().st_size / 1e6:.2f} MB')
