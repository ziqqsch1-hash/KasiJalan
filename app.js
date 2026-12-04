import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import {
    getFirestore,
    collection,
    doc,
    addDoc,
    updateDoc,
    deleteDoc,
    onSnapshot,
    query,
    orderBy
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

// =========================================================================
// 1. INISIALISASI FIREBASE FIRESTORE (UNTUK REPORT SAHAJA)
// =========================================================================
const firebaseConfig = {
    apiKey: "AIzaSyB0L_te-PR6IiHqEJXMDmxPWOg_UsdfnQo",
    authDomain: "hala-map-20c90.firebaseapp.com",
    projectId: "hala-map-20c90",
    storageBucket: "hala-map-20c90.firebasestorage.app",
    messagingSenderId: "666369877294",
    appId: "1:666369877294:web:87b438aadf2fc538a606bf"
};

const firebaseApp = initializeApp(firebaseConfig);
const db = getFirestore(firebaseApp);

const DEVICE_UID = (() => {
    let uid = localStorage.getItem('petanav_device_uid');
    if (!uid) {
        uid = 'usr_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 9);
        localStorage.setItem('petanav_device_uid', uid);
    }
    return uid;
})();

// =========================================================================
// 2. KONFIGURASI, OPENMAPTILES STYLES & IKON TABLER LENGKAP
// =========================================================================
const CONFIG = {
    defaultCenter: [101.6869, 3.1390],
    defaultZoom: 14,
    minZoom: 5,
    maxZoom: 18.5,
    photonUrl: 'https://photon.komoot.io/api',
    valhallaUrl: 'https://valhalla1.openstreetmap.de/route',
    overpassUrl: 'https://overpass-api.de/api/interpreter',
    rerouteThresholdMeters: 45,
    minMoveMeters: 5,
    historyKey: 'petanav_history_v5',
    poiKey: 'petanav_pois_local_v5',
    maxHistory: 8,
    reportExpiryMs: 3 * 60 * 60 * 1000,
    reportOnRouteMeters: 45,
    reportProximityMeters: 180,
    nightStartHour: 19,
    nightEndHour: 7,
    defaultSpeedLimitKmh: 90,
    speedLimitQueryIntervalMs: 12000,
    speedLimitQueryMinDistMeters: 120
};

// Gaya OpenMapTiles (OpenFreeMap — Percuma & Tanpa API Key)
const OPENMAPTILES_STYLES = {
    day: 'https://tiles.openfreemap.org/styles/liberty',
    night: 'https://tiles.openfreemap.org/styles/fiord'
};

const NEARBY_POI_CATEGORIES = [
    { id: 'fuel', label: 'Pam Minyak', query: 'petrol station', osmTag: 'amenity:fuel', icon: 'ti-gas-station' },
    { id: 'atm', label: 'ATM', query: 'atm', osmTag: 'amenity:atm', icon: 'ti-cash-banknote' },
    { id: 'mosque', label: 'Surau / Masjid', query: 'mosque', osmTag: 'amenity:place_of_worship', icon: 'ti-building-mosque' },
    { id: 'food', label: 'Kedai Makan', query: 'restaurant', osmTag: 'amenity:restaurant', icon: 'ti-tools-kitchen-2' },
    { id: 'pharmacy', label: 'Farmasi', query: 'pharmacy', osmTag: 'amenity:pharmacy', icon: 'ti-first-aid-kit' }
];

const REPORT_TYPES = [
    { id: 'police', label: 'Polis / Sekatan', icon: 'ti-shield-exclamation', color: '#2563eb' },
    { id: 'accident', label: 'Kemalangan', icon: 'ti-car-crash', color: '#ef4444' },
    { id: 'traffic', label: 'Kesesakan', icon: 'ti-traffic-cone', color: '#f59e0b' },
    { id: 'flood', label: 'Banjir', icon: 'ti-ripple', color: '#0284c7' },
    { id: 'hazard', label: 'Bahaya / Rosak', icon: 'ti-alert-triangle', color: '#d97706' },
    { id: 'roadwork', label: 'Kerja Jalan', icon: 'ti-barrier-block', color: '#ea580c' },
    { id: 'camera', label: 'Kamera AES', icon: 'ti-radar', color: '#475569' }
];

const NAV_ICONS = {
    straight: 'ti-arrow-up',
    left: 'ti-corner-up-left',
    slightLeft: 'ti-arrow-bear-left',
    sharpLeft: 'ti-arrow-sharp-turn-left',
    right: 'ti-corner-up-right',
    slightRight: 'ti-arrow-bear-right',
    sharpRight: 'ti-arrow-sharp-turn-right',
    uturn: 'ti-u-turn-right',
    roundabout: 'ti-arrow-roundabout-right',
    rampLeft: 'ti-arrow-ramp-left-2',
    rampRight: 'ti-arrow-ramp-right-2',
    forkLeft: 'ti-arrow-bear-left-2',
    forkRight: 'ti-arrow-bear-right-2',
    mergeLeft: 'ti-arrow-merge-left',
    mergeRight: 'ti-arrow-merge-right',
    flag: 'ti-flag-3'
};

// =========================================================================
// 3. STATE APLIKASI & INISIALISASI PETA OPENMAPTILES
// =========================================================================
const state = {
    userLocation: null,
    lastTimestamp: null,
    lastHeading: 0,
    currentSpeedKmh: 0,
    currentSpeedLimitKmh: CONFIG.defaultSpeedLimitKmh,
    lastSpeedLimitQueryTime: 0,
    lastSpeedLimitQueryCoords: null,
    previewPlace: null,
    destination: null,
    destName: '',
    destSub: '',
    mode: 'auto',
    routes: [],
    selectedRouteIdx: 0,
    isNavigating: false,
    isRerouting: false,
    currentStepIdx: 0,
    isDarkMode: false,
    wakeLock: null,
    assigningPoiType: null,
    pois: { home: null, work: null, favorites: [] },
    reports: [],
    pendingReportType: null,
    promptedReportIds: new Set(),
    activeVerifyReport: null,
    markers: { gps: null, dest: null, reports: [] }
};

function isNightTime() {
    const hour = new Date().getHours();
    return hour >= CONFIG.nightStartHour || hour < CONFIG.nightEndHour;
}

const initialIsDark = isNightTime();
state.isDarkMode = initialIsDark;
document.body.classList.toggle('dark-mode', initialIsDark);

const map = new maplibregl.Map({
    container: 'map',
    style: initialIsDark ? OPENMAPTILES_STYLES.night : OPENMAPTILES_STYLES.day,
    center: CONFIG.defaultCenter,
    zoom: CONFIG.defaultZoom,
    minZoom: CONFIG.minZoom,
    maxZoom: CONFIG.maxZoom
});

// =========================================================================
// 4. LAPISAN LALUAN & PENUKARAN GAYA SIANG / MALAM OPENMAPTILES
// =========================================================================
function ensureRouteLayers() {
    if (!map.getSource('alt-routes')) {
        map.addSource('alt-routes', { type: 'geojson', data: emptyGeoJSON() });
    }
    if (!map.getLayer('alt-routes-layer')) {
        map.addLayer({
            id: 'alt-routes-layer',
            type: 'line',
            source: 'alt-routes',
            layout: { 'line-join': 'round', 'line-cap': 'round' },
            paint: { 'line-color': '#94a3b8', 'line-width': 5.5, 'line-opacity': 0.65 }
        });
    }

    if (!map.getSource('active-route')) {
        map.addSource('active-route', {
            type: 'geojson',
            lineMetrics: true,
            data: emptyGeoJSON()
        });
    }
    if (!map.getLayer('active-route-layer')) {
        map.addLayer({
            id: 'active-route-layer',
            type: 'line',
            source: 'active-route',
            layout: { 'line-join': 'round', 'line-cap': 'round' },
            paint: {
                'line-width': 7.5,
                'line-opacity': 0.95,
                'line-gradient': ['step', ['line-progress'], '#2563eb', 0, '#2563eb']
            }
        });
    }

    // Pulihkan garisan laluan jika sedang aktif
    if (state.routes.length > 0) {
        selectRoute(state.selectedRouteIdx, false);
    }
}

function applyAutoTheme() {
    const shouldBeDark = isNightTime();
    document.body.classList.toggle('dark-mode', shouldBeDark);

    if (state.isDarkMode === shouldBeDark) return;
    state.isDarkMode = shouldBeDark;

    map.setStyle(shouldBeDark ? OPENMAPTILES_STYLES.night : OPENMAPTILES_STYLES.day);
    map.once('styledata', ensureRouteLayers);
}

setInterval(applyAutoTheme, 60000);

async function requestScreenWakeLock() {
    if (!('wakeLock' in navigator)) return;
    try {
        if (!state.wakeLock) {
            state.wakeLock = await navigator.wakeLock.request('screen');
            state.wakeLock.addEventListener('release', () => {
                state.wakeLock = null;
            });
        }
    } catch (err) {
        console.warn('Wake Lock tidak disokong atau disekat:', err);
    }
}

async function releaseScreenWakeLock() {
    if (state.wakeLock) {
        try {
            await state.wakeLock.release();
        } catch {}
        state.wakeLock = null;
    }
}

document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
        applyAutoTheme();
        if (state.isNavigating) requestScreenWakeLock();
    }
});

