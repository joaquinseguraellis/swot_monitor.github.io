'use strict';

const features = LAGOON_INDEX.features;
const number = (value, digits = 2) => value.toLocaleString('es-AR', {
  minimumFractionDigits: digits, maximumFractionDigits: digits
});
const date = value => new Date(value).toLocaleDateString('es-AR', {
  timeZone: 'UTC', day: '2-digit', month: 'short', year: 'numeric'
});
const display = (value, unit, signed = false) => Number.isFinite(value)
  ? `${signed && value > 0 ? '+' : ''}${number(value)} ${unit}` : 'Sin datos';
const map = L.map('map', { preferCanvas: true });
new ResizeObserver(() => map.invalidateSize({ debounceMoveend: true })).observe(map.getContainer());
const satellite = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
  maxZoom: 19, attribution: 'Imagery &copy; Esri, Maxar, Earthstar Geographics'
}).addTo(map);
map.attributionControl.addAttribution('Cuerpos de agua: NASA SWOT, Dynamic World y FABDEM');
L.control.scale({ imperial: false }).addTo(map);
const mapErrors = document.getElementById('map-errors');
const satelliteError = document.createElement('div');
mapErrors.appendChild(satelliteError);
satellite.on('tileerror', () => {
  satelliteError.textContent = 'No se pudo cargar parte de la imagen satelital. Comprobá la conexión.';
});
const tabs = [...document.querySelectorAll('[role="tab"]')];
function showTab(name, focus = false) {
  tabs.forEach(tab => {
    const active = tab.dataset.tab === name;
    tab.setAttribute('aria-selected', String(active));
    tab.tabIndex = active ? 0 : -1;
    document.getElementById(tab.getAttribute('aria-controls')).hidden = !active;
    if (active && focus) tab.focus();
  });
}
tabs.forEach((tab, index) => {
  tab.addEventListener('click', () => showTab(tab.dataset.tab));
  tab.addEventListener('keydown', event => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (step) {
      event.preventDefault();
      showTab(tabs[(index + step + tabs.length) % tabs.length].dataset.tab, true);
    }
  });
});
const controls = document.getElementById('layers');
function addLayerControl(label, color, enabled, callback) {
  const element = document.createElement('label');
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.checked = enabled;
  input.addEventListener('change', () => callback(input.checked));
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
  controls.appendChild(element);
  return input;
}
addLayerControl('Imagen satelital (Esri)', null, true, enabled => {
  satelliteError.textContent = '';
  if (enabled) satellite.addTo(map).bringToBack();
  else map.removeLayer(satellite);
});
const overlayHint = document.createElement('p');
overlayHint.className = 'layer-hint';
overlayHint.textContent = 'Capas superpuestas: arrastralas o usá ▲▼ para cambiar el orden (arriba = al frente).';
const overlayList = document.createElement('div');
controls.append(overlayHint, overlayList);
const overlays = [];
let dragged = null;
function renderOverlays() {
  overlays.forEach((entry, index) => {
    map.getPane(entry.pane).style.zIndex = 390 - index;
    overlayList.appendChild(entry.row);
    entry.up.disabled = index === 0;
    entry.down.disabled = index === overlays.length - 1;
  });
}
function moveOverlay(entry, index) {
  const target = Math.max(0, Math.min(overlays.length - 1, index));
  overlays.splice(overlays.indexOf(entry), 1);
  overlays.splice(target, 0, entry);
  renderOverlays();
}
overlayList.addEventListener('dragover', event => {
  if (!dragged) return;
  event.preventDefault();
  const others = overlays.filter(entry => entry !== dragged);
  const index = others.findIndex(entry => {
    const box = entry.row.getBoundingClientRect();
    return event.clientY < box.top + box.height / 2;
  });
  const target = index === -1 ? others.length : index;
  if (overlays.indexOf(dragged) !== target) moveOverlay(dragged, target);
});
function addOverlay({ label, color, enabled, create, legend, onToggle }) {
  const pane = `overlay-${overlays.length}`;
  map.createPane(pane);
  const layer = create(pane);
  const row = document.createElement('div');
  row.className = 'layer-row';
  row.draggable = true;
  const handle = document.createElement('span');
  handle.className = 'drag-handle';
  handle.setAttribute('aria-hidden', 'true');
  handle.textContent = '⋮⋮';
  const name = document.createElement('label');
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.checked = enabled;
  name.appendChild(input);
  if (color) {
    const swatch = document.createElement('span');
    swatch.className = 'swatch';
    swatch.style.backgroundColor = color;
    name.appendChild(swatch);
  }
  name.appendChild(document.createTextNode(` ${label}`));
  const makeButton = (text, description, step) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'move-button';
    button.textContent = text;
    button.setAttribute('aria-label', `${description}: ${label}`);
    button.addEventListener('click', () => {
      moveOverlay(entry, overlays.indexOf(entry) + step);
      if (button.disabled) (step < 0 ? entry.down : entry.up).focus();
      else button.focus();
    });
    return button;
  };
  const entry = { pane, layer, row };
  entry.up = makeButton('▲', 'Subir', -1);
  entry.down = makeButton('▼', 'Bajar', 1);
  row.append(handle, name, entry.up, entry.down);
  if (legend) {
    legend.hidden = !enabled;
    row.appendChild(legend);
  }
  input.addEventListener('change', () => {
    if (input.checked) layer.addTo(map);
    else map.removeLayer(layer);
    if (legend) legend.hidden = !input.checked;
    if (onToggle) onToggle(input.checked);
  });
  row.addEventListener('dragstart', event => {
    dragged = entry;
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', label);
    row.classList.add('dragging');
  });
  row.addEventListener('dragend', () => {
    dragged = null;
    row.classList.remove('dragging');
  });
  overlays.unshift(entry);
  if (enabled) layer.addTo(map);
  renderOverlays();
}
const dwLegend = document.createElement('div');
dwLegend.className = 'swtpi-legend';
DW_WATER.classes.forEach(item => {
  const line = document.createElement('div');
  const swatch = document.createElement('span');
  swatch.className = 'swatch';
  swatch.style.backgroundColor = item.color;
  line.append(swatch, document.createTextNode(item.label));
  dwLegend.appendChild(line);
});
const dwNote = document.createElement('div');
dwNote.textContent = `Dynamic World, último píxel válido: ${date(DW_WATER.start)} – ${date(DW_WATER.end)}`;
dwLegend.appendChild(dwNote);
addOverlay({
  label: 'Dynamic World: agua', enabled: false, legend: dwLegend,
  create: pane => L.imageOverlay('dw_water.png', DW_WATER.bounds, {
    pane, opacity: 0.85, interactive: false, alt: 'Dynamic World: agua'
  })
});
const swtpiLegend = document.createElement('div');
swtpiLegend.className = 'swtpi-legend';
const swtpiBar = document.createElement('div');
swtpiBar.className = 'legend-bar';
const swtpiMin = SWTPI.stops[0].value;
const swtpiSpan = SWTPI.stops[SWTPI.stops.length - 1].value - swtpiMin;
swtpiBar.style.background = `linear-gradient(to right, ${SWTPI.stops
  .map(stop => `${stop.color} ${((stop.value - swtpiMin) / swtpiSpan * 100).toFixed(1)}%`).join(', ')})`;
