// ════════════════════════════════════════════════════
// BhoomiAI — main.js v3 (Nature Theme + Three.js Globe)
// Handles: rotating Earth globe, tabs, map, dashboard,
//          demographics, terrain chips, AQI, chat
// ════════════════════════════════════════════════════

// ──────────────────────────────────────────────────
// SCROLL-DRIVEN CANVAS ANIMATION
// ──────────────────────────────────────────────────
(function initScrollAnimation() {
    const canvas = document.getElementById('heroCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    // Define sections and frame counts
    const TOTAL_FRAMES = 56;
    const frames = [];
    const loadedFrames = new Set();
    
    function resize() {
        canvas.width = window.innerWidth;
        canvas.height = window.innerHeight;
        renderFrame(currentFrameIndex);
    }
    window.addEventListener('resize', resize);
    
    function getFrameUrl(index) {
        // Frames are 1-indexed, ezgif-frame-001.jpg -> ezgif-frame-150.jpg
        let frameNumber = Math.max(1, Math.min(TOTAL_FRAMES, index + 1));
        let pathIdx = String(frameNumber).padStart(3, '0');
        return `/static/frames/ezgif-frame-${pathIdx}.jpg`;
    }

    function preloadImages(startIndex, count) {
        for (let i = startIndex; i < Math.min(startIndex + count, TOTAL_FRAMES); i++) {
            if (!frames[i] && !loadedFrames.has(i)) {
                loadedFrames.add(i);
                const img = new Image();
                img.src = getFrameUrl(i);
                img.onload = () => {
                    frames[i] = img;
                    if (i === currentFrameIndex) renderFrame(i);
                };
            }
        }
    }

    let currentFrameIndex = -1;
    function renderFrame(index) {
        if (index < 0 || index >= TOTAL_FRAMES) return;
        currentFrameIndex = index;
        const img = frames[index];
        if (img && img.complete) {
            // Object-fit: cover drawing
            const scale = Math.max(canvas.width / img.width, canvas.height / img.height);
            const x = (canvas.width / 2) - (img.width / 2) * scale;
            const y = (canvas.height / 2) - (img.height / 2) * scale;
            ctx.drawImage(img, x, y, img.width * scale, img.height * scale);
        } else {
            // Fill black if not loaded
            ctx.fillStyle = "#0d2318";
            ctx.fillRect(0, 0, canvas.width, canvas.height);
        }
    }

    let ticking = false;
    window.addEventListener('scroll', () => {
        if (!ticking) {
            window.requestAnimationFrame(() => {
                const scrollY = window.scrollY;
                const container = document.getElementById('hero-section');
                if(!container) return;
                
                const maxScroll = container.scrollHeight - window.innerHeight;
                if(maxScroll > 0) {
                    let progress = Math.max(0, Math.min(1, scrollY / maxScroll));
                    const frameIndex = Math.min(TOTAL_FRAMES - 1, Math.floor(progress * TOTAL_FRAMES));
                    
                    if (frameIndex !== currentFrameIndex) {
                        renderFrame(frameIndex);
                    }
                    
                    preloadImages(frameIndex, 15);
                }
                
                updateSectionOpacities(scrollY, window.innerHeight);
                ticking = false;
            });
            ticking = true;
        }
    }, { passive: true });

    function updateSectionOpacities(scrollY, vh) {
        const sections = document.querySelectorAll('.scroll-section');
        sections.forEach((sec, idx) => {
            const secTop = idx * vh;
            const dist = Math.abs(scrollY - secTop);
            let opacity = 1 - (dist / (vh * 0.6));
            sec.style.opacity = Math.max(0, Math.min(1, opacity));
        });
    }

    // Initialize
    resize();
    preloadImages(0, 15);
    updateSectionOpacities(0, window.innerHeight);
    renderFrame(0);
    
    window._globePause = () => { canvas.style.display = 'none'; };
    window._globeResume = () => { canvas.style.display = 'block'; };
})();

// ──────────────────────────────────────────────────
// TAB SWITCHING
// ──────────────────────────────────────────────────
document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
        document.querySelectorAll('.search-panel').forEach(p => p.classList.remove('active'));
        btn.classList.add('active');
        document.getElementById(btn.dataset.target).classList.add('active');
    });
});

// ──────────────────────────────────────────────────
// CHAT TOGGLE
// ──────────────────────────────────────────────────
function toggleChat() {
    document.getElementById('chat-panel').classList.toggle('open');
}

