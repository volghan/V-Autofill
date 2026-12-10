importScripts("common.js");

const AUTO_MENU_ID = "sbaf_auto_complete";
const ASSIGN_MENU_ID = "sbaf_assign_field";
let menuRebuildQueue = Promise.resolve();

function formatFaNumber(value) {
  return new Intl.NumberFormat("fa-IR").format(Number(value) || 0);
}

function apiCallbackCall(method, ...args) {
  return new Promise((resolve, reject) => {
    method(...args, () => {
      const error = chrome.runtime.lastError;
      if (error) reject(new Error(error.message));
      else resolve();
    });
  });
}

async function ensureStorageAccess() {
  try {
    await chrome.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" });
  } catch (error) {
    console.warn("محدودسازی دسترسی به حافظه محلی ممکن نشد:", error);
  }
}

async function rebuildMenus() {
  const data = await VAF.getData();
  await apiCallbackCall(chrome.contextMenus.removeAll.bind(chrome.contextMenus));

  await apiCallbackCall(chrome.contextMenus.create.bind(chrome.contextMenus), {
    id: AUTO_MENU_ID,
    title: "تکمیل خودکار فرم",
    contexts: ["page", "editable"]
  });

  await apiCallbackCall(chrome.contextMenus.create.bind(chrome.contextMenus), {
    id: ASSIGN_MENU_ID,
    title: "اتصال این فیلد به…",
    // Some rich-text editors use designMode/iframes and are not exposed by Chrome
    // as an "editable" context. Show the submenu on pages too; the content script
    // still validates that the actual right-click target is an editable surface.
    contexts: ["page", "editable"]
  });

  for (const label of data.labels) {
    await apiCallbackCall(chrome.contextMenus.create.bind(chrome.contextMenus), {
      id: `sbaf_label_${label.id}`,
      parentId: ASSIGN_MENU_ID,
      title: label.name,
      contexts: ["page", "editable"]
    });
  }

  await apiCallbackCall(chrome.contextMenus.create.bind(chrome.contextMenus), {
    id: "sbaf_open_options",
    title: "تنظیمات V! Autofill",
    contexts: ["page", "editable"]
  });
}

function queueRebuildMenus() {
  menuRebuildQueue = menuRebuildQueue.then(() => rebuildMenus()).catch(error => {
    console.error("بازسازی منوی راست‌کلیک ناموفق بود:", error);
  });
  return menuRebuildQueue;
}

async function initialize() {
  const data = await VAF.getData();
  await VAF.saveData(data);
  await ensureStorageAccess();
  await queueRebuildMenus();
}

chrome.runtime.onInstalled.addListener(() => {
  initialize().catch(error => console.error("راه‌اندازی افزونه ناموفق بود:", error));
});

chrome.runtime.onStartup.addListener(() => {
  initialize().catch(error => console.error("راه‌اندازی افزونه هنگام شروع Chrome ناموفق بود:", error));
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== "local" || !changes.smartBlogAutoFillData) return;
  const oldLabels = changes.smartBlogAutoFillData.oldValue?.labels || [];
  const newLabels = changes.smartBlogAutoFillData.newValue?.labels || [];
  const oldSignature = oldLabels.map(x => `${x.id}:${x.name}`).join("|");
  const newSignature = newLabels.map(x => `${x.id}:${x.name}`).join("|");
  if (oldSignature !== newSignature) {
    queueRebuildMenus();
  }
});

function sendToFrame(tabId, frameId, message) {
  return chrome.tabs.sendMessage(tabId, message, { frameId: Number.isInteger(frameId) ? frameId : 0 });
}

function normalizeText(value) {
  return String(value || "").replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase().replace(/[\s_-]+/g, " ").trim();
}

function descriptorScore(current, saved) {
  if (!current || !saved) return 0;
  let score = 0;
  const exact = (a, b, points) => {
    const left = normalizeText(a);
    const right = normalizeText(b);
    if (left && right && left === right) score += points;
  };
  exact(current.id, saved.id, 120);
  exact(current.name, saved.name, 100);
  exact(current.autocomplete, saved.autocomplete, 90);
  exact(current.placeholder, saved.placeholder, 78);
  exact(current.ariaLabel, saved.ariaLabel, 74);
  exact(current.labelText, saved.labelText, 66);
  exact(current.title, saved.title, 48);
  exact(current.selectorHint, saved.selectorHint, 44);
  exact(current.formSignature, saved.formSignature, 18);
  exact(current.tag, saved.tag, 2);
  exact(current.type, saved.type, 4);
  return score;
}