function getActiveBottomSheetHeight() {
    const mainSheet = document.getElementById('bottom-sheet');
    const detailSheet = document.getElementById('place-detail-sheet');
    const activeSheet = !detailSheet.classList.contains('sheet-hidden') ? detailSheet : mainSheet;
    return activeSheet ? (activeSheet.offsetHeight || 166) : 166;
}

function syncFloatingControlsPosition() {
    const h = getActiveBottomSheetHeight();
    document.documentElement.style.setProperty('--sheet-height', `${h}px`);
}

if (typeof ResizeObserver !== 'undefined') {
    const sheetObserver = new ResizeObserver(syncFloatingControlsPosition);
    sheetObserver.observe(document.getElementById('bottom-sheet'));
    sheetObserver.observe(document.getElementById('place-detail-sheet'));
}

window.addEventListener('resize', () => {
    map.resize();
    syncFloatingControlsPosition();
});

function showToast(msg) {
    const el = document.getElementById('toast-msg');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(el._timer);
    el._timer = setTimeout(() => el.classList.remove('show'), 2600);
}

// =========================================================================
// 5. INISIALISASI PETA & TEKAN LAMA
// =========================================================================
map.on('load', () => {
    ensureRouteLayers();
    loadSavedPOIs();
    renderOverlayCategoryBar();
    subscribeTrafficReports();
    initLiveGPS();
    syncFloatingControlsPosition();
});

let longPressTimer = null;
let pressStartPoint = null;

function startLongPress(lngLat, point) {
    if (state.isNavigating || document.body.classList.contains('search-open')) return;
    cancelLongPress();
    pressStartPoint = point;
    longPressTimer = setTimeout(() => {
        if (navigator.vibrate) navigator.vibrate(40);
        const coords = [lngLat.lng, lngLat.lat];
        resetActiveRouteState();
        openPlaceDetailSheet({
            coords,
            name: 'Pin Lokasi Peta',
            sub: `${lngLat.lat.toFixed(5)}, ${lngLat.lng.toFixed(5)}`,
            category: 'Pin Peta',
            saveHistory: true
        });
    }, 550);
}

function cancelLongPress() {
    if (longPressTimer) {
        clearTimeout(longPressTimer);
        longPressTimer = null;
    }
    pressStartPoint = null;
}

map.on('mousedown', (e) => { if (e.originalEvent.button === 0) startLongPress(e.lngLat, e.point); });
map.on('touchstart', (e) => { if (e.points.length === 1) startLongPress(e.lngLat, e.point); else cancelLongPress(); });
map.on('mousemove', (e) => { if (pressStartPoint && Math.hypot(e.point.x - pressStartPoint.x, e.point.y - pressStartPoint.y) > 8) cancelLongPress(); });
map.on('touchmove', (e) => { if (pressStartPoint && Math.hypot(e.point.x - pressStartPoint.x, e.point.y - pressStartPoint.y) > 10) cancelLongPress(); });
map.on('mouseup', cancelLongPress);
map.on('touchend', cancelLongPress);
map.on('dragstart', cancelLongPress);
map.on('zoomstart', cancelLongPress);

function emptyGeoJSON() {
    return { type: 'FeatureCollection', features: [] };
}

function setRouteProgressColor(progress) {
    if (!map.getLayer('active-route-layer')) return;
    const p = Math.max(0, Math.min(0.999, progress));
    map.setPaintProperty('active-route-layer', 'line-gradient',
        p <= 0.001
            ? ['step', ['line-progress'], '#2563eb', 0, '#2563eb']
            : ['step', ['line-progress'], '#94a3b8', p, '#2563eb']
    );
}

function formatDuration(seconds) {
    const mins = Math.max(1, Math.round(seconds / 60));
    return mins >= 60 ? `${Math.floor(mins / 60)}j ${mins % 60}m` : `${mins} min`;
}

// =========================================================================
// 6. BOTTOM SHEET: PAPARAN BUTIRAN TEMPAT & BUTANG GERAK
// =========================================================================
function openPlaceDetailSheet(place) {
    state.previewPlace = place;

    if (place.saveHistory) {
        saveSearchHistory({
            name: place.name,
            sub: place.sub || place.category || 'Lokasi Terpilih',
            coords: place.coords
        });
    }

    document.getElementById('place-detail-category').innerHTML = `
        <i class="ti ti-map-pin"></i>
        <span>${place.category || 'Lokasi Terpilih'}</span>
    `;
    document.getElementById('place-detail-name').textContent = place.name;
    document.getElementById('place-detail-address').textContent = place.sub || 'Peta OpenMapTiles';
    document.getElementById('place-detail-coords').textContent = `${place.coords[1].toFixed(5)}, ${place.coords[0].toFixed(5)}`;

    const distPill = document.getElementById('place-detail-dist-pill');
    if (state.userLocation) {
        const km = haversineKm(state.userLocation, place.coords);
        document.getElementById('place-detail-dist').textContent = km < 1
            ? `${Math.round(km * 1000)} m dari anda`
            : `${km.toFixed(1)} km dari anda`;
        distPill.style.display = 'inline-flex';
    } else {
        distPill.style.display = 'none';
    }

    updatePlaceDetailSaveButton();

    if (state.markers.dest) state.markers.dest.remove();
    state.markers.dest = new maplibregl.Marker({ color: '#ef4444' }).setLngLat(place.coords).addTo(map);

    document.getElementById('bottom-sheet').classList.add('sheet-hidden');
    document.getElementById('place-detail-sheet').classList.remove('sheet-hidden');

    syncFloatingControlsPosition();

    const sheetH = getActiveBottomSheetHeight();
    map.flyTo({
        center: place.coords,
        zoom: 16,
        offset: [0, -Math.round(sheetH * 0.45)],
        duration: 450
    });
}

function closePlaceDetailSheet(removeMarker = true) {
    state.previewPlace = null;
    document.getElementById('place-detail-sheet').classList.add('sheet-hidden');
    document.getElementById('bottom-sheet').classList.remove('sheet-hidden');

    if (removeMarker && !state.destination && state.markers.dest) {
        state.markers.dest.remove();
        state.markers.dest = null;
    }
    syncFloatingControlsPosition();
}

function updatePlaceDetailSaveButton() {
    if (!state.previewPlace) return;
    const btn = document.getElementById('place-detail-save-btn');
    const isSaved = state.pois.favorites.some(f => f.name === state.previewPlace.name);

    btn.classList.toggle('saved', isSaved);
    btn.innerHTML = `
        <i class="ti ${isSaved ? 'ti-star-filled' : 'ti-star'}"></i>
        <span id="place-detail-save-text">${isSaved ? 'Tersimpan' : 'Simpan'}</span>
    `;
}

document.getElementById('close-place-detail-btn').addEventListener('click', () => {
    closePlaceDetailSheet(true);
});

document.getElementById('place-detail-save-btn').addEventListener('click', () => {
    if (!state.previewPlace) return;
    const place = state.previewPlace;
    const existIdx = state.pois.favorites.findIndex(f => f.name === place.name);

    if (existIdx >= 0) {
        state.pois.favorites.splice(existIdx, 1);
        showToast('Dipadam dari lokasi tersimpan');
    } else {
        state.pois.favorites.unshift({
            name: place.name,
            sub: place.sub || 'Lokasi Tersimpan',
            coords: place.coords
        });
        showToast('Disimpan ke lokasi kegemaran');
    }
    persistPOIs();
    updatePlaceDetailSaveButton();
});

document.getElementById('place-detail-go-btn').addEventListener('click', async () => {
    if (!state.previewPlace) return;
    const place = state.previewPlace;
    closePlaceDetailSheet(false);
    await selectDestination(place.coords, place.name, false, place.sub);
});

// =========================================================================
// 7. SISTEM POI (RUMAH, PEJABAT, KEGEMARAN & KATEGORI BERDEKATAN)
// =========================================================================
function loadSavedPOIs() {
    try {
        const cached = JSON.parse(localStorage.getItem(CONFIG.poiKey));
        if (cached) {
            state.pois = {
                home: cached.home || null,
                work: cached.work || null,
                favorites: Array.isArray(cached.favorites) ? cached.favorites : []
            };
        }
    } catch {}
    renderQuickPOIBar();
    updateSaveStarButton();
}

