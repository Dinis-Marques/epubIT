# epubIT!

A desktop app for Windows, macOS and Linux that turns PDF, DOCX, Markdown, HTML and TXT files into EPUB. Free to use, in English and Portuguese.

## Install

Download the installer for your system from the [releases](https://github.com/Dinis-Marques/epubIT/releases) page.

The installers are not signed, so Windows and macOS show a warning the first time you open the app.

## Use

1. Drag a document into the window, or click to choose one.
2. Check the chapters in the preview, and correct the title and author.
3. Click **Save EPUB** and choose a folder.

The button at the top of the window switches between English and Portuguese.

### Three ways to format

| Mode | Cost | What you need | Where your text goes |
|---|---|---|---|
| **Simple rules** | Free | Nothing | Stays on your computer |
| **Local AI** | Free | [Ollama](https://ollama.com/download) and a model (3 to 8 GB), installed from the settings | Stays on your computer |
| **AI with a key** | You pay for what you use | An [Anthropic API key](https://platform.claude.com/settings/keys) | Excerpts are sent to Anthropic |

## When something goes wrong

Click **Report a problem** and describe what is wrong:

- **Fix with AI** formats the book again, following your description. Your last 10 fixes also guide the AI in future conversions; you can turn this off in the settings.
- **Report on GitHub** is only for the simple rules, and only for things they are meant to get right. It opens a pre-filled issue for you to review before sending. The issue lists the type sizes and roles that were detected, but no text from the book unless you choose to include an excerpt.

## How it works

1. **Read** (`src/main/extract`): the document is split into numbered blocks, each with its text, page and visual signature (size, weight, alignment). Simple rules give every block a provisional role.
2. **Analyse** (`src/main/ai`): the AI sees a sample of the book and decides its genre, style and conventions.
3. **Review**: the AI goes through the book in excerpts and corrects the roles: chapter, quote, verse, footnote, text to remove, and so on.
4. **Build** (`src/main/epub`): the code generates an EPUB 3 file, with a table of contents that also works in older readers.

The simple rules mode skips steps 2 and 3.

The AI only classifies blocks. It never returns the book's text, so it cannot rewrite it. Anything left out is listed under **Removed text**.

## Privacy

In the **AI with a key** mode, excerpts of the book are sent to the Anthropic API. Images are never sent. The key is encrypted with your system's own storage (DPAPI, Keychain or libsecret). On Linux without a keychain, it only lasts until you close the app.

## Known limits

- Scanned PDFs (images only) are not supported. Run them through OCR first.
- Local models make more mistakes than the mode with a key. As a safeguard, they cannot delete text unless it is clearly a page number, a contents entry or a repeated header, or you ask them to.
- Tables and formulas in PDFs come out as running text.
- Old `.doc` files must be converted to `.docx`.

## Develop

```bash
npm install
npm run dev     # app with live reload
npm test        # tests
npm run dist    # installer for the current system, in dist/
```

Every text in the interface lives in `src/shared/i18n.ts`. To add a language, add it to that file.

Pushing a `v*` tag makes GitHub Actions build the three installers and publish them as a release. The **Report on GitHub** button points to the repository the build came from; for builds made by hand, it uses the `repository` field in `package.json`.

## License

Copyright (C) 2026 Dinis Marques

Free software under the [GNU General Public License](LICENSE), version 3 or later. You can use, study, change and share it. If you distribute a modified version, you must keep it free, with its source code available. It comes with no warranty.