const swtpiEnds = document.createElement('div');
swtpiEnds.className = 'legend-ends';
[SWTPI.stops[0].value, 0, SWTPI.stops[SWTPI.stops.length - 1].value].forEach(value => {
  const end = document.createElement('span');
  end.textContent = number(value, 0);
  swtpiEnds.appendChild(end);
});
swtpiLegend.append(swtpiBar, swtpiEnds);
addOverlay({
  label: 'SWTPI', enabled: false, legend: swtpiLegend,
  create: pane => L.imageOverlay('swtpi.png', SWTPI.bounds, {
    pane, opacity: SWTPI.opacity, interactive: false, alt: 'SWTPI'
  })
});
function popup(properties) {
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
const defaultLayers = ['Unidades de gestion hidrica', 'Embalses', 'Cursos de agua 2021'];
CAPAS.forEach(source => {
  const line = source.tipo === 'linea';
  addOverlay({
    label: source.nombre, color: source.color, enabled: defaultLayers.includes(source.nombre),
    create: pane => L.geoJSON(source.datos, {
      pane,
      style: { color: source.color, weight: line ? 2.5 : 3, fillColor: source.color, fillOpacity: line ? 0 : 0.15 },
      onEachFeature: (feature, item) => item.bindPopup(() => popup(feature.properties), { maxWidth: 320, maxHeight: 260 })
    })
  });
});
function addIdecorLayer(name, layerName) {
  const error = document.createElement('div');
  mapErrors.appendChild(error);
  addOverlay({
    label: `${name} (IDECOR)`, enabled: false,
    create: pane => L.tileLayer.wms('https://idecor-ws.mapascordoba.gob.ar/geoserver/idecor/wms', {
      pane, layers: layerName, format: 'image/png', transparent: true, version: '1.1.1', attribution: 'IDECOR'
    }).on('tileerror', () => { error.textContent = `No se pudo cargar parte de ${name}.`; }),
    onToggle: () => { error.textContent = ''; }
  });
}
addIdecorLayer('Vialidad: Red Nacional', 'red_vial_nacional');
addIdecorLayer('Vialidad: Red Provincial', 'red_vial_provincial');
const localityLayerLegend = document.createElement('p');
localityLayerLegend.className = 'locality-layer-legend';
localityLayerLegend.textContent = 'Acercá el mapa para ver los nombres.';
function updateLocalityLabelVisibility() {
  map.getContainer().classList.toggle('show-locality-labels', map.getZoom() >= 9);
}
map.on('zoomend', updateLocalityLabelVisibility);
updateLocalityLabelVisibility();
addOverlay({
  label: 'Gobiernos locales (BAHRA/IGN)', color: '#273b45', enabled: false, legend: localityLayerLegend,
  create: pane => {
    const markers = LOCALITIES.map(locality => {
      const icon = document.createElement('span');
      icon.className = 'locality-symbol';
      const name = document.createElement('span');
      name.className = 'locality-name';
      name.textContent = locality.name;
      icon.appendChild(name);
      return L.marker([locality.lat, locality.lng], {
        pane, interactive: false, keyboard: false,
        icon: L.divIcon({ className: 'locality-icon', html: icon, iconSize: [10, 10], iconAnchor: [5, 5] })
      });
    });
    return L.layerGroup(markers, { attribution: 'Gobiernos locales: BAHRA/IGN' });
  }
});

document.getElementById('lagoon-count').textContent = `${number(features.length, 0)} cuerpos de agua`;

const metricConfig = {
  area_change_ha: { title: 'Cambio de superficie', unit: 'ha', diverging: true },
  level_change_m: { title: 'Cambio de nivel', unit: 'm', diverging: true },
  area_pct_max: { title: '% de la superficie máxima observada', unit: '%', diverging: false, linear: true }
};
const trafficLight = [
  { max: 20, color: '#1a9850', label: '0–20' },
  { max: 40, color: '#91cf60', label: '20–40' },
  { max: 60, color: '#fee08b', label: '40–60' },
  { max: 80, color: '#fc8d59', label: '60–80' },
  { max: 100, color: '#d73027', label: '80–100' }
];
const trafficColor = value => (trafficLight.find(item => value <= item.max) || trafficLight[4]).color;
const divergingPalette = ['#2166ac', '#67a9cf', '#f7f7f7', '#ef8a62', '#b2182b'];
const sequentialPalette = ['#440154', '#3b528b', '#21918c', '#5ec962', '#fde725'];
const thresholds = {};
Object.entries(metricConfig).forEach(([key, config]) => {
  const values = features.map(f => f.properties[key]).filter(Number.isFinite)
    .map(value => config.diverging ? Math.abs(value) : value).sort((a, b) => a - b);
  thresholds[key] = config.linear ? 100
    : values.length ? values[Math.floor((values.length - 1) * 0.95)] : 0;
});
let metric = 'area_change_ha';
let selectedId = null;
let requestVersion = 0;
const byId = new Map(features.map(feature => [feature.properties.id, feature]));

function interpolate(palette, fraction) {
  const position = Math.max(0, Math.min(1, fraction)) * (palette.length - 1);
  const index = Math.min(Math.floor(position), palette.length - 2);
  const components = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  const first = components(palette[index]);
  const second = components(palette[index + 1]);
  return `rgb(${first.map((value, i) => Math.round(value + (second[i] - value) * (position - index))).join(',')})`;
}
function featureColor(properties) {
  const value = properties[metric];
  if (!Number.isFinite(value)) return '#bdbdbd';
  const max = thresholds[metric];
  if (metricConfig[metric].linear) return trafficColor(value);
  const fraction = max <= 0 ? 0.5 : metricConfig[metric].diverging
    ? (value + max) / (2 * max) : Math.log1p(value) / Math.log1p(max);
  return interpolate(metricConfig[metric].diverging ? divergingPalette : sequentialPalette, fraction);
}
function style(feature) {
  const color = featureColor(feature.properties);
  return {
    color: selectedId === feature.properties.id ? '#ffca28' : color,
    fillColor: color, weight: selectedId === feature.properties.id ? 4 : 2, fillOpacity: 0.55
  };
}
const layersById = new Map();
const lagoonLayer = L.geoJSON(LAGOON_INDEX, {
  style,
  onEachFeature: (feature, layer) => {
    layersById.set(feature.properties.id, layer);
    layer.bindTooltip(`Cuerpo de agua ${feature.properties.id}`);
    layer.on('click', () => selectLagoon(feature.properties.id, false));
  }
}).addTo(map);
const markers = L.layerGroup().addTo(map);
function updateMarkers() {
  markers.clearLayers();
  features.forEach(feature => {
    const properties = feature.properties;
    const marker = L.circleMarker(layersById.get(properties.id).getBounds().getCenter(), {
      radius: selectedId === properties.id ? 7 : 4, color: '#fff', weight: 1,
      fillColor: featureColor(properties), fillOpacity: 0.9
    });
    marker.bindTooltip(`Cuerpo de agua ${properties.id}`);
    marker.on('click', () => selectLagoon(properties.id, true));
    marker.addTo(markers);
  });
}
updateMarkers();
const lagoonControl = addLayerControl('Cuerpos de agua disponibles', '#28b7b0', true, checked => {
  if (checked) { lagoonLayer.addTo(map); markers.addTo(map); }
  else { map.removeLayer(lagoonLayer); map.removeLayer(markers); }
});
const fullBounds = lagoonLayer.getBounds();
if (fullBounds.isValid()) map.fitBounds(fullBounds);
else map.setView([-32, -63], 6);
const localityInput = document.getElementById('locality-input');
const localityResults = document.getElementById('locality-results');
const localityEmpty = document.getElementById('locality-empty');
const localityStatus = document.getElementById('locality-status');
const normalizeSearch = text => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es-AR');
const searchableLocalities = LOCALITIES.map(locality => ({
  ...locality,
  nameSearch: normalizeSearch(locality.name),
  search: normalizeSearch(`${locality.name} ${locality.province}`)
})).sort((a, b) => a.name.localeCompare(b.name, 'es-AR', { sensitivity: 'base' }) ||
  a.province.localeCompare(b.province, 'es-AR', { sensitivity: 'base' }) || a.id - b.id);
let localityMatches = [];
let activeLocality = -1;
let localityMarker = null;
function closeLocalityResults() {
  localityResults.hidden = true;
  localityEmpty.hidden = true;
  localityInput.setAttribute('aria-expanded', 'false');
  localityInput.removeAttribute('aria-activedescendant');
  activeLocality = -1;
}
function setActiveLocality(index) {
  activeLocality = index;
  [...localityResults.children].forEach((option, i) => {
    option.setAttribute('aria-selected', String(i === index));
  });
  const option = localityResults.children[index];
  if (option) {
    localityInput.setAttribute('aria-activedescendant', option.id);
    option.scrollIntoView({ block: 'nearest' });
  } else localityInput.removeAttribute('aria-activedescendant');
}
function selectLocality(locality) {
  const label = `${locality.name}, ${locality.province}`;
  localityInput.value = label;
  closeLocalityResults();
  localityStatus.textContent = `Mapa centrado en ${label}.`;
  if (localityMarker) map.removeLayer(localityMarker);
  const tooltip = document.createElement('span');
  tooltip.textContent = label;
  localityMarker = L.circleMarker([locality.lat, locality.lng], {
    radius: 7, color: '#fff', weight: 2, fillColor: '#075d74', fillOpacity: 1, interactive: false
  }).addTo(map).bindTooltip(tooltip, { permanent: true, direction: 'top', offset: [0, -8] }).openTooltip();
  map.setView([locality.lat, locality.lng], 11);
}
function updateLocalityResults() {
  const query = normalizeSearch(localityInput.value.trim());
  localityResults.replaceChildren();
  activeLocality = -1;
  localityInput.removeAttribute('aria-activedescendant');
  if (query.length < 2) {
    localityStatus.textContent = query ? 'Escribí al menos dos caracteres.' : '';
    closeLocalityResults();
    return;
  }
  const terms = query.split(/\s+/);
  const matches = searchableLocalities.filter(locality => terms.every(term => locality.search.includes(term)))
    .sort((a, b) => Number(b.nameSearch.startsWith(query)) - Number(a.nameSearch.startsWith(query)));
  localityMatches = matches.slice(0, 12);
  localityMatches.forEach((locality, index) => {
    const option = document.createElement('li');
    option.id = `locality-option-${index}`;
    option.setAttribute('role', 'option');
    option.setAttribute('aria-selected', 'false');
    option.textContent = `${locality.name}, ${locality.province} · ${locality.type} (ID ${locality.id})`;
    option.addEventListener('pointerdown', event => event.preventDefault());
    option.addEventListener('click', () => selectLocality(locality));
    localityResults.appendChild(option);
  });
  localityResults.hidden = localityMatches.length === 0;
  localityEmpty.hidden = localityMatches.length > 0;
  localityInput.setAttribute('aria-expanded', String(localityMatches.length > 0));
  localityStatus.textContent = matches.length
    ? `${matches.length} resultados${matches.length > 12 ? '; se muestran los primeros 12' : ''}.`
    : 'No se encontraron localidades.';
}
localityInput.addEventListener('input', updateLocalityResults);
localityInput.addEventListener('focus', () => {
  if (localityInput.value.trim().length >= 2) updateLocalityResults();
});
localityInput.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    closeLocalityResults();
  } else if (!localityResults.hidden && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
    event.preventDefault();
    const next = event.key === 'ArrowDown'
      ? (activeLocality + 1) % localityMatches.length
      : (activeLocality <= 0 ? localityMatches.length - 1 : activeLocality - 1);
    setActiveLocality(next);
  } else if (!localityResults.hidden && event.key === 'Enter') {
    event.preventDefault();
    selectLocality(localityMatches[activeLocality < 0 ? 0 : activeLocality]);
  }
});
localityInput.addEventListener('blur', closeLocalityResults);
document.getElementById('reset-view').addEventListener('click', () => {
  if (localityMarker) {
    map.removeLayer(localityMarker);
    localityMarker = null;
  }
  localityInput.value = '';
  localityStatus.textContent = '';
  closeLocalityResults();
  if (fullBounds.isValid()) map.fitBounds(fullBounds);
});
function updateLegend() {
  const container = document.getElementById('legend');
  container.replaceChildren();
  const config = metricConfig[metric];
  const title = document.createElement('strong');
  title.textContent = `${config.title} (${config.unit})`;
  const bar = document.createElement('div');
  bar.className = 'legend-bar';
  bar.style.background = config.linear
    ? `linear-gradient(to right, ${trafficLight.map((item, i) => `${item.color} ${i * 20}% ${(i + 1) * 20}%`).join(',')})`
    : `linear-gradient(to right, ${(config.diverging ? divergingPalette : sequentialPalette).join(',')})`;
  const ends = document.createElement('div');
  ends.className = 'legend-ends';
  const max = thresholds[metric];
  (config.linear ? trafficLight.map(item => item.label) : [config.diverging ? -max : 0, max]).forEach((value, i) => {
    const label = document.createElement('span');
    if (config.linear) {
      label.textContent = value;
      label.style.flex = '1';
      label.style.textAlign = 'center';
    } else {
      label.textContent = display(value, config.unit, config.diverging);
    }
    ends.appendChild(label);
  });
  const note = document.createElement('p');
  note.className = 'legend-note';
  note.textContent = config.linear
    ? 'Rangos en % de la máxima superficie observada: verde = lejos del máximo, rojo = cerca o en el máximo. Gris: sin datos.'
    : `${config.diverging ? 'Azul: descenso; rojo: aumento.' : ''} Gris: sin datos. Colores recortados al percentil 95.`;
  const markerNote = document.createElement('p');
  markerNote.className = 'legend-note';
  markerNote.textContent = 'Círculos: ubicación aproximada. Polígonos: extensión máxima de referencia, no superficie observada.';
  container.append(title, bar, ends, note, markerNote);
}
updateLegend();
document.getElementById('map-metric').addEventListener('change', event => {
  metric = event.target.value;
  lagoonLayer.setStyle(style);
  updateMarkers();
  updateLegend();
  updateRanking();
});

