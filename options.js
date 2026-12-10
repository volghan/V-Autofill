const versionElement = document.getElementById("extension-version");
if (versionElement) {
  const installedVersion = chrome.runtime.getManifest().version;
  const persianVersion = installedVersion.replace(/\d/g, digit => "۰۱۲۳۴۵۶۷۸۹"[Number(digit)]);
  versionElement.textContent = `نسخه ${persianVersion}`;
}

const labelsList = document.getElementById("labels-list");
const mappingsList = document.getElementById("mappings-list");
const saveButtons = [...document.querySelectorAll("[data-save-all]")];
let currentData = null;

const TYPE_LABELS = {
  text: "متن کوتاه",
  textarea: "متن چندخطی",
  richtext: "متن قالب‌بندی‌شده",
  email: "نشانی ایمیل",
  password: "رمز عبور",
  image: "فایل تصویر"
};

function toast(message, kind = "success") {
  const region = document.getElementById("toast-region");
  const item = document.createElement("div");
  item.className = `toast ${kind}`;
  item.textContent = message;
  region.appendChild(item);
  setTimeout(() => item.remove(), 3600);
}

async function refreshData() {
  currentData = await VAF.getData();
  await renderLabels();
  renderMappings();
}

function createToolbarButton(text, title, command, value = null) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "rich-toolbar-button";
  button.textContent = text;
  button.title = title;
  button.setAttribute("aria-label", title);
  button.dataset.command = command;
  if (value) button.dataset.value = value;
  return button;
}

function makeRichTextEditor(value) {
  const wrapper = document.createElement("div");
  wrapper.className = "richtext-field";

  const toolbar = document.createElement("div");
  toolbar.className = "richtext-toolbar";
  toolbar.setAttribute("role", "toolbar");
  toolbar.setAttribute("aria-label", "ابزارهای قالب‌بندی متن");

  const editor = document.createElement("div");
  editor.className = "richtext-surface";
  editor.contentEditable = "true";
  editor.dir = "auto";
  editor.spellcheck = true;
  editor.setAttribute("role", "textbox");
  editor.setAttribute("aria-multiline", "true");
  editor.setAttribute("aria-label", "ویرایشگر محتوای مقاله");
  editor.dataset.richEditor = "1";
  editor.innerHTML = VAF.normalizeRichText(value);
  let allowToolbarBold = false;
  editor.addEventListener("keydown", event => {
    if ((event.ctrlKey || event.metaKey) && String(event.key).toLowerCase() === "b") {
      event.preventDefault();
    }
  });
  editor.addEventListener("beforeinput", event => {
    if (event.inputType === "formatBold" && !allowToolbarBold) event.preventDefault();
  });

  const commands = [
    ["B", "ضخیم", "bold"],
    ["I", "مورب", "italic"],
    ["U", "زیرخط", "underline"],
    ["H2", "عنوان سطح ۲", "formatBlock", "h2"],
    ["H3", "عنوان سطح ۳", "formatBlock", "h3"],
    ["• فهرست", "فهرست نشانه‌دار", "insertUnorderedList"],
    ["۱. فهرست", "فهرست شماره‌دار", "insertOrderedList"],
    ["پیوند", "درج پیوند", "createLink"],
    ["حذف پیوند", "حذف پیوند", "unlink"],
    ["پاک‌سازی", "حذف قالب‌بندی", "removeFormat"]
  ];

  for (const [text, title, command, valueArg] of commands) {
    const button = createToolbarButton(text, title, command, valueArg);
    button.addEventListener("mousedown", event => event.preventDefault());
    button.addEventListener("click", () => {
      editor.focus();
      if (command === "createLink") {
        const url = prompt("نشانی پیوند را وارد کنید (https://، http:// یا mailto:):");
        if (!url) return;
        let parsed;
        try { parsed = new URL(url); } catch { return toast("یک نشانی معتبر و کامل وارد کنید.", "error"); }
        if (!["http:", "https:", "mailto:"].includes(parsed.protocol)) {
          return toast("فقط پیوندهای HTTP، HTTPS و mailto مجاز هستند.", "error");
        }
        document.execCommand(command, false, parsed.href);
      } else if (command === "bold") {
        allowToolbarBold = true;
        try { document.execCommand(command, false, valueArg || null); }
        finally { allowToolbarBold = false; }
      } else {
        document.execCommand(command, false, command === "formatBlock" ? `<${valueArg}>` : valueArg || null);
      }
      editor.focus();
    });
    toolbar.appendChild(button);
  }

  const hint = document.createElement("div");
  hint.className = "richtext-hint";
  hint.textContent = "متن قالب‌بندی‌شده همراه با قالب و پیوندها ذخیره می‌شود. کد HTML هنگام ذخیره‌سازی پاک‌سازی می‌شود.";

  wrapper.append(toolbar, editor, hint);
  return wrapper;
}

