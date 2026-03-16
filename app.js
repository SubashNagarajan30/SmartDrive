// app.js — SafePath Application Logic

let map, startMarker, endMarker, routingControl, riskRoutingControl;
let riskRouteLayer = null;
let startCoords = null, endCoords = null;
let safetyMarkers = [];
let amenityLayerGroup = null; // LayerGroup for zoom-based visibility
let clickStep = 'start'; // auto-alternate: 'start' then 'end'
let amenityData = {}; // stored per-category for tab switching
let activeTab = 'hospital';

// ── Init ──
window.addEventListener('DOMContentLoaded', () => {
    // Splash screen fade
    const splash = document.getElementById('splash-screen');
    if (splash) {
        setTimeout(() => {
            splash.classList.add('fade-out');
            setTimeout(() => { splash.style.display = 'none'; }, 800);
        }, 2500);
    }

    // Map
    map = L.map('map', { zoomControl: true }).setView([20.5937, 78.9629], 5);
    L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', {
        attribution: '&copy; <a href="https://carto.com/">CARTO</a> &copy; <a href="https://www.openstreetmap.org/copyright">OSM</a>',
        maxZoom: 20,
        subdomains: 'abcd'
    }).addTo(map);

    // Auto-alternate: 1st click = start, 2nd click = end
    map.on('click', function (e) {
        if (clickStep === 'start') {
            setStartPoint(e.latlng.lat, e.latlng.lng);
            clickStep = 'end';
        } else {
            setEndPoint(e.latlng.lat, e.latlng.lng);
            clickStep = 'start';
        }
    });

    // Zoom-based icon visibility
    map.on('zoomend', function () {
        if (!amenityLayerGroup) return;
        if (map.getZoom() >= 10) {
            if (!map.hasLayer(amenityLayerGroup)) map.addLayer(amenityLayerGroup);
        } else {
            if (map.hasLayer(amenityLayerGroup)) map.removeLayer(amenityLayerGroup);
        }
    });

    // Auth init
    initLogin();
});

// ── Custom Icons (styled circular markers) ──
function makeIcon(emoji, bg, border) {
    return L.divIcon({
        html: `<div style="
            width:36px;height:36px;border-radius:50%;
            background:${bg};border:2.5px solid ${border};
            display:flex;align-items:center;justify-content:center;
            font-size:18px;line-height:1;
            box-shadow:0 3px 10px rgba(0,0,0,0.25);
            transition:transform 0.2s;
        ">${emoji}</div>`,
        className: 'safety-icon',
        iconSize: [36, 36],
        iconAnchor: [18, 18],
        popupAnchor: [0, -20]
    });
}
const hospitalIcon = makeIcon('🏥', '#e8f5e9', '#2e7d32');
const policeIcon   = makeIcon('🚔', '#e3f2fd', '#1565c0');
const fuelIcon     = makeIcon('⛽', '#fff3e0', '#e65100');
const cngIcon      = makeIcon('🔋', '#e8eaf6', '#283593');
const crimeIcon    = makeIcon('⚠️', '#ffebee', '#c62828');

// ── Set Points (also fills text box + place details card) ──
function setStartPoint(lat, lng) {
    startCoords = [lat, lng];
    if (startMarker) map.removeLayer(startMarker);
    startMarker = L.marker([lat, lng]).addTo(map).bindPopup('📍 Start').openPopup();
    fillPointInfo('start', lat, lng);
}
function setEndPoint(lat, lng) {
    endCoords = [lat, lng];
    if (endMarker) map.removeLayer(endMarker);
    endMarker = L.marker([lat, lng]).addTo(map).bindPopup('📍 Destination').openPopup();
    fillPointInfo('end', lat, lng);
}