const chartOptions = {
  responsive: true, maintainAspectRatio: false, animation: false,
  interaction: { mode: 'nearest', intersect: false }
};
const historyVisibility = { area: true, level: true };
const historyChart = new Chart(document.getElementById('history-chart'), {
  type: 'line', data: { datasets: [] },
  options: {
    ...chartOptions, parsing: false,
    scales: {
      x: { type: 'linear', title: { display: true, text: 'Fecha (UTC)' }, ticks: { maxTicksLimit: 5, callback: value => date(value) } },
      area: { type: 'linear', position: 'left', title: { display: true, text: 'Superficie (ha)' } },
      level: { type: 'linear', position: 'right', title: { display: true, text: 'Nivel (m)' }, grid: { drawOnChartArea: false } }
    },
    plugins: {
      legend: {
        labels: {
          generateLabels: chart => Chart.defaults.plugins.legend.labels.generateLabels(chart)
            .filter(item => chart.data.datasets.findIndex(dataset =>
              dataset.yAxisID === chart.data.datasets[item.datasetIndex].yAxisID) === item.datasetIndex)
            .map(item => {
              const axis = chart.data.datasets[item.datasetIndex].yAxisID;
              return { ...item, text: axis === 'area' ? 'Superficie' : 'Nivel', hidden: !historyVisibility[axis] };
            })
        },
        onClick: (event, item, legend) => {
          const chart = legend.chart;
          const axis = chart.data.datasets[item.datasetIndex].yAxisID;
          historyVisibility[axis] = !historyVisibility[axis];
          chart.data.datasets.forEach((dataset, index) => {
            if (dataset.yAxisID === axis) chart.setDatasetVisibility(index, historyVisibility[axis]);
          });
          chart.update();
        }
      },
      tooltip: { callbacks: {
        title: items => {
          const point = items[0].raw;
          return point.time ? `${date(point.time)} · ciclo ${point.cycle}` : 'Sin observación';
        }
      } }
    }
  }
});
const curveChart = new Chart(document.getElementById('curve-chart'), {
  type: 'scatter',
  data: { datasets: [
    { label: 'Curva DEM', data: [], showLine: true, borderColor: '#007f78', backgroundColor: '#007f78', pointRadius: 0 },
    { label: 'Observaciones', data: [], backgroundColor: '#b8451b', pointRadius: 4 }
  ] },
  options: {
    ...chartOptions, parsing: false,
    scales: {
      x: { type: 'linear', title: { display: true, text: 'Superficie (ha)' } },
      y: { type: 'linear', title: { display: true, text: 'Nivel (m)' } }
    },
    plugins: { tooltip: { callbacks: {
      label: context => `${context.dataset.label}: ${number(context.parsed.x)} ha · ${number(context.parsed.y)} m${context.raw.time ? ` · ${date(context.raw.time)}` : ''}`
    } } }
  }
});

