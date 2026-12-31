const $ = (selector) => document.querySelector(selector);
const selectedMeals = new Set(["taiwan", "chinese", "japanese", "korean", "western", "southeast", "hotpot", "noodles", "fastfood", "vegetarian"]);
let currentLocation = null;
let places = [];
let lastSearchSignature = null;
let hasSearchSnapshot = false;
let mapInstance = null;
let mapMarker = null;
let mapPromise = null;
const startupState = { interfaceReady: false, authReady: false, locationReady: false, hiding: false };
let resolveStartupReady;
const startupReady = new Promise((resolve) => { resolveStartupReady = resolve; });

function updateStartupOverlay() {
  const overlay = $("#startup-overlay");
  if (!overlay) return;
  const completed = Number(startupState.interfaceReady) + Number(startupState.authReady) + Number(startupState.locationReady);
  const percent = completed === 3 ? 100 : (startupState.interfaceReady ? 20 : 0) + (startupState.authReady ? 35 : 0) + (startupState.locationReady ? 40 : 0);
  const message = !startupState.interfaceReady
    ? "正在載入頁面…"
    : !startupState.authReady
      ? "正在確認 Google 登入狀態…"
      : !startupState.locationReady
        ? "正在處理目前位置…"
        : "準備完成…";
  $("#startup-message").textContent = message;
  $("#startup-percent").textContent = `${percent}%`;
  $("#startup-progress-fill").style.width = `${percent}%`;
  $(".startup-progress-track").setAttribute("aria-valuenow", String(percent));
  if (completed === 3 && !startupState.hiding) {
    startupState.hiding = true;
    overlay.classList.add("is-complete");
    window.setTimeout(() => {
      overlay.hidden = true;
      resolveStartupReady();
    }, 220);
  }
}

window.CHIHSHA_LOADING = {
  interfaceReady() { startupState.interfaceReady = true; updateStartupOverlay(); },
  authReady() { startupState.authReady = true; updateStartupOverlay(); },
  locationReady() { startupState.locationReady = true; updateStartupOverlay(); },
  whenReady() { return startupReady; },
};

function setStatus(message, tone = "") {
  const status = $("#status-message");
  status.textContent = message;
  status.className = `status-message ${tone}`.trim();
}

function renderMealOptions() {
  const container = $("#meal-options");
  container.replaceChildren(...mealGroups.map((meal) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `meal-chip${selectedMeals.has(meal.id) ? " selected" : ""}`;
    button.dataset.meal = meal.id;
    button.setAttribute("aria-pressed", String(selectedMeals.has(meal.id)));
    button.innerHTML = `<span class="chip-check" aria-hidden="true">✓</span><span>${meal.label}</span>`;
    button.addEventListener("click", () => {
      if (selectedMeals.has(meal.id)) selectedMeals.delete(meal.id);
      else selectedMeals.add(meal.id);
      renderMealOptions();
    });
    return button;
  }));
}

function updateDistance() {
  const distance = Number($("#distance").value);
  $("#distance-output").value = distance >= 1000 ? `${distance / 1000} 公里` : `${distance} 公尺`;
  $("#distance-output").textContent = $("#distance-output").value;
}

function updatePriceLabels() {
  const minInput = $("#price-min");
  const maxInput = $("#price-max");
  let min = Number(minInput.value);
  let max = Number(maxInput.value);
  if (min > max) {
    if (document.activeElement === minInput) maxInput.value = String(min);
    else minInput.value = String(max);
    min = Number(minInput.value);
    max = Number(maxInput.value);
  }
  $("#price-min-label").textContent = priceLabels[min];
  $("#price-max-label").textContent = priceLabels[max];
}

function setLocation(location, label) {
  currentLocation = { lat: location.lat, lng: location.lng };
  $("#location-label").textContent = label;
  $("#location-label").title = label;
  setStatus("位置已設定，可以搜尋附近店家。", "success");
}

let locationVersion = 0;