// ── Fill text box + place details card in one call ──
function fillPointInfo(type, lat, lng) {
    const input = document.getElementById(type);
    const card = document.getElementById('place-details');
    const label = document.getElementById('place-details-label');
    const nameEl = document.getElementById('place-details-name');
    const coordsEl = document.getElementById('place-details-coords');

    // Immediately set coordinates in both text box and card
    const coordStr = `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
    if (input) input.value = 'Loading…';
    if (card) {
        card.style.display = 'block';
        label.textContent = type === 'start' ? '📍 Start Point' : '🏁 Destination';
        label.style.color = type === 'start' ? '#0984e3' : '#d63031';
        card.style.borderLeftColor = type === 'start' ? '#0984e3' : '#d63031';
        nameEl.textContent = 'Loading…';
        coordsEl.textContent = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
    }

    // Single API call → updates both text box and card
    fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}`)
        .then(r => r.json())
        .then(d => {
            const placeName = d.display_name || coordStr;
            if (input) input.value = placeName;
            if (nameEl) nameEl.textContent = placeName;
        })
        .catch(() => {
            if (input) input.value = coordStr;
            if (nameEl) nameEl.textContent = coordStr;
        });
}

// reverseGeocode is now handled by fillPointInfo above

let debounceTimer;
function getLocationSuggestions(field) {
    clearTimeout(debounceTimer);
    const q = document.getElementById(field).value.trim();
    const dd = document.getElementById(field + '-suggestions');
    if (q.length < 3) { dd.classList.remove('active'); dd.innerHTML = ''; return; }
    debounceTimer = setTimeout(() => {
        fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(q)}&limit=5&countrycodes=in`)
            .then(r => r.json()).then(results => {
                dd.innerHTML = '';
                if (!results.length) { dd.classList.remove('active'); return; }
                dd.classList.add('active');
                results.forEach(r => {
                    const item = document.createElement('div');
                    item.className = 'autocomplete-item';
                    item.innerHTML = `<div class="autocomplete-item-title">${r.display_name.split(',')[0]}</div><div class="autocomplete-item-subtitle">${r.display_name}</div>`;
                    item.addEventListener('click', () => {
                        document.getElementById(field).value = r.display_name; dd.classList.remove('active');
                        const lat = parseFloat(r.lat), lng = parseFloat(r.lon);
                        if (field === 'start') setStartPoint(lat, lng); else setEndPoint(lat, lng);
                        map.setView([lat, lng], 14);
                    });
                    dd.appendChild(item);
                });
            });
    }, 350);
}

// ── Map Overlay Search ──
(function () {
    const input = document.getElementById('map-search-input');
    const sug = document.getElementById('map-suggestions');
    if (!input || !sug) return;
    let t;
    input.addEventListener('input', () => {
        clearTimeout(t);
        const q = input.value.trim();
        if (q.length < 3) { sug.classList.remove('active'); sug.innerHTML = ''; return; }
        t = setTimeout(() => {
            fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(q)}&limit=5`)
                .then(r => r.json()).then(results => {
                    sug.innerHTML = '';
                    if (!results.length) { sug.classList.remove('active'); return; }
                    sug.classList.add('active');
                    results.forEach(r => {
                        const item = document.createElement('div');
                        item.className = 'map-autocomplete-item';
                        item.innerHTML = `<div class="map-item-row"><span class="map-item-title">${r.display_name}</span><span class="map-item-actions"><button class="map-item-btn start">Set Start</button><button class="map-item-btn end">Set End</button></span></div>`;
                        item.querySelector('.start').addEventListener('click', e => { e.stopPropagation(); setStartPoint(parseFloat(r.lat), parseFloat(r.lon)); map.setView([parseFloat(r.lat), parseFloat(r.lon)], 14); sug.classList.remove('active'); input.value = ''; });
                        item.querySelector('.end').addEventListener('click', e => { e.stopPropagation(); setEndPoint(parseFloat(r.lat), parseFloat(r.lon)); map.setView([parseFloat(r.lat), parseFloat(r.lon)], 14); sug.classList.remove('active'); input.value = ''; });
                        sug.appendChild(item);
                    });
                });
        }, 350);
    });
})();

