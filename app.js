'use strict';

const metadata = LAGUNAS_META;
const lakes = LAGUNAS.features;
const monthlySeries = LAGUNAS_SERIES;
const comparableLakes = lakes.filter(feature => Number.isFinite(feature.properties.d_month_m));
const absoluteRanking = [...comparableLakes].sort((a, b) =>
  Math.abs(b.properties.d_month_m) - Math.abs(a.properties.d_month_m) || a.properties.id - b.properties.id
).slice(0, 10);
const priorityIds = new Set(absoluteRanking.map(feature => feature.properties.id));
const numberFormat = (value, digits = 0) => value.toLocaleString('es-AR', {
  minimumFractionDigits: digits,
  maximumFractionDigits: digits
});
const signedFormat = value => `${value > 0 ? '+' : ''}${numberFormat(value, 2)} m`;
const referenceDate = new Date(`${metadata.ref_month}-01T00:00:00Z`);
const referenceLabel = referenceDate.toLocaleDateString('es-AR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
document.getElementById('reference-month').textContent = referenceLabel;
document.getElementById('footer-month').textContent = referenceLabel;

const statistics = document.getElementById('statistics');
const increases = comparableLakes.filter(feature => feature.properties.d_month_m > 0).length;
const decreases = comparableLakes.filter(feature => feature.properties.d_month_m < 0).length;
const unchanged = comparableLakes.length - increases - decreases;
const totalArea = lakes.reduce((sum, feature) => sum + feature.properties.area_ha, 0);
const statisticItems = [
  ['Lagunas observadas', numberFormat(lakes.length), 'Con al menos una observación histórica'],
  ['Comparables', numberFormat(comparableLakes.length), `${numberFormat(lakes.length - comparableLakes.length)} sin comparación mensual`],
  ['Con aumento', numberFormat(increases), 'De las lagunas comparables'],
  ['Con descenso', numberFormat(decreases), `${numberFormat(unchanged)} sin cambio medido`],
  ['Superficie de referencia', `${numberFormat(totalArea, 0)} ha`, 'Suma de polígonos, no superficie mensual']
];
statisticItems.forEach(([label, value, note]) => {
  const card = document.createElement('div');
  card.className = 'stat';
  const title = document.createElement('span');
  title.textContent = label;
  const result = document.createElement('strong');
  result.textContent = value;
  const description = document.createElement('small');
  description.textContent = note;
  card.append(title, result, description);
  statistics.appendChild(card);
});

const map = L.map('map', { preferCanvas: true });
const satellite = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
  maxZoom: 19,
  attribution: 'Imagery &copy; Esri, Maxar, Earthstar Geographics'
}).addTo(map);
map.attributionControl.addAttribution('Lagunas: NASA SWOT L2_HR_PIXC');
L.control.scale({ imperial: false }).addTo(map);
map.createPane('lakes').style.zIndex = 450;
const lakeRenderer = L.canvas({ pane: 'lakes' });
const mapErrors = document.getElementById('map-errors');
const layerList = document.getElementById('layers');
const boundsGroup = L.featureGroup();
const defaultLayers = ['Unidades de gestion hidrica', 'Embalses', 'Cursos de agua 2021'];

function addLayerControl(label, color, enabled, change) {
  const element = document.createElement('label');
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.checked = enabled;
  input.addEventListener('change', () => change(input.checked));
  element.appendChild(input);
  if (color) {
    const swatch = document.createElement('span');
    swatch.className = 'swatch';
    swatch.style.backgroundColor = color;
    element.appendChild(swatch);
  } else {
    element.appendChild(document.createTextNode(' '));
  }
  element.appendChild(document.createTextNode(label));
  layerList.appendChild(element);
  return input;
}

function reportTileErrors(layer, name) {
  const message = document.createElement('div');
  mapErrors.appendChild(message);
  layer.on('tileerror', () => {
    message.textContent = `No se pudo cargar parte de ${name}. Comprobá la conexión o volvé a activar la capa.`;
  });
  return () => { message.textContent = ''; };
}

const clearSatelliteError = reportTileErrors(satellite, 'la imagen satelital');
addLayerControl('Imagen satelital (Esri)', null, true, enabled => {
  clearSatelliteError();
  if (enabled) satellite.addTo(map).bringToBack();
  else map.removeLayer(satellite);
});

function featurePopup(properties) {
  const table = document.createElement('table');
  table.className = 'popup-table';
  Object.entries(properties).forEach(([key, value]) => {
    if (value === null || value === '' || key === 'GlobalID') return;
    const row = table.insertRow();
    const heading = document.createElement('th');
    heading.textContent = key;
    row.appendChild(heading);
    row.insertCell().textContent = typeof value === 'number' ? value.toLocaleString('es-AR') : String(value);
  });
  return table;
}