function persistPOIs() {
    try {
        localStorage.setItem(CONFIG.poiKey, JSON.stringify(state.pois));
    } catch {}
    renderQuickPOIBar();
    updateSaveStarButton();
    syncFloatingControlsPosition();
}

function renderQuickPOIBar() {
    const bar = document.getElementById('poi-quick-bar');
    const homeSet = Boolean(state.pois.home);
    const workSet = Boolean(state.pois.work);

    let html = `
        <button type="button" class="poi-chip ${homeSet ? '' : 'unset'}" id="chip-home">
            <i class="ti ti-home"></i>
            <span>${homeSet ? 'Rumah' : 'Set Rumah'}</span>
        </button>
        <button type="button" class="poi-chip ${workSet ? '' : 'unset'}" id="chip-work">
            <i class="ti ti-briefcase"></i>
            <span>${workSet ? 'Pejabat' : 'Set Pejabat'}</span>
        </button>
    `;

    NEARBY_POI_CATEGORIES.forEach(cat => {
        html += `
            <button type="button" class="poi-chip category-chip" data-poi-cat="${cat.id}">
                <i class="ti ${cat.icon}"></i>
                <span>${cat.label}</span>
            </button>
        `;
    });

    state.pois.favorites.forEach((fav, idx) => {
        html += `
            <button type="button" class="poi-chip" data-fav-idx="${idx}">
                <i class="ti ti-star-filled"></i>
                <span>${fav.name}</span>
            </button>
        `;
    });

    bar.innerHTML = html;
    syncFloatingControlsPosition();

    document.getElementById('chip-home').addEventListener('click', () => {
        if (state.pois.home) {
            openPlaceDetailSheet({
                coords: state.pois.home.coords,
                name: 'Rumah',
                sub: state.pois.home.sub,
                category: 'Alamat Rumah'
            });
        } else {
            openSearchForPOI('home');
        }
    });

    document.getElementById('chip-work').addEventListener('click', () => {
        if (state.pois.work) {
            openPlaceDetailSheet({
                coords: state.pois.work.coords,
                name: 'Pejabat',
                sub: state.pois.work.sub,
                category: 'Alamat Pejabat'
            });
        } else {
            openSearchForPOI('work');
        }
    });

    bar.querySelectorAll('[data-poi-cat]').forEach(btn => {
        btn.addEventListener('click', () => {
            const cat = NEARBY_POI_CATEGORIES.find(c => c.id === btn.dataset.poiCat);
            if (cat) openSearchWithCategory(cat);
        });
    });

    bar.querySelectorAll('[data-fav-idx]').forEach(btn => {
        btn.addEventListener('click', () => {
            const fav = state.pois.favorites[Number(btn.dataset.favIdx)];
            if (fav) {
                openPlaceDetailSheet({
                    coords: fav.coords,
                    name: fav.name,
                    sub: fav.sub,
                    category: 'Lokasi Tersimpan'
                });
            }
        });
    });
}

function renderOverlayCategoryBar() {
    const bar = document.getElementById('overlay-category-bar');
    bar.innerHTML = NEARBY_POI_CATEGORIES.map(cat => `
        <button type="button" class="poi-chip category-chip" data-ov-cat="${cat.id}">
            <i class="ti ${cat.icon}"></i>
            <span>${cat.label}</span>
        </button>
    `).join('');

    bar.querySelectorAll('[data-ov-cat]').forEach(btn => {
        btn.addEventListener('click', () => {
            const cat = NEARBY_POI_CATEGORIES.find(c => c.id === btn.dataset.ovCat);
            if (cat) {
                overlayInput.value = cat.label;
                clearOverlayBtn.style.display = 'flex';
                searchPhotonCategory(cat);
            }
        });
    });
}

function openSearchWithCategory(cat) {
    state.assigningPoiType = null;
    document.getElementById('assign-banner').classList.remove('active');
    document.body.classList.add('search-open');
    overlayInput.value = cat.label;
    clearOverlayBtn.style.display = 'flex';
    searchPhotonCategory(cat);
}

function openSearchForPOI(type) {
    state.assigningPoiType = type;
    document.body.classList.add('search-open');
    const banner = document.getElementById('assign-banner');
    const text = document.getElementById('assign-banner-text');
    banner.classList.add('active');
    text.textContent = type === 'home' ? 'Tetapkan lokasi untuk Rumah' : 'Tetapkan lokasi untuk Pejabat';
    renderOverlayDefaultList();
    setTimeout(() => overlayInput.focus(), 50);
}

document.getElementById('use-gps-for-poi-btn').addEventListener('click', () => {
    const coords = state.userLocation || [map.getCenter().lng, map.getCenter().lat];
    const type = state.assigningPoiType;
    if (!type) return;

    state.pois[type] = {
        name: type === 'home' ? 'Rumah' : 'Pejabat',
        sub: `${coords[1].toFixed(5)}, ${coords[0].toFixed(5)}`,
        coords
    };
    persistPOIs();
    closeAndResetSearch();
    showToast(type === 'home' ? 'Lokasi Rumah disimpan!' : 'Lokasi Pejabat disimpan!');
});

document.getElementById('save-poi-btn').addEventListener('click', () => {
    if (!state.destination) return;
    const existIdx = state.pois.favorites.findIndex(f => f.name === state.destName);
    if (existIdx >= 0) {
        state.pois.favorites.splice(existIdx, 1);
        showToast('Dipadam dari lokasi tersimpan');
    } else {
        state.pois.favorites.unshift({
            name: state.destName,
            sub: state.destSub || 'Lokasi Tersimpan',
            coords: state.destination
        });
        showToast('Disimpan ke lokasi kegemaran');
    }
    persistPOIs();
});

function updateSaveStarButton() {
    const btn = document.getElementById('save-poi-btn');
    if (!state.destination) {
        btn.classList.remove('active', 'saved');
        return;
    }
    btn.classList.add('active');
    const isSaved = state.pois.favorites.some(f => f.name === state.destName);
    btn.classList.toggle('saved', isSaved);
    btn.innerHTML = `<i class="ti ${isSaved ? 'ti-star-filled' : 'ti-star'}"></i>`;
}

// =========================================================================
// 8. FUNGSI LAPORAN JALAN RAYA
// =========================================================================
function initReportModal() {
    const grid = document.getElementById('report-grid');
    grid.innerHTML = REPORT_TYPES.map(r => `
        <button type="button" class="report-type-btn" data-report-type="${r.id}">
            <div class="report-icon-circle type-${r.id}">
                <i class="ti ${r.icon}"></i>
            </div>
            <span class="report-label">${r.label}</span>
        </button>
    `).join('');

    grid.querySelectorAll('.report-type-btn').forEach(btn => {
        btn.addEventListener('click', () => openReportConfirmation(btn.dataset.reportType));
    });
}
initReportModal();

function resetReportModalView() {
    state.pendingReportType = null;
    document.getElementById('report-modal-title').textContent = 'Lapor Keadaan Jalan';
    document.getElementById('report-grid').style.display = 'grid';
    document.getElementById('report-confirm-box').classList.remove('active');
}

function openReportConfirmation(typeId) {
    const meta = REPORT_TYPES.find(r => r.id === typeId);
    if (!meta) return;

    state.pendingReportType = typeId;
    document.getElementById('report-modal-title').textContent = 'Sahkan Laporan';
    document.getElementById('report-grid').style.display = 'none';

    const iconLarge = document.getElementById('confirm-icon-large');
    iconLarge.style.color = meta.color;
    iconLarge.innerHTML = `<i class="ti ${meta.icon}"></i>`;

    document.getElementById('confirm-question-text').textContent = `Anda ingin melaporkan ${meta.label}?`;
    document.getElementById('report-confirm-box').classList.add('active');
}

document.getElementById('open-report-btn').addEventListener('click', () => {
    resetReportModalView();
    document.getElementById('report-modal').classList.add('active');
});

document.getElementById('close-report-btn').addEventListener('click', () => {
    document.getElementById('report-modal').classList.remove('active');
    resetReportModalView();
});

document.getElementById('confirm-cancel-btn').addEventListener('click', resetReportModalView);

document.getElementById('confirm-submit-btn').addEventListener('click', () => {
    if (!state.pendingReportType) return;
    const typeToSend = state.pendingReportType;
    document.getElementById('report-modal').classList.remove('active');
    resetReportModalView();
    submitTrafficReport(typeToSend);
});

document.getElementById('report-modal').addEventListener('click', (e) => {
    if (e.target.id === 'report-modal') {
        document.getElementById('report-modal').classList.remove('active');
        resetReportModalView();
    }
});

