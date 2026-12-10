# Changelog

## 1.3.4

- Changed the autofill shortcut to Ctrl+Shift+F (Command+Shift+F on macOS) and included it in the extension description.
- Added a second Save all changes button below the data fields; both buttons save all labels together.
- Made built-in labels deletable and prevented deleted defaults from being recreated on reload. Related mappings are removed with a deleted label.
- Changed the data-label layout to one field per row.
- Prevented automatic and Ctrl/Cmd+B bold toggles in the rich-text editor; bold formatting remains available through an explicit toolbar click.
- Improved right-click mapping for contenteditable, role-based, designMode, and about:blank iframe rich-text editors.


## 1.3.3

- Replaced per-label Save controls with one Save all changes action.
- Added immediate image thumbnails and clear saved/selected image status.
- Password values are visible in settings after decrypting locally; they remain AES-256-GCM encrypted at rest.
- Removed the built-in Article topic field and its automatic mapping heuristic.
- Retained deletion controls for custom labels and their related mappings.
- Updated the extension description.


## [1.3.2] - 2026-11-08
- Rewrote the manifest description to focus on custom fields, reusable field mappings, and free access to all features.
- Added a keyboard shortcut for running autofill on the current page (Ctrl+Shift+Y; Command+Shift+Y on macOS), with Chrome's standard shortcut customization support.
- Updated the popup and README to explain the shortcut and clarify that no account or subscription is required.

## [1.3.1] - 2026-11-08
- Removed the dedicated Password security settings tab and its technical status/explanation panels.
- Removed password-encryption explanatory copy from the toolbar popup; password storage and autofill functionality remain unchanged.
- Reused the selected V! logo artwork throughout the settings header, hero area, and toolbar popup with the established red/charcoal palette.

## [1.3.0] - 2026-11-08
- Restored the built-in and custom Password label types and password-field autofill/mapping.
- Removed the master-password requirement.
- Added automatic AES-256-GCM password encryption using a randomly generated non-extractable Web Crypto key persisted in extension IndexedDB.
- Kept encrypted password values out of the UI, context-menu labels, and readable Chrome local storage.
- Preserved legacy master-password-encrypted values and mappings during upgrade. Legacy password values can be re-entered once to migrate to the new key without entering the old master password.
- Updated the V! Autofill branding, icon palette, and security documentation.

## [1.2.0] - 2026-11-08
- Renamed the extension to **V! Autofill**.
- This interim build removed the extension-managed password vault and delegated credential handling to Chrome Password Manager. The password functionality is restored in 1.3.0.
- Updated the extension icon palette and documentation.

## [1.1.1] - 2026-11-08
- Replaced the extension artwork with the supplied V! calligraphic logo mark.
- Added Chrome icon assets at 16, 32, 48, and 128 pixels.
- Added a 512-pixel icon preview source asset.

## [1.1.0] - 2026-11-07
- Rebranded the extension as **V! Filler**.
- Changed all extension UI and user-facing messages to English.
- Added a visual rich-text editor for the Article content label.
- Sanitized rich-text markup before saving and inserting it into website editors.
- Converted rich-text content to plain text when the target is a standard input or textarea.
- Made multi-line and rich-text label cards span both columns and increased their editor height.
- Added an in-place 1.0.x data migration that renames built-in labels to English while preserving saved values, field mappings, and the existing password vault when the extension ID remains unchanged.
- Updated branding and icons.
- Added repository metadata, contribution and security guidance, a demo form, and automated Node.js checks.

## [1.0.0]
- Initial release as Smart Blog AutoFill.
- Context-menu autofill and persistent field-to-label mappings.
- Custom labels, image data storage, and encrypted password vault.
