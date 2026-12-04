// NWS Flood Thresholds for St. Augustine Municipal Marina (in feet MLLW)
const THRESHOLDS = {
  action: 5.92,
  minorFlood: 6.32,
  moderateFlood: 7.22
};

let tideChartInstance = null;

// Format Date object to NOAA YYYYMMDD string
function formatNoaaDate(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}${month}${day}`;
}

// Format NOAA timestamp ("YYYY-MM-DD HH:MM") for readable display
function formatReadableDate(noaaTimestamp) {
  const [datePart, timePart] = noaaTimestamp.split(' ');
  const dateObj = new Date(`${datePart}T${timePart}:00`);
  return dateObj.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit'
  });
}

// Fetch predictions from NOAA CO-OPS API
async function fetchNoaaPredictions(stationId, interval) {
  const start = new Date();
  const end = new Date();
  end.setDate(start.getDate() + 30);

  const params = new URLSearchParams({
    begin_date: formatNoaaDate(start),
    end_date: formatNoaaDate(end),
    station: stationId,
    product: 'predictions',
    datum: 'MLLW',
    time_zone: 'lst_ldt',
    interval: interval, // 'h' for hourly chart curve, 'hilo' for exact peak highs/lows
    units: 'english',
    application: 'StAugustine_A1A_KingTide_App',
    format: 'json'
  });

const url = `https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?${params}`;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP error ${response.status}`);
  
  const data = await response.json();
  if (data.error) throw new Error(data.error.message);
  
  return data.predictions;
}

// Render or update the Chart.js 30-day line chart
function renderChart(hourlyData) {
  const ctx = document.getElementById('tideChart').getContext('2d');
  const labels = hourlyData.map(item => formatReadableDate(item.t));
  const values = hourlyData.map(item => parseFloat(item.v));

  if (tideChartInstance) {
    tideChartInstance.destroy();
  }

  tideChartInstance = new Chart(ctx, {
    type: 'line',
    data: {
      labels: labels,
      datasets: [{
        label: 'Predicted Tide (ft MLLW)',
        data: values,
        borderColor: '#38bdf8',
        backgroundColor: 'rgba(56, 189, 248, 0.12)',
        borderWidth: 1.5,
        pointRadius: 2,
        pointHoverRadius: 4,
        fill: true,
        tension: 0.4
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: {
        mode: 'index',
        intersect: false
      },
      scales: {
        x: {
          ticks: {
            color: '#94a3b8',
            maxTicksLimit: 10
          },
          grid: {
            color: 'rgba(148, 163, 184, 0.1)'
          }
        },
        y: {
          title: {
            display: true,
            text: 'Height (ft MLLW)',
            color: '#94a3b8'
          },
          ticks: {
            color: '#94a3b8'
          },
          grid: {
            color: 'rgba(148, 163, 184, 0.1)'
          }
        }
      },
      plugins: {
        legend: {
          display: false
        },
        annotation: {
          annotations: {
            actionLine: {
              type: 'line',
              yMin: THRESHOLDS.action,
              yMax: THRESHOLDS.action,
              borderColor: '#fbbf24',
              borderWidth: 1.5,
              borderDash: [5, 5]
            },
            minorFloodLine: {
              type: 'line',
              yMin: THRESHOLDS.minorFlood,
              yMax: THRESHOLDS.minorFlood,
              borderColor: '#f43f5e',
              borderWidth: 2
            }
          }
        }
      }
    }
  });
}

// Update summary cards and high-risk table using exact High/Low peaks
function updateDashboardMetrics(hiloData) {
  const highTides = hiloData
    .filter(item => item.type === 'H')
    .map(item => ({
      time: item.t,
      height: parseFloat(item.v)
    }));

  // Find 30-day peak
  const peak = highTides.reduce((max, curr) => curr.height > max.height ? curr : max, highTides[0]);
  document.getElementById('peakTideVal').textContent = `${peak.height.toFixed(2)} ft`;
  document.getElementById('peakTideDate').textContent = formatReadableDate(peak.time);

  // Filter threshold exceedances
  const actionTides = highTides.filter(t => t.height >= THRESHOLDS.action);
  const floodTides = highTides.filter(t => t.height >= THRESHOLDS.minorFlood);

  document.getElementById('watchCountVal').textContent = actionTides.length;
  document.getElementById('floodCountVal').textContent = floodTides.length;

  // Populate risk table
  const tableBody = document.getElementById('riskTableBody');
  tableBody.innerHTML = '';

  if (actionTides.length === 0) {
    tableBody.innerHTML = `
      <tr>
        <td colspan="3" class="px-6 py-6 text-center text-slate-400">
          No astronomical tides exceed the 5.92 ft King Tide Action threshold over the next 30 days.
        </td>
      </tr>`;
    return;
  }

  actionTides.forEach(tide => {
    let badgeHtml = `<span class="px-2.5 py-1 text-xs font-semibold rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40">Action / King Tide Watch</span>`;
    
    if (tide.height >= THRESHOLDS.moderateFlood) {
      badgeHtml = `<span class="px-2.5 py-1 text-xs font-semibold rounded-full bg-purple-500/20 text-purple-300 border border-purple-500/40">Moderate Flood Risk</span>`;
    } else if (tide.height >= THRESHOLDS.minorFlood) {
      badgeHtml = `<span class="px-2.5 py-1 text-xs font-semibold rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/40">Minor A1A Flood Risk</span>`;
    }

    const row = `
      <tr class="hover:bg-slate-700/40 transition-colors">
        <td class="px-6 py-3.5 font-medium">${formatReadableDate(tide.time)}</td>
        <td class="px-6 py-3.5 font-mono font-semibold text-white">${tide.height.toFixed(2)} ft</td>
        <td class="px-6 py-3.5">${badgeHtml}</td>
      </tr>
    `;
    tableBody.insertAdjacentHTML('beforeend', row);
  });
}

// Main controller
async function loadStationData(stationId) {
  const statusEl = document.getElementById('statusMessage');
  statusEl.textContent = 'Fetching live 30-day NOAA predictions...';
  statusEl.className = 'mb-6 p-4 rounded-lg bg-sky-900/50 border border-sky-700 text-sky-200 text-sm block';

  try {
    // Fetch hourly curve and exact high/low peaks in parallel
    const [hourlyData, hiloData] = await Promise.all([
      fetchNoaaPredictions(stationId, 'h'),
      fetchNoaaPredictions(stationId, 'hilo')
    ]);

    renderChart(hourlyData);
    updateDashboardMetrics(hiloData);
    statusEl.classList.add('hidden');
  } catch (err) {
    statusEl.textContent = `Unable to load NOAA tide data: ${err.message}`;
    statusEl.className = 'mb-6 p-4 rounded-lg bg-rose-900/50 border border-rose-700 text-rose-200 text-sm block';
  }
}

// Event Listeners
document.getElementById('stationSelect').addEventListener('change', (e) => {
  loadStationData(e.target.value);
});

// Initial load
document.addEventListener('DOMContentLoaded', () => {
  const defaultStation = document.getElementById('stationSelect').value;
  loadStationData(defaultStation);
});