function askForLocation() {
  const version = ++locationVersion;
  if (!$("#map-panel").hidden) {
    setStatus("請點選地圖設定搜尋位置。", "error");
    $("#location-required-title").textContent = "請點選地圖設定搜尋位置";
    $("#location-required-copy").textContent = "在地圖上點選想要搜尋的位置。";
    const dialog = $("#location-required-dialog");
    if (!dialog.open) dialog.showModal();
    return;
  }
  if (!navigator.geolocation) {
    setStatus("此瀏覽器無法取得目前位置，請改用地圖選點。", "error");
    showMapPicker().finally(() => window.CHIHSHA_LOADING?.locationReady());
    return;
  }
  setStatus("正在取得目前位置…");
  navigator.geolocation.getCurrentPosition(
    ({ coords }) => {
      if (version !== locationVersion) return;
      setLocation({ lat: coords.latitude, lng: coords.longitude }, "目前位置");
      window.CHIHSHA_LOADING?.locationReady();
    },
    () => {
      if (version !== locationVersion) return;
      setStatus("無法取得目前位置，請在地圖上選擇搜尋地點。", "error");
      showMapPicker().finally(() => window.CHIHSHA_LOADING?.locationReady());
    },
    { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 },
  );
}

async function ensureLocation() {
  if (currentLocation) return window.CHIHSHA_LOADING.locationReady();
  const version = ++locationVersion;
  const request = () => {
    if (version === locationVersion) askForLocation();
  };
  if (!navigator.geolocation || !navigator.permissions?.query) {
    setStatus("正在開啟位置授權…");
    window.CHIHSHA_LOADING?.locationReady();
    window.CHIHSHA_LOADING?.whenReady().then(request);
    return;
  }
  try {
    const permission = await navigator.permissions.query({ name: "geolocation" });
    if (version !== locationVersion) return;
    if (permission.state === "granted") {
      askForLocation();
    } else {
      setStatus(permission.state === "denied"
        ? "位置權限已封鎖；請在瀏覽器設定中允許，或在地圖上選擇位置。"
        : "正在開啟位置授權…");
      window.CHIHSHA_LOADING?.locationReady();
      window.CHIHSHA_LOADING?.whenReady().then(request);
    }
  } catch {
    setStatus("正在開啟位置授權…");
    window.CHIHSHA_LOADING?.locationReady();
    window.CHIHSHA_LOADING?.whenReady().then(request);
  }
}