// ──────────────────────────────────────────────────
// LEAFLET MAP
// ──────────────────────────────────────────────────
let bhmMap     = null;
let bhmMarkers = [];

function initMap(lat, lon) {
    if (bhmMap) {
        bhmMap.setView([lat, lon], 13);
        bhmMarkers.forEach(m => bhmMap.removeLayer(m));
        bhmMarkers = [];
    } else {
        bhmMap = L.map('map-container').setView([lat, lon], 13);
        // Nature-toned satellite-lite tile
        L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
            attribution: '&copy; <a href="https://osm.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/">CARTO</a>',
            subdomains: 'abcd',
            maxZoom: 20
        }).addTo(bhmMap);
    }

    const siteIcon = L.divIcon({
        html: '<i class="fa-solid fa-location-crosshairs" style="color:#74C69D;font-size:26px;filter:drop-shadow(0 2px 6px rgba(0,0,0,0.5));"></i>',
        className: 'custom-div-icon',
        iconSize:   [26, 26],
        iconAnchor: [13, 13]
    });
    const m = L.marker([lat, lon], { icon: siteIcon }).addTo(bhmMap)
        .bindPopup('<b style="color:#74C69D">📍 Analysed Site</b>');
    bhmMarkers.push(m);
}

function addInfraMarker(lat, lon, name, type) {
    const config = {
        factory:  { color: '#e8a838', icon: 'fa-industry' },
        hospital: { color: '#48cae4', icon: 'fa-hospital' },
        school:   { color: '#a3e635', icon: 'fa-graduation-cap' },
        power:    { color: '#c084fc', icon: 'fa-bolt' },
        railway:  { color: '#74C69D', icon: 'fa-train-subway' },
        airport:  { color: '#fbbf24', icon: 'fa-plane' },
        market:   { color: '#fb923c', icon: 'fa-store' },
    };
    const c = config[type] || { color: '#aaa', icon: 'fa-circle-dot' };
    const markerIcon = L.divIcon({
        html: `<i class="fa-solid ${c.icon}" style="color:${c.color};font-size:15px;"></i>`,
        className: 'custom-div-icon',
        iconSize: [16, 16], iconAnchor: [8, 8]
    });
    const m = L.marker([lat, lon], { icon: markerIcon }).addTo(bhmMap)
        .bindPopup(`<b>${name}</b><br><span style="color:${c.color}">${type}</span>`);
    bhmMarkers.push(m);
}

// ──────────────────────────────────────────────────
// ANALYSIS LOGIC (all original API calls preserved)
// ──────────────────────────────────────────────────
async function analyzeLocation(type) {
    const payload = {};
    if (type === 'text') {
        const query = document.getElementById('loc-input').value.trim();
        if (!query) return alert('Enter a location name');
        payload.query = query;
    } else {
        const lat = document.getElementById('lat-input').value;
        const lon = document.getElementById('lon-input').value;
        if (!lat || !lon) return alert('Enter valid coordinates');
        payload.lat = parseFloat(lat);
        payload.lon = parseFloat(lon);
    }

    // Show loader, hide sections
    document.getElementById('global-loader').classList.remove('hidden');
    document.getElementById('hero-section').style.display = 'none';
    document.getElementById('dashboard-section').classList.add('hidden');

    // Pause globe rendering while dashboard is loading
    if (window._globePause) window._globePause();

    try {
        const res = await fetch('/api/analyze_location', {
            method:  'POST',
            headers: { 'Content-Type': 'application/json' },
            body:    JSON.stringify(payload)
        });
        const data = await res.json();

        if (data.error) {
            alert(data.error);
            resetSearch();
            return;
        }

        populateDashboard(data.context);

        document.getElementById('global-loader').classList.add('hidden');
        document.getElementById('dashboard-section').classList.remove('hidden');
        setTimeout(() => { if (bhmMap) bhmMap.invalidateSize(); }, 150);

    } catch (e) {
        console.error(e);
        const msg = e.message || 'Unknown error occurred.';
        if (window.showNotification) showNotification(`Error: ${msg}`, 'error');
        else alert(`Error: ${msg}`);
        resetSearch();
    }
}

function resetSearch() {
    document.getElementById('global-loader').classList.add('hidden');
    document.getElementById('dashboard-section').classList.add('hidden');
    document.getElementById('hero-section').style.display = 'flex';
    // Resume globe
    if (window._globeResume) window._globeResume();
}