function makeLabelInput(label) {
  if (label.type === "richtext") {
    return makeRichTextEditor(label.value || "");
  }

  if (label.type === "textarea") {
    const textarea = document.createElement("textarea");
    textarea.value = label.value || "";
    textarea.dir = "auto";
    textarea.placeholder = "مقدار این فیلد را وارد کنید…";
    textarea.dataset.labelValue = "1";
    return textarea;
  }

  if (label.type === "image") {
    const wrapper = document.createElement("div");
    wrapper.className = "image-value-wrap";
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.className = "image-file-input";
    input.dataset.imageValue = "1";
    input.setAttribute("aria-label", "انتخاب فایل تصویر");
    const pickerButton = document.createElement("button");
    pickerButton.type = "button";
    pickerButton.className = "button secondary image-picker";
    pickerButton.textContent = "انتخاب تصویر";
    pickerButton.addEventListener("click", () => input.click());
    const selectedFileName = document.createElement("span");
    selectedFileName.className = "image-file-name";
    selectedFileName.dir = "auto";
    selectedFileName.textContent = label.fileName || "فایلی انتخاب نشده است";
    const preview = document.createElement("img");
    preview.className = "image-preview";
    preview.alt = "پیش‌نمایش تصویر انتخاب‌شده";
    preview.hidden = !label.value;
    if (label.value) preview.src = label.value;
    const hint = document.createElement("div");
    hint.className = "saved-hint image-status";
    hint.textContent = label.value
      ? (label.fileName ? `تصویر ذخیره شده است: ${label.fileName}` : "تصویر با موفقیت ذخیره شده است.")
      : "هنوز تصویری ذخیره نشده است. حداکثر حجم فایل: ۳ مگابایت.";
    input.addEventListener("change", () => {
      const file = input.files?.[0];
      if (!file) return;
      if (!file.type.startsWith("image/")) {
        input.value = "";
        return toast("فقط فایل‌های تصویری مجاز هستند.", "error");
      }
      if (file.size > 3 * 1024 * 1024) {
        input.value = "";
        return toast("حجم تصویر نباید بیشتر از ۳ مگابایت باشد.", "error");
      }
      const reader = new FileReader();
      reader.onload = () => {
        preview.src = String(reader.result);
        preview.hidden = false;
        selectedFileName.textContent = file.name;
        hint.textContent = `تصویر انتخاب شد: ${file.name}. برای ذخیره آن، «ذخیره همه تغییرات» را انتخاب کنید.`;
      };
      reader.onerror = () => toast("پیش‌نمایش تصویر انتخاب‌شده ممکن نیست.", "error");
      reader.readAsDataURL(file);
    });
    wrapper.append(pickerButton, selectedFileName, input, preview, hint);
    return wrapper;
  }

  const input = document.createElement("input");
  input.type = label.type === "email" ? "email" : "text";
  input.autocomplete = label.type === "password" ? "off" : "off";
  input.dataset.labelValue = "1";
  input.dir = "auto";
  input.value = label.type === "password" ? "" : (label.value || "");
  input.placeholder = label.type === "password"
    ? (label.encryptedValue ? "در حال بارگذاری رمز عبور ذخیره‌شده…" : "رمز عبور را وارد کنید")
    : "مقدار این فیلد را وارد کنید…";
  if (label.type === "password") {
    input.autocomplete = "new-password";
    input.dataset.passwordValue = "1";
  }
  return input;
}

