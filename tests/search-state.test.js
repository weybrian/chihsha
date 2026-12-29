import assert from "node:assert/strict";
import { test } from "node:test";
import { chromium } from "playwright-core";

// Only the fake preference survives navigations. No real credentials or services.
const firebase = `
  export const getApps = () => [], initializeApp = () => ({}), getAuth = initializeApp, getFirestore = initializeApp;
  let notify;
  export function onAuthStateChanged(auth, callback) {
    notify = callback;
    callback({uid: "test"});
  }
  export const signOut = () => notify(null);
  const stamp = { isEqual: () => true };
  const docs = {};
  for (let i = 1; i <= 3; i++) {
    docs["slot" + i] = {
      name: "存檔" + i, createdAt: stamp,
      location: { latitude: 25, longitude: 121 },
      filters: { radiusMeters: 500*i, mealTypes: ["taiwan"], minPriceLevel: 1,
        maxPriceLevel: 2, includeUnknownPrice: false, openNowOnly: false }
    };
  }
  Object.assign(docs.slot2.filters, {
    mealTypes: ["taiwan", "japanese", "hotpot", "dessert"], minPriceLevel: 3,
    maxPriceLevel: 4, openNowOnly: true, includeUnknownPrice: true
  });
  export const doc = (...parts) => parts.at(-1), collection = doc;
  export async function getDoc(key) {
    const slot = await window.getPreference();
    const data = key === "defaultSearch" ? slot && {slot, createdAt: stamp} : docs[key];
    return { exists: () => !!data, data: () => data };
  }
  export const setDoc = (_, data) => window.setPreference(data.slot);
  export const deleteDoc = () => window.setPreference(null);
  export const serverTimestamp = () => 1;
  export const runTransaction = (_, fn) => fn({
    get: getDoc, set: (key, value) => docs[key] = value, delete: key => delete docs[key]
  });
`;
const maps = `
  window.google = { maps: { importLibrary: async () => ({ Place: {
    async searchNearby() {
      await window.recordSearch();
      return { places: Array.from({length: 5}, (_, i) => ({
        id: String(i), displayName: "店家" + i, priceLevel: "MODERATE",
        location: {lat: 25 + i / 1000, lng: 121}
      })) };
    }
  } }) } };
  window.__chihshaMapsReady();
`;

async function mockPage(t, width, onSearch = () => {}) {
  const browser = await chromium.launch({ channel: "chrome" });
  t.after(() => browser.close());
  const page = await browser.newPage({ permissions: ["geolocation"], geolocation: { latitude: 25, longitude: 121 }, viewport: { width, height: 800 } });
  page.setDefaultTimeout(5000);
  let preference = "slot1";
  let searches = 0;
  await page.exposeFunction("getPreference", () => preference);
  await page.exposeFunction("setPreference", slot => { preference = slot; });
  await page.exposeFunction("recordSearch", () => { searches++; return onSearch(); });
  await page.route("**/*", route => {
    const { hostname, pathname } = new URL(route.request().url());
    const script = body => route.fulfill({ body, contentType: "text/javascript", headers: { "Access-Control-Allow-Origin": "*" } });
    if (hostname === "www.gstatic.com") return script(firebase);
    if (hostname === "maps.googleapis.com") return script(maps);
    if (pathname === "/config.js") return script('window.CHIHSHA_CONFIG={googleMapsApiKey:"mock",firebase:{apiKey:"mock",authDomain:"mock",projectId:"mock",appId:"mock"}}');
    if (hostname === "test.invalid" && ["/index.html", "/saved-searches.html", "/styles.css", "/search-filters.js", "/app.js", "/account.js"].includes(pathname)) {
      return route.fulfill({ path: pathname.slice(1) });
    }
    return route.abort();
  });
  await page.goto("https://test.invalid/index.html");
  await page.waitForSelector("#startup-overlay", { state: "hidden" });
  return { page, searches: () => searches };
}

