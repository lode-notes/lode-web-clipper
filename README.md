# Lode Web Clipper

Clip a web page, a selection, a link, or your saved highlights to Markdown for [Lode Notes](https://github.com/lode-notes/lode). Edit the draft in the popup and save it as a local note.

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

- **Captions (added after v0.1.2):** Open the clipper on a video page and click **Captions** when available. Choose a video or caption track if offered. The draft is one Markdown note with the video title, its link, and searchable captions. Timestamp links seek on supported video links, including YouTube watch pages and direct video files. On other pages they may only open the source page. On YouTube, try opening **Show transcript** first if the button is missing. See [Save and search video captions](https://docs.lodenotes.com/import-export/web-clipper/#save-and-search-video-captions) for Lode’s search requirements.
- **Highlights:** Select text and choose **Highlight selection**, or use **Highlights only** to clip saved quotes. Open **Manage highlights** to remove quotes, restore them on the page, or enable auto-restore for a site.
- **Templates:** Edit filename, folder, YAML frontmatter, and Markdown in **Settings → Clip templates**. The first matching URL prefix or `/regular expression/` wins. Override it under **Capture options**. **Rebuild from template** replaces the draft with the rendered capture.
- **Project subfolder:** Set a default in **Settings**, use a template, or edit it in the draft. Save instructions show the suggested folder, and image ZIPs use it for the note and its images.
- **Downloads:** Use **Download .md** to keep a standalone copy. **More save options → ZIP with images** bundles the note and available web images. Unpack it at the project root. Unavailable images keep their original links.

## Privacy

Lode Web Clipper has no account, telemetry, or server. Page extraction happens in your browser, and drafts, source URLs, highlights, and settings stay in local browser storage. **Save to Lode Notes…** uses your browser’s Downloads permission on supported browsers to show a save dialog for the Markdown file. Auto-restore and image ZIP exports ask for site access as needed; ZIP export fetches images directly from their hosts without cookies. You can revoke site access in your browser’s extension settings. Removing the extension clears its browser storage. For privacy questions, [open an issue](https://github.com/lode-notes/lode-web-clipper/issues).

[Read the Lode Web Clipper privacy policy](https://lodenotes.com/privacy/#lode-web-clipper).

## Development

`npm run dev` starts WXT. `npm run typecheck` checks TypeScript. To reproduce the Firefox submission package from a release’s source, install Node.js 22.17.0 (with its bundled npm), run `npm ci`, then `npm run zip -- -b firefox`. The ZIP is written to `.output/`. No credentials or environment variables are needed.

[AGPL-3.0-only](LICENSE), matching [Lode Notes](https://github.com/lode-notes/lode). Built with [WXT](https://github.com/wxt-dev/wxt) and [Defuddle](https://github.com/kepano/defuddle).
