import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, before, beforeEach, test } from "node:test";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from "@firebase/rules-unit-testing";
import {
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
} from "firebase/firestore";

const projectId = "demo-chihsha-rules";
let testEnv;

before(async () => {
  testEnv = await initializeTestEnvironment({
    projectId,
    firestore: { rules: await readFile("firestore.rules", "utf8") },
  });
});

beforeEach(async () => {
  await testEnv.clearFirestore();
});

after(async () => {
  await testEnv?.cleanup();
});

function savedSearch(overrides = {}) {
  return {
    name: "午餐",
    location: { latitude: 25.033, longitude: 121.5654 },
    filters: {
      radiusMeters: 500,
      mealTypes: ["taiwan", "japanese"],
      minPriceLevel: 1,
      maxPriceLevel: 2,
      includeUnknownPrice: false,
      openNowOnly: true,
    },
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...overrides,
  };
}

function searchRef(db, uid, slot) {
  return doc(db, "users", uid, "savedSearches", slot);
}

test("authenticated owner can create, read, update, and delete their saved search", async () => {
  const db = testEnv.authenticatedContext("owner").firestore();
  const ref = searchRef(db, "owner", "slot1");

  await assertSucceeds(setDoc(ref, savedSearch()));
  const initial = await assertSucceeds(getDoc(ref));
  assert.equal(initial.data().name, "午餐");
  await assertSucceeds(setDoc(ref, {
    ...savedSearch({ name: "晚餐" }),
    createdAt: initial.data().createdAt,
  }));
  await assertSucceeds(deleteDoc(ref));
});

test("rejects unauthenticated and cross-account reads or writes", async () => {
  const ownerDb = testEnv.authenticatedContext("owner").firestore();
  const otherDb = testEnv.authenticatedContext("other").firestore();
  const anonymousDb = testEnv.unauthenticatedContext().firestore();
  const ownerRef = searchRef(ownerDb, "owner", "slot1");

  await assertSucceeds(setDoc(ownerRef, savedSearch()));
  await assertFails(getDoc(searchRef(otherDb, "owner", "slot1")));
  await assertFails(setDoc(searchRef(otherDb, "owner", "slot2"), savedSearch()));
  await assertFails(getDoc(searchRef(anonymousDb, "owner", "slot1")));
  await assertFails(setDoc(searchRef(anonymousDb, "anonymous", "slot1"), savedSearch()));
});

test("rejects invalid slots and invalid saved-search values", async () => {
  const db = testEnv.authenticatedContext("owner").firestore();
  await assertFails(setDoc(searchRef(db, "owner", "slot4"), savedSearch()));
  await assertFails(setDoc(searchRef(db, "owner", "slot1"), savedSearch({
    filters: { ...savedSearch().filters, radiusMeters: 600 },
  })));
  await assertFails(setDoc(searchRef(db, "owner", "slot2"), savedSearch({
    filters: { ...savedSearch().filters, mealTypes: ["unknown_type"] },
  })));
  await assertFails(setDoc(searchRef(db, "owner", "slot3"), savedSearch({
    location: { latitude: 91, longitude: 0 },
  })));
});

test("allows only the three configured saved-search slots", async () => {
  const db = testEnv.authenticatedContext("owner").firestore();
  await Promise.all(["slot1", "slot2", "slot3"].map((slot) =>
    assertSucceeds(setDoc(searchRef(db, "owner", slot), savedSearch()))));
  await assertFails(setDoc(searchRef(db, "owner", "slot4"), savedSearch()));
});