for (const width of [390, 1280]) {
  test(`keeps the same 3 km search, five places, draw and scroll at ${width}px`, async t => {
    const { page, searches } = await mockPage(t, width);
    await page.press("#distance", "End");
    await page.click("#search-nearby-button");
    await page.waitForSelector(".place-card");
    await page.locator(".selection-toggle").first().click();
    await page.waitForSelector('.selection-toggle[aria-pressed="false"]');
    await page.click("#draw-button");
    await page.waitForSelector("#draw-result h3");
    await page.evaluate(() => window.scrollTo(0, 600));
    const snapshot = () => page.evaluate(() => ({
      scroll: scrollY, title: document.querySelector("#planner-title").textContent,
      slot: CHIHSHA_ACCOUNT.editingSlot, state: CHIHSHA_APP.captureSearchState(),
      names: [...document.querySelectorAll(".place-title")].map(el => el.textContent),
      excluded: document.querySelector(".selection-toggle").getAttribute("aria-pressed"),
      winner: document.querySelector("#draw-result h3").textContent
    }));
    const before = await snapshot();
    assert.equal(before.scroll, 600);
    assert.equal(before.state.filters.radiusMeters, 3000);
    assert.equal(before.names.length, 5);
    await page.click(".saved-search-link");
    await page.locator(".saved-default-button").nth(1).click();
    await page.waitForSelector('.saved-card:nth-child(2) [aria-pressed="true"]');
    await page.click(".saved-page-footer a");
    await page.waitForSelector("#top");
    assert.deepEqual(await snapshot(), before);
    await page.click(".saved-search-link");
    await page.goBack();
    assert.deepEqual(await snapshot(), before);
    await page.goForward();
    await page.click(".brand");
    await page.waitForSelector("#top");
    assert.deepEqual(await snapshot(), before);
    await page.click("#search-nearby-button");
    await page.waitForSelector("#search-nearby-button:enabled");
    assert.equal(searches(), 1);
    await page.reload();
    await page.waitForSelector("#startup-overlay", { state: "hidden" });
    assert.equal(await page.inputValue("#distance"), "1000");
    assert.equal(await page.locator(".place-card").count(), 0);
    assert.equal(searches(), 1);
  });
}

test("explicit card replaces the search, logout clears hidden results", async t => {
  const { page, searches } = await mockPage(t, 390);
  await page.click("#search-nearby-button");
  await page.waitForSelector(".place-card");
  await page.click("#save-search-as-button");
  await page.click("#saved-search-limit-dialog a");
  await page.locator(".saved-card-open").last().click();
  await page.waitForSelector("#startup-overlay", { state: "hidden" });
  assert.equal(await page.inputValue("#distance"), "1500");
  assert.equal(await page.locator(".place-card").count(), 0);
  assert.equal(searches(), 1);
  await page.click("#search-nearby-button");
  await page.waitForSelector(".place-card");
  await page.click(".saved-search-link");
  await page.click("#account-button");
  await page.click(".saved-page-footer a");
  await page.waitForSelector("#top");
  assert.equal(await page.inputValue("#distance"), "500");
  assert.equal(await page.locator(".place-card").count(), 0);
  assert.equal(await page.textContent("#planner-title"), "搜尋條件");
});

test("clearing the default keeps this search and a reload starts fresh", async t => {
  const { page, searches } = await mockPage(t, 390);
  await page.press("#distance", "End");
  await page.click("#search-button");
  await page.waitForSelector("#hero-pick h3");
  const winner = await page.textContent("#hero-pick h3");
  await page.click(".saved-search-link");
  await page.click('.saved-default-button[aria-pressed="true"]');
  await page.waitForSelector("#page-message.success");
  await page.click(".saved-page-footer a");
  await page.waitForSelector("#top");
  assert.equal(await page.inputValue("#distance"), "3000");
  assert.equal(await page.textContent("#hero-pick h3"), winner);
  await page.reload();
  await page.waitForSelector("#startup-overlay", { state: "hidden" });
  assert.equal(await page.inputValue("#distance"), "500");
  assert.equal(await page.textContent("#planner-title"), "搜尋條件");
  assert.equal(await page.locator(".place-card").count(), 0);
  assert.equal(searches(), 1);
});

test("deleting the active slot detaches the unsaved search without losing results", async t => {
  const { page } = await mockPage(t, 1280);
  await page.press("#distance", "End");
  await page.click("#search-nearby-button");
  await page.waitForSelector(".place-card");
  await page.click(".saved-search-link");
  page.once("dialog", dialog => dialog.accept());
  await page.locator(".saved-delete-button").first().click();
  await page.waitForFunction(() => document.querySelectorAll(".saved-card").length === 2);
  await page.goBack();
  assert.equal(await page.evaluate(() => CHIHSHA_ACCOUNT.editingSlot), null);
  assert.equal(await page.textContent("#planner-title"), "搜尋條件");
  assert.equal(await page.inputValue("#distance"), "3000");
  assert.equal(await page.locator(".place-card").count(), 5);
});

test("a delayed Places response cannot repopulate the page after logout", { timeout: 15000 }, async t => {
  const started = Promise.withResolvers();
  const response = Promise.withResolvers();
  const { page } = await mockPage(t, 390, () => {
    started.resolve();
    return response.promise;
  });
  await page.click("#search-nearby-button");
  await started.promise;
  await page.click(".saved-search-link");
  await page.click("#account-button");
  await page.waitForFunction(() => !CHIHSHA_ACCOUNT.user);
  response.resolve();
  await page.click(".saved-page-footer a");
  await page.waitForSelector("#search-nearby-button:enabled");
  assert.equal(await page.locator(".place-card").count(), 0);
  assert.equal(await page.isHidden("#results-section"), true);
});

