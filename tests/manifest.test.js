const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));

test("manifest description is concise and within Chrome's 132-character limit", () => {
  assert.ok(manifest.description.length <= 132);
  assert.match(manifest.description, /فیلدهای سفارشی/);
  assert.match(manifest.description, /تکمیل خودکار فرم‌ها/);
  assert.match(manifest.description, /اطلاعات دلخواه/);
  assert.match(manifest.description, /Ctrl \+ Shift \+ F/i);
});

test("current-page autofill keyboard shortcut is declared and handled", () => {
  assert.equal(manifest.commands["auto-complete-page"].suggested_key.default, "Ctrl+Shift+F");
  assert.equal(manifest.commands["auto-complete-page"].suggested_key.mac, "Command+Shift+F");
  assert.match(manifest.commands["auto-complete-page"].description, /Ctrl \+ Shift \+ F/);
  const background = fs.readFileSync(path.join(root, "background.js"), "utf8");
  assert.match(background, /chrome\.commands\.onCommand\.addListener/);
  assert.match(background, /command !== "auto-complete-page"/);
  assert.match(background, /runAutoComplete\(tab\.id, 0\)/);
});


test("rich-text iframe documents receive the content script", () => {
  assert.equal(manifest.content_scripts[0].all_frames, true);
  assert.equal(manifest.content_scripts[0].match_about_blank, true);
  const content = fs.readFileSync(path.join(root, "content.js"), "utf8");
  assert.match(content, /designMode/);
  assert.match(content, /isContentEditable/);
  const background = fs.readFileSync(path.join(root, "background.js"), "utf8");
  assert.match(background, /contexts: \["page", "editable"\]/);
});

test("one Save all changes handler controls both settings-page buttons", () => {
  const html = fs.readFileSync(path.join(root, "options.html"), "utf8");
  const js = fs.readFileSync(path.join(root, "options.js"), "utf8");
  assert.equal((html.match(/data-save-all="1"/g) || []).length, 2);
  assert.match(js, /saveButtons\.forEach\(button => button\.addEventListener\("click", saveAllLabels\)\)/);
});


test("built-in labels are deletable and the data-label layout uses one column", () => {
  const options = fs.readFileSync(path.join(root, "options.js"), "utf8");
  const styles = fs.readFileSync(path.join(root, "styles.css"), "utf8");
  assert.match(options, /const remove = document\.createElement\("button"\)/);
  assert.match(options, /async function removeLabel\(labelId\)/);
  assert.match(styles, /\.labels-grid \{[^}]*grid-template-columns: minmax\(0, 1fr\)/);
});

test("rich-text bold requires an explicit toolbar action and about:blank frames are scanned", () => {
  const options = fs.readFileSync(path.join(root, "options.js"), "utf8");
  const background = fs.readFileSync(path.join(root, "background.js"), "utf8");
  assert.match(options, /event\.preventDefault\(\);/);
  assert.match(options, /event\.inputType === "formatBold" && !allowToolbarBold/);
  assert.match(options, /allowToolbarBold = true/);
  assert.match(options, /\[\"B\", \"ضخیم\", \"bold\"\]/);
  assert.ok(background.includes("about:(?:blank|srcdoc)"));
});

test("settings page displays the installed extension version dynamically", () => {
  const html = fs.readFileSync(path.join(root, "options.html"), "utf8");
  const options = fs.readFileSync(path.join(root, "options.js"), "utf8");
  assert.match(html, /id="extension-version"/);
  assert.match(options, /chrome\.runtime\.getManifest\(\)\.version/);
  assert.match(options, /extension-version/);
});