// ── Overpass API (now includes CNG) ──
function fetchNearbyAmenities(routeCoords) {
    let minLat=Infinity, maxLat=-Infinity, minLng=Infinity, maxLng=-Infinity;
    routeCoords.forEach(c => { if(c.lat<minLat)minLat=c.lat; if(c.lat>maxLat)maxLat=c.lat; if(c.lng<minLng)minLng=c.lng; if(c.lng>maxLng)maxLng=c.lng; });
    const p=0.02; minLat-=p; maxLat+=p; minLng-=p; maxLng+=p;
    const bbox=`${minLat},${minLng},${maxLat},${maxLng}`;
    const q=`[out:json][timeout:15];(node["amenity"="hospital"](${bbox});node["amenity"="police"](${bbox});node["amenity"="fuel"](${bbox});node["amenity"="fuel"]["fuel:cng"="yes"](${bbox});node["compressed_natural_gas"="yes"](${bbox}););out body;`;
    return fetch('https://overpass-api.de/api/interpreter',{method:'POST',body:'data='+encodeURIComponent(q)})
        .then(r=>r.json()).then(data=>{
            const hospitals=[],policeStations=[],fuelStations=[],cngStations=[];
            (data.elements||[]).forEach(el=>{
                const name=el.tags?.name||el.tags?.amenity||'Unknown';
                const pt={lat:el.lat,lon:el.lon,name};
                if(el.tags?.amenity==='hospital') hospitals.push(pt);
                else if(el.tags?.amenity==='police') policeStations.push(pt);
                else if(el.tags?.['fuel:cng']==='yes' || el.tags?.compressed_natural_gas==='yes') cngStations.push(pt);
                else if(el.tags?.amenity==='fuel') fuelStations.push(pt);
            });
            return {hospitals,policeStations,fuelStations,cngStations};
        }).catch(()=>({hospitals:[],policeStations:[],fuelStations:[],cngStations:[]}));
}

// ── Crime Simulation ──
function generateCrimeZones(routeCoords) {
    const types=['Chain snatching reported','Theft reported','Road rage incident','Vehicle break-in zone','Accident-prone area','Poorly lit zone','Eve-teasing complaints','Drunk driving zone'];
    const zones=[];
    for(let i=0;i<Math.floor(2+Math.random()*4);i++){
        const idx=Math.floor(Math.random()*routeCoords.length);
        const b=routeCoords[idx];
        zones.push({lat:b.lat+(Math.random()-0.5)*0.008,lng:b.lng+(Math.random()-0.5)*0.008,type:types[Math.floor(Math.random()*types.length)],severity:Math.floor(1+Math.random()*5)});
    }
    return zones;
}

// ── Helpers ──
function clearSafetyMarkers(){
    safetyMarkers.forEach(m=>map.removeLayer(m));safetyMarkers=[];
    if(amenityLayerGroup){map.removeLayer(amenityLayerGroup);amenityLayerGroup=null;}
    if(riskRouteLayer){map.removeLayer(riskRouteLayer);riskRouteLayer=null;}
}
function getDistance(lat1,lon1,lat2,lon2){const R=6371,dLat=(lat2-lat1)*Math.PI/180,dLon=(lon2-lon1)*Math.PI/180,a=Math.sin(dLat/2)**2+Math.cos(lat1*Math.PI/180)*Math.cos(lat2*Math.PI/180)*Math.sin(dLon/2)**2;return R*2*Math.atan2(Math.sqrt(a),Math.sqrt(1-a));}
function formatDistance(km){return km<1?Math.round(km*1000)+' m':km.toFixed(1)+' km';}
function distanceFromStart(aLat,aLon,routeCoords){let min=Infinity,ci=0;routeCoords.forEach((c,i)=>{const d=getDistance(aLat,aLon,c.lat,c.lng);if(d<min){min=d;ci=i;}});let tot=0;for(let i=1;i<=ci;i++)tot+=getDistance(routeCoords[i-1].lat,routeCoords[i-1].lng,routeCoords[i].lat,routeCoords[i].lng);return{alongRoute:tot,offRoute:min};}