CAPAS.forEach(source => {
  const isLine = source.tipo === 'linea';
  const layer = L.geoJSON(source.datos, {
    style: { color: source.color, weight: isLine ? 2.5 : 3, fillColor: source.color, fillOpacity: isLine ? 0 : 0.15 },
    onEachFeature: (feature, item) => item.bindPopup(() => featurePopup(feature.properties), { maxWidth: 320, maxHeight: 260 })
  });
  const enabled = defaultLayers.includes(source.nombre);
  if (enabled) layer.addTo(map);
  addLayerControl(source.nombre, source.color, enabled, checked => checked ? layer.addTo(map) : map.removeLayer(layer));
  boundsGroup.addLayer(layer);
});

function addIdecorLayer(name, layerName) {
  const layer = L.tileLayer.wms('https://idecor-ws.mapascordoba.gob.ar/geoserver/idecor/wms', {
    layers: layerName, format: 'image/png', transparent: true, version: '1.1.1', attribution: 'IDECOR'
  });
  const clearError = reportTileErrors(layer, name);
  addLayerControl(`${name} (IDECOR)`, null, false, checked => {
    clearError();
    if (checked) layer.addTo(map);
    else map.removeLayer(layer);
  });
}
addIdecorLayer('Vialidad: Red Nacional', 'red_vial_nacional');
addIdecorLayer('Vialidad: Red Provincial', 'red_vial_provincial');
addIdecorLayer('Demarcación: Localidades (puntos)', 'localidad_punto');

const changePalette = ['#2166ac', '#67a9cf', '#f7f7f7', '#ef8a62', '#b2182b'];
const areaPalette = ['#440154', '#3b528b', '#21918c', '#5ec962', '#fde725'];
const missingColor = '#bdbdbd';
const maxChange = metadata.rango.d_month_m;
const minArea = Math.min(...lakes.map(feature => feature.properties.area_ha));
const maxArea = Math.max(...lakes.map(feature => feature.properties.area_ha));
let selectedId = null;
let metric = 'change';

function interpolatedColor(palette, fraction) {
  const position = Math.min(1, Math.max(0, fraction)) * (palette.length - 1);
  const index = Math.min(Math.floor(position), palette.length - 2);
  const mix = position - index;
  const components = color => [1, 3, 5].map(offset => parseInt(color.slice(offset, offset + 2), 16));
  const first = components(palette[index]);
  const second = components(palette[index + 1]);
  return `rgb(${first.map((value, i) => Math.round(value + (second[i] - value) * mix)).join(',')})`;
}

function lakeColor(properties) {
  if (metric === 'area') {
    const range = Math.log(maxArea) - Math.log(minArea);
    return interpolatedColor(areaPalette, range ? (Math.log(properties.area_ha) - Math.log(minArea)) / range : 0);
  }
  if (!Number.isFinite(properties.d_month_m)) return missingColor;
  return interpolatedColor(changePalette, maxChange > 0 ? (properties.d_month_m + maxChange) / (2 * maxChange) : 0.5);
}

function lakeStyle(feature) {
  const selected = feature.properties.id === selectedId;
  return {
    pane: 'lakes', renderer: lakeRenderer, color: selected ? '#111' : lakeColor(feature.properties),
    weight: selected ? 5 : 2, fillColor: lakeColor(feature.properties),
    fillOpacity: metric === 'change' && !Number.isFinite(feature.properties.d_month_m) ? 0.35 : 0.8
  };
}

const lakeLayers = new Map();
const lakeLayer = L.geoJSON(LAGUNAS, {
  style: lakeStyle,
  onEachFeature: (feature, layer) => {
    lakeLayers.set(feature.properties.id, layer);
    layer.bindTooltip(() => {
      const properties = feature.properties;
      if (metric === 'area') return `Superficie de referencia: ${numberFormat(properties.area_ha, 1)} ha`;
      return Number.isFinite(properties.d_month_m) ? `Variación mensual: ${signedFormat(properties.d_month_m)}` : 'Sin comparación mensual';
    }, { sticky: true });
    layer.on('click', () => selectLake(feature, false));
  }
}).addTo(map);
const lakeLayerControl = addLayerControl('Lagunas SWOT (≥ 10 ha)', '#2166ac', true, checked => checked ? lakeLayer.addTo(map) : map.removeLayer(lakeLayer));

