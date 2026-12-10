const siteName = document.getElementById("site-name");
const resultBox = document.getElementById("result");
const fillButton = document.getElementById("fill-current");
const shortcutInfo = document.getElementById("shortcut-info");
let activeTabId = null;

async function loadPopup() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) {
    siteName.textContent = "هیچ زبانه فعالی در دسترس نیست.";
    fillButton.disabled = true;
    return;
  }

  activeTabId = tab.id;
  try { siteName.textContent = new URL(tab.url).host; }
  catch { siteName.textContent = "این صفحه پشتیبانی نمی‌شود."; }

  try {
    const commands = await chrome.commands.getAll();
    const autofillCommand = commands.find(command => command.name === "auto-complete-page");
    if (autofillCommand?.shortcut) {
      shortcutInfo.replaceChildren(document.createTextNode("میانبر صفحه‌کلید: "));
      const shortcut = document.createElement("bdi");
      shortcut.dir = "ltr";
      shortcut.textContent = autofillCommand.shortcut;
      shortcutInfo.append(shortcut);
    } else {
      shortcutInfo.textContent = "میانبر را در chrome://extensions/shortcuts تنظیم کنید.";
    }
  } catch {
    shortcutInfo.textContent = "میانبر صفحه‌کلید در تنظیمات Chrome قابل مشاهده است.";
  }
}

fillButton.addEventListener("click", async () => {
  if (!activeTabId) return;
  fillButton.disabled = true;
  resultBox.textContent = "در حال بررسی فیلدهای صفحه…";
  try {
    const response = await chrome.runtime.sendMessage({ type: "VAF_RUN_ACTIVE_TAB", tabId: activeTabId });
    resultBox.textContent = response?.message || "درخواست انجام شد.";
  } catch {
    resultBox.textContent = "ارتباط با صفحه برقرار نشد. زبانه را بازخوانی کنید و دوباره تلاش کنید.";
  }
  fillButton.disabled = false;
});

document.getElementById("open-settings").addEventListener("click", () => chrome.runtime.openOptionsPage());

loadPopup().catch(error => {
  console.error(error);
  resultBox.textContent = "بارگذاری V! Autofill ممکن نشد.";
});
