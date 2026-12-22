<div align="center">

<img src="assets/banner.svg" alt="GEO-OS — Professional Geospatial Operating System" width="100%" />

# GEO-OS — Professional Geospatial Operating System

> A desktop-style geospatial workbench in the browser

![Next.js](https://img.shields.io/badge/Next.js-16-black?style=for-the-badge&logo=next.js) ![TypeScript](https://img.shields.io/badge/TypeScript-5.0-3178c6?style=for-the-badge&logo=typescript&logoColor=white) ![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06b6d4?style=for-the-badge&logo=tailwindcss&logoColor=white) ![License](https://img.shields.io/badge/License-MIT-22c55e?style=for-the-badge) ![Vercel](https://img.shields.io/badge/Deployed_on-Vercel-000000?style=for-the-badge&logo=vercel)

</div>

## About

GEO-OS is a professional geospatial operating system experience on the web: a desktop-style workbench with map layers, panels, coordinate tooling and an app-shell architecture that feels like native GIS software.

## Features

- Desktop-style window/panel shell
- Multi-layer map engine
- Coordinate and measurement tooling
- Professional GIS-grade UI patterns
- Keyboard-first interactions
- Built entirely on the web stack

## Tech stack

| Layer | Technology |
|---|---|
| Framework | Next.js 16 · TypeScript · MapLibre GL · Tailwind CSS |
| Language | TypeScript (strict) |
| Styling | Tailwind CSS |
| Hosting | Vercel |

## Getting started

```bash
# clone
git clone https://github.com/Muhammad-Whiz/geo-os.git
cd geo-os

# install
npm install

# run the dev server
npm run dev

# production build
npm run build
```

## Environment

No real credentials are stored in this repository. If the app needs environment
variables, copy `.env.example` (placeholders only) and fill in your own values:

```bash
cp .env.example .env   # if provided
```

## Project structure

```
geo-os/
├── src/            # application source (Next.js App Router)
├── public/         # static assets
├── package.json
└── README.md
```

## License

Released under the [MIT License](LICENSE).

---

<div align="center">

Built by **[Muhammad Hammad](https://github.com/Muhammad-Whiz)** · Islamabad / Abbottabad, Pakistan

</div>