function populateCharts(data) {
  const series = [...data.series].sort((a, b) => a.cycle - b.cycle);
  const passes = [...new Set(series.map(item => item.pass_number))].sort((a, b) => a - b);
  historyChart.data.datasets = [];
  passes.forEach(pass => {
    const observations = series.filter(item => item.pass_number === pass);
    [['detected_area_ha', 'Superficie', 'area', '#0072b2'], ['wse_mean_m', 'Nivel', 'level', '#d55e00']]
      .forEach(([field, label, axis, color]) => {
        const points = [];
        observations.forEach((item, index) => {
          const previous = observations[index - 1];
          if (previous && item.cycle > previous.cycle + 1) {
            points.push({ x: (Date.parse(previous.time) + Date.parse(item.time)) / 2, y: null });
          }
          points.push({ x: Date.parse(item.time), y: item[field], time: item.time, cycle: item.cycle });
        });
        historyChart.data.datasets.forEach((dataset, index) => {
          historyChart.setDatasetVisibility(index, historyVisibility[dataset.yAxisID]);
        });
        historyChart.data.datasets.push({
          label: `${label} · pasada ${pass}`, yAxisID: axis, borderColor: color, backgroundColor: color,
          borderDash: pass === passes[0] ? [] : [5, 3], pointRadius: 3, spanGaps: false,
          data: points
        });
      });
  });
  curveChart.data.datasets[0].data = data.dem_curve.level_m.map((level, index) => ({
    x: data.dem_curve.area_ha[index], y: level
  }));
  curveChart.data.datasets[1].data = series.filter(item =>
    Number.isFinite(item.wse_mean_m) && Number.isFinite(item.detected_area_ha)
  ).map(item => ({ x: item.detected_area_ha, y: item.wse_mean_m, time: item.time }));
  historyChart.resize();
  curveChart.resize();
  historyChart.update();
  curveChart.update();
}