async function renderLabels() {
  labelsList.replaceChildren();
  document.getElementById("label-count").textContent = `${new Intl.NumberFormat("fa-IR").format(currentData.labels.length)} فیلد`;

  for (const label of currentData.labels) {
    const card = document.createElement("article");
    card.className = `card label-card${["textarea", "richtext"].includes(label.type) ? " is-wide" : ""}`;
    card.dataset.labelId = label.id;

    const head = document.createElement("div");
    head.className = "label-head";
    const title = document.createElement("strong");
    title.textContent = label.name;
    const type = document.createElement("span");
    type.className = `label-type ${VAF.DEFAULT_LABELS.some(item => item.id === label.id) ? "builtin" : ""}`;
    type.textContent = TYPE_LABELS[label.type] || "متن کوتاه";
    head.append(title, type);

    const field = document.createElement("label");
    field.className = "field label-value-field";
    const caption = document.createElement("span");
    caption.textContent = label.type === "image"
      ? "یک تصویر از رایانه خود انتخاب کنید"
      : label.type === "password" ? "رمز عبور (در اینجا قابل مشاهده است؛ هنگام ذخیره‌سازی رمزگذاری می‌شود)" : "مقدار فیلد";
    field.append(caption, makeLabelInput(label));

    const actions = document.createElement("div");
    actions.className = "card-actions";
    const hint = document.createElement("span");
    hint.className = "saved-hint";
    if (label.type === "password") {
      if (label.encryptedValue?.version === 2) {
        try {
          const password = await VAF.decryptPassword(label.encryptedValue);
          const passwordInput = field.querySelector("[data-password-value]");
          passwordInput.value = password;
          passwordInput.placeholder = "رمز عبور را وارد کنید";
          hint.textContent = "رمز عبور با موفقیت ذخیره شده است. مقدار آن در بالا قابل مشاهده و در حافظه محلی رمزگذاری شده است.";
          hint.classList.add("status-success");
        } catch {
          hint.textContent = "رمز عبور ذخیره‌شده رمزگشایی نشد. برای جایگزینی مقدار قبلی، آن را دوباره وارد کنید.";
          hint.classList.add("status-error");
        }
      } else if (label.encryptedValue) {
        hint.textContent = "این رمز عبور با قالب رمزگذاری قدیمی ذخیره شده است. برای انتقال به قالب جدید و نمایش آن، یک‌بار دوباره واردش کنید.";
        hint.classList.add("status-error");
      } else {
        hint.textContent = "هنوز رمزی ذخیره نشده است.";
      }
    } else if (label.type === "image") {
      hint.textContent = label.value ? "تصویر با موفقیت در این دستگاه ذخیره شده است." : "هنوز تصویری ذخیره نشده است.";
    } else {
      hint.textContent = label.value ? "مقدار با موفقیت ذخیره شده است." : "هنوز مقداری ذخیره نشده است.";
    }

    const buttonGroup = document.createElement("div");
    buttonGroup.className = "button-group";
    if (label.type === "password" && label.encryptedValue) {
      const clear = document.createElement("button");
      clear.className = "button danger small";
      clear.textContent = "پاک کردن رمز عبور";
      clear.type = "button";
      clear.addEventListener("click", () => clearPassword(label.id));
      buttonGroup.appendChild(clear);
    }
    const remove = document.createElement("button");
    remove.className = "button danger small";
    remove.textContent = "حذف فیلد";
    remove.type = "button";
    remove.addEventListener("click", () => removeLabel(label.id));
    buttonGroup.appendChild(remove);
    actions.append(hint, buttonGroup);
    card.append(head, field, actions);
    labelsList.appendChild(card);
  }
}

async function saveAllLabels() {
  saveButtons.forEach(button => {
    button.disabled = true;
    button.textContent = "در حال ذخیره…";
  });
  try {
    const data = await VAF.getData();
    const cards = [...labelsList.querySelectorAll(".label-card")];
    for (const card of cards) {
      const label = data.labels.find(item => item.id === card.dataset.labelId);
      if (!label) continue;
      if (label.type === "image") {
        const file = card.querySelector("input[type='file']")?.files?.[0];
        if (file) {
          if (!file.type.startsWith("image/")) throw new Error(`فایل انتخاب‌شده برای «${label.name}» تصویر نیست.`);
          if (file.size > 3 * 1024 * 1024) throw new Error(`حجم تصویر «${label.name}» نباید بیشتر از ۳ مگابایت باشد.`);
          label.value = await readFileAsDataUrl(file);
          label.fileName = file.name;
          label.mimeType = file.type;
        }
      } else if (label.type === "password") {
        const password = card.querySelector("[data-password-value]")?.value || "";
        if (password) {
          label.encryptedValue = await VAF.encryptPassword(password);
          delete label.value;
        }
      } else if (label.type === "richtext") {
        const editor = card.querySelector("[data-rich-editor]");
        label.value = VAF.sanitizeRichHtml(editor?.innerHTML || "");
      } else {
        label.value = card.querySelector("[data-label-value]")?.value || "";
      }
    }
    await VAF.saveData(data);
    toast("همه تغییرات با موفقیت ذخیره شدند.");
    await refreshData();
  } catch (error) {
    console.error("خطا هنگام ذخیره اطلاعات:", error);
    const knownFileError = /فایل انتخاب‌شده|حجم تصویر/.test(String(error?.message || ""));
    toast(knownFileError ? error.message : "ذخیره تغییرات انجام نشد. لطفاً اطلاعات واردشده را بررسی و دوباره تلاش کنید.", "error");
  } finally {
    saveButtons.forEach(button => {
      button.disabled = false;
      button.textContent = "ذخیره همه تغییرات";
    });
  }
}

