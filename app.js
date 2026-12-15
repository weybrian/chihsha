const $ = (selector) => document.querySelector(selector);
const priceLabels = ["免費服務", "$", "$$", "$$$", "$$$$"];
const priceValues = ["FREE", "INEXPENSIVE", "MODERATE", "EXPENSIVE", "VERY_EXPENSIVE"];
const mealGroups = [
  { id: "taiwan", label: "台灣料理", types: ["taiwanese_restaurant"] },
  { id: "chinese", label: "中式料理", types: ["chinese_restaurant"] },
  { id: "japanese", label: "日式料理", types: ["japanese_restaurant", "sushi_restaurant", "ramen_restaurant"] },
  { id: "korean", label: "韓式料理", types: ["korean_restaurant"] },
  { id: "western", label: "西式料理", types: ["american_restaurant", "italian_restaurant", "french_restaurant", "greek_restaurant", "pizza_restaurant", "hamburger_restaurant"] },
  { id: "southeast", label: "東南亞料理", types: ["thai_restaurant", "vietnamese_restaurant", "indonesian_restaurant", "malaysian_restaurant"] },
  { id: "hotpot", label: "火鍋／燒烤", types: ["hot_pot_restaurant", "barbecue_restaurant", "korean_barbecue_restaurant", "steak_house"] },
  { id: "noodles", label: "麵食／小吃", types: ["noodle_shop", "ramen_restaurant", "sandwich_shop", "snack_bar"] },
  { id: "fastfood", label: "速食／漢堡", types: ["fast_food_restaurant", "hamburger_restaurant"] },
  { id: "cafe", label: "咖啡／飲料", types: ["cafe", "coffee_shop", "tea_house", "juice_shop"] },
  { id: "dessert", label: "甜點／烘焙／冰品", types: ["bakery", "ice_cream_shop", "dessert_shop"] },
  { id: "vegetarian", label: "素食／蔬食", types: ["vegetarian_restaurant", "vegan_restaurant"] },
];
const selectedMeals = new Set(["taiwan", "chinese", "japanese", "korean", "western", "southeast", "hotpot", "noodles", "fastfood", "vegetarian"]);
let currentLocation = null;
let places = [];
let mapInstance = null;
let mapMarker = null;
let mapPromise = null;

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

function askForLocation() {
  if (!navigator.geolocation) {
    setStatus("此瀏覽器無法取得目前位置，請改用地圖選點。", "error");
    showMapPicker();
    return;
  }
  setStatus("正在取得目前位置…");
  navigator.geolocation.getCurrentPosition(
    ({ coords }) => setLocation({ lat: coords.latitude, lng: coords.longitude }, "目前位置"),
    () => {
      setStatus("無法取得目前位置，請在地圖上選擇搜尋地點。", "error");
      showMapPicker();
    },
    { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 },
  );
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

async function searchNearby() {
  if (!window.CHIHSHA_ACCOUNT?.user) {
    setStatus("請先以 Google 帳戶登入，才能搜尋附近店家。", "error");
    return;
  }
  if (!currentLocation) {
    setStatus("請先使用目前位置，或在地圖上選擇搜尋地點。", "error");
    return;
  }
  const types = selectedTypes();
  if (!types.length) {
    setStatus("請至少選擇一種餐點類型。", "error");
    return;
  }
  const button = $("#search-button");
  button.disabled = true;
  button.querySelector("span").textContent = "搜尋中…";
  setStatus("正在尋找附近符合條件的店家…");
  try {
    const maps = await loadGoogleMaps();
    const { Place } = await maps.importLibrary("places");
    const request = {
      fields: ["displayName", "primaryTypeDisplayName", "types", "location", "formattedAddress", "googleMapsURI", "rating", "currentOpeningHours", "utcOffsetMinutes", "priceLevel"],
      locationRestriction: { center: currentLocation, radius: Number($("#distance").value) },
      includedTypes: types,
      maxResultCount: 20,
      rankPreference: "DISTANCE",
    };
    const response = await Place.searchNearby(request);
    const minPrice = Number($("#price-min").value);
    const maxPrice = Number($("#price-max").value);
    // Place is a Maps JavaScript API class with getter properties on its prototype.
    // Object spread drops those getters, including displayName, so copy the fields
    // we use explicitly before rendering plain result objects.
    places = (response.places || []).map((place) => ({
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
      isOpenNow: isPlaceOpenNow(place),
      distanceMeters: place.location ? distanceBetween(currentLocation, place.location) : Infinity,
    }))
      .filter((place) => place.distanceMeters <= Number($("#distance").value))
      .filter((place) => !$("#open-now-only").checked || place.isOpenNow === true)
      .filter((place) => {
        const level = priceIndex(place.priceLevel);
        return level < 0 ? $("#unknown-price").checked : level >= minPrice && level <= maxPrice;
      })
      .sort((a, b) => a.distanceMeters - b.distanceMeters);
    renderResults();
    setStatus(places.length ? `找到 ${places.length} 間符合條件的店家。` : "沒有符合查詢條件的結果", places.length ? "success" : "");
  } catch (error) {
    const message = error.message || "搜尋時發生錯誤，請稍後再試。";
    setStatus(message, "error");
    $("#results-section").hidden = false;
    $("#results-list").innerHTML = `<div class="empty-state">${escapeHtml(message)}</div>`;
  } finally {
    button.disabled = false;
    button.querySelector("span").textContent = "搜尋附近店家";
  }
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
}

function formatDistance(meters) {
  return meters < 1000 ? `${Math.round(meters)} 公尺` : `${(meters / 1000).toFixed(1)} 公里`;
}

function renderResults() {
  const section = $("#results-section");
  const list = $("#results-list");
  section.hidden = false;
  $("#result-count").textContent = places.length ? `(${places.length})` : "";
  $("#draw-button").disabled = !places.length;
  $("#draw-button").innerHTML = '<span aria-hidden="true">✳</span> 幫我決定';
  $("#draw-result").hidden = true;
  if (!places.length) {
    list.innerHTML = '<div class="empty-state">沒有符合查詢條件的結果</div>';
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
    card.innerHTML = `<div class="place-top"><h3 class="place-title">${name}</h3><span class="place-price">${price}</span></div><div class="place-meta"><span class="tag">${category}</span><span class="tag">${formatDistance(place.distanceMeters)}</span></div><p class="place-address">${address}</p><div class="place-bottom"><span class="place-hours"><span>${openStatus}</span><span>今日 ${hours}</span><span class="place-rating">${rating}</span></span>${link}</div>`;
    return card;
  }));
}