async function selectLagoon(id, zoom) {
  const feature = byId.get(id);
  if (!feature) throw new Error(`Unknown lagoon ${id}`);
  selectedId = id;
  showTab('lagoon');
  if (!map.hasLayer(lagoonLayer)) {
    lagoonLayer.addTo(map);
    markers.addTo(map);
    lagoonControl.checked = true;
  }
  lagoonLayer.setStyle(style);
  updateMarkers();
  if (zoom) map.fitBounds(layersById.get(id).getBounds(), { maxZoom: 12, padding: [30, 30] });
  const version = ++requestVersion;
  const status = document.getElementById('lake-status');
  document.getElementById('lake-placeholder').hidden = true;
  document.getElementById('lake-details').hidden = true;
  status.textContent = `Cargando cuerpo de agua ${id}…`;
  try {
    const response = await fetch(`lagoons/${id}.json`);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    if (data.id !== id || !Array.isArray(data.series) || !Array.isArray(data.dem_curve?.level_m) ||
        !Array.isArray(data.dem_curve?.area_ha) || data.dem_curve.level_m.length !== data.dem_curve.area_ha.length) {
      throw new Error('Invalid lagoon data');
    }
    if (version !== requestVersion) return;
    const properties = feature.properties;
    document.getElementById('lake-id').textContent = `Cuerpo de agua ${id}`;
    const facts = document.getElementById('lake-facts');
    facts.replaceChildren();
    [
      ['Última observación', `${date(properties.time)} · ciclo ${properties.cycle} · pasada ${properties.pass}`],
      ['Superficie detectada', display(properties.area_ha, 'ha')],
      ['Superficie máxima observada', display(properties.max_area_ha, 'ha')],
      ['% de la máxima', display(properties.area_pct_max, '%')],
      ['Cambio de superficie', display(properties.area_change_ha, 'ha', true)],
      ['Nivel medio', display(properties.level_m, 'm')],
      ['Cambio de nivel', display(properties.level_change_m, 'm', true)],
      ['Calidad del nivel', properties.level_status === 'ok' ? 'Nivel confiable' : 'Sin nivel confiable'],
      ['Comparación', properties.previous_time ? date(properties.previous_time) : 'Sin ciclo anterior']
    ].forEach(([label, value]) => {
      const term = document.createElement('dt');
      const description = document.createElement('dd');
      term.textContent = label;
      description.textContent = value;
      facts.append(term, description);
    });
    document.getElementById('lake-details').hidden = false;
    status.textContent = '';
    populateCharts(data);
  } catch (error) {
    if (version !== requestVersion) return;
    status.textContent = `No se pudieron cargar los datos del cuerpo de agua ${id}. Abrí la página desde un servidor web y comprobá que su JSON exista.`;
    console.error(`Could not load lagoon ${id}:`, error);
  }
}

