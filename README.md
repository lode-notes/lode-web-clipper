# Lode Web Clipper

Capture web pages, selected sections, links, or saved highlights as editable Markdown for [Lode Notes](https://github.com/lode-notes/lode). You can also save PDFs and annotated screenshots as project attachments.

## Install

Install Lode Web Clipper from [Firefox Add-ons](https://addons.mozilla.org/addon/lode-web-clipper/) or the [Chrome Web Store](https://chromewebstore.google.com/detail/lode-web-clipper/cnabdafhljmbbknampjiiefcipiejmng). For a manual install, download your browser’s ZIP from [GitHub Releases](https://github.com/lode-notes/lode-web-clipper/releases/latest).

| Browser | Install |
| --- | --- |
| Chrome | Unzip the Chrome package. In `chrome://extensions`, turn on **Developer mode** and choose **Load unpacked**. Select the folder containing `manifest.json`. |
| Edge | Unzip the Edge package. In `edge://extensions`, turn on **Developer mode** and choose **Load unpacked**. Select the folder containing `manifest.json`. |
| Firefox 140+ | Open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on**, and select the Firefox ZIP. Firefox removes it when you exit. |
| Safari (beta) | This build is unsigned and untested. On macOS, use [Safari’s temporary extension install](https://developer.apple.com/documentation/safariservices/running-your-safari-web-extension#Temporarily-install-a-web-extension-folder-in-macOS-Safari) where available, or [package it with Xcode](https://developer.apple.com/documentation/safariservices/packaging-a-web-extension-for-safari). |

### Build from source

```sh
npm ci
npm run build
```

Use Node.js 22.12 or later. Load `.output/chrome-mv3` as above. For other browsers, use `npm run build:edge`, `npm run build:firefox`, or `npm run build:safari` and load the corresponding `.output/<browser>-mv3` build.

## Clip and save

On a web page, choose **Article**, **Selection**, or **Link only**, then edit the Markdown draft. Click **Save to Lode Notes…** and choose the folder you opened as a project in Lode Notes. The `.md` file is a note in that project. On Safari and Firefox for Android, move the downloaded file into your project folder using your file manager. If the note doesn't appear in **Files**, run **Refresh project** in Lode.

See [Lode Docs](https://docs.lodenotes.com/import-export/web-clipper/) for the full setup and save workflow.

## New in Web Clipper 0.2.0

Web Clipper 0.2.0 adds the capture and attachment features below.

- **Captions:** Open the clipper on a video page and click **Captions** when available. Choose a video or caption track if offered. The draft is one Markdown note with the video title, its link, and searchable captions. Timestamp links seek on supported video links, including YouTube watch pages and direct video files. On other pages they may only open the source page. On YouTube, try opening **Show transcript** first if the button is missing. See [Save and search video captions](https://docs.lodenotes.com/import-export/web-clipper/#save-and-search-video-captions) for Lode’s search requirements.
- **Full page:** Capture the page’s loaded content as Markdown. To omit site headers, navigation, and footers outside the main content, use **Settings → Capture and attachments**.
- **Pick sections:** Choose **Pick sections** in the popup. Select each passage on the page and click **Add selection**. Choose **Done**, reopen the popup, and choose **Clip sections** to make one note in the order you picked the passages.
- **Save PDF:** On an open web PDF, choose **Save PDF → Load PDF from browser tab** and allow site access. For a local PDF or a site that requires sign-in, choose a downloaded PDF file. Save it to your project’s attachment folder.
- **Markup screenshot:** Capture the visible area of the active tab. Draw on it, change the pen color or width, and undo strokes before saving it as a PNG attachment.
## Highlights, templates, and file saves

- **Highlights:** Select text and choose **Highlight selection**, or use **Highlights only** to clip saved quotes. Open **Manage highlights** to remove quotes, restore them on the page, or enable auto-restore for a site.
- **Templates:** Edit filename, folder, YAML frontmatter, and Markdown in **Settings → Clip templates**. The first matching URL prefix or `/regular expression/` wins. Override it under **Capture options**. **Rebuild from template** replaces the draft with the rendered capture.
- **Project subfolder:** Set a default in **Settings**, use a template, or edit it in the draft. Save instructions show the suggested folder, and image ZIPs use it for the note and its images.
- **Suggestions:** As you save or export notes, the clipper learns the project subfolders and YAML tags you use, with more weight given to saves from the current site. Select a suggestion to apply it to the draft. **Settings → Capture and attachments** lets you turn suggestions off, clear the history, and set the default attachment subfolder and screenshot pen color.
- **Downloads:** Use **Download .md** to keep a standalone copy. **More save options → ZIP with images** bundles the note and available web images. Unpack it at the project root. Unavailable images keep their original links.

## Privacy

Lode Web Clipper has no account, telemetry, or server. Page extraction and screenshot editing happen in your browser. Drafts, source URLs, highlights, clip history, and settings stay in browser storage. Note and attachment saves use the Downloads permission on supported browsers. Auto-restore, image ZIP exports, and loading PDFs from the web ask for site access as needed. Image and PDF fetches go directly to their hosts without cookies. You can revoke site access in your browser’s extension settings. Removing the extension clears its browser storage. For privacy questions, [open an issue](https://github.com/lode-notes/lode-web-clipper/issues).

[Read the Lode Web Clipper privacy policy](https://lodenotes.com/privacy/#lode-web-clipper).

## Development

### Interface translations

The clipper uses the same English-keyed `t('Complete English message')` workflow
as the app, with named placeholders (`t('Draft ready: {name}.', { name })`).
Choose **Settings → Interface language** or leave it on **System language**.
The same 20 languages as the app are bundled for offline use; missing copy falls
back to English. This setting is local to the extension, not synced with the app.

Wrap labels, tooltips, accessibility text, notifications and errors in `t(...)`.
HTML copy is marked with `data-i18n` and mapped to literal calls in
`lib/page-messages.ts`. Use `textContent`, not translated HTML. Keep captured
content, user template names, paths and Markdown syntax out of translations.

Run `npm run i18n:check` to validate catalogs and placeholders. For manual updates,
run `node scripts/update-translations.mjs --missing es`, translate the English
keys in [Google Translate](https://translate.google.com/) in small batches, and
put the reviewed values in `lib/locales/es.json`. Preserve keys and placeholders
exactly. `--messages` prints all source messages. `npm run i18n:update` fills
missing entries using the Google Cloud Translation API when
`GOOGLE_CLOUD_TRANSLATE_API_KEY` is set. Only interface copy is sent; never page
content, drafts or settings. Review machine translations in context.

`npm run dev` starts WXT. `npm run typecheck` checks TypeScript. To reproduce the Firefox submission package from a release’s source, install Node.js 22.17.0 (with its bundled npm), run `npm ci`, then `npm run zip -- -b firefox`. The ZIP is written to `.output/`. No credentials or environment variables are needed.

[AGPL-3.0-only](LICENSE), matching [Lode Notes](https://github.com/lode-notes/lode). Built with [WXT](https://github.com/wxt-dev/wxt) and [Defuddle](https://github.com/kepano/defuddle).