function drawRandomPlace() {
  if (!places.length) return;
  const winnerIndex = Math.floor(Math.random() * places.length);
  const winner = places[winnerIndex];
  const result = $("#draw-result");
  $("#draw-button").innerHTML = '<span aria-hidden="true">✳</span> 再抽一次';
  result.hidden = false;
  result.innerHTML = `<span class="draw-overline">TODAY'S PICK</span><h3>${escapeHtml(winner.displayName || "未命名店家")}</h3><p>${escapeHtml(winner.formattedAddress || "")} · ${formatDistance(winner.distanceMeters)}</p>`;
  document.querySelectorAll(".place-card").forEach((card, index) => card.style.borderColor = index === winnerIndex ? "#9db859" : "");
  result.scrollIntoView({ behavior: "smooth", block: "center" });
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
  const { location, filters } = saved;
  setLocation({ lat: location.latitude, lng: location.longitude }, `${location.latitude.toFixed(4)}, ${location.longitude.toFixed(4)}`);
  $("#distance").value = String(filters.radiusMeters);
  $("#price-min").value = String(filters.minPriceLevel);
  $("#price-max").value = String(filters.maxPriceLevel);
  $("#unknown-price").checked = filters.includeUnknownPrice;
  $("#open-now-only").checked = filters.openNowOnly;
  selectedMeals.clear();
  filters.mealTypes.forEach((meal) => selectedMeals.add(meal));
  updateDistance();
  updatePriceLabels();
  renderMealOptions();
}

function resetForLogout() {
  currentLocation = null;
  places = [];
  if (mapMarker) mapMarker.map = null;
  mapMarker = null;
  $("#map-panel").hidden = true;
  selectedMeals.clear();
  ["taiwan", "chinese", "japanese", "korean", "western", "southeast", "hotpot", "noodles", "fastfood", "vegetarian"].forEach((meal) => selectedMeals.add(meal));
  $("#location-label").textContent = "尚未取得位置";
  $("#distance").value = "500";
  $("#price-min").value = "1";
  $("#price-max").value = "2";
  $("#unknown-price").checked = false;
  $("#open-now-only").checked = true;
  $("#results-section").hidden = true;
  $("#draw-result").hidden = true;
  $("#results-list").replaceChildren();
  $("#draw-button").innerHTML = '<span aria-hidden="true">✳</span> 幫我決定';
  renderMealOptions();
  updateDistance();
  updatePriceLabels();
  setStatus("已登出；位置、搜尋結果與抽選結果已清除，條件已恢復預設值。");
}

renderMealOptions();
updateDistance();
updatePriceLabels();
$("#location-button").addEventListener("click", askForLocation);
$("#close-map").addEventListener("click", () => { $("#map-panel").hidden = true; });
$("#distance").addEventListener("input", updateDistance);
$("#price-min").addEventListener("input", updatePriceLabels);
$("#price-max").addEventListener("input", updatePriceLabels);
$("#search-button").addEventListener("click", searchNearby);
$("#draw-button").addEventListener("click", drawRandomPlace);
$("#toggle-meals").addEventListener("click", () => {
  if (selectedMeals.size === mealGroups.length) selectedMeals.clear();
  else mealGroups.forEach((meal) => selectedMeals.add(meal.id));
  renderMealOptions();
  $("#toggle-meals").textContent = selectedMeals.size === mealGroups.length ? "全不選" : "全選";
});
window.CHIHSHA_APP = { captureSearchState, applySearchState, resetForLogout };
$("#draw-button").addEventListener("click", drawRandomPlace);
$("#toggle-meals").addEventListener("click", () => {
  if (selectedMeals.size === mealGroups.length) selectedMeals.clear();
  else mealGroups.forEach((group) => selectedMeals.add(group.id));
  $("#toggle-meals").textContent = selectedMeals.size === mealGroups.length ? "清除全選" : "全選";
  renderMealOptions();
});
