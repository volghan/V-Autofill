(() => {
  let pendingElement = null;
  let pendingDescriptor = null;
  let tokenCounter = 0;
  let tokenMap = new Map();
  let toastTimer = null;

  const EDITABLE_SELECTOR = [
    "input:not([type='hidden']):not([type='submit']):not([type='button']):not([type='reset']):not([type='image'])",
    "textarea",
    "select",
    "[contenteditable]:not([contenteditable='false'])",
    "[role='textbox']",
    "[role='searchbox']"
  ].join(",");

  function isUsableEditable(element) {
    if (!(element instanceof Element)) return false;
    const doc = element.ownerDocument;
    const designModeEditable = doc?.designMode?.toLowerCase() === "on" && Boolean(doc.body?.contains(element));
    const editable = element.matches(EDITABLE_SELECTOR) || element.isContentEditable || designModeEditable;
    if (!editable) return false;
    if (element.disabled || element.readOnly) return false;
    if (element.tagName.toLowerCase() === "input" && ["checkbox", "radio", "range", "color", "submit", "button", "reset"].includes((element.type || "").toLowerCase())) return false;
    const style = getComputedStyle(element);
    if (style.display === "none" || style.visibility === "hidden") return false;
    if (element.getAttribute("aria-hidden") === "true") return false;
    return true;
  }

  function getEditableRoot(element) {
    const doc = element.ownerDocument;
    if (doc?.designMode?.toLowerCase() === "on" && doc.body?.contains(element)) return doc.body;

    if (element.isContentEditable) {
      let root = element;
      while (root.parentElement?.isContentEditable) root = root.parentElement;
      return root;
    }

    const roleEditor = element.closest?.("[role='textbox'], [role='searchbox']");
    if (roleEditor) return roleEditor;
    const contentEditable = element.closest?.("[contenteditable]:not([contenteditable='false'])");
    return contentEditable || element;
  }

  function getEditableFromEvent(event) {
    const path = typeof event.composedPath === "function" ? event.composedPath() : [event.target];
    for (const item of path) {
      if (!(item instanceof Element)) continue;
      if (isUsableEditable(item)) {
        const root = getEditableRoot(item);
        if (isUsableEditable(root)) return root;
      }
      const closest = item.closest?.(EDITABLE_SELECTOR);
      if (closest && isUsableEditable(closest)) return getEditableRoot(closest);
    }
    return null;
  }

  function getAssociatedLabel(element) {
    const bits = [];
    try {
      if (element.labels) {
        for (const label of element.labels) bits.push(label.innerText || label.textContent || "");
      }
    } catch {}
    const wrapping = element.closest?.("label");
    if (wrapping) bits.push(wrapping.innerText || wrapping.textContent || "");

    const labelledBy = element.getAttribute("aria-labelledby");
    if (labelledBy) {
      for (const id of labelledBy.split(/\s+/)) {
        const node = element.ownerDocument.getElementById(id);
        if (node) bits.push(node.innerText || node.textContent || "");
      }
    }

    if (!bits.length && element.id) {
      const escaped = CSS.escape(element.id);
      const label = element.ownerDocument.querySelector(`label[for="${escaped}"]`);
      if (label) bits.push(label.innerText || label.textContent || "");
    }

    return [...new Set(bits.map(text => String(text).replace(/\s+/g, " ").trim()).filter(Boolean))]
      .join(" ")
      .slice(0, 180);
  }

  function getFormSignature(element) {
    const form = element.form || element.closest?.("form");
    if (!form) return "";
    return [form.id, form.getAttribute("name"), form.getAttribute("action"), form.getAttribute("method")]
      .map(value => String(value || "").trim())
      .join("|")
      .slice(0, 300);
  }

  function selectorHint(element) {
    const tag = element.tagName.toLowerCase();
    if (element.id) return `${tag}#${CSS.escape(element.id)}`;
    const name = element.getAttribute("name");
    if (name) return `${tag}[name="${String(name).replace(/\\/g, "\\\\").replace(/"/g, "\\\"")}"]`;

    const segments = [];
    let current = element;
    while (current && current.nodeType === Node.ELEMENT_NODE && current !== document.documentElement && segments.length < 6) {
      const currentTag = current.tagName.toLowerCase();
      let index = 1;
      let sibling = current;
      while ((sibling = sibling.previousElementSibling)) {
        if (sibling.tagName === current.tagName) index++;
      }
      segments.unshift(`${currentTag}:nth-of-type(${index})`);
      current = current.parentElement;
    }
    return segments.join(" > ");
  }

  function describeElement(element) {
    const tag = element.tagName.toLowerCase();
    return {
      selectorHint: selectorHint(element),
      tag,
      type: (element.getAttribute("type") || (element.isContentEditable || element.ownerDocument?.designMode?.toLowerCase() === "on" ? "contenteditable" : tag)).toLowerCase(),
      id: element.id || "",
      name: element.getAttribute("name") || "",
      autocomplete: element.getAttribute("autocomplete") || "",
      placeholder: element.getAttribute("placeholder") || "",
      ariaLabel: element.getAttribute("aria-label") || "",
      title: element.getAttribute("title") || "",
      labelText: getAssociatedLabel(element),
      role: element.getAttribute("role") || "",
      formSignature: getFormSignature(element),
      accept: element.getAttribute("accept") || "",
      contentEditable: Boolean(element.isContentEditable || element.ownerDocument?.designMode?.toLowerCase() === "on")
    };
  }

  function showToast(message, kind = "info") {
    const id = "__sbaf_toast__";
    let host = document.getElementById(id);
    if (!host) {
      host = document.createElement("div");
      host.id = id;
      host.style.cssText = [
        "position:fixed",
        "inset:auto 20px 20px auto",
        "z-index:2147483647",
        "max-width:360px",
        "font:13px/1.6 system-ui, sans-serif",
        "direction:ltr",
        "pointer-events:none"
      ].join(";");
      document.documentElement.appendChild(host);
    }
    const colors = { success: "#166534", warning: "#92400e", info: "#1e293b" };
    host.innerHTML = "";
    const box = document.createElement("div");
    box.textContent = message;
    box.style.cssText = `background:${colors[kind] || colors.info};color:#fff;padding:11px 15px;border-radius:10px;direction:rtl;text-align:right;font-family:Tahoma,Segoe UI,Arial,sans-serif;`;
    host.appendChild(box);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => host.remove(), 4200);
  }

  function dispatchFieldEvents(element) {
    element.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
    element.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
    element.dispatchEvent(new Event("blur", { bubbles: true, composed: true }));
  }

  function setNativeValue(element, value) {
    const tag = element.tagName.toLowerCase();
    if (tag === "textarea") {
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
      if (setter) setter.call(element, value);
      else element.value = value;
      return;
    }
    if (tag === "input") {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      if (setter) setter.call(element, value);
      else element.value = value;
      return;
    }
    element.value = value;
  }

  function fillSelect(element, value) {
    const normalized = String(value).trim().toLowerCase();
    const options = [...element.options];
    const match = options.find(option => String(option.value).trim().toLowerCase() === normalized)
      || options.find(option => String(option.textContent).trim().toLowerCase() === normalized)
      || options.find(option => String(option.textContent).trim().toLowerCase().includes(normalized) && normalized.length > 2);
    if (match) {
      if (element.multiple) match.selected = true;
      else element.value = match.value;
      dispatchFieldEvents(element);
      return true;
    }
    return false;
  }

  function dataUrlToFile(dataUrl, fileName) {
    const match = /^data:([^;,]+)?(;base64)?,([\s\S]*)$/i.exec(dataUrl);
    if (!match) throw new Error("داده تصویر نامعتبر است.");
    const mime = match[1] || "application/octet-stream";
    const payload = match[3];
    let bytes;
    if (match[2]) {
      const binary = atob(payload);
      bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    } else {
      bytes = new TextEncoder().encode(decodeURIComponent(payload));
    }
    return new File([bytes], fileName || "تصویر-مقاله", { type: mime, lastModified: Date.now() });
  }

  function fillFileInput(element, dataUrl, fileName) {
    try {
      const file = dataUrlToFile(dataUrl, fileName);
      const transfer = new DataTransfer();
      transfer.items.add(file);
      element.files = transfer.files;
      dispatchFieldEvents(element);
      return true;
    } catch (error) {
      console.warn("V! Autofill could not set file input:", error);
      return false;
    }
  }

  function sanitizeRichHtml(input) {
    const template = document.createElement("template");
    template.innerHTML = String(input ?? "");
    const allowed = new Set(["P", "BR", "DIV", "SPAN", "STRONG", "B", "EM", "I", "U", "S", "DEL", "H1", "H2", "H3", "H4", "BLOCKQUOTE", "UL", "OL", "LI", "A", "PRE", "CODE", "HR", "SUB", "SUP"]);
    const blocked = new Set(["SCRIPT", "STYLE", "IFRAME", "OBJECT", "EMBED", "SVG", "MATH", "FORM", "INPUT", "BUTTON", "VIDEO", "AUDIO"]);
    const clean = parent => {
      for (const child of [...parent.childNodes]) {
        if (child.nodeType === Node.TEXT_NODE) continue;
        if (child.nodeType !== Node.ELEMENT_NODE) { child.remove(); continue; }
        if (!allowed.has(child.tagName)) {
          if (blocked.has(child.tagName)) child.remove();
          else {
            clean(child);
            child.replaceWith(...child.childNodes);
          }
          continue;
        }
        for (const attr of [...child.attributes]) {
          const name = attr.name.toLowerCase();
          if (child.tagName === "A" && ["href", "title"].includes(name)) continue;
          if (name === "style") {
            const safeProperties = ["font-weight", "font-style", "text-decoration", "text-align", "color", "background-color"];
            const safe = [...child.style].filter(property => safeProperties.includes(property))
              .map(property => `${property}: ${child.style.getPropertyValue(property).trim()}`).join("; ");
            if (safe) child.setAttribute("style", safe); else child.removeAttribute("style");
            continue;
          }
          child.removeAttribute(attr.name);
        }
        if (child.tagName === "A") {
          const href = child.getAttribute("href") || "";
          const relative = /^(?:\/|#|\?|\.\.?\/)/.test(href);
          let valid = false;
          try { valid = ["http:", "https:", "mailto:", "tel:"].includes(new URL(href, location.href).protocol); } catch {}
          if (!relative && !valid) child.removeAttribute("href");
          if (child.hasAttribute("href")) {
            child.setAttribute("target", "_blank");
            child.setAttribute("rel", "noopener noreferrer");
          }
        }
        clean(child);
      }
    };
    clean(template.content);
    return template.innerHTML;
  }

  function richHtmlToText(value) {
    const template = document.createElement("template");
    template.innerHTML = sanitizeRichHtml(value);
    template.content.querySelectorAll("br").forEach(node => node.replaceWith("\n"));
    template.content.querySelectorAll("p,div,h1,h2,h3,h4,li,blockquote").forEach(node => {
      if (node.nextSibling) node.appendChild(document.createTextNode("\n"));
    });
    return (template.content.textContent || "").replace(/\n{3,}/g, "\n\n").trim();
  }

  function fillElement(element, value, fileName = "") {
    if (!element || !element.isConnected || element.disabled || element.readOnly) return false;
    const tag = element.tagName.toLowerCase();
    const type = (element.getAttribute("type") || "").toLowerCase();

    if (tag === "input" && type === "file") {
      return typeof value === "string" && value.startsWith("data:") ? fillFileInput(element, value, fileName) : false;
    }
    if (tag === "select") return fillSelect(element, value);

    if (element.isContentEditable || (element === element.ownerDocument?.body && element.ownerDocument?.designMode?.toLowerCase() === "on")) {
      const source = String(value ?? "");
      const html = /<\/?[a-z][^>]*>/i.test(source)
        ? sanitizeRichHtml(source)
        : source.replace(/[&<>"']/g, character => ({
          "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
        })[character]).replace(/\r?\n/g, "<br>");
      element.innerHTML = html;
      dispatchFieldEvents(element);
      return true;
    }

    if (element.getAttribute("role") === "textbox") {
      element.textContent = richHtmlToText(value);
      dispatchFieldEvents(element);
      return true;
    }

    if (tag === "input" || tag === "textarea") {
      setNativeValue(element, richHtmlToText(value));
      dispatchFieldEvents(element);
      return true;
    }

    return false;
  }

  function scanFields() {
    tokenMap = new Map();
    const nodes = [...document.querySelectorAll(EDITABLE_SELECTOR)].filter(isUsableEditable);
    if (document.designMode?.toLowerCase() === "on" && document.body && !nodes.includes(document.body)) {
      nodes.unshift(document.body);
    }
    const fields = nodes.map(element => {
      const token = `f${++tokenCounter}`;
      tokenMap.set(token, element);
      return { token, descriptor: describeElement(element) };
    });
    return { fields, url: location.href, pageTitle: document.title };
  }

  document.addEventListener("contextmenu", event => {
    // Clear the previous target first so a context-menu action on ordinary page
    // content can never reuse an old editable target.
    pendingElement = null;
    pendingDescriptor = null;
    const element = getEditableFromEvent(event);
    if (!element) return;
    pendingElement = element;
    pendingDescriptor = describeElement(element);
  }, true);

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message?.type === "VAF_GET_PENDING_TARGET") {
      if (!pendingElement || !pendingElement.isConnected || !pendingDescriptor) {
        sendResponse(null);
        return false;
      }
      sendResponse({ descriptor: pendingDescriptor, url: location.href, pageTitle: document.title });
      return false;
    }

    if (message?.type === "VAF_SCAN_FIELDS") {
      sendResponse(scanFields());
      return false;
    }

    if (message?.type === "VAF_FILL_PENDING") {
      const success = pendingElement ? fillElement(pendingElement, message.value, message.fileName) : false;
      showToast(success ? "Field filled and mapping saved." : "Mapping saved, but this field could not be filled.", success ? "success" : "warning");
      sendResponse({ ok: success });
      return false;
    }

    if (message?.type === "VAF_FILL_FIELDS") {
      let filled = 0;
      for (const item of message.plan || []) {
        const element = tokenMap.get(item.token);
        if (element && fillElement(element, item.value, item.fileName)) filled++;
      }
      sendResponse({ filled });
      return false;
    }

    if (message?.type === "VAF_SHOW_TOAST") {
      showToast(message.message || "", message.kind || "info");
      sendResponse({ ok: true });
      return false;
    }
    return false;
  });
})();