function calculateSafetyScore(h,p,f,c,pref){let s=50;s+=Math.min(20,h.length*3);s+=Math.min(20,p.length*4);s+=Math.min(10,f.length*2);c.forEach(z=>{s-=z.severity*1.5;});s+=(pref-1)*10;return Math.max(0,Math.min(100,Math.round(s)));}

// ── Tab-based Amenities Panel ──
const catMeta = {
    hospital: { icon: '🏥', title: 'Hospitals',       bg: '#e8f5e9', accent: '#2e7d32', text: '#1b5e20' },
    fuel:     { icon: '⛽', title: 'Petrol Bunks',    bg: '#fff3e0', accent: '#e65100', text: '#bf360c' },
    cng:      { icon: '🔋', title: 'CNG Stations',    bg: '#e8eaf6', accent: '#283593', text: '#1a237e' },
    police:   { icon: '🚔', title: 'Police Stations', bg: '#e3f2fd', accent: '#1565c0', text: '#0d47a1' }
};

function populateAmenitiesPanel(hospitals, policeStations, fuelStations, cngStations, crimeZones, routeCoords) {
    function addDist(arr) { arr.forEach(a => { const d = distanceFromStart(a.lat, a.lon, routeCoords); a._along = d.alongRoute; a._off = d.offRoute; }); }
    addDist(hospitals); addDist(policeStations); addDist(fuelStations); addDist(cngStations);

    // Store data for tab switching
    amenityData = {
        hospital: hospitals.sort((a, b) => a._along - b._along),
        fuel: fuelStations.sort((a, b) => a._along - b._along),
        cng: cngStations.sort((a, b) => a._along - b._along),
        police: policeStations.sort((a, b) => a._along - b._along)
    };

    // Update tab counts
    document.getElementById('tab-count-hospital').textContent = hospitals.length;
    document.getElementById('tab-count-fuel').textContent = fuelStations.length;
    document.getElementById('tab-count-cng').textContent = cngStations.length;
    document.getElementById('tab-count-police').textContent = policeStations.length;

    // Show first tab
    activeTab = 'hospital';
    document.querySelectorAll('.amenity-tab').forEach(t => t.classList.toggle('active', t.dataset.cat === 'hospital'));
    renderAmenityTab('hospital');
    toggleAmenitiesPanel(true);
}

function switchAmenityTab(cat) {
    activeTab = cat;
    document.querySelectorAll('.amenity-tab').forEach(t => t.classList.toggle('active', t.dataset.cat === cat));
    renderAmenityTab(cat);
}

function renderAmenityTab(cat) {
    const body = document.getElementById('amenities-body');
    body.innerHTML = '';
    const items = amenityData[cat] || [];
    const meta = catMeta[cat];
    if (!items.length) {
        body.innerHTML = `<div class="amenity-empty">No ${meta.title.toLowerCase()} found near this route.</div>`;
        return;
    }
    items.forEach(it => {
        const el = document.createElement('div'); el.className = 'amenity-item';
        el.innerHTML = `
            <span class="a-icon" style="width:34px;height:34px;border-radius:50%;background:${meta.bg};display:flex;align-items:center;justify-content:center;font-size:17px;border:1.5px solid ${meta.accent};flex-shrink:0;">${meta.icon}</span>
            <div class="a-info">
                <div class="a-name">${it.name || meta.title}</div>
                <div class="a-distance">📍 ${formatDistance(it._along)} along route · ${formatDistance(it._off)} off road</div>
            </div>
            <span class="a-badge ${cat}">${formatDistance(it._along)}</span>`;
        el.addEventListener('click', () => {
            map.setView([it.lat, it.lon], 16);
            L.popup().setLatLng([it.lat, it.lon]).setContent(`<strong>${meta.icon} ${it.name || meta.title}</strong>`).openOn(map);
        });
        body.appendChild(el);
    });
}