const priorityLayer = L.layerGroup();
absoluteRanking.forEach((feature, index) => {
  const location = lakeLayers.get(feature.properties.id).getBounds().getCenter();
  const marker = L.circleMarker(location, {
    radius: 9, color: '#fff', weight: 2, fillColor: '#b8451b', fillOpacity: 0.95
  });
  marker.bindTooltip(`Prioridad ${index + 1} · Laguna ${feature.properties.id} · ${signedFormat(feature.properties.d_month_m)}`);
  marker.on('click', () => selectLake(feature, true));
  marker.addTo(priorityLayer);
});
priorityLayer.addTo(map);
addLayerControl('10 mayores cambios mensuales', '#b8451b', true, checked => checked ? priorityLayer.addTo(map) : map.removeLayer(priorityLayer));

function updateLegend() {
  const legend = document.getElementById('legend');
  legend.replaceChildren();
  const title = document.createElement('strong');
  title.textContent = metric === 'change' ? 'Cambio mensual de nivel (m)' : 'Superficie de referencia (ha)';
  const bar = document.createElement('div');
  bar.className = 'legend-bar';
  bar.style.background = `linear-gradient(to right, ${(metric === 'change' ? changePalette : areaPalette).join(',')})`;
  const ends = document.createElement('div');
  ends.className = 'legend-ends';
  const labels = metric === 'change' ? [signedFormat(-maxChange), signedFormat(maxChange)] :
    [`${numberFormat(minArea, 1)} ha`, `${numberFormat(maxArea, 1)} ha`];
  labels.forEach(label => {
    const span = document.createElement('span');
    span.textContent = label;
    ends.appendChild(span);
  });
  const note = document.createElement('p');
  note.className = 'legend-note';
  note.textContent = metric === 'change'
    ? 'Azul: descenso · rojo: aumento · gris: sin comparación. Escala simétrica recortada al percentil 95 del cambio absoluto.'
    : 'Escala logarítmica; representa el área fija del polígono, no su variación.';
  const priorityNote = document.createElement('p');
  priorityNote.className = 'legend-note';
  priorityNote.textContent = '● Marcadores naranjas: 10 mayores cambios absolutos; ubicación aproximada.';
  legend.append(title, bar, ends, note, priorityNote);
}

document.getElementById('map-metric').addEventListener('change', event => {
  metric = event.target.value;
  lakeLayer.setStyle(lakeStyle);
  updateLegend();
});
updateLegend();

const epoch = Date.parse(`${metadata.epoch}T00:00:00Z`);
const formatMonth = day => new Date(epoch + day * 86400000).toLocaleDateString('es-AR', {
  timeZone: 'UTC', month: 'short', year: '2-digit'
});
const historyChart = new Chart(document.getElementById('history-chart'), {
  type: 'line',
  data: { datasets: [{
    label: 'Nivel estimado', data: [], borderColor: '#0072b2', backgroundColor: '#0072b2',
    pointRadius: 2, borderWidth: 2, spanGaps: false
  }] },
  options: {
    responsive: true, maintainAspectRatio: false, animation: false, parsing: false,
    plugins: { legend: { display: false }, tooltip: { callbacks: {
      title: items => formatMonth(items[0].parsed.x),
      label: item => `Nivel estimado: ${numberFormat(item.parsed.y, 2)} m`
    } } },
    scales: {
      x: { type: 'linear', ticks: { maxTicksLimit: 6, callback: value => formatMonth(value) } },
      y: { title: { display: true, text: 'Nivel estimado (m)' } }
    }
  }
});

function reconstructHistory(properties, differences) {
  const levels = Array(metadata.meses.length).fill(null);
  if (!Number.isFinite(properties.wse_m) || !differences) return levels;
  const edges = levels.map(() => []);
  [1, 12].forEach((offset, seriesIndex) => {
    differences[seriesIndex].forEach((difference, index) => {
      if (index >= offset && Number.isFinite(difference)) {
        edges[index].push([index - offset, -difference]);
        edges[index - offset].push([index, difference]);
      }
    });
  });
  const last = levels.length - 1;
  levels[last] = properties.wse_m;
  const pending = [last];
  for (let cursor = 0; cursor < pending.length; cursor++) {
    const index = pending[cursor];
    edges[index].forEach(([neighbor, difference]) => {
      if (levels[neighbor] === null) {
        levels[neighbor] = levels[index] + difference;
        pending.push(neighbor);
      }
    });
  }
  return levels;
}

