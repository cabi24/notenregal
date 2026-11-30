# Notenregal

A self-hosted sheet music library. Point it at a folder of PDFs to browse, read and annotate them in the browser.

![License](https://img.shields.io/github/license/cabi24/notenregal)
![Docker Pulls](https://img.shields.io/docker/pulls/cabi24/notenregal)
![Docker Image Size](https://img.shields.io/docker/image-size/cabi24/notenregal/latest)

## Features

- Read PDFs with zoom, fullscreen, keyboard (arrow keys, space) and swipe page turns
- Convert a PDF to a **Regalpaket**: pages pre-rendered as images for instant page turns, with a two-page spread view
- Annotate Regalpakete with a pen, highlighter, eraser and stamps (fermata, breath mark, accent, staccato, check, X, star, circle), including in two-page spread view
- Organize music into shelves and favorites; search, sort by name, date or type, and switch between grid and list view
- Edit per-piece metadata (composer, year, genre, instrument, players, origin, comments) and filter or search the library by it
- Upload and rename files from the browser, download original PDFs, and delete files (Regalpaket only, or both Regalpaket and PDF)
- One entry per piece in the library: a PDF made into a Regalpaket stays as a single entry, with a right-click option to open the original PDF
- Password login; change the password or log out from the sidebar

## Quick start

```bash
docker run -d \
  --name notenregal \
  --restart unless-stopped \
  -p 3001:3001 \
  -v /path/to/your/music:/library \
  -v notenregal-data:/data \
  cabi24/notenregal
```

Open `http://localhost:3001` and choose a password. If someone else could reach the port before you do, set `NOTENREGAL_PASSWORD` instead, so the password is in place from the first start.

With Docker Compose:

```yaml
services:
  notenregal:
    image: cabi24/notenregal:latest
    container_name: notenregal
    restart: unless-stopped
    ports:
      - "3001:3001"
    # environment:
    #   - NOTENREGAL_PASSWORD=change-me
    volumes:
      - /path/to/your/music:/library
      - notenregal-data:/data

volumes:
  notenregal-data:
```

An Unraid template is in [`unraid/notenregal.xml`](unraid/notenregal.xml).

## Configuration

| Variable | Default | Description |
|---|---|---|
| `PORT` | `3001` | Port the server listens on |
| `LIBRARY_PATH` | `/library` | Folder containing your PDFs and Regalpakete |
| `DATA_PATH` | `/data` | Folder for the password hash, sessions, shelves, favorites, annotations and metadata |
| `NOTENREGAL_PASSWORD` | unset | Initial password, at least 8 characters. Only used while no password exists; after that, change it in the app |
| `TRUST_PROXY` | unset | Set to `1` or `true` when behind a reverse proxy, so login rate-limiting uses the client IP instead of the proxy IP |

## Usage

**Adding music.** Upload PDFs with **+ Upload PDF**, or copy them into the library folder and reload the page. Files in subfolders inside the library folder are also listed, shown with a folder badge and filterable by folder.

**Metadata.** Right-click a piece and choose **Edit Details…** to add or edit its metadata (composer, year, genre, instrument, players, origin, comments). Use the filter dropdowns (composer, genre, instrument) and the search bar to find pieces by composer, genre or instrument. Once a piece has a Composer set, right-click → **Move to Composer Folder** moves the PDF (and its Regalpaket if present) into a subfolder named after the composer.

**Shelves and favorites.** Create shelves in the sidebar. Right-click a piece to rename it, mark it as a favorite, download the PDF, or add it to a shelf. Pieces made into a Regalpaket also offer a right-click option to open the original PDF.

**Regalpakete.** Open a PDF and click **Make Regalpaket**. This renders every page at 300 DPI and saves a `.regal` file (a zip of the page images plus the original PDF) next to the PDF. Shelves and favorites switch over to the new file. The original PDF is kept.

**Annotations.** Open a Regalpaket and click ✏ to show the annotation toolbar. Changes save automatically to `annotations.json` in the data folder. Use the spread toggle in the toolbar to view two pages at once; annotations work in two-page spread view.

**Downloading and deleting.** Download the original PDF from the viewer or from the right-click menu. To delete a file, right-click it and choose **Delete...**; for an entry with both a Regalpaket and an original PDF, you can delete just the Regalpaket or both files.

## Development

Requires Node.js 20 or later.

```bash
git clone https://github.com/cabi24/notenregal.git
cd notenregal
npm install
npm install --prefix client
npm run dev
```

This starts the Vite dev server on `http://localhost:3000`, which forwards API requests to the Express server on port 3001. With no environment variables set, the server keeps its data files in the repository root and the library in `./library`.

To run the tests:

```bash
npm test
```

To build:

```bash
npm run build                    # client only, into client/dist
docker build -t notenregal .     # full image
```

The client is React with Vite, using react-pdf to render PDFs. The server is a single Express app (`server/index.js`) that stores everything in JSON files; there is no database.

## License

MIT. See [LICENSE](LICENSE).