function toggleAmenitiesPanel(show) { const p = document.getElementById('amenities-panel'); if (show) p.classList.add('visible'); else p.classList.remove('visible'); }

// ── Route Analysis ──
function analyzeRoute(){
    if(!startCoords||!endCoords){showAlert('⚠️ Please set both a start and end point before analysing.','warning');return;}
    if(getDistance(startCoords[0],startCoords[1],endCoords[0],endCoords[1])<0.1){showAlert('⚠️ Start and destination are too close.','warning');return;}
    const btn=document.querySelector('.btn-analyze'),orig=btn.textContent;btn.textContent='🔄 ANALYZING...';btn.disabled=true;
    clearSafetyMarkers();toggleAmenitiesPanel(false);
    if(routingControl)map.removeControl(routingControl);
    if(riskRoutingControl){map.removeControl(riskRoutingControl);riskRoutingControl=null;}

    // ── SAFE ROUTE (blue solid line) ──
    routingControl=L.Routing.control({waypoints:[L.latLng(startCoords[0],startCoords[1]),L.latLng(endCoords[0],endCoords[1])],show:false,addWaypoints:false,lineOptions:{styles:[{color:'#0984e3',weight:6,opacity:0.85}]}}).addTo(map);

    // ── RISK ROUTE (red dashed line via slight offset) ──
    const midLat=(startCoords[0]+endCoords[0])/2+(Math.random()-0.5)*0.15;
    const midLng=(startCoords[1]+endCoords[1])/2+(Math.random()-0.5)*0.15;
    riskRoutingControl=L.Routing.control({waypoints:[L.latLng(startCoords[0],startCoords[1]),L.latLng(midLat,midLng),L.latLng(endCoords[0],endCoords[1])],show:false,addWaypoints:false,lineOptions:{styles:[{color:'#ff7675',weight:5,opacity:0.7,dashArray:'10, 8'}]}}).addTo(map);

    routingControl.on('routesfound',function(e){
        const route=e.routes[0],distKm=(route.summary.totalDistance/1000).toFixed(1),rc=route.coordinates,pref=1;
        fetchNearbyAmenities(rc).then(({hospitals,policeStations,fuelStations,cngStations})=>{
            const crimeZones=generateCrimeZones(rc);

            // Add markers to a LayerGroup (shown only when zoomed in >= 10)
            amenityLayerGroup = L.layerGroup();
            hospitals.forEach(h=>{const m=L.marker([h.lat,h.lon],{icon:hospitalIcon}).bindPopup(`<b>🏥 ${h.name||'Hospital'}</b>`);amenityLayerGroup.addLayer(m);});
            policeStations.forEach(p=>{const m=L.marker([p.lat,p.lon],{icon:policeIcon}).bindPopup(`<b>🚔 ${p.name||'Police Station'}</b>`);amenityLayerGroup.addLayer(m);});
            fuelStations.forEach(f=>{const m=L.marker([f.lat,f.lon],{icon:fuelIcon}).bindPopup(`<b>⛽ ${f.name||'Petrol Bunk'}</b>`);amenityLayerGroup.addLayer(m);});
            cngStations.forEach(c=>{const m=L.marker([c.lat,c.lon],{icon:cngIcon}).bindPopup(`<b>🔋 ${c.name||'CNG Station'}</b>`);amenityLayerGroup.addLayer(m);});
            crimeZones.forEach(c=>{
                const m=L.marker([c.lat,c.lng],{icon:crimeIcon}).bindPopup(`<b>⚠️ ${c.type}</b><br>Severity: ${'🔴'.repeat(c.severity)}`);
                amenityLayerGroup.addLayer(m);
                const ci=L.circle([c.lat,c.lng],{radius:300,color:'#ff7675',fillColor:'#ff7675',fillOpacity:0.12,weight:1});
                amenityLayerGroup.addLayer(ci);
            });

            // Only show icons if currently zoomed in enough
            if (map.getZoom() >= 10) amenityLayerGroup.addTo(map);

            const ss=calculateSafetyScore(hospitals,policeStations,fuelStations,crimeZones,pref),rs=Math.max(5,ss-25-Math.floor(Math.random()*15));
            document.getElementById('s-distance').textContent=distKm+' km';document.getElementById('s-score').textContent=ss+'/100';
            // Risk route distance from the risk routing control (or estimate)
            const riskDistKm=(parseFloat(distKm)*(0.8+Math.random()*0.1)).toFixed(1);
            document.getElementById('r-distance').textContent=riskDistKm+' km';document.getElementById('r-score').textContent=rs+'/100';
            document.getElementById('analysis-module').style.display='block';btn.textContent=orig;btn.disabled=false;
            populateAmenitiesPanel(hospitals,policeStations,fuelStations,cngStations,crimeZones,rc);
            showAlert(`✅ Analysis complete!\n🏥 ${hospitals.length} hospital(s)\n🚔 ${policeStations.length} police station(s)\n⛽ ${fuelStations.length} petrol bunk(s)\n🔋 ${cngStations.length} CNG station(s)\n⚠️ ${crimeZones.length} crime zone(s)\nSafety Score: ${ss}/100`,ss>=60?'success':'warning');
        });
    });
    routingControl.on('routingerror',function(){btn.textContent=orig;btn.disabled=false;showAlert('❌ Route not found! Check your start and end points.','error');});
    map.fitBounds(L.latLngBounds([startCoords,endCoords]),{padding:[60,60]});
}