function subscribeTrafficReports() {
    const q = query(collection(db, 'reports'), orderBy('createdAt', 'desc'));
    onSnapshot(q, (snapshot) => {
        const now = Date.now();
        const activeReports = [];

        snapshot.forEach((docSnap) => {
            const data = docSnap.data();
            if (data.createdAt && (now - data.createdAt) < CONFIG.reportExpiryMs && Array.isArray(data.coords)) {
                activeReports.push({
                    id: docSnap.id,
                    type: data.type,
                    coords: data.coords,
                    createdAt: data.createdAt
                });
            }
        });

        state.reports = activeReports;
        renderReportMarkers();
    });
}

async function submitTrafficReport(typeId) {
    const coords = state.userLocation || [map.getCenter().lng, map.getCenter().lat];
    const meta = REPORT_TYPES.find(r => r.id === typeId);

    try {
        const docRef = await addDoc(collection(db, 'reports'), {
            type: typeId,
            coords,
            createdAt: Date.now(),
            reportedBy: DEVICE_UID
        });
        state.promptedReportIds.add(docRef.id);
        showToast(`Laporan "${meta ? meta.label : typeId}" dihantar!`);
    } catch {
        showToast('Gagal menghantar laporan. Semak internet.');
    }
}

async function keepTrafficReport(reportId) {
    try {
        await updateDoc(doc(db, 'reports', reportId), { createdAt: Date.now() });
        showToast('Terima kasih! Laporan dikekalkan.');
    } catch {
        showToast('Laporan dikekalkan.');
    }
}

async function removeTrafficReport(reportId, customToast = 'Laporan telah dipadam') {
    try {
        await deleteDoc(doc(db, 'reports', reportId));
        showToast(customToast);
    } catch {
        showToast('Gagal memadam laporan');
    }
}

function isReportOnActiveRoute(reportCoords) {
    if (!state.isNavigating || !state.routes.length) return false;
    const route = state.routes[state.selectedRouteIdx];
    if (!route || !Array.isArray(route.decodedCoords) || route.decodedCoords.length < 2) return false;

    const coords = route.decodedCoords;
    for (let i = 0; i < coords.length - 1; i++) {
        const proj = projectPointOnSegment(reportCoords, coords[i], coords[i + 1]);
        if (haversineKm(reportCoords, proj.point) * 1000 <= CONFIG.reportOnRouteMeters) return true;
    }
    return false;
}

function renderReportMarkers() {
    state.markers.reports.forEach(m => m.remove());
    state.markers.reports = [];

    if (!state.isNavigating || !state.routes.length) return;

    const reportsOnRoute = state.reports.filter(rep => isReportOnActiveRoute(rep.coords));

    reportsOnRoute.forEach(rep => {
        const meta = REPORT_TYPES.find(r => r.id === rep.type) || { label: 'Laporan', icon: 'ti-alert-triangle' };
        const minsAgo = Math.max(1, Math.round((Date.now() - rep.createdAt) / 60000));

        const el = document.createElement('div');
        el.className = `report-map-pin type-${rep.type}`;
        el.innerHTML = `<i class="ti ${meta.icon}"></i>`;

        const popupNode = document.createElement('div');
        popupNode.className = 'report-popup-box';
        popupNode.innerHTML = `
            <div class="report-popup-header">
                <div class="report-popup-icon"><i class="ti ${meta.icon}"></i></div>
                <span class="report-popup-title">${meta.label}</span>
            </div>
            <div class="report-popup-time">Dilaporkan ${minsAgo} min lalu</div>
            <button type="button" class="report-popup-delete-btn">
                <i class="ti ti-trash"></i>
                <span>Sudah Selesai / Padam</span>
            </button>
        `;

        popupNode.querySelector('.report-popup-delete-btn').addEventListener('click', () => removeTrafficReport(rep.id));

        const popup = new maplibregl.Popup({ offset: 22, closeButton: false }).setDOMContent(popupNode);
        const marker = new maplibregl.Marker({ element: el }).setLngLat(rep.coords).setPopup(popup).addTo(map);
        state.markers.reports.push(marker);
    });
}

function checkNearbyReportsDuringNav(userCoords) {
    if (!state.isNavigating || !state.routes.length) return;

    if (state.activeVerifyReport) {
        const distActive = haversineKm(userCoords, state.activeVerifyReport.coords) * 1000;
        if (distActive > CONFIG.reportProximityMeters + 120) hideReportVerifyToast();
        return;
    }

    for (const rep of state.reports) {
        if (state.promptedReportIds.has(rep.id) || !isReportOnActiveRoute(rep.coords)) continue;
        if (haversineKm(userCoords, rep.coords) * 1000 <= CONFIG.reportProximityMeters) {
            state.promptedReportIds.add(rep.id);
            showReportVerifyToast(rep);
            break;
        }
    }
}

function showReportVerifyToast(report) {
    const meta = REPORT_TYPES.find(r => r.id === report.type) || { label: 'Laporan', icon: 'ti-alert-triangle', color: '#2563eb' };
    state.activeVerifyReport = report;

    const toast = document.getElementById('report-verify-toast');
    const iconBox = document.getElementById('verify-toast-icon');
    iconBox.style.color = meta.color;
    iconBox.innerHTML = `<i class="ti ${meta.icon}"></i>`;
    document.getElementById('verify-toast-text').textContent = `Adakah ada lagi ${meta.label}?`;

    toast.classList.add('show');

    clearTimeout(toast._autoHideTimer);
    toast._autoHideTimer = setTimeout(hideReportVerifyToast, 15000);
}

function hideReportVerifyToast() {
    const toast = document.getElementById('report-verify-toast');
    clearTimeout(toast._autoHideTimer);
    toast.classList.remove('show');
    state.activeVerifyReport = null;
}

document.getElementById('verify-yes-btn').addEventListener('click', () => {
    const rep = state.activeVerifyReport;
    hideReportVerifyToast();
    if (rep) keepTrafficReport(rep.id);
});

document.getElementById('verify-no-btn').addEventListener('click', () => {
    const rep = state.activeVerifyReport;
    hideReportVerifyToast();
    if (rep) removeTrafficReport(rep.id, 'Laporan dipadam kerana tiada lagi');
});

// =========================================================================
// 9. PENJEJAKAN GPS SEBENAR & PENGESANAN HAD LAJU (MERAH JIKA LEBIH)
// =========================================================================
function parseMaxSpeedTag(rawTag, highwayType) {
    if (rawTag) {
        const str = String(rawTag).trim().toLowerCase();
        if (str.includes('mph')) {
            const num = parseFloat(str);
            if (!isNaN(num)) return Math.round(num * 1.60934);
        }
        const num = parseFloat(str);
        if (!isNaN(num) && num > 0) return Math.round(num);
    }

    const defaults = {
        motorway: 110,
        trunk: 90,
        primary: 80,
        secondary: 70,
        tertiary: 60,
        residential: 50,
        living_street: 30,
        service: 30
    };
    return defaults[highwayType] || CONFIG.defaultSpeedLimitKmh;
}

async function refreshRoadSpeedLimit(coords) {
    const now = Date.now();
    if (now - state.lastSpeedLimitQueryTime < CONFIG.speedLimitQueryIntervalMs) return;
    if (
        state.lastSpeedLimitQueryCoords &&
        haversineKm(state.lastSpeedLimitQueryCoords, coords) * 1000 < CONFIG.speedLimitQueryMinDistMeters
    ) {
        return;
    }

    state.lastSpeedLimitQueryTime = now;
    state.lastSpeedLimitQueryCoords = coords;

    const [lon, lat] = coords;
    const overpassQuery = `[out:json][timeout:5];way(around:28,${lat},${lon})["highway"];out tags 3;`;

    try {
        const res = await fetch(`${CONFIG.overpassUrl}?data=${encodeURIComponent(overpassQuery)}`);
        if (!res.ok) return;
        const data = await res.json();
        if (!data.elements || !data.elements.length) return;

        const withExplicit = data.elements.find(el => el.tags && el.tags.maxspeed);
        const targetWay = withExplicit || data.elements[0];
        const tags = targetWay.tags || {};

        state.currentSpeedLimitKmh = parseMaxSpeedTag(tags.maxspeed, tags.highway);
        updateSpeedometer(state.currentSpeedKmh);
    } catch {}
}

function updateSpeedometer(kmh) {
    const cleanSpeed = Math.max(0, Math.round(kmh));
    state.currentSpeedKmh = cleanSpeed;
    document.getElementById('speed-val').textContent = cleanSpeed;

    const pill = document.getElementById('speedometer-pill');
    const isOverspeed = cleanSpeed > state.currentSpeedLimitKmh;
    pill.classList.toggle('overspeed', isOverspeed);
}

