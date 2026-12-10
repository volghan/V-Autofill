# Security policy

V! Autofill stores reusable form data locally in the Chrome profile. Password values are encrypted with AES-256-GCM. The encryption key is generated automatically as a non-extractable Web Crypto key and persisted in extension IndexedDB. Other label values, including usernames, email addresses, and article text, are not encrypted by this version.

This design avoids a master-password prompt but does not defend against an attacker who can execute code in the unlocked extension context or control the user's Chrome profile. Protect the operating-system account and browser profile. Deleting or corrupting the IndexedDB key makes the corresponding encrypted password values unrecoverable.

## Reporting a vulnerability

Do not include passwords, private article content, or other user data in a public issue. If this repository has GitHub Private Vulnerability Reporting enabled, use that feature. Otherwise, contact the repository owner through a private channel before disclosing a suspected vulnerability publicly.

## Security-sensitive changes

- Never log passwords, decrypted values, or encryption keys.
- Keep the password encryption key non-extractable and do not copy its raw material into `chrome.storage`.
- Use a fresh cryptographically random 96-bit IV for every AES-GCM encryption operation.
- Do not introduce remote code execution, remotely hosted extension scripts, or third-party analytics.
- Sanitize rich-text HTML before saving and before inserting it into a website.
- Do not display saved label values in context menus or the Field mappings page.