// ── Alert System ──
function showAlert(msg,type){
    const old=document.getElementById('sp-alert');if(old)old.remove();
    const c={success:{bg:'#d4edda',b:'#00b894',t:'#155724'},warning:{bg:'#fff3cd',b:'#f39c12',t:'#856404'},error:{bg:'#f8d7da',b:'#e74c3c',t:'#721c24'}}[type]||{bg:'#fff3cd',b:'#f39c12',t:'#856404'};
    const a=document.createElement('div');a.id='sp-alert';a.style.cssText=`position:fixed;top:20px;left:50%;transform:translateX(-50%);max-width:420px;padding:16px 40px 16px 20px;background:${c.bg};border-left:5px solid ${c.b};border-radius:8px;box-shadow:0 8px 28px rgba(0,0,0,0.15);z-index:30000;font-family:inherit;font-size:13px;color:${c.t};line-height:1.5;white-space:pre-line;animation:alertSlideIn 0.4s ease-out;`;
    a.textContent=msg;
    const x=document.createElement('span');x.textContent='✕';x.style.cssText=`position:absolute;top:8px;right:12px;cursor:pointer;font-size:16px;font-weight:bold;color:${c.t};opacity:0.6;`;x.onclick=()=>a.remove();a.appendChild(x);
    document.body.appendChild(a);
    setTimeout(()=>{if(a.parentNode){a.style.transition='opacity 0.4s';a.style.opacity='0';setTimeout(()=>a.remove(),400);}},6000);
}

// ── Select Route Card ──
function selectRoute(type){document.getElementById('card-safe').classList.toggle('selected',type==='safe');document.getElementById('card-risk').classList.toggle('selected',type==='risk');}

// ── Start Travel → feedback page ──
function startTravel(routeType){
    const td={routeType,from:document.getElementById('start').value||'—',to:document.getElementById('end').value||'—',distance:routeType==='safe'?document.getElementById('s-distance').textContent:document.getElementById('r-distance').textContent,safety:routeType==='safe'?document.getElementById('s-score').textContent:document.getElementById('r-score').textContent,timestamp:new Date().toISOString()};
    sessionStorage.setItem('safepath_trip',JSON.stringify(td));
    window.location.href='feedback.html';
}

