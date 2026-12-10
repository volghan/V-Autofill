const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

let storedData = null;
const keyRecords = new Map();
global.chrome = {
  storage: {
    local: {
      get: async key => ({ [key]: storedData }),
      set: async values => { storedData = values.smartBlogAutoFillData; }
    }
  }
};

// Minimal asynchronous IndexedDB test double. The production extension uses
// Chrome IndexedDB to persist a non-extractable CryptoKey between restarts.
global.indexedDB = {
  open() {
    const request = {};
    queueMicrotask(() => {
      const db = {
        objectStoreNames: { contains: () => true },
        createObjectStore() {},
        close() {},
        transaction() {
          const transaction = {};
          const store = {
            get(key) {
              const getRequest = {};
              queueMicrotask(() => {
                getRequest.result = keyRecords.get(key);
                getRequest.onsuccess?.();
                queueMicrotask(() => transaction.oncomplete?.());
              });
              return getRequest;
            },
            put(value, key) {
              keyRecords.set(key, value);
            }
          };
          transaction.objectStore = () => store;
          return transaction;
        }
      };
      request.result = db;
      request.onsuccess?.();
    });
    return request;
  }
};

vm.runInThisContext(fs.readFileSync(new URL("../common.js", `file://${__filename}`).pathname, "utf8"));
const VAF = global.VAF;

test("default data includes the encrypted Password label", () => {
  const data = VAF.defaultData();
  assert.equal(data.version, 4);
  assert.equal(data.labels.find(label => label.id === "password").type, "password");
  assert.equal(data.labels.find(label => label.id === "article_body").type, "richtext");
});

test("legacy Smart Blog AutoFill data preserves values, mappings, and encrypted password records", async () => {
  const legacyPassword = { iv: "old-iv", ciphertext: "old-ciphertext" };
  storedData = {
    version: 2,
    labels: [
      { id: "username", name: "نام کاربری", type: "text", value: "writer01" },
      { id: "password", name: "Password", type: "password", encryptedValue: legacyPassword },
      { id: "article_body", name: "متن مقاله", type: "textarea", value: "<p>Legacy article</p>" },
      { id: "custom_source", name: "Source name", type: "text", value: "Legacy source" }
    ],
    mappings: [
      { id: "mapping_1", labelId: "username", origin: "https://example.com", pathname: "/new-post" },
      { id: "mapping_2", labelId: "password", origin: "https://example.com", pathname: "/login" }
    ],
    vault: { salt: "legacy-salt", verifier: { iv: "legacy-iv", ciphertext: "legacy-cipher" } }
  };

  const data = await VAF.getData();
  assert.equal(data.version, 4);
  assert.equal(data.labels.find(label => label.id === "username").name, "نام کاربری");
  assert.equal(data.labels.find(label => label.id === "username").value, "writer01");
  assert.equal(data.labels.find(label => label.id === "password").type, "password");
  assert.deepEqual(data.labels.find(label => label.id === "password").encryptedValue, legacyPassword);
  assert.equal(data.labels.find(label => label.id === "article_body").type, "richtext");
  assert.equal(data.labels.find(label => label.id === "custom_source").value, "Legacy source");
  assert.equal(data.mappings.length, 2);
  assert.equal(data.vault.salt, "legacy-salt");
});

test("automatic AES-256-GCM encryption round-trips password values without a passphrase", async () => {
  const encrypted = await VAF.encryptPassword("very-secret-test-password");
  assert.equal(encrypted.version, 2);
  assert.equal(encrypted.algorithm, "AES-256-GCM");
  assert.notEqual(encrypted.ciphertext, "very-secret-test-password");
  assert.equal(await VAF.decryptPassword(encrypted), "very-secret-test-password");
  const storedKey = keyRecords.get("password-encryption-key-v1");
  assert.equal(storedKey.extractable, false, "the persisted AES key must be non-extractable");
  const encryptedAgain = await VAF.encryptPassword("very-secret-test-password");
  assert.notEqual(encrypted.iv, encryptedAgain.iv, "each encryption must use a fresh IV");

  // A fresh extension JS context must retrieve the same CryptoKey from IndexedDB.
  const context = {
    chrome,
    indexedDB,
    crypto,
    TextEncoder,
    TextDecoder,
    URL,
    btoa,
    atob,
    console
  };
  vm.runInNewContext(fs.readFileSync(new URL("../common.js", `file://${__filename}`).pathname, "utf8"), context);
  assert.equal(await context.VAF.decryptPassword(encrypted), "very-secret-test-password");
});

test("legacy password ciphertext is explicitly detected and preserved for manual re-entry", async () => {
  await assert.rejects(
    () => VAF.decryptPassword({ iv: "legacy-iv", ciphertext: "legacy-ciphertext" }),
    error => error.code === "LEGACY_PASSWORD_FORMAT"
  );
  const data = VAF.defaultData();
  data.labels.find(label => label.id === "password").encryptedValue = {
    iv: "legacy-iv", ciphertext: "legacy-ciphertext"
  };
  data.vault = { salt: "legacy-marker" };
  await VAF.saveData(data);
  assert.equal(storedData.labels.find(label => label.id === "password").encryptedValue.ciphertext, "legacy-ciphertext");
  assert.equal(storedData.vault.salt, "legacy-marker");
});

test("page identity normalizes trailing slashes", () => {
  assert.deepEqual(VAF.pageIdentity("https://example.com/articles/new/?draft=1"), {
    origin: "https://example.com",
    pathname: "/articles/new"
  });
});


test("Article topic is no longer a built-in label", () => {
  const source = fs.readFileSync(`${__dirname}/../common.js`, "utf8");
  assert.doesNotMatch(source, /id: \"article_topic\"/);
});


test("deleted built-in labels are not re-created by later data reads", async () => {
  storedData = VAF.defaultData();
  storedData.labels = storedData.labels.filter(label => label.id !== "username");
  storedData.mappings = [{ id: "map-user", labelId: "username", origin: "https://example.com", pathname: "/" }];

  const data = await VAF.getData();
  assert.equal(data.labels.some(label => label.id === "username"), false);
  assert.equal(data.mappings.length, 1, "getData does not mutate mappings; deletion removes them in the settings flow");

  data.labels = data.labels.filter(label => label.id !== "username");
  data.mappings = data.mappings.filter(mapping => mapping.labelId !== "username");
  await VAF.saveData(data);
  const afterSave = await VAF.getData();
  assert.equal(afterSave.labels.some(label => label.id === "username"), false);
  assert.equal(afterSave.mappings.some(mapping => mapping.labelId === "username"), false);
});
