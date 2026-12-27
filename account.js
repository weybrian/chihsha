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
  let redirectAfterSignIn = null;

  const $ = (selector) => document.querySelector(selector);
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
          const wasSignedIn = Boolean(currentUser);
          currentUser = user;
          updateAccountUI();
          window.CHIHSHA_LOADING?.authReady();
          if (wasSignedIn && !user) window.CHIHSHA_APP?.resetForLogout();
          if (user && location.pathname.endsWith("saved-searches.html")) renderSavedSearches();
          const homePage = location.pathname.endsWith("index.html") || location.pathname.endsWith("/");
          const params = new URLSearchParams(location.search);
          if (user && homePage && (params.has("edit") || params.has("apply"))) {
            loadSavedSearch(params.get("edit") || params.get("apply"), params.has("edit"))
              .finally(() => window.CHIHSHA_LOADING?.locationReady());
          } else if (!user && homePage && (params.has("edit") || params.has("apply"))) {
            window.CHIHSHA_LOADING?.locationReady();
          }
        });
      })();
    }
    await sdkPromise.catch((error) => { sdkPromise = null; throw error; });
  }

  function updateAccountUI() {
    const label = $("#account-label");
    const button = $("#account-button");
    const saveButton = $("#save-search-button");
    if (label) label.textContent = currentUser ? (currentUser.displayName || currentUser.email || "已登入") : "尚未登入";
    if (button) button.textContent = currentUser ? "登出" : "Google 登入";
    if (saveButton) saveButton.disabled = !currentUser;
    const status = $("#account-status");
    if (status) status.textContent = currentUser ? `已登入：${currentUser.displayName || currentUser.email || "Google 帳戶"}` : "請先以 Google 帳戶登入。";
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
    const normalized = String(name).trim();
    if (!normalized || normalized.length > 40) throw new Error("存檔名稱需為 1 至 40 個字元。");
    const state = captureSearch();
    const collection = savedCollection();
    if (slot && !["slot1", "slot2", "slot3"].includes(slot)) throw new Error("無效的搜尋條件存檔。");
    if (slot && !window.confirm("確定要用目前的搜尋位置與條件更新這組存檔嗎？")) return false;
    let targetSlot = slot;
    await firestore.runTransaction(db, async (transaction) => {
      const slots = ["slot1", "slot2", "slot3"];
      const refs = slots.map((candidate) => firestore.doc(collection, candidate));
      const snapshots = [];
      for (const ref of refs) snapshots.push(await transaction.get(ref));
      const existingIndex = slot ? slots.indexOf(slot) : -1;
      if (slot && !snapshots[existingIndex].exists()) throw new Error("找不到要更新的搜尋條件存檔。");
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
    return true;
  }

  async function deleteSearch(slot) {
    await initializeFirebase();
    if (!currentUser || !["slot1", "slot2", "slot3"].includes(slot)) throw new Error("無效的搜尋條件存檔。");
    if (!window.confirm("確定刪除這組搜尋條件存檔嗎？此動作無法復原。")) return false;
    await firestore.deleteDoc(firestore.doc(savedCollection(), slot));
    return true;
  }

  async function applySearch(item, slot = null) {
    if (!window.CHIHSHA_APP?.applySearchState) throw new Error("目前頁面無法套用搜尋條件。");
    window.CHIHSHA_APP.applySearchState(item);
    editingSlot = slot;
    const button = $("#save-search-button");
    if (button && slot) button.textContent = "更新這組存檔";
    setStatusMessage(slot ? `已載入「${item.name}」，修改後可更新這組存檔。` : `已套用「${item.name}」。`);
  }

  function setStatusMessage(message, tone = "") {
    const status = $("#status-message");
    if (!status) return;
    status.textContent = message;
    status.className = `status-message ${tone}`.trim();
  }

  async function loadSavedSearch(slot, edit = false) {
    if (!["slot1", "slot2", "slot3"].includes(slot)) return;
    try {
      const saved = await getSavedSearches();
      const item = saved[Number(slot.slice(-1)) - 1];
      if (!item) return setStatusMessage("找不到這組搜尋條件存檔。", "error");
      await applySearch(item, edit ? slot : null);
      const input = $("#saved-search-name");
      if (input) input.value = item.name;
    } catch (error) { setStatusMessage(authErrorMessage(error), "error"); }
  }

  async function renderSavedSearches() {
    const list = $("#saved-search-list");
    if (!list || !currentUser) return;
    list.textContent = "載入中…";
    try {
      const saved = await getSavedSearches();
      const cards = saved.filter(Boolean).map((item) => {
        const card = document.createElement("article");
        card.className = "saved-card";
        const title = document.createElement("h2");
        title.textContent = item.name;
        const description = document.createElement("p");
        description.textContent = `搜尋半徑 ${item.filters.radiusMeters} 公尺 · ${item.filters.mealTypes.length} 種餐點`;
        const actions = document.createElement("div");
        actions.className = "saved-card-actions";
        const apply = document.createElement("a");
        apply.className = "button button-primary";
        apply.href = `index.html?apply=${encodeURIComponent(item.slot)}`;
        apply.textContent = "套用條件";
        const edit = document.createElement("a");
        edit.className = "button button-save";
        edit.href = `index.html?edit=${encodeURIComponent(item.slot)}`;
        edit.textContent = "載入並編輯";
        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "button button-save";
        remove.textContent = "刪除";
        remove.addEventListener("click", async () => {
          try { if (await deleteSearch(item.slot)) renderSavedSearches(); }
          catch (error) { showPageMessage(authErrorMessage(error), true); }
        });
        actions.append(apply, edit, remove);
        card.append(title, description, actions);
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

  $(".saved-search-link")?.addEventListener("click", (event) => {
    if (currentUser) return;
    event.preventDefault();
    redirectAfterSignIn = event.currentTarget.href;
    const dialog = $("#login-dialog");
    if (dialog?.showModal) dialog.showModal();
    else window.location.href = redirectAfterSignIn;
  });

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
      redirectAfterSignIn = null;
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
      if (redirectAfterSignIn) window.location.href = redirectAfterSignIn;
    } catch (error) { help.textContent = authErrorMessage(error); }
    finally { button.disabled = false; }
  });

  $("#save-search-button")?.addEventListener("click", () => {
    if (!currentUser) return setStatusMessage("請先以 Google 帳戶登入後儲存。", "error");
    const dialog = $("#save-search-dialog");
    const form = $("#save-search-form");
    const name = $("#saved-search-name");
    if (editingSlot) name.value ||= "";
    form.onsubmit = async (event) => {
      event.preventDefault();
      if (event.submitter?.value === "cancel") return dialog.close();
      const submit = $("#confirm-save-search");
      submit.disabled = true;
      try {
        const saved = await saveSearch(name.value, editingSlot);
        if (saved) {
          dialog.close();
          setStatusMessage(editingSlot ? "搜尋條件存檔已更新。" : "搜尋條件已儲存。", "success");
          if (!editingSlot) editingSlot = null;
          if (location.pathname.endsWith("saved-searches.html")) renderSavedSearches();
        }
      } catch (error) { $("#save-search-help").textContent = authErrorMessage(error); }
      finally { submit.disabled = false; }
    };
    if (dialog?.showModal) dialog.showModal();
  });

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
      window.CHIHSHA_LOADING?.authReady();
      const params = new URLSearchParams(location.search);
      if (params.has("edit") || params.has("apply")) window.CHIHSHA_LOADING?.locationReady();
    });
  } else {
    setStatusMessage("尚未設定 Firebase Web App 資訊。", "error");
    window.CHIHSHA_LOADING?.authReady();
    const params = new URLSearchParams(location.search);
    if (params.has("edit") || params.has("apply")) window.CHIHSHA_LOADING?.locationReady();
  }
})();