function initLiveGPS() {
    if (!('geolocation' in navigator)) return;

    navigator.geolocation.watchPosition(
        (pos) => {
            const { longitude, latitude, accuracy, speed, heading } = pos.coords;
            const now = pos.timestamp || Date.now();
            const rawCoords = [longitude, latitude];
            const isFirstFix = !state.userLocation;

            if (!isFirstFix && accuracy && accuracy > 60) return;

            const movedMeters = isFirstFix ? Infinity : haversineKm(state.userLocation, rawCoords) * 1000;
            const isStationary = !isFirstFix && movedMeters < CONFIG.minMoveMeters && (!speed || speed < 1.1);

            if (isStationary) {
                updateSpeedometer(0);
                if (state.isNavigating) checkNearbyReportsDuringNav(rawCoords);
                return;
            }

            let kmh = 0;
            if (typeof speed === 'number' && !isNaN(speed) && speed >= 0) {
                kmh = speed * 3.6;
            } else if (!isFirstFix && state.lastTimestamp && now > state.lastTimestamp) {
                const sec = (now - state.lastTimestamp) / 1000;
                if (sec > 0) kmh = (movedMeters / sec) * 3.6;
            }
            updateSpeedometer(kmh < 2 ? 0 : kmh);
            refreshRoadSpeedLimit(rawCoords);

            if (typeof heading === 'number' && !isNaN(heading) && heading >= 0 && movedMeters >= CONFIG.minMoveMeters) {
                state.lastHeading = heading;
            } else if (!isFirstFix && movedMeters >= CONFIG.minMoveMeters) {
                state.lastHeading = computeBearing(state.userLocation, rawCoords);
            }

            state.userLocation = rawCoords;
            state.lastTimestamp = now;

            if (isFirstFix && !state.destination && !state.previewPlace) {
                updateGPSMarker(rawCoords, state.lastHeading);
                map.flyTo({ center: rawCoords, zoom: 15 });
                return;
            }

            if (state.isNavigating && state.routes.length > 0) {
                processNavigationProgress(rawCoords);
            } else {
                updateGPSMarker(rawCoords, 0);
            }
        },
        (err) => console.warn('GPS tidak tersedia:', err),
        { enableHighAccuracy: true, maximumAge: 1000, timeout: 8000 }
    );
}

function updateGPSMarker(coords, heading = 0) {
    if (!state.markers.gps) {
        const el = document.createElement('div');
        state.markers.gps = new maplibregl.Marker({
            element: el,
            rotationAlignment: 'map',
            pitchAlignment: 'viewport'
        }).setLngLat(coords).addTo(map);
    } else if (coords) {
        state.markers.gps.setLngLat(coords);
    }

    const el = state.markers.gps.getElement();
    if (state.isNavigating) {
        el.className = 'gps-nav-puck';
        el.innerHTML = `
            <svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
                <path d="M12 3l7.5 16.5l-7.5 -3.5l-7.5 3.5z" />
            </svg>
        `;
        state.markers.gps.setRotation(heading);
    } else {
        el.className = 'gps-blue-dot';
        el.innerHTML = '';
        state.markers.gps.setRotation(0);
    }
}

function evaluateRouteProgress(rawCoords, route) {
    const coords = route.decodedCoords;
    let bestDistMeters = Infinity;
    let bestSegIdx = 0;
    let bestDistAlongKm = 0;
    let nearestSegBearing = state.lastHeading;

    for (let i = 0; i < coords.length - 1; i++) {
        const a = coords[i];
        const b = coords[i + 1];
        const proj = projectPointOnSegment(rawCoords, a, b);
        const distMeters = haversineKm(rawCoords, proj.point) * 1000;

        if (distMeters < bestDistMeters) {
            bestDistMeters = distMeters;
            bestSegIdx = i;
            bestDistAlongKm = route.cumDistKm[i] + haversineKm(a, proj.point);
            nearestSegBearing = computeBearing(a, b);
        }
    }

    return { offRouteMeters: bestDistMeters, segIdx: bestSegIdx, distAlongKm: bestDistAlongKm, nearestSegBearing };
}

function projectPointOnSegment(p, a, b) {
    const ax = a[0], ay = a[1], bx = b[0], by = b[1], px = p[0], py = p[1];
    const dx = bx - ax, dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    if (lenSq === 0) return { point: a, t: 0 };
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
    return { point: [ax + t * dx, ay + t * dy], t };
}

function computeBearing(c1, c2) {
    const rad = d => d * Math.PI / 180;
    const deg = r => r * 180 / Math.PI;
    const lat1 = rad(c1[1]), lat2 = rad(c2[1]);
    const dLon = rad(c2[0] - c1[0]);
    const y = Math.sin(dLon) * Math.cos(lat2);
    const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
    return (deg(Math.atan2(y, x)) + 360) % 360;
}

// =========================================================================
// 10. CARIAN PHOTON, POI BERDEKATAN & SEJARAH
// =========================================================================
const searchForm = document.getElementById('search-form');
const overlayInput = document.getElementById('overlay-search-input');
const clearOverlayBtn = document.getElementById('overlay-clear-btn');
const suggestionsList = document.getElementById('suggestions-list');
let wordPauseTimer;
let lastSearchedTerm = '';
let searchAbortController = null;

function getSearchHistory() {
    try { return JSON.parse(localStorage.getItem(CONFIG.historyKey)) || []; }
    catch { return []; }
}

function saveSearchHistory(item) {
    let list = getSearchHistory().filter(h => h.name !== item.name);
    list.unshift(item);
    if (list.length > CONFIG.maxHistory) list = list.slice(0, CONFIG.maxHistory);
    try { localStorage.setItem(CONFIG.historyKey, JSON.stringify(list)); } catch {}
}

function handleLocationPick(coords, name, sub, category = 'Lokasi Terpilih', saveHistory = true) {
    if (state.assigningPoiType) {
        const type = state.assigningPoiType;
        state.pois[type] = {
            name: type === 'home' ? 'Rumah' : 'Pejabat',
            sub: sub || name,
            coords
        };
        persistPOIs();
        closeAndResetSearch();
        showToast(type === 'home' ? 'Lokasi Rumah disimpan!' : 'Lokasi Pejabat disimpan!');
        return;
    }

    closeAndResetSearch();
    resetActiveRouteState();
    openPlaceDetailSheet({ coords, name, sub, category, saveHistory });
}

function renderOverlayDefaultList() {
    const poiSection = document.getElementById('saved-poi-section');
    const historyHeader = document.getElementById('history-header');
    suggestionsList.innerHTML = '';

    if (!state.assigningPoiType) {
        let poiHtml = `<div class="section-label"><span>Lokasi Tersimpan</span></div><ul class="suggestions-list">`;

        poiHtml += `
            <li class="suggestion-item" id="ov-poi-home">
                <div class="suggestion-left">
                    <div class="suggestion-icon-box poi-highlight"><i class="ti ti-home"></i></div>
                    <div class="suggestion-text-wrap">
                        <span class="suggestion-name">Rumah</span>
                        <span class="suggestion-sub">${state.pois.home ? state.pois.home.sub : 'Ketik untuk tetapkan alamat rumah'}</span>
                    </div>
                </div>
                <button type="button" class="poi-action-btn" id="edit-home-btn">${state.pois.home ? 'Tukar' : 'Set'}</button>
            </li>
        `;

        poiHtml += `
            <li class="suggestion-item" id="ov-poi-work">
                <div class="suggestion-left">
                    <div class="suggestion-icon-box poi-highlight"><i class="ti ti-briefcase"></i></div>
                    <div class="suggestion-text-wrap">
                        <span class="suggestion-name">Pejabat</span>
                        <span class="suggestion-sub">${state.pois.work ? state.pois.work.sub : 'Ketik untuk tetapkan alamat pejabat'}</span>
                    </div>
                </div>
                <button type="button" class="poi-action-btn" id="edit-work-btn">${state.pois.work ? 'Tukar' : 'Set'}</button>
            </li>
        `;

        state.pois.favorites.forEach((fav, idx) => {
            poiHtml += `
                <li class="suggestion-item" data-ov-fav="${idx}">
                    <div class="suggestion-left">
                        <div class="suggestion-icon-box poi-highlight"><i class="ti ti-star-filled"></i></div>
                        <div class="suggestion-text-wrap">
                            <span class="suggestion-name">${fav.name}</span>
                            <span class="suggestion-sub">${fav.sub || 'Lokasi Tersimpan'}</span>
                        </div>
                    </div>
                    <button type="button" class="poi-action-btn delete" data-del-fav="${idx}">Padam</button>
                </li>
            `;
        });

        poiHtml += `</ul>`;
        poiSection.innerHTML = poiHtml;

        document.getElementById('ov-poi-home').addEventListener('click', () => {
            if (state.pois.home) handleLocationPick(state.pois.home.coords, 'Rumah', state.pois.home.sub, 'Alamat Rumah', false);
            else openSearchForPOI('home');
        });
        document.getElementById('edit-home-btn').addEventListener('click', (e) => {
            e.stopPropagation();
            openSearchForPOI('home');
        });

        document.getElementById('ov-poi-work').addEventListener('click', () => {
            if (state.pois.work) handleLocationPick(state.pois.work.coords, 'Pejabat', state.pois.work.sub, 'Alamat Pejabat', false);
            else openSearchForPOI('work');
        });
        document.getElementById('edit-work-btn').addEventListener('click', (e) => {
            e.stopPropagation();
            openSearchForPOI('work');
        });

        poiSection.querySelectorAll('[data-ov-fav]').forEach(el => {
            el.addEventListener('click', () => {
                const fav = state.pois.favorites[Number(el.dataset.ovFav)];
                if (fav) handleLocationPick(fav.coords, fav.name, fav.sub, 'Lokasi Tersimpan', false);
            });
        });

        poiSection.querySelectorAll('[data-del-fav]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                state.pois.favorites.splice(Number(btn.dataset.delFav), 1);
                persistPOIs();
                renderOverlayDefaultList();
            });
        });
    } else {
        poiSection.innerHTML = '';
    }

    const history = getSearchHistory();
    if (!history.length) {
        historyHeader.style.display = 'none';
        suggestionsList.innerHTML = `<li class="suggestion-status">Taip nama tempat di atas atau pilih kategori seperti Pam Minyak dan ATM.</li>`;
        return;
    }

    historyHeader.style.display = 'flex';
    history.forEach(item => {
        const li = document.createElement('li');
        li.className = 'suggestion-item';
        li.innerHTML = `
            <div class="suggestion-left">
                <div class="suggestion-icon-box"><i class="ti ti-history"></i></div>
                <div class="suggestion-text-wrap">
                    <span class="suggestion-name">${item.name}</span>
                    <span class="suggestion-sub">${item.sub || 'Sejarah Carian'}</span>
                </div>
            </div>
        `;
        li.addEventListener('click', () => handleLocationPick(item.coords, item.name, item.sub, 'Sejarah Carian', false));
        suggestionsList.appendChild(li);
    });
}