function updateRanking() {
  const field = metric;
  const config = metricConfig[field];
  const ranked = features.filter(feature => Number.isFinite(feature.properties[field]))
    .sort((a, b) => {
      const first = a.properties[field];
      const second = b.properties[field];
      return (config.diverging ? Math.abs(second) - Math.abs(first) : second - first) || a.properties.id - b.properties.id;
    }).slice(0, 10);
  document.getElementById('ranking-metric').textContent = `${config.title} (${config.unit})`;
  document.getElementById('ranking-description').textContent = config.diverging
    ? 'Los 10 mayores cambios absolutos entre la última observación y el ciclo anterior de la misma pasada. Las fechas pueden diferir. Elegí un cuerpo de agua para ubicarlo en el mapa.'
    : 'Los 10 cuerpos de agua con mayor porcentaje de su superficie máxima observada. Elegí un cuerpo de agua para ubicarlo en el mapa.';
  const body = document.getElementById('ranking-body');
  body.replaceChildren();
  document.getElementById('ranking-empty').hidden = ranked.length > 0;
  ranked.forEach((feature, index) => {
    const properties = feature.properties;
    const row = body.insertRow();
    row.insertCell().textContent = String(index + 1);
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = `Cuerpo de agua ${properties.id}`;
    button.addEventListener('click', () => {
      map.fitBounds(layersById.get(properties.id).getBounds(), { maxZoom: 12, padding: [30, 30] });
    });
    row.insertCell().appendChild(button);
    row.insertCell().textContent = display(properties[field], config.unit, config.diverging);
  });
}
updateRanking();

let mapPageOpened = false;
function showPage() {
  const page = window.location.hash === '#mapa' ? 'mapa' : 'inicio';
  document.getElementById('page-inicio').hidden = page !== 'inicio';
  document.getElementById('page-mapa').hidden = page !== 'mapa';
  document.querySelectorAll('.site-nav [data-page]').forEach(link => {
    if (link.dataset.page === page) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  if (page === 'mapa') {
    map.invalidateSize({ animate: false });
    if (!mapPageOpened && fullBounds.isValid()) map.fitBounds(fullBounds);
    mapPageOpened = true;
  }
}
window.addEventListener('hashchange', showPage);
showPage();