function heuristicLabelId(field) {
  const search = normalizeText([
    field.id,
    field.name,
    field.placeholder,
    field.ariaLabel,
    field.labelText,
    field.title,
    field.autocomplete
  ].join(" "));

  if (field.type === "file") {
    return /image|photo|picture|cover|thumbnail|تصویر|عکس/.test(`${search} ${normalizeText(field.accept)}`) ? "image_file" : null;
  }
  if (field.type === "password" || /\b(password|passwd|pwd)\b|رمز عبور|گذرواژه/.test(search)) return "password";
  if (field.type === "email" || /\b(email|e mail)\b|ایمیل|پست الکترونیک/.test(search)) return "email";
  if (/\b(user ?name|username|login|account|nickname|nick)\b|نام کاربری|شناسه کاربری/.test(search)) return "username";
  if (/\b(keyword|keywords|tags?|post tags?)\b|کلمات کلیدی|برچسب/.test(search)) return "keywords";
  if (/\b(post title|article title|headline|title|subject)\b|عنوان مقاله|عنوان مطلب/.test(search)) return "article_title";
  if (/\b(post content|article body|content|body|message|description|editor|article text)\b|متن مقاله|محتوای مقاله|متن مطلب|توضیحات مقاله/.test(search)) {
    return "article_body";
  }
  return null;
}

async function readLabelValue(label) {
  if (!label) return { available: false, reason: "missing-label" };
  if (label.type === "password") {
    if (!label.encryptedValue) return { available: false, reason: "empty" };
    try {
      return { available: true, value: await VAF.decryptPassword(label.encryptedValue) };
    } catch (error) {
      if (error?.code === "LEGACY_PASSWORD_FORMAT") {
        return { available: false, reason: "legacy-password" };
      }
      console.error("رمزگشایی فیلد رمز عبور ممکن نشد:", error);
      return { available: false, reason: "decrypt-failed" };
    }
  }
  if (label.type === "image") {
    return label.value ? { available: true, value: label.value, fileName: label.fileName || "تصویر-مقاله" } : { available: false, reason: "empty" };
  }
  return label.value ? { available: true, value: label.value } : { available: false, reason: "empty" };
}

async function runAutoCompleteFrame(tabId, frameId = 0) {
  if (!tabId) return { ok: false, message: "هیچ زبانه فعالی پیدا نشد." };
  let scan;
  try {
    scan = await sendToFrame(tabId, frameId, { type: "VAF_SCAN_FIELDS" });
  } catch (error) {
    return { ok: false, message: "V! Autofill به این صفحه دسترسی ندارد. زبانه را بازخوانی کنید و دوباره تلاش کنید." };
  }
  if (!scan || !Array.isArray(scan.fields)) {
    return { ok: false, message: "هیچ فیلد قابل پشتیبانی در این صفحه پیدا نشد." };
  }

  const data = await VAF.getData();
  let page = VAF.pageIdentity(scan.url);
  try {
    const tab = await chrome.tabs.get(tabId);
    const topPage = VAF.pageIdentity(tab?.url || "");
    if (topPage.origin) page = topPage;
  } catch {}
  const framePage = VAF.pageIdentity(scan.url);
  // Read legacy frame-URL mappings as well as the new top-level-page mappings.
  const mappings = data.mappings.filter(item =>
    (item.origin === page.origin && item.pathname === page.pathname) ||
    (item.origin === framePage.origin && item.pathname === framePage.pathname)
  );
  const labelsById = new Map(data.labels.map(label => [label.id, label]));
  const usedMappings = new Set();
  const planned = [];
  const missingSecrets = new Set();

  for (const field of scan.fields) {
    let selectedLabelId = null;
    let selectedMapping = null;
    let selectedScore = 0;

    for (const mapping of mappings) {
      if (usedMappings.has(mapping.id)) continue;
      const score = descriptorScore(field.descriptor, mapping.descriptor);
      if (score > selectedScore) {
        selectedScore = score;
        selectedMapping = mapping;
      }
    }

    if (selectedMapping && selectedScore >= 45) {
      selectedLabelId = selectedMapping.labelId;
      usedMappings.add(selectedMapping.id);
    } else {
      selectedLabelId = heuristicLabelId(field.descriptor);
    }

    if (!selectedLabelId) continue;
    const label = labelsById.get(selectedLabelId);
    const result = await readLabelValue(label);
    if (!result.available) {
      if (result.reason === "legacy-password" || result.reason === "decrypt-failed") {
        missingSecrets.add(label?.name || "رمز عبور");
      }
      continue;
    }
    planned.push({ token: field.token, labelId: selectedLabelId, value: result.value, fileName: result.fileName || "" });
  }

  if (!planned.length) {
    let message = "هیچ‌یک از اطلاعات ذخیره‌شده با فیلدهای این صفحه مطابقت نداشت.";
    if (missingSecrets.size) message = "یک یا چند رمز عبور ذخیره‌شده از قالب قدیمی رمزگذاری استفاده می‌کنند. برای انتقال آن‌ها به رمزگذاری خودکار، رمزها را در تنظیمات ← فیلدهای اطلاعات دوباره وارد و ذخیره کنید.";
    return { ok: false, message, filled: 0, locked: missingSecrets.size > 0 };
  }

  try {
    const result = await sendToFrame(tabId, frameId, { type: "VAF_FILL_FIELDS", plan: planned });
    const failed = planned.length - (result?.filled || 0);
    let message = `${formatFaNumber(result?.filled || 0)} فیلد تکمیل شد.`;
    if (failed > 0) message += ` ${formatFaNumber(failed)} فیلد تکمیل نشد.`;
    if (missingSecrets.size) message += " برای انتقال به قالب جدید، برخی رمزهای قدیمی باید یک‌بار در تنظیمات دوباره وارد شوند.";
    return { ok: true, filled: result?.filled || 0, failed, locked: missingSecrets.size > 0, message };
  } catch (error) {
    return { ok: false, message: "ارسال اطلاعات به صفحه ممکن نشد." };
  }
}