document.getElementById('clear-history-btn').addEventListener('click', () => {
    localStorage.removeItem(CONFIG.historyKey);
    renderOverlayDefaultList();
});

function closeAndResetSearch() {
    clearTimeout(wordPauseTimer);
    if (searchAbortController) searchAbortController.abort();
    state.assigningPoiType = null;
    document.getElementById('assign-banner').classList.remove('active');
    document.body.classList.remove('search-open');
    overlayInput.value = '';
    lastSearchedTerm = '';
    clearOverlayBtn.style.display = 'none';
    document.getElementById('saved-poi-section').innerHTML = '';
    document.getElementById('history-header').style.display = 'none';
    suggestionsList.innerHTML = '';
    overlayInput.blur();
}

document.getElementById('open-search-btn').addEventListener('click', () => {
    state.assigningPoiType = null;
    document.getElementById('assign-banner').classList.remove('active');
    document.body.classList.add('search-open');
    renderOverlayDefaultList();
    setTimeout(() => overlayInput.focus(), 50);
});

document.getElementById('close-search-btn').addEventListener('click', closeAndResetSearch);

clearOverlayBtn.addEventListener('click', () => {
    clearTimeout(wordPauseTimer);
    overlayInput.value = '';
    lastSearchedTerm = '';
    clearOverlayBtn.style.display = 'none';
    renderOverlayDefaultList();
    overlayInput.focus();
});

searchForm.addEventListener('submit', (e) => {
    e.preventDefault();
    clearTimeout(wordPauseTimer);
    const term = overlayInput.value.trim();
    if (term.length >= 2) {
        overlayInput.blur();
        searchPhotonWord(term);
    }
});

overlayInput.addEventListener('input', (e) => {
    const term = e.target.value.trim();
    clearOverlayBtn.style.display = term ? 'flex' : 'none';
    clearTimeout(wordPauseTimer);

    if (!term) { renderOverlayDefaultList(); return; }
    if (term.length < 3) return;

    wordPauseTimer = setTimeout(() => {
        if (term !== lastSearchedTerm) searchPhotonWord(term);
    }, 750);
});

async function searchPhotonWord(word) {
    lastSearchedTerm = word;
    if (searchAbortController) searchAbortController.abort();
    searchAbortController = new AbortController();

    document.getElementById('saved-poi-section').innerHTML = '';
    document.getElementById('history-header').style.display = 'none';
    suggestionsList.innerHTML = `<li class="suggestion-status">Mencari "${word}"...</li>`;

    const ref = state.userLocation || [map.getCenter().lng, map.getCenter().lat];
    const url = `${CONFIG.photonUrl}?q=${encodeURIComponent(word)}&lat=${ref[1]}&lon=${ref[0]}&limit=8`;

    try {
        const res = await fetch(url, { signal: searchAbortController.signal });
        if (!res.ok) throw new Error();
        const data = await res.json();
        renderSuggestions(data.features || [], 'Hasil Carian', 'ti-map-pin');
    } catch (err) {
        if (err.name === 'AbortError') return;
        suggestionsList.innerHTML = `<li class="suggestion-status">Gagal memuatkan hasil. Tekan "Cari" untuk cuba semula.</li>`;
    }
}

async function searchPhotonCategory(cat) {
    lastSearchedTerm = cat.label;
    if (searchAbortController) searchAbortController.abort();
    searchAbortController = new AbortController();

    document.getElementById('saved-poi-section').innerHTML = '';
    document.getElementById('history-header').style.display = 'none';
    suggestionsList.innerHTML = `<li class="suggestion-status">Mencari ${cat.label} berhampiran anda...</li>`;

    const ref = state.userLocation || [map.getCenter().lng, map.getCenter().lat];
    const [lon, lat] = ref;
    const maxRadiusKm = 15;

    const latDelta = maxRadiusKm / 111.32;
    const lonDelta = maxRadiusKm / (111.32 * Math.cos(lat * Math.PI / 180));
    const bbox = [
        (lon - lonDelta).toFixed(5),
        (lat - latDelta).toFixed(5),
        (lon + lonDelta).toFixed(5),
        (lat + latDelta).toFixed(5)
    ].join(',');

    const reverseUrl = `https://photon.komoot.io/reverse?lat=${lat}&lon=${lon}&radius=10&osm_tag=${encodeURIComponent(cat.osmTag)}&limit=15`;
    const bboxSearchUrl = `https://photon.komoot.io/api?q=${encodeURIComponent(cat.query)}&lat=${lat}&lon=${lon}&bbox=${bbox}&osm_tag=${encodeURIComponent(cat.osmTag)}&limit=15`;

    try {
        let res = await fetch(reverseUrl, { signal: searchAbortController.signal });
        let data = res.ok ? await res.json() : { features: [] };
        let features = data.features || [];

        if (!features.length) {
            res = await fetch(bboxSearchUrl, { signal: searchAbortController.signal });
            data = res.ok ? await res.json() : { features: [] };
            features = data.features || [];
        }

        const nearbySorted = features
            .map(feat => ({
                feat,
                distKm: haversineKm(ref, feat.geometry.coordinates)
            }))
            .filter(item => item.distKm <= maxRadiusKm)
            .sort((a, b) => a.distKm - b.distKm)
            .slice(0, 8)
            .map(item => item.feat);

        renderSuggestions(nearbySorted, cat.label, cat.icon);
    } catch (err) {
        if (err.name === 'AbortError') return;
        suggestionsList.innerHTML = `<li class="suggestion-status">Gagal memuatkan senarai ${cat.label}.</li>`;
    }
}

function renderSuggestions(features, defaultCategory = 'Lokasi Terpilih', iconClass = 'ti-map-pin') {
    suggestionsList.innerHTML = '';
    if (!features.length) {
        suggestionsList.innerHTML = `<li class="suggestion-status">Tiada lokasi ditemui berhampiran. Cuba perkataan lain.</li>`;
        return;
    }

    const ref = state.userLocation || [map.getCenter().lng, map.getCenter().lat];

    features.forEach(feat => {
        const p = feat.properties;
        const coords = feat.geometry.coordinates;
        const name = p.name || p.brand || p.operator || p.street || defaultCategory;
        const sub = [p.street, p.district, p.city, p.state].filter(Boolean).join(', ');
        const distKm = haversineKm(ref, coords);
        const distLabel = distKm < 1 ? `${Math.round(distKm * 1000)} m` : `${distKm.toFixed(1)} km`;

        const li = document.createElement('li');
        li.className = 'suggestion-item';
        li.innerHTML = `
            <div class="suggestion-left">
                <div class="suggestion-icon-box poi-highlight"><i class="ti ${iconClass}"></i></div>
                <div class="suggestion-text-wrap">
                    <span class="suggestion-name">${name}</span>
                    <span class="suggestion-sub">${sub || 'Peta OpenMapTiles'}</span>
                </div>
            </div>
            <span class="suggestion-dist-badge">${distLabel}</span>
        `;

        li.addEventListener('click', () => handleLocationPick(coords, name, sub, defaultCategory, true));
        suggestionsList.appendChild(li);
    });
}

