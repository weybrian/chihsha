(() => {
  const sdkBase = "https://www.gstatic.com/firebasejs/13.4.0/";
  const config = window.CHIHSHA_CONFIG?.firebase;
  let sdkPromise;
  let firebaseAuth;
  let firestore;
  let auth;
  let db;
  let currentUser = null;
  let editingSlot = null;
  let editingName = null;
  let openSavedAfterSignIn = false;
  let searchScroll = 0;
  let saveDialogNames = null;
  let saveDialogCanCreate = true;

  function finishSavedPageStartup(message = "登入狀態確認完成…") {
    const overlay = $("#saved-startup-overlay");
    if (!overlay || overlay.hidden) return;
    $("#saved-startup-message").textContent = message;
    overlay.querySelector(".startup-progress-fill").style.width = "100%";
    overlay.querySelector(".startup-progress-track").setAttribute("aria-valuenow", "100");
    overlay.querySelector(".startup-percent").textContent = "100%";
    overlay.classList.add("is-complete");
    window.setTimeout(() => { overlay.hidden = true; }, 220);
  }

  const $ = (selector) => document.querySelector(selector);
  const searchView = $("#top");
  const savedView = $("#saved-view");
  const searchTitle = document.title;
  savedView.innerHTML = `
        <section class="saved-page-card">
          <div class="saved-page-heading">
            <h1 tabindex="-1">我的搜尋條件存檔</h1>
            <p>最多保存三組位置與篩選條件。點「預設」後，下次登入或重新載入搜尋頁時會自動套用。再點一次即可取消。</p>
          </div>
          <p id="account-status" class="status-message">請先以 Google 帳戶登入。</p>
          <p id="page-message" class="status-message" role="status" aria-live="polite"></p>
          <div id="saved-search-list" class="saved-search-list"><p class="saved-empty">登入後即可管理搜尋條件存檔。</p></div>
          <div class="saved-page-footer">
            <a class="button button-primary" href="index.html">回到搜尋頁</a>
            <button id="delete-account-button" class="text-button delete-account-button" type="button">永久刪除 Chihsha 帳戶</button>
          </div>
        </section>
  `;

  function switchView(showSaved) {
    if (showSaved === searchView.hidden) return;
    if (showSaved) searchScroll = window.scrollY;
    searchView.hidden = showSaved;
    savedView.hidden = !showSaved;
    $(".saved-search-link").hidden = showSaved;
    document.title = showSaved ? "我的搜尋條件存檔｜吃啥 Chihsha" : searchTitle;
    if (showSaved) {
      showPageMessage("");
      if (currentUser) renderSavedSearches();
    }
    const focusTarget = showSaved ? savedView.querySelector("h1") : $(".saved-search-link");
    focusTarget.focus({ preventScroll: true });
    window.scrollTo(0, showSaved ? 0 : searchScroll);
  }

  function openSavedView() {
    if (searchView.hidden) return;
    $("#saved-search-limit-dialog")?.close();
    history.pushState({ savedView: true }, "", "saved-searches.html");
    switchView(true);
  }

  function plainClick(event) {
    return event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey;
  }

  if (searchView) {
    // Keep the live search DOM and Places objects in this document only.
    history.scrollRestoration = "manual";
    window.addEventListener("popstate", () => switchView(history.state?.savedView === true));
    for (const link of document.querySelectorAll('a[href="saved-searches.html"]')) {
      link.addEventListener("click", (event) => {
        if (!plainClick(event)) return;
        event.preventDefault();
        if (currentUser) return openSavedView();
        openSavedAfterSignIn = true;
        $("#login-dialog").showModal();
      });
    }
    $("#login-dialog").addEventListener("close", () => { openSavedAfterSignIn = false; });
    for (const link of [$(".brand"), $(".saved-page-footer a")]) {
      link.addEventListener("click", (event) => {
        if (!plainClick(event)) return;
        event.preventDefault();
        if (searchView.hidden) history.back();
        else window.scrollTo({ top: 0, behavior: "smooth" });
      });
    }
  }

  const readyConfig = () => config && ["apiKey", "authDomain", "projectId", "appId"].every((key) => {
    const value = config[key];
    return typeof value === "string" && value.length > 0 && !value.startsWith("YOUR_");
  });

  async function initializeFirebase() {
    if (auth && db) return;
    if (!readyConfig()) throw new Error("尚未設定 Firebase Web App 資訊。請先完成 Firebase 專案設定。" );
    if (!sdkPromise) {
      sdkPromise = (async () => {
        try {
          [firebaseAuth, firestore] = await Promise.all([
            import(`${sdkBase}firebase-auth.js`),
            import(`${sdkBase}firebase-firestore.js`),
          ]);
          const { initializeApp, getApps, getApp } = await import(`${sdkBase}firebase-app.js`);
          const app = getApps().length ? getApp() : initializeApp(config);
          auth = firebaseAuth.getAuth(app);
          db = firestore.getFirestore(app);
        } catch {
          throw new Error("Firebase SDK 載入失敗，請檢查網路連線。");
        }
        firebaseAuth.onAuthStateChanged(auth, (user) => {
          const previous = currentUser;
          currentUser = user;
          if (previous && previous.uid !== user?.uid) {
            searchScroll = 0;
            editingSlot = editingName = null;
            window.CHIHSHA_APP?.resetForLogout();
            window.CHIHSHA_LOADING?.locationReady();
            $("#saved-search-list")?.replaceChildren();
            showPageMessage("");
          }
          updateAccountUI();
          finishSavedPageStartup();
          window.CHIHSHA_LOADING?.authReady();
          if (user && !savedView.hidden) renderSavedSearches();
          if (window.CHIHSHA_APP && !(previous && !user)) restoreSearch(user);
        });
      })();
    }
    await sdkPromise.catch((error) => { sdkPromise = null; throw error; });
  }

  function updateAccountUI() {
    const label = $("#account-label");
    const button = $("#account-button");
    const saveButton = $("#save-search-button");
    const saveAsButton = $("#save-search-as-button");
    if (label) label.textContent = currentUser ? (currentUser.displayName || currentUser.email || "已登入") : "尚未登入";
    if (button) button.textContent = currentUser ? "登出" : "Google 登入";
    if (saveButton) {
      saveButton.hidden = !currentUser;
      saveButton.disabled = !currentUser;
    }
    if (saveAsButton) {
      saveAsButton.hidden = !currentUser;
      saveAsButton.disabled = !currentUser;
    }
    const status = $("#account-status");
    if (status) status.hidden = Boolean(currentUser);
    const deleteButton = $("#delete-account-button");
    if (deleteButton) deleteButton.disabled = !currentUser;
  }

  function authErrorMessage(error) {
    const code = error?.code || "";
    if (code.includes("popup-closed-by-user")) return "登入視窗已關閉，尚未完成登入。";
    if (code.includes("unauthorized-domain")) return "目前網站尚未加入 Firebase 授權網域。";
    if (code.includes("requires-recent-login")) return "請重新登入後，再試一次刪除帳戶。";
    return error?.message || "Firebase 操作失敗，請稍後再試。";
  }

  async function signIn() {
    await initializeFirebase();
    const keep = $("#keep-signed-in")?.checked === true;
    await firebaseAuth.setPersistence(auth, keep ? firebaseAuth.browserLocalPersistence : firebaseAuth.browserSessionPersistence);
    const provider = new firebaseAuth.GoogleAuthProvider();
    await firebaseAuth.signInWithPopup(auth, provider);
  }

  async function signOut() {
    if (auth) await firebaseAuth.signOut(auth);
  }

  function savedCollection(uid = currentUser?.uid) {
    if (!uid) throw new Error("請先登入 Google 帳戶。");
    return firestore.collection(db, "users", uid, "savedSearches");
  }

  function defaultRef(uid) {
    return firestore.doc(db, "users", uid, "preferences", "defaultSearch");
  }

  function matchesDefault(item, preference) {
    return !!item && item.slot === preference?.slot && item.createdAt.isEqual(preference.createdAt);
  }

  function drawPreferencesRef(uid = currentUser?.uid) {
    if (!uid) throw new Error("請先登入 Google 帳戶。");
    return firestore.doc(db, "users", uid, "preferences", "draw");
  }

  async function getExcludedPlaceIds() {
    await initializeFirebase();
    if (!currentUser) throw new Error("請先登入 Google 帳戶。");
    const snapshot = await firestore.getDoc(drawPreferencesRef());
    if (!snapshot.exists()) return [];
    const placeIds = snapshot.data().excludedPlaceIds;
    return Array.isArray(placeIds) ? placeIds.filter((placeId) => typeof placeId === "string") : [];
  }

  async function setPlaceExcluded(placeId, excluded) {
    await initializeFirebase();
    if (!currentUser) throw new Error("請先登入 Google 帳戶。");
    if (typeof placeId !== "string" || !placeId || typeof excluded !== "boolean") throw new Error("無效的店家抽選設定。");
    const reference = drawPreferencesRef();
    await firestore.runTransaction(db, async (transaction) => {
      const snapshot = await transaction.get(reference);
      const storedIds = snapshot.exists() ? snapshot.data().excludedPlaceIds : [];
      const excludedIds = new Set(Array.isArray(storedIds) ? storedIds.filter((id) => typeof id === "string") : []);
      const wasExcluded = excludedIds.has(placeId);
      if (wasExcluded === excluded) return;
      if (excluded) excludedIds.add(placeId);
      else excludedIds.delete(placeId);
      if (excludedIds.size === 0 && snapshot.exists()) {
        transaction.delete(reference);
        return;
      }
      transaction.set(reference, {
        excludedPlaceIds: [...excludedIds],
        updatedAt: firestore.serverTimestamp(),
      });
    });
  }

  async function getSavedSearches() {
    await initializeFirebase();
    if (!currentUser) throw new Error("請先登入 Google 帳戶。");
    const snapshots = await Promise.all(["slot1", "slot2", "slot3"].map((slot) => firestore.getDoc(firestore.doc(savedCollection(), slot))));
    return snapshots.map((snapshot, index) => snapshot.exists() ? { slot: `slot${index + 1}`, ...snapshot.data() } : null);
  }

  function captureSearch() {
    const state = window.CHIHSHA_APP?.captureSearchState();
    if (!state) throw new Error("搜尋頁面尚未準備完成，請重新載入後再試。");
    return state;
  }

  async function saveSearch(name, slot = null) {
    await initializeFirebase();
    if (!currentUser) throw new Error("請先登入 Google 帳戶。");
    const normalized = String(name).normalize("NFC").trim();
    const comparableName = normalized.toLocaleLowerCase();
    if (!normalized || normalized.length > 40) throw new Error("存檔名稱需為 1 至 40 個字元。");
    const state = captureSearch();
    const collection = savedCollection();
    if (slot && !["slot1", "slot2", "slot3"].includes(slot)) throw new Error("無效的搜尋條件存檔。");
    let targetSlot = slot;
    await firestore.runTransaction(db, async (transaction) => {
      const slots = ["slot1", "slot2", "slot3"];
      const refs = slots.map((candidate) => firestore.doc(collection, candidate));
      const snapshots = [];
      for (const ref of refs) snapshots.push(await transaction.get(ref));
      const existingIndex = slot ? slots.indexOf(slot) : -1;
      if (slot && !snapshots[existingIndex].exists()) throw new Error("找不到要更新的搜尋條件存檔。");
      if (snapshots.some((snapshot, index) => snapshot.exists()
        && index !== existingIndex
        && String(snapshot.data().name || "").normalize("NFC").trim().toLocaleLowerCase() === comparableName)) {
        throw new Error("存檔名稱已存在，請使用不同名稱。");
      }
      if (!slot) {
        const freeIndex = snapshots.findIndex((snapshot) => !snapshot.exists());
        if (freeIndex < 0) throw new Error("已達三組上限，請先到「我的搜尋條件存檔」刪除一組。");
        targetSlot = slots[freeIndex];
      }
      const old = slot ? snapshots[existingIndex].data() : null;
      transaction.set(firestore.doc(collection, targetSlot), {
        ...state,
        name: normalized,
        createdAt: old ? old.createdAt : firestore.serverTimestamp(),
        updatedAt: firestore.serverTimestamp(),
      });
    });
    return targetSlot;
  }

  async function deleteSearch(slot) {
    await initializeFirebase();
    if (!currentUser || !["slot1", "slot2", "slot3"].includes(slot)) throw new Error("無效的搜尋條件存檔。");
    if (!window.confirm("確定刪除這組搜尋條件存檔嗎？此動作無法復原。")) return false;
    const uid = currentUser.uid;
    const preference = defaultRef(uid);
    const search = firestore.doc(savedCollection(uid), slot);
    await firestore.runTransaction(db, async (transaction) => {
      const snapshot = await transaction.get(preference);
      if (snapshot.data()?.slot === slot) transaction.delete(preference);
      transaction.delete(search);
    });
    if (currentUser?.uid === uid && editingSlot === slot) {
      editingSlot = editingName = null;
      $("#planner-title").textContent = "搜尋條件";
      setStatusMessage("原存檔已刪除，目前搜尋條件仍保留。");
    }
    return true;
  }

  async function applySearch(item, slot = null) {
    if (!window.CHIHSHA_APP?.applySearchState) throw new Error("目前頁面無法套用搜尋條件。");
    window.CHIHSHA_APP.applySearchState(item);
    const plannerTitle = $("#planner-title");
    if (plannerTitle) plannerTitle.textContent = item.name;
    editingSlot = slot;
    editingName = slot ? item.name : null;
    setStatusMessage(slot ? `已載入「${item.name}」，按「儲存」可更新這組存檔。` : `已套用「${item.name}」。`);
  }

  function setStatusMessage(message, tone = "") {
    const status = $("#status-message");
    if (!status) return;
    status.textContent = message;
    status.className = `status-message ${tone}`.trim();
  }

  async function restoreSearch(user) {
    const params = new URLSearchParams(location.search);
    const explicit = params.get("edit") || params.get("apply");
    try {
      if (user) {
        const preference = explicit ? null : (await firestore.getDoc(defaultRef(user.uid))).data();
        const slot = explicit || preference?.slot;
        if (["slot1", "slot2", "slot3"].includes(slot)) {
          const snapshot = await firestore.getDoc(firestore.doc(savedCollection(user.uid), slot));
          if (user !== currentUser) return;
          const item = snapshot.exists() ? { ...snapshot.data(), slot } : null;
          if (item && (explicit || matchesDefault(item, preference))) {
            await applySearch(item, slot);
            if (explicit) history.replaceState(null, "", location.pathname);
            return;
          }
          if (explicit) setStatusMessage("找不到這組搜尋條件存檔。", "error");
        }
      }
    } catch (error) {
      if (user === currentUser) setStatusMessage(authErrorMessage(error), "error");
    } finally {
      if (user === currentUser) window.CHIHSHA_APP.ensureLocation();
    }
  }

  // Back/forward cache can restore a page with an obsolete selection.
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) location.reload();
  });

  function createDefaultButton(item, selectedSlot, onChange) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "button saved-default-button";
    button.textContent = "預設";
    button.setAttribute("aria-label", `預設：${item.name}`);
    button.setAttribute("aria-pressed", String(item.slot === selectedSlot));
    button.addEventListener("click", () => {
      if (button.getAttribute("aria-disabled") === "true") return;
      const selected = button.getAttribute("aria-pressed") === "true";
      onChange(selected ? null : item.slot);
    });
    return button;
  }

  function savedFilterDetails(filters) {
    const [min, max] = savedPriceRange(filters);
    const range = min === max ? priceLabels[min] : `${priceLabels[min]} 至 ${priceLabels[max]}`;
    const meals = mealGroups.filter(group => filters.mealTypes.includes(group.id));
    const details = document.createElement("dl");
    details.className = "saved-filters";
    for (const [label, value] of [
      ["搜尋半徑", `${filters.radiusMeters} 公尺`],
      ["價位範圍", range + (filters.includeUnknownPrice ? "（包含價位未知）" : "")],
      ["營業狀態", filters.openNowOnly ? "僅限營業中" : "不限"],
      ["餐點類型", meals],
    ]) {
      const term = document.createElement("dt");
      term.textContent = label;
      const description = document.createElement("dd");
      if (Array.isArray(value)) {
        description.append(`${value.length} 種｜`);
        value.forEach((group, index) => {
          const meal = document.createElement("span");
          meal.className = "saved-meal";
          meal.textContent = group.label + (index < value.length - 1 ? "、" : "");
          description.append(meal);
        });
      } else {
        description.textContent = value;
      }
      details.append(term, description);
    }
    return details;
  }

  async function renderSavedSearches() {
    const list = $("#saved-search-list");
    if (!list || !currentUser) return;
    const user = currentUser;
    list.textContent = "載入中…";
    try {
      const preferenceRef = defaultRef(user.uid);
      const [saved, preference] = await Promise.all([
        getSavedSearches(),
        firestore.getDoc(preferenceRef).catch(() => {
          if (user === currentUser) showPageMessage("無法讀取預設設定，請重新整理後再試。", true);
          return null;
        }),
      ]);
      if (user !== currentUser) return;
      const selectedSlot = saved.find(item => matchesDefault(item, preference?.data()))?.slot;
      const buttons = new Map();
      async function changeDefault(slot) {
        if (user !== currentUser) return;
        for (const button of buttons.values()) button.setAttribute("aria-disabled", "true");
        try {
          if (slot) {
            const item = saved.find(entry => entry?.slot === slot);
            await firestore.setDoc(preferenceRef, { slot, createdAt: item.createdAt });
          } else {
            await firestore.deleteDoc(preferenceRef);
          }
          if (user !== currentUser) return;
          for (const [key, button] of buttons) button.setAttribute("aria-pressed", String(key === slot));
          showPageMessage(slot ? "已設定預設搜尋條件。" : "已取消預設，下次將使用初始值。");
        } catch (error) {
          if (user === currentUser) showPageMessage(authErrorMessage(error), true);
        } finally {
          for (const button of buttons.values()) button.removeAttribute("aria-disabled");
        }
      }
      const cards = saved.filter(Boolean).map((item) => {
        const card = document.createElement("article");
        card.className = "saved-card";
        const open = document.createElement("a");
        open.className = "saved-card-open";
        open.href = `index.html?edit=${encodeURIComponent(item.slot)}`;
        const title = document.createElement("h2");
        title.textContent = item.name;
        const actions = document.createElement("div");
        open.append(title, savedFilterDetails(item.filters));
        actions.className = "saved-card-actions";
        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "button saved-delete-button";
        remove.setAttribute("aria-label", `刪除存檔：${item.name}`);
        remove.title = "刪除存檔";
        remove.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6m4-6v6M5.5 7l1 14h11l1-14M9 7V4h6v3" /></svg>';
        remove.addEventListener("click", async () => {
          try { if (await deleteSearch(item.slot)) renderSavedSearches(); }
          catch (error) { showPageMessage(authErrorMessage(error), true); }
        });
        card.addEventListener("click", (event) => {
          if (event.target.closest("a, button")) return;
          window.location.href = open.href;
        });
        const toggle = createDefaultButton(item, selectedSlot, changeDefault);
        toggle.disabled = !preference;
        buttons.set(item.slot, toggle);
        actions.append(toggle, remove);
        card.append(open, actions);
        return card;
      });
      if (!cards.length) {
        const empty = document.createElement("p");
        empty.className = "saved-empty";
        empty.textContent = "目前沒有存檔。回到搜尋頁，設定位置與條件後即可儲存。";
        cards.push(empty);
      }
      list.replaceChildren(...cards);
    } catch (error) { showPageMessage(authErrorMessage(error), true); }
  }

  function showPageMessage(message, error = false) {
    const status = $("#page-message");
    if (status) {
      status.textContent = message;
      status.className = error ? "status-message error" : "status-message success";
    }
  }

  async function deleteAccount() {
    await initializeFirebase();
    if (!currentUser) throw new Error("請先登入 Google 帳戶。");
    if (!window.confirm("確定永久刪除 Chihsha 帳戶、搜尋條件存檔與未加入抽選清單嗎？此動作無法復原。")) return false;
    const provider = new firebaseAuth.GoogleAuthProvider();
    await firebaseAuth.reauthenticateWithPopup(currentUser, provider);
    const collection = savedCollection();
    await firestore.deleteDoc(defaultRef(currentUser.uid));
    for (const slot of ["slot1", "slot2", "slot3"]) {
      const ref = firestore.doc(collection, slot);
      const snapshot = await firestore.getDoc(ref);
      if (snapshot.exists()) await firestore.deleteDoc(ref);
    }
    const preferencesRef = drawPreferencesRef();
    const preferencesSnapshot = await firestore.getDoc(preferencesRef);
    if (preferencesSnapshot.exists()) await firestore.deleteDoc(preferencesRef);
    await firebaseAuth.deleteUser(currentUser);
    location.href = "index.html";
    return true;
  }

  window.CHIHSHA_ACCOUNT = {
    get user() { return currentUser; },
    get editingSlot() { return editingSlot; },
    initializeFirebase,
    signIn,
    signOut,
    getSavedSearches,
    getExcludedPlaceIds,
    setPlaceExcluded,
    saveSearch,
    deleteSearch,
    applySearch,
    deleteAccount,
    authErrorMessage,
  };

  $("#account-button")?.addEventListener("click", async () => {
    const button = $("#account-button");
    button.disabled = true;
    try {
      if (currentUser) await signOut();
      else if ($("#login-dialog")?.showModal) $("#login-dialog").showModal();
      else await signIn();
    } catch (error) { setStatusMessage(authErrorMessage(error), "error"); showPageMessage(authErrorMessage(error), true); }
    finally { button.disabled = false; }
  });

  $("#login-form")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (event.submitter?.value === "cancel") {
      openSavedAfterSignIn = false;
      return $("#login-dialog").close();
    }
    const button = $("#confirm-login");
    const help = $("#login-help");
    button.disabled = true;
    help.textContent = "正在連線並等待 Google 登入…";
    try {
      await signIn();
      $("#login-dialog").close();
      help.textContent = "";
      if (openSavedAfterSignIn) openSavedView();
    } catch (error) { help.textContent = authErrorMessage(error); }
    finally { button.disabled = false; }
  });

  async function openSaveAsDialog() {
    if (!currentUser) return setStatusMessage("請先以 Google 帳戶登入後儲存。", "error");
    const dialog = $("#save-search-dialog");
    const form = $("#save-search-form");
    const name = $("#saved-search-name");
    const submit = $("#confirm-save-search");
    const saveButtons = [$("#save-search-button"), $("#save-search-as-button")].filter(Boolean);
    saveButtons.forEach((button) => { button.disabled = true; });
    let saved;
    try { saved = await getSavedSearches(); }
    catch (error) {
      setStatusMessage(authErrorMessage(error), "error");
      saveButtons.forEach((button) => { button.disabled = !currentUser; });
      return;
    }
    if (!saved.some((item) => !item)) {
      $("#saved-search-limit-dialog")?.showModal();
      saveButtons.forEach((button) => { button.disabled = !currentUser; });
      return;
    }
    name.value = "";
    saveDialogNames = new Set(saved.filter(Boolean).map((item) => item.name.normalize("NFC").trim().toLocaleLowerCase()));
    saveDialogCanCreate = true;
    submit.disabled = true;
    $("#save-search-help").textContent = "名稱不可重複，最多可儲存三組。位置會與條件一併保存。";
    name.oninput = validateSaveName;
    if (dialog?.showModal) dialog.showModal();
    saveButtons.forEach((button) => { button.disabled = !currentUser; });
    validateSaveName();
    form.onsubmit = async (event) => {
      event.preventDefault();
      if (event.submitter?.value === "cancel") return dialog.close();
      submit.disabled = true;
      try {
        const savedSlot = await saveSearch(name.value);
        if (savedSlot) {
          dialog.close();
          editingSlot = savedSlot;
          editingName = name.value.normalize("NFC").trim();
          const plannerTitle = $("#planner-title");
          if (plannerTitle) plannerTitle.textContent = editingName;
          setStatusMessage("已另存為新的搜尋條件。", "success");
        }
      } catch (error) {
        const message = authErrorMessage(error);
        if (message.startsWith("已達三組上限")) {
          dialog.close();
          $("#saved-search-limit-dialog")?.showModal();
        } else {
          $("#save-search-help").textContent = message;
        }
      }
      finally { submit.disabled = false; }
    };
  }

  function validateSaveName() {
    const submit = $("#confirm-save-search");
    const help = $("#save-search-help");
    const name = $("#saved-search-name").value.normalize("NFC").trim();
    if (!saveDialogCanCreate) {
      help.textContent = "已達三組上限，請先刪除一組存檔後再另存。";
      submit.disabled = true;
    } else if (!saveDialogNames) {
      help.textContent = "正在檢查現有存檔名稱…";
      submit.disabled = true;
    } else if (!name) {
      help.textContent = "名稱不可重複，最多可儲存三組。位置會與條件一併保存。";
      submit.disabled = true;
    } else if (name.length > 40) {
      help.textContent = "存檔名稱最多 40 個字元。";
      submit.disabled = true;
    } else if (saveDialogNames.has(name.toLocaleLowerCase())) {
      help.textContent = "這個存檔名稱已被使用，請輸入其他名稱。";
      submit.disabled = true;
    } else {
      help.textContent = "名稱可以使用。最多可儲存三組。";
      submit.disabled = false;
    }
  }

  $("#save-search-button")?.addEventListener("click", async () => {
    if (!currentUser) return setStatusMessage("請先以 Google 帳戶登入後儲存。", "error");
    if (!editingSlot) return openSaveAsDialog();
    const button = $("#save-search-button");
    button.disabled = true;
    try {
      const savedSlot = await saveSearch(editingName, editingSlot);
      editingSlot = savedSlot;
      setStatusMessage(`已更新「${editingName}」存檔。`, "success");
    } catch (error) { setStatusMessage(authErrorMessage(error), "error"); }
    finally { button.disabled = false; }
  });

  $("#save-search-as-button")?.addEventListener("click", openSaveAsDialog);
  $("#close-saved-search-limit")?.addEventListener("click", () => $("#saved-search-limit-dialog")?.close());

  $("#keep-signed-in")?.addEventListener("change", (event) => { event.currentTarget.dataset.touched = "true"; });
  $("#delete-account-button")?.addEventListener("click", async () => {
    const button = $("#delete-account-button");
    button.disabled = true;
    try { await deleteAccount(); }
    catch (error) { showPageMessage(authErrorMessage(error), true); }
    finally { button.disabled = false; }
  });

  updateAccountUI();
  if (readyConfig()) {
    initializeFirebase().catch((error) => {
      setStatusMessage(authErrorMessage(error), "error");
      finishSavedPageStartup("無法確認登入狀態");
      window.CHIHSHA_LOADING?.authReady();
      window.CHIHSHA_APP?.ensureLocation();
    });
  } else {
    setStatusMessage("尚未設定 Firebase Web App 資訊。", "error");
    finishSavedPageStartup("登入服務尚未設定");
    window.CHIHSHA_LOADING?.authReady();
    window.CHIHSHA_APP?.ensureLocation();
  }
})();
