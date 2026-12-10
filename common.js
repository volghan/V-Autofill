(() => {
  const STORAGE_KEY = "smartBlogAutoFillData"; // Kept for seamless upgrades from Smart Blog AutoFill 1.x.
  const KEY_DB_NAME = "vAutofillCrypto";
  const KEY_DB_VERSION = 1;
  const KEY_STORE_NAME = "keys";
  const PASSWORD_KEY_ID = "password-encryption-key-v1";
  let passwordKeyPromise = null;

  const DEFAULT_LABELS = [
    { id: "username", name: "نام کاربری", type: "text", value: "" },
    { id: "email", name: "ایمیل", type: "email", value: "" },
    { id: "password", name: "رمز عبور", type: "password", value: "" },
    { id: "article_title", name: "عنوان مقاله", type: "text", value: "" },
    { id: "article_body", name: "محتوای مقاله", type: "richtext", value: "" },
    { id: "keywords", name: "کلمات کلیدی", type: "text", value: "" },
    { id: "image_file", name: "تصویر مقاله", type: "image", value: "" }
  ];

  function defaultData() {
    return {
      version: 4,
      labels: DEFAULT_LABELS.map(item => ({ ...item })),
      mappings: [],
      vault: null // Retained only as a marker for legacy master-password ciphertext.
    };
  }

  async function getData() {
    const result = await chrome.storage.local.get(STORAGE_KEY);
    const stored = result[STORAGE_KEY];
    if (!stored || typeof stored !== "object") return defaultData();

    const data = {
      ...defaultData(),
      ...stored,
      version: 4,
      labels: Array.isArray(stored.labels) ? stored.labels.filter(label => label?.id !== "article_topic") : [],
      mappings: Array.isArray(stored.mappings) ? stored.mappings.filter(mapping => mapping?.labelId !== "article_topic") : [],
      vault: stored.vault || null
    };

    // Normalize existing built-in labels from older releases, but never recreate
    // a missing default: users may intentionally delete built-in labels.
    for (const base of DEFAULT_LABELS) {
      const existing = data.labels.find(label => label.id === base.id);
      if (existing) {
        existing.name = base.name;
        existing.type = base.type;
      }
    }
    return data;
  }

  async function saveData(data) {
    data.version = 4;
    data.labels = Array.isArray(data.labels) ? data.labels : [];
    data.mappings = Array.isArray(data.mappings) ? data.mappings : [];
    // Preserve the legacy vault marker while any old-format encrypted values remain.
    const hasLegacyPasswords = data.labels.some(label =>
      label?.type === "password" && label.encryptedValue && label.encryptedValue.version !== 2
    );
    if (!hasLegacyPasswords) data.vault = null;
    await chrome.storage.local.set({ [STORAGE_KEY]: data });
  }

  function normalizePath(pathname) {
    if (!pathname || pathname === "/") return "/";
    return pathname.replace(/\/+$/, "") || "/";
  }

  function pageIdentity(url) {
    try {
      const parsed = new URL(url);
      return { origin: parsed.origin, pathname: normalizePath(parsed.pathname) };
    } catch {
      return { origin: "", pathname: "" };
    }
  }

  function bytesToBase64(bytes) {
    let binary = "";
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary);
  }

  function base64ToBytes(value) {
    const binary = atob(value);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  }

  function openKeyDatabase() {
    return new Promise((resolve, reject) => {
      if (!globalThis.indexedDB) {
        reject(new Error("IndexedDB در دسترس نیست؛ رمزگذاری رمز عبور راه‌اندازی نشد."));
        return;
      }
      const request = indexedDB.open(KEY_DB_NAME, KEY_DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(KEY_STORE_NAME)) db.createObjectStore(KEY_STORE_NAME);
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("پایگاه‌داده محلی کلیدهای رمزگذاری باز نشد."));
      request.onblocked = () => reject(new Error("پایگاه‌داده محلی کلیدهای رمزگذاری مشغول است. زبانه‌های دیگر تنظیمات V! Autofill را ببندید و دوباره تلاش کنید."));
    });
  }

  async function getPasswordKey() {
    if (passwordKeyPromise) return passwordKeyPromise;
    passwordKeyPromise = (async () => {
      // Generate a candidate before opening the transaction. The stored key is
      // a non-extractable CryptoKey; it is never written to chrome.storage.
      const candidate = await crypto.subtle.generateKey(
        { name: "AES-GCM", length: 256 },
        false,
        ["encrypt", "decrypt"]
      );
      const db = await openKeyDatabase();
      try {
        return await new Promise((resolve, reject) => {
          const transaction = db.transaction(KEY_STORE_NAME, "readwrite");
          const store = transaction.objectStore(KEY_STORE_NAME);
          const request = store.get(PASSWORD_KEY_ID);
          let resultKey = null;
          request.onsuccess = () => {
            if (request.result) {
              resultKey = request.result;
            } else {
              resultKey = candidate;
              store.put(candidate, PASSWORD_KEY_ID);
            }
          };
          request.onerror = () => reject(request.error || new Error("خواندن کلید رمزگذاری ممکن نشد."));
          transaction.oncomplete = () => {
            if (resultKey) resolve(resultKey);
            else reject(new Error("راه‌اندازی کلید رمزگذاری ممکن نشد."));
          };
          transaction.onerror = () => reject(transaction.error || new Error("عملیات پایگاه‌داده کلید رمزگذاری ناموفق بود."));
          transaction.onabort = () => reject(transaction.error || new Error("عملیات پایگاه‌داده کلید رمزگذاری متوقف شد."));
        });
      } finally {
        db.close();
      }
    })();
    try {
      return await passwordKeyPromise;
    } catch (error) {
      passwordKeyPromise = null;
      throw error;
    }
  }

  async function ensurePasswordKey() {
    await getPasswordKey();
    return true;
  }

  async function encryptPassword(plainText) {
    const key = await getPasswordKey();
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const encrypted = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv },
      key,
      new TextEncoder().encode(String(plainText ?? ""))
    );
    return {
      version: 2,
      algorithm: "AES-256-GCM",
      iv: bytesToBase64(iv),
      ciphertext: bytesToBase64(new Uint8Array(encrypted))
    };
  }

  async function decryptPassword(encryptedData) {
    if (!encryptedData || encryptedData.version !== 2 || !encryptedData.iv || !encryptedData.ciphertext) {
      const error = new Error("این رمز عبور از قالب قدیمی مبتنی بر رمز اصلی استفاده می‌کند و باید یک‌بار دوباره وارد شود.");
      error.code = "LEGACY_PASSWORD_FORMAT";
      throw error;
    }
    const key = await getPasswordKey();
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: base64ToBytes(encryptedData.iv) },
      key,
      base64ToBytes(encryptedData.ciphertext)
    );
    return new TextDecoder().decode(plain);
  }

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[char]);
  }

  function sanitizeRichHtml(input) {
    if (typeof DOMParser === "undefined") return String(input ?? "");
    const parser = new DOMParser();
    const parsed = parser.parseFromString(String(input ?? ""), "text/html");
    const allowedTags = new Set([
      "P", "BR", "DIV", "SPAN", "STRONG", "B", "EM", "I", "U", "S", "DEL",
      "H1", "H2", "H3", "H4", "BLOCKQUOTE", "UL", "OL", "LI", "A", "PRE", "CODE", "HR",
      "SUB", "SUP"
    ]);
    const blockedTags = new Set(["SCRIPT", "STYLE", "IFRAME", "OBJECT", "EMBED", "SVG", "MATH", "FORM", "INPUT", "BUTTON", "VIDEO", "AUDIO"]);
    const safeStyleProperties = new Set(["font-weight", "font-style", "text-decoration", "text-align", "color", "background-color"]);

    const clean = parent => {
      for (const child of [...parent.childNodes]) {
        if (child.nodeType === Node.TEXT_NODE) continue;
        if (child.nodeType !== Node.ELEMENT_NODE) {
          child.remove();
          continue;
        }

        const tag = child.tagName;
        if (!allowedTags.has(tag)) {
          if (blockedTags.has(tag)) child.remove();
          else {
            clean(child);
            child.replaceWith(...child.childNodes);
          }
          continue;
        }

        for (const attribute of [...child.attributes]) {
          const name = attribute.name.toLowerCase();
          if (tag === "A" && ["href", "title"].includes(name)) continue;
          if (name === "style") {
            const declarations = [...child.style].filter(property => safeStyleProperties.has(property));
            const style = declarations.map(property => `${property}: ${child.style.getPropertyValue(property).trim()}`).join("; ");
            if (style) child.setAttribute("style", style);
            else child.removeAttribute("style");
            continue;
          }
          child.removeAttribute(attribute.name);
        }

        if (tag === "A") {
          const href = child.getAttribute("href") || "";
          const safeRelative = /^(?:\/|#|\?|\.\.?\/)/.test(href);
          let safeProtocol = false;
          try {
            const url = new URL(href, "https://v-autofill.invalid/");
            safeProtocol = ["http:", "https:", "mailto:", "tel:"].includes(url.protocol);
          } catch {}
          if (!safeRelative && !safeProtocol) child.removeAttribute("href");
          if (child.hasAttribute("href")) {
            child.setAttribute("target", "_blank");
            child.setAttribute("rel", "noopener noreferrer");
          }
        }
        clean(child);
      }
    };

    clean(parsed.body);
    return parsed.body.innerHTML;
  }

  function normalizeRichText(value) {
    const source = String(value ?? "");
    if (!source.trim()) return "";
    if (/<\/?[a-z][^>]*>/i.test(source)) return sanitizeRichHtml(source);
    return source.split(/\r?\n/).map(line => `<p>${escapeHtml(line) || "<br>"}</p>`).join("");
  }

  function randomId(prefix = "custom") {
    return `${prefix}_${crypto.randomUUID()}`;
  }

  globalThis.VAF = {
    DEFAULT_LABELS,
    defaultData,
    getData,
    saveData,
    normalizePath,
    pageIdentity,
    bytesToBase64,
    base64ToBytes,
    ensurePasswordKey,
    encryptPassword,
    decryptPassword,
    randomId,
    sanitizeRichHtml,
    normalizeRichText
  };
})();