// =========================================================================
// 11. PILIH DESTINASI, KIRA LALUAN & KAMERA LALUAN STABIL
// =========================================================================
async function selectDestination(coords, name, saveHistory = false, sub = '') {
    state.destination = coords;
    state.destName = name;
    state.destSub = sub;

    if (saveHistory) saveSearchHistory({ name, sub: sub || 'Pin Peta', coords });

    const labelEl = document.getElementById('sheet-search-label');
    labelEl.textContent = name;
    labelEl.classList.add('has-dest');
    document.getElementById('clear-dest-btn').classList.add('active');
    updateSaveStarButton();

    if (state.markers.dest) state.markers.dest.remove();
    state.markers.dest = new maplibregl.Marker({ color: '#ef4444' }).setLngLat(coords).addTo(map);

    await calculateRoutes(false);
}

async function calculateRoutes(isReroute = false) {
    const origin = state.userLocation || [map.getCenter().lng, map.getCenter().lat];
    const payload = {
        locations: [
            { lon: origin[0], lat: origin[1] },
            { lon: state.destination[0], lat: state.destination[1] }
        ],
        costing: state.mode,
        alternates: isReroute ? 0 : 2,
        directions_options: { units: 'kilometers', language: 'ms-MY' }
    };

    try {
        const res = await fetch(`${CONFIG.valhallaUrl}?json=${encodeURIComponent(JSON.stringify(payload))}`);
        if (!res.ok) throw new Error();
        const data = await res.json();

        state.routes = [data.trip];
        if (!isReroute && data.alternates) {
            data.alternates.forEach(a => state.routes.push(a.trip));
        }

        state.routes.forEach(r => {
            r.decodedCoords = decodePolyline(r.legs[0].shape, 6);
            r.cumDistKm = [0];
            for (let i = 1; i < r.decodedCoords.length; i++) {
                r.cumDistKm.push(r.cumDistKm[i - 1] + haversineKm(r.decodedCoords[i - 1], r.decodedCoords[i]));
            }
            r.totalPolyKm = r.cumDistKm[r.cumDistKm.length - 1] || 0.001;
        });

        state.currentStepIdx = 0;

        if (!isReroute) {
            renderRouteCards();
            document.getElementById('sheet-route-content').classList.add('active');
            document.body.classList.add('has-route');

            requestAnimationFrame(() => {
                syncFloatingControlsPosition();
                selectRoute(0, true);
            });
        } else {
            selectRoute(0, false);
        }
    } catch {
        if (!isReroute) showToast('Laluan tidak ditemui. Cuba lokasi lain.');
    }
}

function renderRouteCards() {
    const container = document.getElementById('route-cards');
    container.innerHTML = '';

    state.routes.forEach((route, idx) => {
        const summary = route.summary;
        let via = 'Laluan Utama';
        let maxLen = 0;
        route.legs[0].maneuvers.forEach(m => {
            if (m.street_names && m.street_names.length && m.length > maxLen) {
                maxLen = m.length;
                via = m.street_names[0];
            }
        });

        const card = document.createElement('div');
        card.className = `route-card ${idx === state.selectedRouteIdx ? 'selected' : ''}`;
        card.innerHTML = `
            <div>
                <div class="route-card-title">${idx === 0 ? 'Laluan Terpantas' : 'Alternatif ' + idx}</div>
                <div class="route-card-via">Melalui ${via}</div>
            </div>
            <div class="route-card-metrics">
                <div class="route-card-time">${formatDuration(summary.time)}</div>
                <div class="route-card-dist">${summary.length.toFixed(1)} km</div>
            </div>
        `;
        card.addEventListener('click', () => {
            if (state.selectedRouteIdx === idx) return;
            container.querySelectorAll('.route-card').forEach((c, i) => {
                c.classList.toggle('selected', i === idx);
            });
            selectRoute(idx, true);
        });
        container.appendChild(card);
    });
}

function fitAllRoutesInView() {
    if (!state.routes.length) return;

    const bounds = new maplibregl.LngLatBounds();
    if (state.userLocation) bounds.extend(state.userLocation);
    if (state.destination) bounds.extend(state.destination);

    state.routes.forEach(r => {
        if (Array.isArray(r.decodedCoords)) {
            r.decodedCoords.forEach(c => bounds.extend(c));
        }
    });

    if (bounds.isEmpty()) return;

    const sheetH = getActiveBottomSheetHeight();
    map.fitBounds(bounds, {
        padding: {
            top: 64,
            bottom: sheetH + 44,
            left: 44,
            right: 44
        },
        maxZoom: 15.8,
        bearing: 0,
        pitch: 0,
        duration: 550
    });
}

function selectRoute(idx, fitView = true) {
    state.selectedRouteIdx = idx;
    const active = state.routes[idx];
    if (!active || !map.getSource('active-route')) return;

    setRouteProgressColor(0);
    map.getSource('active-route').setData({
        type: 'Feature',
        geometry: { type: 'LineString', coordinates: active.decodedCoords }
    });

    if (map.getSource('alt-routes')) {
        if (!state.isNavigating) {
            const alts = state.routes.filter((_, i) => i !== idx).map(r => ({
                type: 'Feature',
                geometry: { type: 'LineString', coordinates: r.decodedCoords }
            }));
            map.getSource('alt-routes').setData({ type: 'FeatureCollection', features: alts });
        } else {
            map.getSource('alt-routes').setData(emptyGeoJSON());
        }
    }

    renderReportMarkers();

    if (fitView && !state.isNavigating) {
        fitAllRoutesInView();
    }
}

// =========================================================================
// 12. MOD NAVIGASI BELOK-DEMI-BELOK
// =========================================================================
document.getElementById('start-nav-btn').addEventListener('click', () => {
    if (!state.routes.length) return;
    state.isNavigating = true;
    state.currentStepIdx = 0;

    requestScreenWakeLock();
    updateSpeedometer(state.currentSpeedKmh);
    document.body.classList.add('is-navigating');
    document.getElementById('bottom-sheet').classList.add('sheet-hidden');

    if (map.getSource('alt-routes')) map.getSource('alt-routes').setData(emptyGeoJSON());
    renderReportMarkers();

    const activeRoute = state.routes[state.selectedRouteIdx];
    const startPos = state.userLocation || activeRoute.decodedCoords[0];

    if (activeRoute.decodedCoords.length >= 2 && state.currentSpeedKmh < 2) {
        state.lastHeading = computeBearing(activeRoute.decodedCoords[0], activeRoute.decodedCoords[1]);
    }

    const totalKm = activeRoute.summary.length;
    const totalSec = activeRoute.summary.time;
    const eta = new Date(Date.now() + totalSec * 1000).toLocaleTimeString('ms-MY', { hour: '2-digit', minute: '2-digit' });
    document.getElementById('nav-eta-clock').textContent = eta;
    document.getElementById('nav-remaining-summary').textContent = `${formatDuration(totalSec)} • ${totalKm.toFixed(1)} km lagi`;

    processNavigationProgress(startPos);
});

function stopNavigation() {
    state.isNavigating = false;
    state.isRerouting = false;

    releaseScreenWakeLock();
    document.body.classList.remove('is-navigating');
    document.getElementById('bottom-sheet').classList.remove('sheet-hidden');

    hideReportVerifyToast();
    renderReportMarkers();

    const currentPos = state.userLocation || (state.markers.gps ? state.markers.gps.getLngLat().toArray() : null);
    if (currentPos) updateGPSMarker(currentPos, 0);

    map.stop();
    map.jumpTo({ pitch: 0, bearing: 0 });

    requestAnimationFrame(() => {
        syncFloatingControlsPosition();
        if (state.routes.length > 0) selectRoute(state.selectedRouteIdx, true);
    });
}

document.getElementById('exit-nav-btn').addEventListener('click', stopNavigation);

