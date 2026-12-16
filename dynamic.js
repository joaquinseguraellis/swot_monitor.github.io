'use strict';

if (typeof DYNAMIC_DATA === 'undefined') {
  document.getElementById('dynamic-status').textContent =
    'No se pudo cargar el catálogo de productos dinámicos. Comprobá que los datos exportados estén disponibles.';
  throw new Error('Missing dynamic product catalog');
}

const dynamicProducts = [...DYNAMIC_DATA.products].sort((a, b) => b.time.localeCompare(a.time));
const dynamicProductByKey = new Map(dynamicProducts.map(product => [product.key, product]));
const dynamicProductByCyclePass = new Map(dynamicProducts.map(product => [`${product.cycle}:${product.pass}`, product]));
const dynamicSelector = document.getElementById('dynamic-product');
const dynamicStatus = document.getElementById('dynamic-status');
const dynamicRanking = document.getElementById('dynamic-ranking');
const dynamicMap = L.map('dynamic-map', { preferCanvas: true });
const dynamicBase = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
  maxZoom: 19, attribution: 'Imagery &copy; Esri, Maxar, Earthstar Geographics'
}).addTo(dynamicMap);
dynamicBase.on('tileerror', () => {
  document.getElementById('dynamic-base-error').textContent =
    'No se pudo cargar parte de la imagen satelital. Comprobá la conexión.';
});
dynamicMap.attributionControl.addAttribution('Dynamic World + NASA SWOT');
L.control.scale({ imperial: false }).addTo(dynamicMap);
dynamicMap.setView([-32, -63], 6);

const dynamicDate = time => new Date(time).toLocaleDateString('es-AR', {
  timeZone: 'UTC', day: '2-digit', month: 'short', year: 'numeric'
});
const dynamicNumber = (value, digits = 2) => value.toLocaleString('es-AR', {
  minimumFractionDigits: digits, maximumFractionDigits: digits
});
const dynamicProductLabel = product =>
  `${dynamicDate(product.time)} · ciclo ${product.cycle} · pasada ${product.pass}`;

dynamicProducts.forEach(product => {
  const option = document.createElement('option');
  option.value = product.key;
  option.textContent = dynamicProductLabel(product);
  dynamicSelector.appendChild(option);
});

const dynamicChart = new Chart(document.getElementById('dynamic-chart'), {
  type: 'line',
  data: { labels: [], datasets: [
    { label: 'Superficie detectada (ha)', data: [], borderColor: '#007f78', backgroundColor: '#007f78', yAxisID: 'area', pointRadius: 4, spanGaps: false },
    { label: 'Nivel medio (m)', data: [], borderColor: '#a43e20', backgroundColor: '#a43e20', yAxisID: 'level', pointRadius: 4, spanGaps: false }
  ] },
  options: {
    responsive: true, maintainAspectRatio: false, animation: false,
    scales: {
      area: { type: 'linear', position: 'left', title: { display: true, text: 'Superficie (ha)' } },
      level: { type: 'linear', position: 'right', title: { display: true, text: 'Nivel (m)' }, grid: { drawOnChartArea: false } }
    }
  }
});

let activeDynamicKey = null;
let activeDynamicLayer = null;
let dynamicPriorityLayer = null;
let selectedDynamicId = null;
let dynamicLayersByBody = new Map();
let activeDynamicRecords = new Map();

function areaChange(bodyId, record) {
  const product = dynamicProductByKey.get(activeDynamicKey);
  const previous = dynamicProductByCyclePass.get(`${product.cycle - 1}:${product.pass}`);
  if (!previous) return null;
  const previousRecord = DYNAMIC_DATA.series[bodyId].find(item => item[0] === previous.key);
  if (!previousRecord) return null;
  return record[1] - previousRecord[1];
}

function formatAreaChange(change) {
  return change === null ? 'Sin comparación' : `${change > 0 ? '+' : ''}${dynamicNumber(change)} ha`;
}

