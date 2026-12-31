# Contributing

- Run `npm ci` to install dependencies and `npm run dev` to work on the extension locally.
- Before submitting changes, run `npm run typecheck`, `npm run build`, and `npm run build:edge`.
- Keep captures, drafts, and settings in local browser storage. Access the active tab on user action.
- Wrap all extension-authored interface copy in literal, complete `t('English text')` calls with named placeholders. For HTML use `data-i18n` and `lib/page-messages.ts`. Keep captured content, paths, syntax, and user template names as data. Follow README's translation workflow and run `npm run i18n:check` after changing interface copy.
- Test capture and export changes with an unpacked extension. Use a disposable Lode Notes project when testing saves.