// ──────────────────────────────────────────────────
// AQI COLOUR HELPER
// ──────────────────────────────────────────────────
function aqiClass(v) {
    if (!v && v !== 0) return '';
    if (v <= 20) return 'aqi-good';
    if (v <= 40) return 'aqi-fair';
    if (v <= 60) return 'aqi-moderate';
    if (v <= 80) return 'aqi-poor';
    return 'aqi-very-poor';
}

// ──────────────────────────────────────────────────
// DASHBOARD POPULATION (all original logic preserved)
// ──────────────────────────────────────────────────
function populateDashboard(ctx) {
    // ── Location title ──
    const addr  = ctx.address || {};
    const parts = [
        addr.place, addr.road, addr.neighbourhood,
        addr.village, addr.town, addr.district, addr.state,
    ].filter(Boolean);
    const title = parts.length > 0
        ? parts.slice(0, 4).join(', ')
        : `${ctx.coordinates.lat.toFixed(5)}, ${ctx.coordinates.lon.toFixed(5)}`;

    const locEl = document.getElementById('loc-display-name');
    locEl.innerText = title;
    if (addr.postcode) locEl.innerText += ` — PIN ${addr.postcode}`;

    // ── Map ──
    initMap(ctx.coordinates.lat, ctx.coordinates.lon);

    // ── Climate ──
    const clim = ctx.climate || {};
    document.getElementById('val-temp').innerHTML =
        clim.temperature_2m != null
            ? `${clim.temperature_2m}<span class="metric-unit">°C</span>` : '--';
    document.getElementById('val-humidity').innerHTML =
        clim.relative_humidity_2m != null
            ? `${clim.relative_humidity_2m}<span class="metric-unit">%</span>` : '--';
    document.getElementById('val-wind').innerHTML =
        clim.wind_speed_10m != null
            ? `${clim.wind_speed_10m}<span class="metric-unit"> km/h</span>` : '--';

    // ── Elevation ──
    document.getElementById('val-elevation').innerHTML =
        ctx.elevation_m != null
            ? `${ctx.elevation_m}<span class="metric-unit">m</span>` : '--';

    // ── AQI ──
    const aqi    = ctx.air_quality || {};
    const aqiVal = aqi.european_aqi;
    const aqiEl  = document.getElementById('val-aqi');
    aqiEl.innerHTML  = aqiVal != null ? `${aqiVal}` : '--';
    aqiEl.className  = 'metric-value ' + aqiClass(aqiVal);

    document.getElementById('val-pm25').innerHTML =
        aqi.pm2_5 != null
            ? `${aqi.pm2_5}<span class="metric-unit"> μg</span>` : '--';

    // ── Land use ──
    const landuse = ctx.landuse || [];
    document.getElementById('val-landuse').innerText =
        landuse.length > 0 ? landuse.join(', ') : 'No specific zone data';

    // ── Terrain chips ──
    const tc      = ctx.terrain_counts || {};
    const chipsEl = document.getElementById('terrain-chips');
    chipsEl.innerHTML = '';
    const chipDefs = [
        { key: 'forest_wood',    label: 'Forest',   icon: 'fa-tree',     cls: 'chip-forest' },
        { key: 'water',          label: 'Water',    icon: 'fa-water',    cls: 'chip-water'  },
        { key: 'mountain_peak',  label: 'Peaks',    icon: 'fa-mountain', cls: 'chip-peak'   },
        { key: 'farmland',       label: 'Farmland', icon: 'fa-seedling', cls: 'chip-farm'   },
    ];
    chipDefs.forEach(({ key, label, icon, cls }) => {
        const count = tc[key] || 0;
        const chip  = document.createElement('span');
        chip.className  = `terrain-chip ${cls}`;
        chip.innerHTML  = `<i class="fa-solid ${icon}"></i> ${label}: ${count}`;
        chipsEl.appendChild(chip);
    });

    // ── Infrastructure ──
    function setInfra(id, obj, mapType, colorClass) {
        const el = document.getElementById(id);
        if (!el) return;
        if (obj && obj.distance_km != null) {
            el.querySelector('.infra-dist').innerText = `${obj.distance_km} km`;
            el.querySelector('.infra-name').innerText = (obj.name || 'Unnamed').substring(0, 28);
            el.classList.add(colorClass || 'found');
            if (mapType && obj.lat && obj.lon) {
                addInfraMarker(obj.lat, obj.lon, obj.name, mapType);
            }
        } else {
            el.querySelector('.infra-dist').innerText = '>15 km';
            el.querySelector('.infra-name').innerText = 'None found';
        }
    }

    const infra = ctx.infrastructure || {};
    setInfra('infra-road',     infra.road,               null,       'found');
    setInfra('infra-rail',     infra.railway_station,    'railway',  'found');
    setInfra('infra-hospital', infra.hospital,           'hospital', 'found-sky');
    setInfra('infra-school',   infra.school,             'school',   'found');
    setInfra('infra-power',    infra.power_substation,   'power',    'found-amber');
    setInfra('infra-factory',  infra.factory_building,   'factory',  'found-amber');
    setInfra('infra-airport',  infra.airport,            'airport',  'found-amber');
    setInfra('infra-market',   infra.market,             'market',   'found');

    // ── Demographics ──
    const demo    = ctx.demographics || {};
    const demoSrc = demo.source || 'none';

    const sourceLabels = {
        'nic_gov_site':       { label: 'Government NIC Portal', icon: 'fa-building-columns' },
        'wikipedia_district': { label: 'Wikipedia District',    icon: 'fa-book-open'        },
        'ddg_page':           { label: 'Web Research',          icon: 'fa-globe'            },
        'wikidata':           { label: 'Wikidata',              icon: 'fa-database'         },
        'ddg_snippets':       { label: 'Search Snippets',       icon: 'fa-magnifying-glass' },
        'none':               { label: 'Not Available',         icon: 'fa-triangle-exclamation' },
    };
    const srcInfo = sourceLabels[demoSrc] || sourceLabels['none'];

    document.getElementById('demo-source-label').innerText = srcInfo.label;
    document.getElementById('demo-badge').innerHTML =
        `<i class="fa-solid ${srcInfo.icon}"></i> <span>${srcInfo.label}</span>`;

    const demoText = demo.text || 'Not available.';
    const formattedDemo = demoText !== 'Not available.'
        ? demoText.replace(/\|/g, '\n').substring(0, 2000)
        : '⚠️ District demographic data could not be retrieved. Try a different location.';
    document.getElementById('demo-text').innerText = formattedDemo;

    // ── Wikipedia & Web context ──
    const wiki    = ctx.wikipedia || {};
    const wikiHtml = wiki.summary
        ? `<strong style="color:var(--text-accent)">${wiki.title}:</strong> ${wiki.summary.substring(0, 1500)}`
        : 'No Wikipedia article found near these coordinates.';

    const webCtx  = ctx.web_context;
    const webHtml = webCtx
        ? `<strong style="color:var(--sky-blue)">📡 Web Context:</strong> ${webCtx}`
        : 'No web context available.';

    document.getElementById('wiki-text').innerHTML = wikiHtml;
    document.getElementById('web-text').innerHTML  = webHtml;

    // ── Reset chat ──
    document.getElementById('chat-messages').innerHTML =
        '<div class="message sys-msg">🌱 Earth context loaded. Ask me about the site\'s suitability, demographics, or infrastructure.</div>';
}