// ── Clear ──
function clearLocations(){
    if(startMarker){map.removeLayer(startMarker);startMarker=null;}
    if(endMarker){map.removeLayer(endMarker);endMarker=null;}
    if(routingControl){map.removeControl(routingControl);routingControl=null;}
    clearSafetyMarkers();toggleAmenitiesPanel(false);
    startCoords=null;endCoords=null;clickStep='start';
    document.getElementById('start').value='';document.getElementById('end').value='';
    document.getElementById('analysis-module').style.display='none';
    document.getElementById('s-distance').textContent='-- km';document.getElementById('s-score').textContent='--';
    document.getElementById('r-distance').textContent='-- km';document.getElementById('r-score').textContent='--';
    const pd=document.getElementById('place-details');if(pd)pd.style.display='none';
}

// ── Safety Slider ──
// Safety slider removed — using balanced preference by default

// ── Login (Optional — icon in top-right) ──
function toggleLoginDropdown() {
    const dd = document.getElementById('login-dropdown');
    dd.classList.toggle('visible');
}

function initLogin() {
    const loginIcon = document.getElementById('login-icon');
    const loginDD = document.getElementById('login-dropdown');
    const badge = document.getElementById('user-badge');
    const nameEl = document.getElementById('user-name');
    const avatarEl = document.getElementById('user-avatar');
    const form = document.getElementById('login-form');
    const guestBtn = document.getElementById('btn-guest');
    const logoutBtn = document.getElementById('btn-logout');

    // Check saved session
    const saved = JSON.parse(localStorage.getItem('safepath_user') || sessionStorage.getItem('safepath_user') || 'null');
    if (saved && saved.username) {
        showLoggedIn(saved.username);
    }

    // Login form submit
    if (form) {
        form.addEventListener('submit', (e) => {
            e.preventDefault();
            const u = document.getElementById('login-username').value.trim();
            if (!u) return;
            localStorage.setItem('safepath_user', JSON.stringify({ username: u, ts: Date.now() }));
            showLoggedIn(u);
        });
    }

    // Guest
    if (guestBtn) {
        guestBtn.addEventListener('click', () => {
            sessionStorage.setItem('safepath_user', JSON.stringify({ username: 'Guest', ts: Date.now() }));
            showLoggedIn('Guest');
        });
    }

    // Logout
    if (logoutBtn) {
        logoutBtn.addEventListener('click', () => {
            localStorage.removeItem('safepath_user');
            sessionStorage.removeItem('safepath_user');
            badge.style.display = 'none';
            loginIcon.style.display = 'flex';
        });
    }

    // Close dropdown when clicking outside
    document.addEventListener('click', (e) => {
        if (!loginDD.contains(e.target) && e.target !== loginIcon && !loginIcon.contains(e.target)) {
            loginDD.classList.remove('visible');
        }
    });

    function showLoggedIn(username) {
        loginDD.classList.remove('visible');
        loginIcon.style.display = 'none';
        nameEl.textContent = username;
        avatarEl.textContent = username.charAt(0).toUpperCase();
        badge.style.display = 'flex';
    }
}

// ── Inject Animations ──
(function(){const s=document.createElement('style');s.textContent=`@keyframes alertSlideIn{from{opacity:0;transform:translateX(-50%) translateY(-20px);}to{opacity:1;transform:translateX(-50%) translateY(0);}}@keyframes slideInRight{from{opacity:0;transform:translateX(30px);}to{opacity:1;transform:translateX(0);}}@keyframes dropIn{from{opacity:0;transform:translateY(-8px);}to{opacity:1;transform:translateY(0);}}.safety-icon{background:transparent!important;border:none!important;}`;document.head.appendChild(s);})();