async function processNavigationProgress(rawUserCoords) {
    const route = state.routes[state.selectedRouteIdx];
    const progress = evaluateRouteProgress(rawUserCoords, route);

    checkNearbyReportsDuringNav(rawUserCoords);

    const activeHeading = (state.currentSpeedKmh >= 3 || progress.offRouteMeters > 20)
        ? state.lastHeading
        : progress.nearestSegBearing;

    updateGPSMarker(rawUserCoords, activeHeading);
    map.easeTo({
        center: rawUserCoords,
        bearing: activeHeading,
        zoom: 17.5,
        pitch: 50,
        padding: { top: 0, bottom: 0, left: 0, right: 0 },
        duration: 450
    });

    if (progress.offRouteMeters > CONFIG.rerouteThresholdMeters && !state.isRerouting) {
        state.isRerouting = true;
        document.getElementById('nav-street-name').textContent = 'Tersasar • Mengira semula laluan...';
        await calculateRoutes(true);
        state.isRerouting = false;
        return;
    }

    const progressRatio = Math.min(1, Math.max(0, progress.distAlongKm / route.totalPolyKm));
    setRouteProgressColor(progressRatio);

    const distToDestMeters = haversineKm(rawUserCoords, state.destination) * 1000;
    if (distToDestMeters < 25) {
        showToast('Anda telah tiba di destinasi!');
        stopNavigation();
        return;
    }

    const maneuvers = route.legs[0].maneuvers;
    while (
        state.currentStepIdx < maneuvers.length - 1 &&
        progress.segIdx >= maneuvers[state.currentStepIdx + 1].begin_shape_index
    ) {
        state.currentStepIdx++;
    }

    const step = maneuvers[state.currentStepIdx] || maneuvers[maneuvers.length - 1];
    const nextStep = maneuvers[state.currentStepIdx + 1] || step;

    const nextIdx = Math.min(route.decodedCoords.length - 1, nextStep.begin_shape_index);
    const distToTurnKm = Math.max(0, route.cumDistKm[nextIdx] - progress.distAlongKm);
    const distMeters = distToTurnKm * 1000;

    const distLabel = distMeters >= 1000
        ? `${(distMeters / 1000).toFixed(1)} km`
        : `${Math.max(10, Math.round(distMeters / 10) * 10)} m`;

    const malayInfo = getMalayManeuver(nextStep);

    document.getElementById('nav-step-dist').textContent = distLabel;
    document.getElementById('nav-street-name').textContent = malayInfo.title;
    document.getElementById('nav-turn-icon').innerHTML = `<i class="ti ${malayInfo.icon}"></i>`;

    const remainingFactor = 1 - progressRatio;
    const remKm = route.summary.length * remainingFactor;
    const remSeconds = route.summary.time * remainingFactor;
    const eta = new Date(Date.now() + remSeconds * 1000).toLocaleTimeString('ms-MY', { hour: '2-digit', minute: '2-digit' });

    document.getElementById('nav-eta-clock').textContent = eta;
    document.getElementById('nav-remaining-summary').textContent = `${formatDuration(remSeconds)} • ${remKm.toFixed(1)} km lagi`;
}

function getMalayManeuver(step) {
    const street = (step.street_names && step.street_names.length) ? step.street_names.join(' / ') : '';
    const t = step.type;
    let action = 'Terus ke hadapan';
    let icon = NAV_ICONS.straight;

    if ([1, 2, 3].includes(t)) {
        action = 'Mulakan perjalanan';
        icon = NAV_ICONS.straight;
    } else if ([4, 5, 6].includes(t)) {
        action = 'Anda telah tiba di destinasi';
        icon = NAV_ICONS.flag;
    } else if ([7, 8].includes(t)) {
        action = 'Teruskan perjalanan';
        icon = NAV_ICONS.straight;
    } else if (t === 9) {
        action = 'Belok sedikit ke kanan';
        icon = NAV_ICONS.slightRight;
    } else if (t === 10) {
        action = 'Belok kanan';
        icon = NAV_ICONS.right;
    } else if (t === 11) {
        action = 'Belok tajam ke kanan';
        icon = NAV_ICONS.sharpRight;
    } else if ([12, 13].includes(t)) {
        action = 'Buat pusingan U';
        icon = NAV_ICONS.uturn;
    } else if (t === 14) {
        action = 'Belok tajam ke kiri';
        icon = NAV_ICONS.sharpLeft;
    } else if (t === 15) {
        action = 'Belok kiri';
        icon = NAV_ICONS.left;
    } else if (t === 16) {
        action = 'Belok sedikit ke kiri';
        icon = NAV_ICONS.slightLeft;
    } else if ([18, 20].includes(t)) {
        action = 'Ambil susur kanan';
        icon = NAV_ICONS.rampRight;
    } else if ([17, 19, 21].includes(t)) {
        action = 'Ambil susur kiri';
        icon = NAV_ICONS.rampLeft;
    } else if (t === 23) {
        action = 'Ikut cabang kanan';
        icon = NAV_ICONS.forkRight;
    } else if ([22, 24].includes(t)) {
        action = 'Ikut cabang kiri';
        icon = NAV_ICONS.forkLeft;
    } else if (t === 25) {
        action = 'Gabung ke laluan utama';
        icon = NAV_ICONS.mergeLeft;
    } else if ([26, 27].includes(t)) {
        const exitNum = step.roundabout_exit_count ? `keluar simpang ke-${step.roundabout_exit_count}` : 'terus';
        action = `Masuk bulatan dan ${exitNum}`;
        icon = NAV_ICONS.roundabout;
    } else if (t === 28) {
        action = 'Gabung ke kanan';
        icon = NAV_ICONS.mergeRight;
    } else if (t === 29) {
        action = 'Gabung ke kiri';
        icon = NAV_ICONS.mergeLeft;
    }

    return { title: street ? `${action} ke ${street}` : action, icon };
}

// =========================================================================
// 13. KAWALAN TAMBAHAN & UTILITI MATEMATIK
// =========================================================================
function resetActiveRouteState() {
    state.destination = null;
    state.destName = '';
    state.destSub = '';
    state.routes = [];

    const labelEl = document.getElementById('sheet-search-label');
    labelEl.textContent = 'Ke mana anda ingin pergi?';
    labelEl.classList.remove('has-dest');

    document.getElementById('clear-dest-btn').classList.remove('active');
    document.getElementById('sheet-route-content').classList.remove('active');
    document.body.classList.remove('has-route');
    updateSaveStarButton();

    setRouteProgressColor(0);
    if (map.getSource('active-route')) map.getSource('active-route').setData(emptyGeoJSON());
    if (map.getSource('alt-routes')) map.getSource('alt-routes').setData(emptyGeoJSON());
    renderReportMarkers();
}

document.querySelectorAll('.mode-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        document.querySelectorAll('.mode-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        state.mode = btn.dataset.mode;
        if (state.destination) calculateRoutes(false);
    });
});

document.getElementById('clear-dest-btn').addEventListener('click', () => {
    if (state.markers.dest) {
        state.markers.dest.remove();
        state.markers.dest = null;
    }
    resetActiveRouteState();
    syncFloatingControlsPosition();
});

document.getElementById('locate-me-btn').addEventListener('click', () => {
    if (state.userLocation) {
        map.flyTo({
            center: state.userLocation,
            zoom: state.isNavigating ? 17.5 : 16,
            bearing: state.isNavigating ? state.lastHeading : 0,
            pitch: state.isNavigating ? 50 : 0,
            padding: { top: 0, bottom: 0, left: 0, right: 0 }
        });
    } else {
        navigator.geolocation.getCurrentPosition(pos => {
            const c = [pos.coords.longitude, pos.coords.latitude];
            state.userLocation = c;
            updateGPSMarker(c, 0);
            map.flyTo({ center: c, zoom: 16, padding: { top: 0, bottom: 0, left: 0, right: 0 } });
        });
    }
});

function haversineKm(c1, c2) {
    const rad = d => d * Math.PI / 180;
    const dLat = rad(c2[1] - c1[1]), dLon = rad(c2[0] - c1[0]);
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(c1[1])) * Math.cos(rad(c2[1])) * Math.sin(dLon / 2) ** 2;
    return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function decodePolyline(str, precision = 6) {
    let i = 0, lat = 0, lng = 0, coords = [], shift = 0, res = 0, byte = null;
    const factor = Math.pow(10, precision);
    while (i < str.length) {
        byte = null; shift = 0; res = 0;
        do { byte = str.charCodeAt(i++) - 63; res |= (byte & 0x1f) << shift; shift += 5; } while (byte >= 0x20);
        lat += ((res & 1) ? ~(res >> 1) : (res >> 1));
        shift = 0; res = 0;
        do { byte = str.charCodeAt(i++) - 63; res |= (byte & 0x1f) << shift; shift += 5; } while (byte >= 0x20);
        lng += ((res & 1) ? ~(res >> 1) : (res >> 1));
        coords.push([lng / factor, lat / factor]);
    }
    return coords;
}