test("refresh on the saved route discards the old search and allows a fresh return", async t => {
  const { page, searches } = await mockPage(t, 390);
  await page.press("#distance", "End");
  await page.click(".saved-search-link");
  await page.reload();
  await page.waitForSelector("#saved-startup-overlay", { state: "hidden" });
  await page.locator(".saved-default-button").nth(1).click();
  await page.waitForSelector("#page-message.success");
  await page.click(".saved-page-footer a");
  await page.waitForSelector("#startup-overlay", { state: "hidden" });
  assert.equal(await page.inputValue("#distance"), "1000");
  assert.equal(searches(), 0);
});

test("saved cards show filter labels on both routes without horizontal overflow", async t => {
  const { page } = await mockPage(t, 320);
  await page.click(".saved-search-link");
  for (const reload of [false, true]) {
    if (reload) await page.reload();
    await page.waitForSelector(".saved-filters");
    const cards = page.locator(".saved-filters");
    assert.equal(await cards.nth(1).locator(".saved-meal").count(), 4);
    assert.ok(await cards.nth(1).locator(".saved-meal").evaluateAll(items => items.every(item =>
      item.offsetHeight <= Math.ceil(parseFloat(getComputedStyle(item).lineHeight)))));
    assert.deepEqual(await cards.first().locator("dd").allTextContents(),
      ["500 公尺", "$ 至 $$", "不限", "1 種｜台灣料理"]);
    assert.deepEqual(await cards.nth(1).locator("dd").allTextContents(),
      ["1000 公尺", "$$$ 至 $$$$（包含價位未知）", "僅限營業中", "4 種｜台灣料理、日式料理、火鍋／燒烤、甜點／烘焙／冰品"]);
    assert.ok(await cards.evaluateAll(items => items.every(item => item.scrollWidth <= item.clientWidth && item.getBoundingClientRect().right <= innerWidth)));
  }
});

test("responsive layout keeps the heading, actions and long saved names inside the viewport", async t => {
  const { page } = await mockPage(t, 320);
  await page.evaluate(() => {
    document.querySelector("#planner-title").textContent = "W".repeat(40);
    document.querySelector("#account-button").textContent = "Google 登入";
  });
  for (const width of [320, 349, 350, 375, 390, 650, 651, 768, 1440]) {
    await page.setViewportSize({ width, height: width === 320 ? 568 : 800 });
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const layout = await page.evaluate(() => {
      const box = selector => document.querySelector(selector).getBoundingClientRect();
      const title = document.querySelector(".home-intro h1");
      return {
        noOverflow: document.documentElement.scrollWidth <= innerWidth,
        oneLine: title.offsetHeight <= Math.ceil(parseFloat(getComputedStyle(title).lineHeight)),
        headingVisible: box("#planner-title").bottom <= innerHeight,
        topbarFits: box("#account-button").right <= box(".topbar").right + 1 &&
          box(".saved-search-link").left > box(".brand").right,
        buttonsFit: box("#search-nearby-button").right < box(".planner").right,
        touchTargets: [".meal-chip", ".saved-search-link", "#search-nearby-button", "#location-button"]
          .every(selector => box(selector).height >= 44),
        tracksAligned: innerWidth <= 650 || box("#distance").top === box(".dual-range").top,
      };
    });
    for (const [check, ok] of Object.entries(layout)) assert.ok(ok, width + "px " + check);
  }
});

test("both price handles and distance slider can be dragged", async t => {
  const { page } = await mockPage(t, 390);
  const drag = async (selector, start, end) => {
    const input = page.locator(selector);
    await input.scrollIntoViewIfNeeded();
    const { x, y, width, height } = await input.boundingBox();
    const position = fraction => x + 11 + (width - 22) * fraction;
    await page.mouse.move(position(start), y + height / 2);
    await page.mouse.down();
    await page.mouse.move(position(end), y + height / 2, { steps: 8 });
    await page.mouse.up();
  };
  await drag("#price-max", 1 / 3, 1);
  await drag("#price-min", 0, 1 / 3);
  await drag("#distance", 1 / 11, 1);
  assert.equal(await page.textContent("#price-min-label"), "$$");
  assert.equal(await page.textContent("#price-max-label"), "$$$$");
  assert.equal(await page.textContent("#distance-output"), "3 公里");
});