function dynamicStyle(feature) {
  const selected = feature.properties.body_id === selectedDynamicId;
  return {
    color: selected ? '#ffca28' : '#1da69e',
    fillColor: selected ? '#ffca28' : '#28b7b0',
    weight: selected ? 3 : 1,
    fillOpacity: selected ? 0.75 : 0.55
  };
}

function showDynamicBody(bodyId, zoom) {
  const record = activeDynamicRecords.get(bodyId);
  const layers = dynamicLayersByBody.get(bodyId);
  if (!record || !layers || !layers.length) {
    dynamicStatus.textContent = `No se encontró la geometría o la observación de la laguna ${bodyId}.`;
    return;
  }
  selectedDynamicId = bodyId;
  activeDynamicLayer.setStyle(dynamicStyle);
  if (zoom) dynamicMap.fitBounds(L.featureGroup(layers).getBounds(), { maxZoom: 12, padding: [30, 30] });

  document.getElementById('dynamic-placeholder').hidden = true;
  document.getElementById('dynamic-details').hidden = false;
  document.getElementById('dynamic-lake-id').textContent = `Laguna ${bodyId}`;
  const product = dynamicProductByKey.get(activeDynamicKey);
  const facts = [
    ['Observación', dynamicProductLabel(product)],
    ['Superficie detectada', `${dynamicNumber(record[1])} ha`],
    ['Cambio vs. ciclo anterior', formatAreaChange(areaChange(bodyId, record))],
    ['Nivel medio', record[2] === null ? 'Sin datos' : `${dynamicNumber(record[2])} m`],
    ['Píxeles con nivel', dynamicNumber(record[3], 0)],
    ['Componentes', dynamicNumber(record[4], 0)]
  ];
  const list = document.getElementById('dynamic-facts');
  list.replaceChildren();
  facts.forEach(([label, value]) => {
    const term = document.createElement('dt');
    const description = document.createElement('dd');
    term.textContent = label;
    description.textContent = value;
    list.append(term, description);
  });

  const seriesByKey = new Map(DYNAMIC_DATA.series[bodyId].map(item => [item[0], item]));
  const passProducts = dynamicProducts.filter(item => item.pass === product.pass).reverse();
  dynamicChart.data.labels = passProducts.map(item => `C${item.cycle} · ${dynamicDate(item.time)}`);
  dynamicChart.data.datasets[0].data = passProducts.map(item => seriesByKey.get(item.key)?.[1] ?? null);
  dynamicChart.data.datasets[1].data = passProducts.map(item => seriesByKey.get(item.key)?.[2] ?? null);
  dynamicChart.resize();
  dynamicChart.update();
}