// ──────────────────────────────────────────────────
// CHAT (original logic preserved)
// ──────────────────────────────────────────────────
async function sendChat() {
    const inputEl = document.getElementById('chat-input');
    const msg     = inputEl.value.trim();
    if (!msg) return;
    inputEl.value = '';

    const chatEl = document.getElementById('chat-messages');
    chatEl.innerHTML += `<div class="message user-msg">${msg}</div>`;
    chatEl.scrollTop  = chatEl.scrollHeight;

    const loaderId = 'ld-' + Date.now();
    chatEl.innerHTML += `<div class="message sys-msg" id="${loaderId}"><i class="fa-solid fa-spinner fa-spin"></i> Thinking...</div>`;
    chatEl.scrollTop  = chatEl.scrollHeight;

    try {
        const res = await fetch('/api/chat', {
            method:  'POST',
            headers: { 'Content-Type': 'application/json' },
            body:    JSON.stringify({ question: msg })
        });
        const data = await res.json();
        document.getElementById(loaderId)?.remove();

        if (data.error) {
            chatEl.innerHTML += `<div class="message sys-msg" style="color:#f87171">${data.error}</div>`;
        } else {
            chatEl.innerHTML += `<div class="message ai-msg">${marked.parse(data.response)}</div>`;
        }
    } catch (e) {
        document.getElementById(loaderId)?.remove();
        chatEl.innerHTML += `<div class="message sys-msg" style="color:#f87171">Connection failed.</div>`;
    }
    chatEl.scrollTop = chatEl.scrollHeight;
}

// Enter key sends chat
document.getElementById('chat-input').addEventListener('keypress', e => {
    if (e.key === 'Enter') sendChat();
});