test("home draw keeps the empty search message even on a cached retry", async t => {
  const { page, searches } = await mockPage(t, 390);
  const alignment = () => page.locator("#hero-pick").evaluate(el => getComputedStyle(el).textAlign);
  await page.check("#open-now-only");
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await page.click("#search-button");
    await page.waitForSelector("#search-button:enabled");
    assert.equal(await page.innerText("#status-message"), "沒有符合查詢條件的結果");
    assert.equal(await page.isVisible("#hero-pick"), true);
    assert.equal(await page.innerText("#hero-pick"), "沒有符合查詢條件的結果");
    assert.equal(await alignment(), "center");
    assert.equal(await page.innerText("#results-list"), "沒有符合查詢條件的結果");
  }
  assert.equal(searches(), 1);
  await page.uncheck("#open-now-only");
  await page.click("#search-button");
  await page.waitForSelector("#hero-pick h3");
  assert.doesNotMatch(await page.innerText("#hero-pick"), /沒有符合/);
  assert.equal(await alignment(), "left");
  assert.equal(searches(), 2);
});

test("excluding the winner clears the pick and rejoining clears the warning", async t => {
  const { page } = await mockPage(t, 390);
  await page.click("#search-button");
  const winner = await page.innerText("#hero-pick h3");
  await page.locator(".place-card").filter({ hasText: winner }).locator(".selection-toggle").click();
  await page.waitForSelector('.selection-toggle[aria-pressed="false"]');
  assert.equal(await page.isVisible("#hero-pick"), false);
  for (const button of await page.locator(".selection-toggle").all()) {
    if (await button.getAttribute("aria-pressed") === "true") await button.click();
  }
  await page.waitForSelector("#draw-button:disabled");
  assert.match(await page.innerText("#status-message"), /至少保留/);
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    if (width === 1280) await page.press("#distance", "End");
    await page.click("#search-button");
    await page.waitForSelector("#search-button:enabled");
    assert.equal(await page.locator(".place-card").count(), 5);
    assert.equal(await page.isVisible("#hero-pick"), true);
    assert.equal(await page.innerText("#hero-pick"), "請至少保留一家店家參與抽選。");
    assert.equal(await page.locator("#hero-pick").evaluate(el => getComputedStyle(el).textAlign), "center");
  }
  await page.locator(".selection-toggle").first().click();
  await page.waitForSelector("#draw-button:enabled");
  assert.equal(await page.isVisible("#hero-pick"), false);
  await page.click("#search-button");
  assert.equal(await page.innerText("#hero-pick h3"), "店家0");
  await page.click("#draw-button");
  assert.equal(await page.innerText("#draw-result h3"), "店家0");
  assert.doesNotMatch(await page.innerText("#status-message"), /至少保留/);
  await page.locator(".selection-toggle").first().click();
  await page.waitForSelector("#draw-button:disabled");
  assert.equal(await page.isVisible("#draw-result"), false);
});

test("only explicit daily Nearby Search exhaustion shows the daily warning", async t => {
  const { page } = await mockPage(t, 1280);
  await page.click("#search-nearby-button");
  await page.waitForSelector(".place-card");
  await page.press("#distance", "End");
  for (const [code, message, expected] of [
    ["RESOURCE_EXHAUSTED", "Quota exceeded for quota limit 'SearchNearby requests per day'", "今日附近搜尋額度已達上限，配額重設後可再試。"],
    ["RESOURCE_EXHAUSTED", "Quota exceeded for requests per minute", "附近搜尋暫時無法使用，請稍後再試。"],
    ["OVER_QUERY_LIMIT", "Too many requests", "附近搜尋暫時無法使用，請稍後再試。"],
    ["REQUEST_DENIED", "API key invalid", "附近搜尋授權失敗，請聯絡網站管理員。"],
    ["PERMISSION_DENIED", "Billing disabled", "附近搜尋授權失敗，請聯絡網站管理員。"],
  ]) {
    await page.evaluate(({ code, message }) => {
      window.google.maps.importLibrary = async () => ({ Place: {
        async searchNearby() { throw Object.assign(new Error(message), { code }); }
      } });
    }, { code, message });
    await page.click("#search-nearby-button");
    await page.waitForSelector("#search-nearby-button:enabled");
    assert.equal(await page.innerText("#status-message"), expected);
    assert.equal(await page.innerText("#results-list"), expected);
  }
});

test("a changed search displays saved exclusions and allows rejoining", async t => {
  const { page } = await mockPage(t, 390);
  await page.click("#search-nearby-button");
  await page.locator(".selection-toggle").first().click();
  await page.waitForSelector('.selection-toggle[aria-pressed="false"]');
  await page.press("#distance", "End");
  await page.click("#search-nearby-button");
  await page.waitForSelector("#search-nearby-button:enabled");
  const first = page.locator(".selection-toggle").first();
  assert.equal(await first.innerText(), "未加入抽選");
  assert.equal(await first.getAttribute("aria-pressed"), "false");
  await first.click();
  await page.waitForSelector('.selection-toggle[data-place-index="0"][aria-pressed="true"]');
});
