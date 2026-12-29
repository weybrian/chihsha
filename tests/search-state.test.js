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
    assert.deepEqual(await cards.first().locator("dd").allTextContents(),
      ["500 公尺", "$ 至 $$", "不限", "1 種｜台灣料理"]);
    assert.deepEqual(await cards.nth(1).locator("dd").allTextContents(),
      ["1000 公尺", "$$$ 至 $$$$（包含價位未知）", "僅限營業中", "4 種｜台灣料理、日式料理、火鍋／燒烤、甜點／烘焙／冰品"]);
    assert.ok(await cards.evaluateAll(items => items.every(item => item.scrollWidth <= item.clientWidth && item.getBoundingClientRect().right <= innerWidth)));
  }
});
