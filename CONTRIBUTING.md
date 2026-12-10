# Contributing

Thanks for considering a contribution to V! Autofill.

## Before opening a change

- Keep the extension compatible with Manifest V3 and the minimum supported Chrome version.
- Preserve backward compatibility with the `smartBlogAutoFillData` storage record unless a migration is included.
- Never expose saved label values in the field-mapping list or context-menu labels.
- Keep password ciphertext encrypted with AES-GCM and the key non-extractable. Never log decrypted values or keys.
- Treat rich-text input as untrusted. Sanitize markup before storage and before insertion into a website.

## Code style

- Prefer small, focused functions and descriptive names.
- Do not add runtime dependencies without a clear need.
- Keep all extension runtime code packaged locally.

## Checks

Run from the repository root:

```bash
node --check common.js
node --check background.js
node --check content.js
node --check options.js
node --check popup.js
node --test tests/*.test.js
```

Also load the extension from `chrome://extensions` and test on a controlled page containing password and non-password form fields.


## Questions and community support

- Use [GitHub Discussions](https://github.com/volghan/V-Autofill/discussions) for installation questions, usage questions, ideas, and general discussion.
- Use the repository's issue forms for reproducible bugs and concrete feature requests.
- Do not publish passwords, private form data, or sensitive security details in an issue or discussion. Follow [SECURITY.md](SECURITY.md) for vulnerability reports.

## Pull request expectations

- Keep each pull request focused on one change.
- Explain the user-visible effect and any compatibility impact.
- Include or update tests when behavior changes.
- Run `npm run check` and `npm test` before submitting.
- Do not include generated archives, personal data, credentials, or unrelated formatting changes.