async function clearPassword(labelId) {
  if (!confirm("رمز عبور ذخیره‌شده برای این فیلد پاک شود؟")) return;
  const data = await VAF.getData();
  const label = data.labels.find(item => item.id === labelId);
  if (!label) return;
  delete label.encryptedValue;
  delete label.value;
  await VAF.saveData(data);
  toast("رمز عبور پاک شد.");
  await refreshData();
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("خواندن تصویر انتخاب‌شده ممکن نشد."));
    reader.readAsDataURL(file);
  });
}

async function removeLabel(labelId) {
  if (!confirm("این فیلد و تمام اتصال‌هایی که از آن استفاده می‌کنند حذف شوند؟ این کار برای فیلدهای پیش‌فرض نیز انجام می‌شود.")) return;
  const data = await VAF.getData();
  data.labels = data.labels.filter(item => item.id !== labelId);
  data.mappings = data.mappings.filter(item => item.labelId !== labelId);
  await VAF.saveData(data);
  toast("فیلد و اتصال‌های مرتبط با آن حذف شدند.");
  await refreshData();
}

function renderMappings() {
  mappingsList.replaceChildren();
  const mappings = [...currentData.mappings].sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
  document.getElementById("mapping-count").textContent = `${new Intl.NumberFormat("fa-IR").format(mappings.length)} اتصال`;
  document.getElementById("empty-mappings").classList.toggle("hidden", mappings.length > 0);

  for (const mapping of mappings) {
    const label = currentData.labels.find(item => item.id === mapping.labelId);
    const card = document.createElement("article");
    card.className = "card mapping-card";

    const site = document.createElement("div");
    const host = document.createElement("div");
    host.className = "mapping-site";
    host.textContent = mapping.host || mapping.origin;
    host.dir = "ltr";
    const path = document.createElement("div");
    path.className = "mapping-path";
    path.textContent = mapping.pathname || "/";
    const field = document.createElement("div");
    field.className = "mapping-field";
    const descriptor = mapping.descriptor || {};
    const technicalName = [
      descriptor.name && `name=${descriptor.name}`,
      descriptor.id && `id=${descriptor.id}`,
      descriptor.placeholder && `placeholder=${descriptor.placeholder}`
    ].filter(Boolean).join(" · ");
    field.textContent = `فیلد: ${mapping.fieldName || descriptor.tag || "فیلد بدون نام"}${technicalName ? ` | ${technicalName}` : ""}`;
    site.append(host, path, field);

    const labelBadge = document.createElement("div");
    labelBadge.className = "mapping-label";
    labelBadge.textContent = label ? `تکمیل با: ${label.name}` : "فیلد حذف شده است";

    const remove = document.createElement("button");
    remove.className = "button danger small delete-mapping";
    remove.textContent = "حذف اتصال";
    remove.type = "button";
    remove.addEventListener("click", () => deleteMapping(mapping.id));

    card.append(site, labelBadge, remove);
    mappingsList.appendChild(card);
  }
}

async function deleteMapping(mappingId) {
  const data = await VAF.getData();
  data.mappings = data.mappings.filter(item => item.id !== mappingId);
  await VAF.saveData(data);
  toast("اتصال فیلد حذف شد.");
  await refreshData();
}

document.querySelectorAll(".tab").forEach(button => {
  button.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach(item => item.classList.toggle("active", item === button));
    document.querySelectorAll(".tab-panel").forEach(panel => panel.classList.toggle("active", panel.id === `panel-${button.dataset.tab}`));
  });
});

saveButtons.forEach(button => button.addEventListener("click", saveAllLabels));

document.getElementById("add-label-btn").addEventListener("click", async () => {
  const nameInput = document.getElementById("new-label-name");
  const typeInput = document.getElementById("new-label-type");
  const name = nameInput.value.trim();
  if (!name) return toast("نام فیلد را وارد کنید.", "error");
  const data = await VAF.getData();
  if (data.labels.some(label => label.name.toLowerCase() === name.toLowerCase())) {
    return toast("فیلدی با این نام از قبل وجود دارد.", "error");
  }
  data.labels.push({ id: VAF.randomId(), name, type: typeInput.value, value: "" });
  await VAF.saveData(data);
  nameInput.value = "";
  toast("فیلد سفارشی اضافه شد.");
  await refreshData();
});


refreshData().catch(error => {
  console.error(error);
  toast("بارگذاری تنظیمات افزونه ممکن نشد.", "error");
});