function loadGoogleMaps() {
  if (mapPromise) return mapPromise;
  const key = window.CHIHSHA_CONFIG?.googleMapsApiKey;
  if (!key || key === "YOUR_RESTRICTED_GOOGLE_MAPS_API_KEY") {
    return Promise.reject(new Error("尚未設定 Google Maps API 金鑰。請參考 README.md 的設定步驟。"));
  }
  mapPromise = new Promise((resolve, reject) => {
    const callback = "__chihshaMapsReady";
    window[callback] = () => resolve(window.google.maps);
    const script = document.createElement("script");
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&v=weekly&libraries=places&callback=${callback}`;
    script.async = true;
    script.onerror = () => reject(new Error("Google Maps 載入失敗，請檢查 API 金鑰及網路連線。"));
    document.head.append(script);
  });
  return mapPromise;
}

async function showMapPicker() {
  const panel = $("#map-panel");
  panel.hidden = false;
  try {
    const maps = await loadGoogleMaps();
    const { Map } = await maps.importLibrary("maps");
    const { AdvancedMarkerElement } = await maps.importLibrary("marker");
    if (!mapInstance) {
      mapInstance = new Map($("#map"), {
        center: { lat: 23.7, lng: 121 },
        zoom: 7,
        mapId: "DEMO_MAP_ID",
        streetViewControl: false,
        mapTypeControl: false,
        fullscreenControl: false,
      });
      mapInstance.addListener("click", (event) => {
        const point = { lat: event.latLng.lat(), lng: event.latLng.lng() };
        if (mapMarker) mapMarker.map = null;
        mapMarker = new AdvancedMarkerElement({ map: mapInstance, position: point });
        setLocation(point, `${point.lat.toFixed(4)}, ${point.lng.toFixed(4)}`);
      });
    }
    window.setTimeout(() => maps.event.trigger(mapInstance, "resize"), 100);
  } catch (error) {
    $("#map-help").textContent = error.message;
    setStatus(error.message, "error");
  }
}

function selectedTypes() {
  return [...new Set(mealGroups.filter((group) => selectedMeals.has(group.id)).flatMap((group) => group.types))];
}

function captureSearchCriteria(types = selectedTypes()) {
  return {
    location: { lat: currentLocation.lat, lng: currentLocation.lng },
    radiusMeters: Number($("#distance").value),
    mealTypes: types,
    minPriceLevel: Number($("#price-min").value),
    maxPriceLevel: Number($("#price-max").value),
    includeUnknownPrice: $("#unknown-price").checked,
    openNowOnly: $("#open-now-only").checked,
  };
}

function distanceBetween(a, b) {
  const latitude = (point) => typeof point.lat === "function" ? point.lat() : point.lat;
  const longitude = (point) => typeof point.lng === "function" ? point.lng() : point.lng;
  const aLat = latitude(a);
  const aLng = longitude(a);
  const bLat = latitude(b);
  const bLng = longitude(b);
  const rad = (value) => value * Math.PI / 180;
  const dLat = rad(bLat - aLat);
  const dLng = rad(bLng - aLng);
  const lat1 = rad(aLat);
  const lat2 = rad(bLat);
  const x = Math.sin(dLat / 2) ** 2 + Math.sin(dLng / 2) ** 2 * Math.cos(lat1) * Math.cos(lat2);
  return 6371000 * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
}

function priceIndex(value) { return priceValues.indexOf(value); }

function placeLocalTime(place, now = new Date()) {
  const offsetMinutes = place.utcOffsetMinutes;
  if (!Number.isFinite(offsetMinutes)) return null;
  return new Date(now.getTime() + offsetMinutes * 60_000);
}

function isPlaceOpenNow(place, now = new Date()) {
  const periods = place.currentOpeningHours?.periods;
  const localTime = placeLocalTime(place, now);
  if (!Array.isArray(periods) || periods.length === 0 || !localTime) return undefined;

  // Convert the current instant to the place's local weekday and clock time.
  const minutesPerDay = 24 * 60;
  const minutesPerWeek = 7 * minutesPerDay;
  const currentWeekMinute = localTime.getUTCDay() * minutesPerDay
    + localTime.getUTCHours() * 60
    + localTime.getUTCMinutes();

  for (const period of periods) {
    const open = period.open;
    if (!open || !Number.isInteger(open.day) || !Number.isInteger(open.hour) || !Number.isInteger(open.minute)) continue;
    const start = open.day * minutesPerDay + open.hour * 60 + open.minute;
    if (!period.close) return true; // Google represents 24-hour opening periods without a close point.

    const close = period.close;
    if (!Number.isInteger(close.day) || !Number.isInteger(close.hour) || !Number.isInteger(close.minute)) continue;
    let end = close.day * minutesPerDay + close.hour * 60 + close.minute;
    if (end <= start) end += minutesPerWeek;
    const current = currentWeekMinute < start ? currentWeekMinute + minutesPerWeek : currentWeekMinute;
    if (current >= start && current < end) return true;
  }
  return false;
}

function todayOpeningHours(place, now = new Date()) {
  const periods = place.currentOpeningHours?.periods;
  const localTime = placeLocalTime(place, now);
  if (!Array.isArray(periods) || periods.length === 0 || !localTime) return "時段未提供";

  const today = localTime.getUTCDay();
  const formatTime = ({ hour, minute }) => `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
  const intervals = [];
  for (const period of periods) {
    const open = period.open;
    const close = period.close;
    if (open && !close) {
      intervals.push("24 小時");
      continue;
    }
    if (open?.day === today) {
      intervals.push(`${formatTime(open)}–${close.day === today ? "" : "次日 "}${formatTime(close)}`);
    } else if (close?.day === today) {
      intervals.push(`00:00–${formatTime(close)}`);
    }
  }
  return intervals.length ? intervals.join("、") : "今日公休";
}

function validatedSearchCriteria() {
  if (!window.CHIHSHA_ACCOUNT?.user) {
    setStatus("請先以 Google 帳戶登入，才能搜尋附近店家。", "error");
    $("#account-button")?.click();
    return null;
  }
  if (!currentLocation) {
    setStatus("請先選擇您的位置", "error");
    $(".location-row").scrollIntoView({ behavior: "smooth", block: "start" });
    $("#location-required-title").textContent = "請先選擇您的位置";
    $("#location-required-copy").textContent = "使用目前位置，或在地圖上選取搜尋地點，再搜尋附近餐廳。";
    const dialog = $("#location-required-dialog");
    if (!dialog.open) dialog.showModal();
    return null;
  }
  const types = selectedTypes();
  if (!types.length) {
    setStatus("請至少選擇一種餐點類型。", "error");
    return null;
  }
  return captureSearchCriteria(types);
}

const emptySearchMessage = "沒有符合查詢條件的結果";
const noEligibleMessage = "請至少保留一家店家參與抽選。";

function showSearchSummary() {
  if (!places.length) return setStatus(emptySearchMessage);
  if (!places.some(place => place.includedInDraw)) return setStatus(noEligibleMessage, "error");
  setStatus(`找到 ${places.length} 間符合條件的店家。`, "success");
}

function nearbyErrorMessage(error) {
  const code = error?.code ?? error?.status;
  if (["REQUEST_DENIED", "PERMISSION_DENIED", "UNAUTHENTICATED", 401, 403].includes(code)) {
    return "附近搜尋授權失敗，請聯絡網站管理員。";
  }
  // A rate limit alone does not identify the quota period.
  const message = error?.message || "";
  const quotaError = ["RESOURCE_EXHAUSTED", "OVER_QUERY_LIMIT", 429].includes(code);
  if (quotaError && /\b(daily|per day)\b/i.test(message) &&
      /\b(quota|limit) (?:has been )?(exceeded|exhausted|reached)\b/i.test(message)) {
    return "今日附近搜尋額度已達上限，配額重設後可再試。";
  }
  return "附近搜尋暫時無法使用，請稍後再試。";
}

function needsSearch(criteria) {
  return !hasSearchSnapshot || JSON.stringify(criteria) !== lastSearchSignature;
}

async function searchNearby(criteria) {
  const user = window.CHIHSHA_ACCOUNT.user;
  const searchButtons = [$("#search-button"), $("#search-nearby-button")];
  hasSearchSnapshot = false;
  const signature = JSON.stringify(criteria);
  places = [];
  renderResults();
  searchButtons.forEach((searchButton) => { searchButton.disabled = true; });
  searchButtons.forEach((searchButton) => { searchButton.querySelector("span").textContent = "搜尋中…"; });
  setStatus("正在尋找附近符合條件的店家…");
  try {
    const maps = await loadGoogleMaps();
    const { Place } = await maps.importLibrary("places");
    const request = {
      fields: ["id", "displayName", "primaryTypeDisplayName", "types", "location", "formattedAddress", "googleMapsURI", "rating", "currentOpeningHours", "utcOffsetMinutes", "priceLevel"],
      locationRestriction: { center: criteria.location, radius: criteria.radiusMeters },
      includedTypes: criteria.mealTypes,
      maxResultCount: 20,
      rankPreference: "DISTANCE",
    };
    if (user !== window.CHIHSHA_ACCOUNT.user) return false;
    const excludedPlaceIds = new Set(await window.CHIHSHA_ACCOUNT.getExcludedPlaceIds());
    if (user !== window.CHIHSHA_ACCOUNT.user) return false;
    let response;
    try {
      response = await Place.searchNearby(request);
    } catch (error) {
      throw new Error(nearbyErrorMessage(error));
    }
    if (user !== window.CHIHSHA_ACCOUNT.user) return false;
    // Place is a Maps JavaScript API class with getter properties on its prototype.
    // Object spread drops those getters, including displayName, so copy the fields
    // we use explicitly before rendering plain result objects.
    places = (response.places || []).map((place) => ({
      id: place.id,
      displayName: place.displayName,
      primaryTypeDisplayName: place.primaryTypeDisplayName,
      types: place.types,
      location: place.location,
      formattedAddress: place.formattedAddress,
      googleMapsURI: place.googleMapsURI,
      rating: place.rating,
      currentOpeningHours: place.currentOpeningHours,
      utcOffsetMinutes: place.utcOffsetMinutes,
      priceLevel: place.priceLevel,
      includedInDraw: !excludedPlaceIds.has(place.id),
      isOpenNow: isPlaceOpenNow(place),
      distanceMeters: place.location ? distanceBetween(criteria.location, place.location) : Infinity,
    }))
      .filter((place) => place.distanceMeters <= criteria.radiusMeters)
      .filter((place) => !criteria.openNowOnly || place.isOpenNow === true)
      .filter((place) => {
        const level = priceIndex(place.priceLevel);
        return level < 0 ? criteria.includeUnknownPrice : level >= criteria.minPriceLevel && level <= criteria.maxPriceLevel;
      })
      .sort((a, b) => a.distanceMeters - b.distanceMeters);
    lastSearchSignature = signature;
    hasSearchSnapshot = true;
    renderResults();
    showSearchSummary();
    return true;
  } catch (error) {
    if (user !== window.CHIHSHA_ACCOUNT.user) return false;
    const message = error.message || "搜尋時發生錯誤，請稍後再試。";
    setStatus(message, "error");
    $("#results-section").hidden = false;
    $("#results-list").innerHTML = `<div class="empty-state">${escapeHtml(message)}</div>`;
    return false;
  } finally {
    searchButtons.forEach((searchButton) => { searchButton.disabled = false; });
    $("#search-button").querySelector("span").textContent = "抽一個";
    $("#search-nearby-button").querySelector("span").textContent = "搜尋附近餐廳";
  }
}

async function handleSearchNearbyClick() {
  const criteria = validatedSearchCriteria();
  if (!criteria) return;
  if (needsSearch(criteria) && !await searchNearby(criteria)) return;
  $("#results-section").scrollIntoView({ behavior: "smooth", block: "start" });
}

async function handleHomepageDrawClick() {
  const criteria = validatedSearchCriteria();
  if (!criteria) return;
  if (needsSearch(criteria) && !await searchNearby(criteria)) return;
  const result = $("#hero-pick");
  const button = $("#search-button");
  const isRedraw = !result.hidden && result.hasAttribute("data-place-id");
  if (isRedraw) {
    button.disabled = true;
    button.querySelector("span").textContent = "抽選中…";
    await new Promise((resolve) => window.setTimeout(resolve, 350));
  }
  $("#draw-result").hidden = true;
  const pickedPlace = drawRandomPlace();
  if (pickedPlace) renderPickedPlace(pickedPlace, "hero");
  else {
    delete result.dataset.placeId;
    result.textContent = places.length ? noEligibleMessage : emptySearchMessage;
    result.hidden = false;
    showSearchSummary();
  }
  button.querySelector("span").textContent = "抽一個";
  button.disabled = false;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
}

function formatDistance(meters) {
  return meters < 1000 ? `${Math.round(meters)} 公尺` : `${(meters / 1000).toFixed(1)} 公里`;
}

function updateSelectionButton(button, included) {
  button.setAttribute("aria-pressed", String(included));
  button.textContent = included ? "已加入抽選" : "未加入抽選";
  button.classList.toggle("is-included", included);
}

function renderResults() {
  const section = $("#results-section");
  const list = $("#results-list");
  section.hidden = false;
  $("#result-count").textContent = places.length ? `(${places.length})` : "";
  $("#draw-button").disabled = !places.some((place) => place.includedInDraw);
  $("#draw-button").innerHTML = '<span aria-hidden="true">✳</span> 抽一個';
  $("#hero-pick").hidden = true;
  $("#draw-result").hidden = true;
  if (!places.length) {
    list.innerHTML = `<div class="empty-state">${emptySearchMessage}</div>`;
    return;
  }
  list.replaceChildren(...places.map((place, index) => {
    const card = document.createElement("article");
    card.className = "place-card";
    card.dataset.index = String(index);
    const name = escapeHtml(place.displayName || "未命名店家");
    const category = escapeHtml(place.primaryTypeDisplayName || "餐飲店家");
    const address = escapeHtml(place.formattedAddress || "地址資訊未提供");
    const price = place.priceLevel ? escapeHtml(priceLabels[priceIndex(place.priceLevel)] || "價位未知") : "價位未知";
    const openNow = place.isOpenNow;
    const openStatus = openNow === true ? "目前營業中" : openNow === false ? "目前休息中" : "營業狀態未知";
    const hours = escapeHtml(todayOpeningHours(place));
    const rating = Number.isFinite(place.rating) ? `★ ${place.rating.toFixed(1)}` : "尚無評分";
    const link = place.googleMapsURI ? `<a class="maps-link" href="${escapeHtml(place.googleMapsURI)}" target="_blank" rel="noopener noreferrer">在 Google Maps 查看 ↗</a>` : "";
    card.innerHTML = `<div class="place-top"><h3 class="place-title">${name}</h3><span class="place-price">${price}</span></div><div class="place-meta"><span class="tag">${category}</span><span class="tag">${formatDistance(place.distanceMeters)}</span></div><p class="place-address">${address}</p><div class="place-bottom"><span class="place-hours"><span>${openStatus}</span><span>今日 ${hours}</span><span class="place-rating">${rating}</span></span>${link}</div><button class="selection-toggle" type="button" data-place-index="${index}"></button>`;
    updateSelectionButton(card.querySelector(".selection-toggle"), place.includedInDraw);
    return card;
  }));
}

function drawRandomPlace() {
  const eligiblePlaces = places.filter((place) => place.includedInDraw);
  if (!eligiblePlaces.length) return null;
  const winnerIndex = Math.floor(Math.random() * eligiblePlaces.length);
  return eligiblePlaces[winnerIndex];
}

async function togglePlaceDrawEligibility(button) {
  const place = places[Number(button.dataset.placeIndex)];
  if (!place?.id) {
    setStatus("這家店目前沒有可保存的店家識別碼，請重新搜尋。", "error");
    return;
  }
  const includedInDraw = !place.includedInDraw;
  button.disabled = true;
  try {
    await window.CHIHSHA_ACCOUNT.setPlaceExcluded(place.id, !includedInDraw);
    if (!places.includes(place)) return;
    place.includedInDraw = includedInDraw;
    if (!includedInDraw) {
      button.closest(".place-card").style.borderColor = "";
      for (const result of [$("#hero-pick"), $("#draw-result")]) {
        if (result.dataset.placeId !== place.id) continue;
        result.hidden = true;
        result.replaceChildren();
        delete result.dataset.placeId;
        if (result.id === "draw-result") {
          $("#draw-button").innerHTML = '<span aria-hidden="true">✳</span> 抽一個';
        }
      }
    }
    updateSelectionButton(button, includedInDraw);
    const hasEligiblePlaces = places.some((item) => item.includedInDraw);
    $("#draw-button").disabled = !hasEligiblePlaces;
    if (!hasEligiblePlaces) setStatus(noEligibleMessage, "error");
    else {
      const result = $("#hero-pick");
      if (result.textContent === noEligibleMessage) {
        result.hidden = true;
        result.replaceChildren();
      }
      if ($("#status-message").textContent === noEligibleMessage) showSearchSummary();
    }
  } catch (error) {
    setStatus(error.message || "無法保存店家的抽選狀態，請稍後再試。", "error");
  } finally {
    button.disabled = false;
  }
}

function renderPickedPlace(winner, target = "shortlist") {
  const winnerIndex = places.indexOf(winner);
  if (winnerIndex < 0) return;
  if (target === "shortlist") {
    $("#draw-button").innerHTML = '<span aria-hidden="true">✳</span> 再抽一次';
    $("#draw-button").disabled = false;
  }
  document.querySelectorAll(".place-card").forEach((card, index) => card.style.borderColor = index === winnerIndex ? "#9db859" : "");
  const name = escapeHtml(winner.displayName || "未命名店家");
  const category = escapeHtml(winner.primaryTypeDisplayName || "餐飲店家");
  const address = escapeHtml(winner.formattedAddress || "地址資訊未提供");
  const price = winner.priceLevel ? escapeHtml(priceLabels[priceIndex(winner.priceLevel)] || "價位未知") : "價位未知";
  const openStatus = winner.isOpenNow === true ? "目前營業中" : winner.isOpenNow === false ? "目前休息中" : "營業狀態未知";
  const hours = escapeHtml(todayOpeningHours(winner));
  const rating = Number.isFinite(winner.rating) ? `★ ${winner.rating.toFixed(1)}` : "尚無評分";
  const mapLink = winner.googleMapsURI
    ? `<a class="maps-link" href="${escapeHtml(winner.googleMapsURI)}" target="_blank" rel="noopener noreferrer">在 Google Maps 查看 ↗</a>`
    : "";
  const pickContent = `<span class="draw-overline">TODAY'S PICK</span><div class="place-top"><h3>${name}</h3><span class="place-price">${price}</span></div><div class="place-meta"><span class="tag">${category}</span><span class="tag">${formatDistance(winner.distanceMeters)}</span></div><p class="place-address">${address}</p><div class="place-bottom"><span class="place-hours"><span>${openStatus}</span><span>今日 ${hours}</span><span class="place-rating">${rating}</span></span>${mapLink}</div>`;
  const result = target === "hero" ? $("#hero-pick") : $("#draw-result");
  result.dataset.placeId = winner.id;
  result.hidden = false;
  result.innerHTML = pickContent;
}

async function handleShortlistDrawClick() {
  const button = $("#draw-button");
  const isRedraw = !$("#draw-result").hidden;
  if (isRedraw) {
    button.disabled = true;
    button.innerHTML = '<span aria-hidden="true">✳</span> 抽選中…';
    await new Promise((resolve) => window.setTimeout(resolve, 350));
  }
  const pickedPlace = drawRandomPlace();
  if (pickedPlace) renderPickedPlace(pickedPlace, "shortlist");
  else {
    button.disabled = true;
    button.innerHTML = '<span aria-hidden="true">✳</span> 抽一個';
    setStatus(noEligibleMessage, "error");
  }
}

function captureSearchState() {
  if (!currentLocation) throw new Error("請先設定搜尋位置。");
  return {
    location: { latitude: currentLocation.lat, longitude: currentLocation.lng },
    filters: {
      radiusMeters: Number($("#distance").value),
      mealTypes: [...selectedMeals],
      minPriceLevel: Number($("#price-min").value),
      maxPriceLevel: Number($("#price-max").value),
      includeUnknownPrice: $("#unknown-price").checked,
      openNowOnly: $("#open-now-only").checked,
    },
  };
}

function applySearchState(saved) {
  locationVersion++;
  $("#map-panel").hidden = true;
  const { location, filters } = saved;
  setLocation({ lat: location.latitude, lng: location.longitude }, `${location.latitude.toFixed(4)}, ${location.longitude.toFixed(4)}`);
  $("#distance").value = String(filters.radiusMeters);
  const [minPriceLevel, maxPriceLevel] = savedPriceRange(filters);
  $("#price-min").value = String(minPriceLevel);
  $("#price-max").value = String(maxPriceLevel);
  $("#unknown-price").checked = filters.includeUnknownPrice;
  $("#open-now-only").checked = filters.openNowOnly;
  selectedMeals.clear();
  filters.mealTypes.forEach((meal) => selectedMeals.add(meal));
  updateDistance();
  updatePriceLabels();
  renderMealOptions();
}

function resetForLogout() {
  locationVersion++;
  $("#planner-title").textContent = "搜尋條件";
  currentLocation = null;
  places = [];
  lastSearchSignature = null;
  hasSearchSnapshot = false;
  if (mapMarker) mapMarker.map = null;
  mapMarker = null;
  $("#map-panel").hidden = true;
  selectedMeals.clear();
  ["taiwan", "chinese", "japanese", "korean", "western", "southeast", "hotpot", "noodles", "fastfood", "vegetarian"].forEach((meal) => selectedMeals.add(meal));
  $("#location-label").removeAttribute("title");
  $("#location-label").textContent = "尚未取得位置";
  $("#distance").value = "500";
  $("#price-min").value = "1";
  $("#price-max").value = "2";
  $("#unknown-price").checked = false;
  $("#open-now-only").checked = true;
  $("#results-section").hidden = true;
  $("#draw-button").disabled = true;
  $("#hero-pick").hidden = true;
  $("#draw-result").hidden = true;
  $("#results-list").replaceChildren();
  $("#result-count").textContent = "";
  $("#hero-pick").replaceChildren();
  $("#draw-result").replaceChildren();
  $("#draw-button").innerHTML = '<span aria-hidden="true">✳</span> 抽一個';
  renderMealOptions();
  updateDistance();
  updatePriceLabels();
  setStatus("已登出；位置、搜尋結果與抽選結果已清除，條件已恢復初始值。");
}

renderMealOptions();
updateDistance();
updatePriceLabels();
$("#location-button").addEventListener("click", askForLocation);
$("#close-map").addEventListener("click", () => { $("#map-panel").hidden = true; });
$("#distance").addEventListener("input", updateDistance);
$("#price-min").addEventListener("input", updatePriceLabels);
$("#price-max").addEventListener("input", updatePriceLabels);
$("#search-button").addEventListener("click", handleHomepageDrawClick);
$("#search-nearby-button").addEventListener("click", handleSearchNearbyClick);
$("#draw-button").addEventListener("click", handleShortlistDrawClick);
const backToTopButton = $("#back-to-top");
function updateBackToTopVisibility() {
  backToTopButton.hidden = window.scrollY < 320;
}
window.addEventListener("scroll", updateBackToTopVisibility, { passive: true });
backToTopButton.addEventListener("click", () => {
  window.scrollTo({ top: 0, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
});
updateBackToTopVisibility();
$("#results-list").addEventListener("click", (event) => {
  const toggle = event.target.closest(".selection-toggle");
  if (toggle) togglePlaceDrawEligibility(toggle);
});
$("#toggle-meals").addEventListener("click", () => {
  if (selectedMeals.size === mealGroups.length) selectedMeals.clear();
  else mealGroups.forEach((meal) => selectedMeals.add(meal.id));
  renderMealOptions();
  $("#toggle-meals").textContent = selectedMeals.size === mealGroups.length ? "全不選" : "全選";
});
window.CHIHSHA_APP = { captureSearchState, applySearchState, resetForLogout, ensureLocation };
// Reserve the actual heading height when a saved search name wraps.
if (window.ResizeObserver) {
  const intro = $(".home-intro");
  new ResizeObserver(([entry]) => {
    if (entry.contentRect.height > 0) {
      intro.style.setProperty("--heading-height", `${Math.ceil(entry.contentRect.height)}px`);
    }
  }).observe($(".section-heading"));
}
window.CHIHSHA_LOADING.interfaceReady();
