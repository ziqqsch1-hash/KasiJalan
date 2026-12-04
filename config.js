import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { getFirestore } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

// =========================================================================
// 1. INISIALISASI FIREBASE FIRESTORE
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
export const db = getFirestore(firebaseApp);

export const DEVICE_UID = (() => {
    let uid = localStorage.getItem('petanav_device_uid');
    if (!uid) {
        uid = 'usr_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 9);
        localStorage.setItem('petanav_device_uid', uid);
    }
    return uid;
})();

// =========================================================================
// 2. KONFIGURASI, GAYA PETA & PEMALAR IKON
// =========================================================================
export const CONFIG = {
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
    voiceKey: 'petanav_voice_enabled_v1',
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

export const OPENMAPTILES_STYLES = {
    day: 'https://tiles.openfreemap.org/styles/liberty',
    night: 'https://tiles.openfreemap.org/styles/fiord'
};

export const NEARBY_POI_CATEGORIES = [
    { id: 'fuel', label: 'Pam Minyak', query: 'petrol station', osmTag: 'amenity:fuel', icon: 'ti-gas-station' },
    { id: 'atm', label: 'ATM', query: 'atm', osmTag: 'amenity:atm', icon: 'ti-cash-banknote' },
    { id: 'mosque', label: 'Surau / Masjid', query: 'mosque', osmTag: 'amenity:place_of_worship', icon: 'ti-building-mosque' },
    { id: 'food', label: 'Kedai Makan', query: 'restaurant', osmTag: 'amenity:restaurant', icon: 'ti-tools-kitchen-2' },
    { id: 'pharmacy', label: 'Farmasi', query: 'pharmacy', osmTag: 'amenity:pharmacy', icon: 'ti-first-aid-kit' }
];

export const REPORT_TYPES = [
    { id: 'police', label: 'Polis / Sekatan', icon: 'ti-shield-exclamation', color: '#2563eb' },
    { id: 'accident', label: 'Kemalangan', icon: 'ti-car-crash', color: '#ef4444' },
    { id: 'traffic', label: 'Kesesakan', icon: 'ti-traffic-cone', color: '#f59e0b' },
    { id: 'flood', label: 'Banjir', icon: 'ti-ripple', color: '#0284c7' },
    { id: 'hazard', label: 'Bahaya / Rosak', icon: 'ti-alert-triangle', color: '#d97706' },
    { id: 'roadwork', label: 'Kerja Jalan', icon: 'ti-barrier-block', color: '#ea580c' },
    { id: 'camera', label: 'Kamera AES', icon: 'ti-radar', color: '#475569' }
];

export const NAV_ICONS = {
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
// 3. STATE APLIKASI GLOBAL
// =========================================================================
export const state = {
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
    voiceEnabled: localStorage.getItem(CONFIG.voiceKey) !== 'false',
    lastSpokenStepIdx: -1,
    lastSpokenStage: '',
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

// =========================================================================
// 4. ENJIN ARAHAN SUARA (WEB SPEECH API)
// =========================================================================
let cachedVoice = null;

function resolveMalayVoice() {
    if (!('speechSynthesis' in window)) return null;
    const voices = window.speechSynthesis.getVoices();
    if (!voices.length) return null;

    return (
        voices.find(v => v.lang.toLowerCase().startsWith('ms')) ||
        voices.find(v => v.lang.toLowerCase().startsWith('id')) ||
        null
    );
}

if ('speechSynthesis' in window) {
    window.speechSynthesis.onvoiceschanged = () => {
        cachedVoice = resolveMalayVoice();
    };
}

export function speakVoice(text, interrupt = true) {
    if (!state.voiceEnabled || !text || !('speechSynthesis' in window)) return;

    try {
        if (interrupt) window.speechSynthesis.cancel();

        const utter = new SpeechSynthesisUtterance(text);
        if (!cachedVoice) cachedVoice = resolveMalayVoice();

        if (cachedVoice) {
            utter.voice = cachedVoice;
            utter.lang = cachedVoice.lang;
        } else {
            utter.lang = 'ms-MY';
        }

        utter.rate = 1.02;
        utter.pitch = 1.0;
        window.speechSynthesis.speak(utter);
    } catch {}
}

export function stopVoice() {
    if ('speechSynthesis' in window) {
        try {
            window.speechSynthesis.cancel();
        } catch {}
    }
}

export function resetVoiceProgress() {
    state.lastSpokenStepIdx = -1;
    state.lastSpokenStage = '';
    stopVoice();
}

// =========================================================================
// 5. UTILITI MATEMATIK, GEOJSON & ARAHAN MANEUVER
// =========================================================================
export function isNightTime() {
    const hour = new Date().getHours();
    return hour >= CONFIG.nightStartHour || hour < CONFIG.nightEndHour;
}

export function emptyGeoJSON() {
    return { type: 'FeatureCollection', features: [] };
}

export function formatDuration(seconds) {
    const mins = Math.max(1, Math.round(seconds / 60));
    return mins >= 60 ? `${Math.floor(mins / 60)}j ${mins % 60}m` : `${mins} min`;
}

export function showToast(msg) {
    const el = document.getElementById('toast-msg');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(el._timer);
    el._timer = setTimeout(() => el.classList.remove('show'), 2600);
}

export function haversineKm(c1, c2) {
    const rad = d => d * Math.PI / 180;
    const dLat = rad(c2[1] - c1[1]), dLon = rad(c2[0] - c1[0]);
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(c1[1])) * Math.cos(rad(c2[1])) * Math.sin(dLon / 2) ** 2;
    return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function computeBearing(c1, c2) {
    const rad = d => d * Math.PI / 180;
    const deg = r => r * 180 / Math.PI;
    const lat1 = rad(c1[1]), lat2 = rad(c2[1]);
    const dLon = rad(c2[0] - c1[0]);
    const y = Math.sin(dLon) * Math.cos(lat2);
    const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
    return (deg(Math.atan2(y, x)) + 360) % 360;
}

export function projectPointOnSegment(p, a, b) {
    const ax = a[0], ay = a[1], bx = b[0], by = b[1], px = p[0], py = p[1];
    const dx = bx - ax, dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    if (lenSq === 0) return { point: a, t: 0 };
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
    return { point: [ax + t * dx, ay + t * dy], t };
}

export function decodePolyline(str, precision = 6) {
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

export function parseMaxSpeedTag(rawTag, highwayType) {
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

export function getMalayManeuver(step) {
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