async function runAutoComplete(tabId, requestedFrameId = 0) {
  if (!tabId) return { ok: false, message: "هیچ زبانه فعالی پیدا نشد." };
  let frames = [];
  try {
    frames = await chrome.webNavigation.getAllFrames({ tabId });
  } catch (error) {
    frames = [{ frameId: requestedFrameId }];
  }
  const frameIds = [...new Set((frames || [])
    .filter(frame =>
      frame.frameId === 0 ||
      /^https?:\/\//i.test(frame.url || "") ||
      /^about:(?:blank|srcdoc)(?:$|[?#])/i.test(frame.url || "")
    )
    .map(frame => frame.frameId))];
  if (!frameIds.length) frameIds.push(0);

  const results = await Promise.all(frameIds.map(frameId => runAutoCompleteFrame(tabId, frameId)));
  const filled = results.reduce((sum, result) => sum + (result.filled || 0), 0);
  const failed = results.reduce((sum, result) => sum + (result.failed || 0), 0);
  const legacyPasswordsUnavailable = results.some(result => result.locked);
  const errors = results.filter(result => !result.ok && result.message).map(result => result.message);

  let message;
  let kind = "success";
  if (filled > 0) {
    message = `${formatFaNumber(filled)} فیلد در ${formatFaNumber(results.filter(result => result.filled > 0).length)} بخش از صفحه تکمیل شد.`;
    if (failed) message += ` ${formatFaNumber(failed)} فیلد تکمیل نشد.`;
    if (legacyPasswordsUnavailable) message += " برای انتقال به قالب جدید، برخی رمزهای قدیمی باید یک‌بار در تنظیمات دوباره وارد شوند.";
    if (failed || legacyPasswordsUnavailable) kind = "warning";
  } else if (legacyPasswordsUnavailable) {
    message = "رمزگشایی برخی رمزهای عبور ذخیره‌شده ممکن نشد. برای انتقال آن‌ها، رمزهای قدیمی را در تنظیمات دوباره وارد کنید.";
    kind = "warning";
  } else {
    message = errors[0] || "هیچ‌یک از اطلاعات ذخیره‌شده با فیلدهای این صفحه مطابقت نداشت.";
    kind = "info";
  }

  try { await sendToFrame(tabId, 0, { type: "VAF_SHOW_TOAST", message, kind }); } catch {}
  return { ok: filled > 0, filled, failed, message };
}

async function mapPendingField(tab, frameId, labelId) {
  let pending;
  try {
    pending = await sendToFrame(tab.id, frameId, { type: "VAF_GET_PENDING_TARGET" });
  } catch (error) {
    return;
  }
  if (!pending?.descriptor || !pending.url) {
    try { await sendToFrame(tab.id, frameId, { type: "VAF_SHOW_TOAST", message: "ابتدا روی یک فیلد قابل ویرایش راست‌کلیک کنید.", kind: "warning" }); } catch {}
    return;
  }

  const data = await VAF.getData();
  let page = VAF.pageIdentity(pending.url);
  try {
    const topPage = VAF.pageIdentity(tab.url || "");
    if (topPage.origin) page = topPage;
  } catch {}
  const descriptor = pending.descriptor;
  const identity = [descriptor.id, descriptor.name, descriptor.autocomplete, descriptor.placeholder, descriptor.ariaLabel, descriptor.labelText]
    .map(normalizeText).find(Boolean) || normalizeText(descriptor.selectorHint) || descriptor.tag;
  const existingIndex = data.mappings.findIndex(item =>
    item.origin === page.origin &&
    item.pathname === page.pathname &&
    item.identity === identity &&
    normalizeText(item.descriptor?.formSignature) === normalizeText(descriptor.formSignature)
  );

  const mapping = {
    id: existingIndex >= 0 ? data.mappings[existingIndex].id : VAF.randomId("mapping"),
    origin: page.origin,
    pathname: page.pathname,
    host: (() => { try { return new URL(tab.url || pending.url).host; } catch { return page.origin; } })(),
    pageTitle: pending.pageTitle || tab.title || "",
    fieldName: descriptor.labelText || descriptor.name || descriptor.id || descriptor.placeholder || descriptor.ariaLabel || descriptor.selectorHint || descriptor.tag,
    identity,
    descriptor,
    labelId,
    createdAt: existingIndex >= 0 ? data.mappings[existingIndex].createdAt : new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  if (existingIndex >= 0) data.mappings[existingIndex] = mapping;
  else data.mappings.push(mapping);
  await VAF.saveData(data);

  const label = data.labels.find(item => item.id === labelId);
  const value = await readLabelValue(label);
  if (value.available) {
    try {
      await sendToFrame(tab.id, frameId, {
        type: "VAF_FILL_PENDING",
        value: value.value,
        fileName: value.fileName || "",
        labelType: label.type
      });
    } catch {}
  } else {
    const message = value.reason === "legacy-password"
      ? "اتصال فیلد ذخیره شد. برای انتقال این رمز عبور قدیمی به رمزگذاری خودکار، یک‌بار آن را در تنظیمات دوباره وارد کنید."
      : value.reason === "decrypt-failed"
        ? "اتصال فیلد ذخیره شد، اما رمز عبور رمزگشایی نشد. سالم بودن پایگاه‌داده محلی کلیدهای افزونه را بررسی کنید."
        : "اتصال فیلد ذخیره شد، اما هنوز مقداری برای این فیلد اطلاعاتی ذخیره نشده است.";
    try { await sendToFrame(tab.id, frameId, { type: "VAF_SHOW_TOAST", message, kind: "info" }); } catch {}
  }
}

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (!tab?.id) return;
  const frameId = Number.isInteger(info.frameId) ? info.frameId : 0;
  if (info.menuItemId === AUTO_MENU_ID) {
    runAutoComplete(tab.id, frameId).catch(error => console.error(error));
    return;
  }
  if (info.menuItemId === "sbaf_open_options") {
    chrome.runtime.openOptionsPage();
    return;
  }
  const prefix = "sbaf_label_";
  if (typeof info.menuItemId === "string" && info.menuItemId.startsWith(prefix)) {
    const labelId = info.menuItemId.slice(prefix.length);
    mapPendingField(tab, frameId, labelId).catch(error => console.error("اتصال فیلد ناموفق بود:", error));
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === "VAF_RUN_ACTIVE_TAB") {
    runAutoComplete(message.tabId, 0).then(sendResponse).catch(error => sendResponse({ ok: false, message: error.message }));
    return true;
  }
});

// Let users run autofill without opening the toolbar popup or context menu.
chrome.commands.onCommand.addListener(async command => {
  if (command !== "auto-complete-page") return;
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) return;
    await runAutoComplete(tab.id, 0);
  } catch (error) {
    console.error("تکمیل خودکار با میانبر صفحه‌کلید ناموفق بود:", error);
  }
});