function selectLake(feature, zoom) {
  const properties = feature.properties;
  selectedId = properties.id;
  lakeLayer.setStyle(lakeStyle);
  if (zoom) {
    if (!map.hasLayer(lakeLayer)) {
      lakeLayer.addTo(map);
      lakeLayerControl.checked = true;
    }
    map.fitBounds(lakeLayers.get(properties.id).getBounds(), { maxZoom: 12, padding: [40, 40] });
  }
  document.getElementById('lake-placeholder').hidden = true;
  document.getElementById('lake-details').hidden = false;
  document.getElementById('lake-id').textContent = `Laguna ${properties.id}${priorityIds.has(properties.id) ? ' · cambio destacado' : ''}`;
  const facts = document.getElementById('lake-facts');
  facts.replaceChildren();
  const values = [
    ['Variación mensual', Number.isFinite(properties.d_month_m) ? signedFormat(properties.d_month_m) : 'Sin comparación'],
    ['Nivel medio del mes', Number.isFinite(properties.wse_m) ? `${numberFormat(properties.wse_m, 2)} m` : 'Sin datos'],
    ['Superficie de referencia', `${numberFormat(properties.area_ha, 1)} ha`],
    ['Meses con nivel', numberFormat(properties.n_months)]
  ];
  values.forEach(([label, value]) => {
    const term = document.createElement('dt');
    term.textContent = label;
    const description = document.createElement('dd');
    description.textContent = value;
    facts.append(term, description);
  });
  const levels = reconstructHistory(properties, monthlySeries[properties.id]);
  historyChart.data.datasets[0].data = metadata.meses.map((month, index) => ({ x: month, y: levels[index] }));
  historyChart.update();
  const reconstructedCount = levels.filter(Number.isFinite).length;
  document.getElementById('history-status').textContent = reconstructedCount
    ? `${numberFormat(reconstructedCount)} de ${numberFormat(levels.length)} meses reconstruidos. La estimación puede acumular errores de redondeo.`
    : 'No se puede reconstruir el historial: falta el nivel del mes de referencia.';
}

function updateRanking() {
  const type = document.getElementById('ranking-type').value;
  let candidates;
  let description;
  if (type === 'area') {
    candidates = [...lakes].sort((a, b) => b.properties.area_ha - a.properties.area_ha || a.properties.id - b.properties.id);
    description = 'Las mayores superficies de referencia, independientemente de que exista una comparación mensual.';
  } else if (type === 'increase') {
    candidates = comparableLakes.filter(feature => feature.properties.d_month_m > 0)
      .sort((a, b) => b.properties.d_month_m - a.properties.d_month_m || a.properties.id - b.properties.id);
    description = 'Solo lagunas con aumento de nivel respecto del mes anterior.';
  } else if (type === 'decrease') {
    candidates = comparableLakes.filter(feature => feature.properties.d_month_m < 0)
      .sort((a, b) => a.properties.d_month_m - b.properties.d_month_m || a.properties.id - b.properties.id);
    description = 'Solo lagunas con descenso de nivel respecto del mes anterior.';
  } else {
    candidates = absoluteRanking;
    description = 'Los 10 mayores cambios, tanto aumentos como descensos; corresponden a los marcadores naranjas del mapa.';
  }
  const top = candidates.slice(0, 10);
  document.getElementById('ranking-description').textContent = description;
  document.getElementById('ranking-empty').hidden = top.length > 0;
  const body = document.getElementById('ranking-body');
  body.replaceChildren();
  top.forEach((feature, index) => {
    const properties = feature.properties;
    const row = body.insertRow();
    row.insertCell().textContent = String(index + 1);
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = `Laguna ${properties.id}`;
    button.addEventListener('click', () => {
      selectLake(feature, true);
      document.querySelector('.workspace').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    row.insertCell().appendChild(button);
    const change = row.insertCell();
    change.textContent = Number.isFinite(properties.d_month_m) ? signedFormat(properties.d_month_m) : 'Sin comparación';
    if (properties.d_month_m > 0) change.className = 'increase';
    if (properties.d_month_m < 0) change.className = 'decrease';
    row.insertCell().textContent = `${numberFormat(properties.area_ha, 1)} ha`;
    const location = lakeLayers.get(properties.id).getBounds().getCenter();
    row.insertCell().textContent = `${numberFormat(location.lat, 3)}°, ${numberFormat(location.lng, 3)}°`;
  });
}
document.getElementById('ranking-type').addEventListener('change', updateRanking);
updateRanking();

const fullBounds = boundsGroup.getBounds().extend(lakeLayer.getBounds());
map.fitBounds(fullBounds);
document.getElementById('reset-view').addEventListener('click', () => map.fitBounds(fullBounds));