function renderDynamicRanking() {
  dynamicRanking.replaceChildren();
  const order = document.getElementById('dynamic-ranking-type').value;
  const candidates = [...activeDynamicRecords.entries()].map(([id, record]) => ({ id, record, change: areaChange(id, record) }));
  const ranked = (order === 'change' ? candidates.filter(item => item.change !== null) : candidates)
    .sort((a, b) => order === 'change'
      ? Math.abs(b.change) - Math.abs(a.change) || a.id - b.id
      : b.record[1] - a.record[1] || a.id - b.id)
    .slice(0, 10);
  document.getElementById('dynamic-ranking-empty').hidden = ranked.length > 0;
  ranked.forEach(({ id, record, change }, index) => {
    const row = dynamicRanking.insertRow();
    row.insertCell().textContent = String(index + 1);
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = `Laguna ${id}`;
    button.addEventListener('click', () => {
      showDynamicBody(id, true);
      document.getElementById('dynamic-title').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    row.insertCell().appendChild(button);
    row.insertCell().textContent = `${dynamicNumber(record[1])} ha`;
    const changeCell = row.insertCell();
    changeCell.textContent = formatAreaChange(change);
    if (change > 0) changeCell.className = 'increase';
    if (change < 0) changeCell.className = 'decrease';
    row.insertCell().textContent = record[2] === null ? 'Sin datos' : `${dynamicNumber(record[2])} m`;
    row.insertCell().textContent = dynamicNumber(record[3], 0);
  });
}

function registerDynamicPolygons(key, geojson) {
  if (key !== activeDynamicKey) return;
  dynamicLayersByBody = new Map();
  activeDynamicLayer = L.geoJSON(geojson, {
    style: dynamicStyle,
    onEachFeature: (feature, layer) => {
      const bodyId = feature.properties.body_id;
      if (!dynamicLayersByBody.has(bodyId)) dynamicLayersByBody.set(bodyId, []);
      dynamicLayersByBody.get(bodyId).push(layer);
      layer.bindTooltip(`Laguna ${bodyId}`);
      layer.on('click', () => showDynamicBody(bodyId, false));
    }
  }).addTo(dynamicMap);
  const comparable = [...activeDynamicRecords.entries()]
    .map(([id, record]) => ({ id, change: areaChange(id, record) }))
    .filter(item => item.change !== null)
    .sort((a, b) => Math.abs(b.change) - Math.abs(a.change) || a.id - b.id)
    .slice(0, 10);
  dynamicPriorityLayer = L.layerGroup();
  comparable.forEach(({ id, change }) => {
    const location = L.featureGroup(dynamicLayersByBody.get(id)).getBounds().getCenter();
    const marker = L.circleMarker(location, {
      radius: 8, color: '#fff', weight: 2, fillColor: '#b8451b', fillOpacity: 0.95
    });
    marker.bindTooltip(`Laguna ${id} · ${formatAreaChange(change)} frente al ciclo anterior`);
    marker.on('click', () => showDynamicBody(id, true));
    dynamicPriorityLayer.addLayer(marker);
  });
  dynamicPriorityLayer.addTo(dynamicMap);
  dynamicMap.fitBounds(activeDynamicLayer.getBounds());
  const product = dynamicProductByKey.get(key);
  const comparisonCount = [...activeDynamicRecords.entries()].filter(([id, record]) => areaChange(id, record) !== null).length;
  dynamicStatus.textContent = `${dynamicProductLabel(product)} · ${dynamicNumber(product.bodies, 0)} lagunas detectadas · ${dynamicNumber(comparisonCount, 0)} con comparación al ciclo anterior.`;
  renderDynamicRanking();
}

function loadDynamicProduct() {
  activeDynamicKey = dynamicSelector.value;
  selectedDynamicId = null;
  if (activeDynamicLayer) dynamicMap.removeLayer(activeDynamicLayer);
  if (dynamicPriorityLayer) dynamicMap.removeLayer(dynamicPriorityLayer);
  activeDynamicLayer = null;
  dynamicPriorityLayer = null;
  dynamicLayersByBody = new Map();
  activeDynamicRecords = new Map();
  dynamicRanking.replaceChildren();
  document.getElementById('dynamic-ranking-empty').hidden = true;
  document.getElementById('dynamic-placeholder').hidden = false;
  document.getElementById('dynamic-details').hidden = true;
  Object.entries(DYNAMIC_DATA.series).forEach(([id, series]) => {
    const record = series.find(item => item[0] === activeDynamicKey);
    if (record) activeDynamicRecords.set(Number(id), record);
  });
  const requestedKey = activeDynamicKey;
  dynamicStatus.textContent = `Cargando ${dynamicProductLabel(dynamicProductByKey.get(requestedKey))}…`;
  const script = document.createElement('script');
  script.src = `dynamic_data/${requestedKey}.js`;
  script.onload = () => {
    script.remove();
    if (requestedKey === activeDynamicKey && !activeDynamicLayer) {
      dynamicStatus.textContent = 'La capa de esta pasada no contiene datos válidos. Volvé a exportar los productos.';
    }
  };
  script.onerror = () => {
    script.remove();
    if (requestedKey === activeDynamicKey) {
      dynamicStatus.textContent = 'No se pudo cargar la capa de esta pasada. Comprobá que los datos exportados estén disponibles.';
    }
  };
  document.body.appendChild(script);
}

dynamicSelector.addEventListener('change', loadDynamicProduct);
document.getElementById('dynamic-ranking-type').addEventListener('change', renderDynamicRanking);
if (dynamicProducts.length) {
  loadDynamicProduct();
} else {
  dynamicStatus.textContent = 'El catálogo no contiene productos de superficie dinámica.';
}
