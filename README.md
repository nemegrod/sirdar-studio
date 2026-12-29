# Sirdar Studio

Sirdar Studio is a web app for drawing graphs. You draw either a labelled property graph (LPG) or an RDF graph, and you can import and export your diagrams.

The app runs at <https://studio.sirdar.se/>. You need no account and no installation.

## What you can do

- **Draw an LPG diagram:** nodes with labels, relationships with types, and properties on both.
- **Draw an RDF diagram:** an ontology with classes and properties, and individuals that belong to the classes. The ontology and the individuals are two layers that you can show or hide.
- **Style a diagram:** choose colours, sizes and fonts.
- **Use view mode:** the app arranges the nodes with a live layout. You can keep the result, or go back to the positions you had.
- **Import and export:**

| Diagram | Import | Export |
|---|---|---|
| LPG | JSON, plain text | PNG, SVG, Cypher, JSON, URL, GraphQL |
| RDF | JSON, Turtle, N-Triples, TriG, N-Quads, plain text | PNG, SVG, Turtle, JSON, URL |

JSON is the format of arrows.app, with additions for RDF diagrams. Plain text gives one node for each cell, as from a spreadsheet. The URL holds the whole diagram, and opens it in the same installation of the app.

## Where your diagrams are

Diagrams are saved in your browser only. They are not sent to a server, so they are not available in another browser or on another computer.

**If you clear the browser's data for the site, your diagrams are deleted.** Export a diagram as JSON to keep a copy or to move it. To open the copy, create a new diagram of the same kind, LPG or RDF, and import the file.

The import does not bring back the diagram's name or the style set for the whole diagram, such as its theme and background colour; styles set on single nodes and arrows are kept. To keep the name and the whole style too, also save the link from the URL export: it opens the complete diagram.

## Getting started

This is for running the app on your own computer. It requires Node 20.

```bash
npm ci
npm run dev
```

| Command | What it does |
|---|---|
| `npm run dev` | Serves the app with live reload at <http://localhost:4200> |
| `npm run build` | Makes the production build in `dist/apps/arrows-ts` |
| `npm test` | Runs the unit tests once |
| `npm run preview` | Serves the existing production build at <http://localhost:4300>; run `npm run build` first |
| `npm run e2e` | Builds the app, serves it at port 4300 and checks it in Chromium |
| `npm run package:windows` | Makes the folder for Windows in `dist/sirdar-studio-windows`; run `npm run build` first |

`npm run e2e` needs a Chromium browser. Either install the one that Playwright expects once, with `npx playwright install chromium`, or set `CHROMIUM_PATH` to an existing one:

```bash
CHROMIUM_PATH=/path/to/chrome npm run e2e
```

On Linux, `npx playwright install-deps chromium` installs the system libraries that Chromium needs, if they are missing.

## A folder for Windows

You can run the app on a Windows computer without Node:

1. Download [sirdar-studio-windows.zip](https://github.com/nemegrod/sirdar-studio/releases/latest/download/sirdar-studio-windows.zip) and unpack it.
2. Double-click `start.cmd`. The browser opens the app at <http://localhost:8642/>.
3. To stop the app, close the window that `start.cmd` opened.

The folder holds the built app and a small script that serves it to that computer only, with the web server that is built into Windows. Nothing is installed.

- The folder needs Windows 10 or later, and works in Chrome, Edge and Firefox.
- Windows may ask whether you want to run `start.cmd`, because it was downloaded.
- The port is always 8642, because the browser saves the diagrams for each address. They stay when you replace the folder with a newer one. If another program uses the port, `start.cmd` says so and stops.
- The diagrams are separate from the ones at <https://studio.sirdar.se/>. Export a diagram as JSON to move it.

To make the folder yourself, in `dist/sirdar-studio-windows`:

```bash
npm ci
npm run build
npm run package:windows
```

The scripts are in [windows](windows): `start.cmd` runs `server.ps1`, and `README.txt` is the instruction that goes with the folder.

## Origin

Sirdar Studio is based on [arrows.app](https://github.com/neo4j-labs/arrows.app) from Neo4j Labs. This repository starts from the full Git history of arrows.app up to commit `391d8d3` (tag `upstream-base`), and everything after that commit is the work of Sirdar Studio. It is an independent project and is not affiliated with or endorsed by Neo4j.

## What is changed from arrows.app

Most files of arrows.app are modified, and many are removed. The main changes:

**Added**

- RDF diagrams, next to the LPG diagrams of arrows.app: classes, properties and individuals in two layers, with the rules of RDF, RDFS and a part of OWL.
- Import of Turtle, N-Triples, TriG and N-Quads, and export of Turtle.
- View mode, where the app arranges the nodes with a live layout.
- The fonts are shipped with the app, so the app makes no request to another host.
- Browser tests with Playwright, and more unit tests.

**Removed**

- Storage in Google Drive, the connection to a Neo4j database, and usage tracking with their keys.
- The VS Code extension (`arrows-code`), the older app `apps/arrows-app` and the shared libraries under `libs/`.
- The deployment files for Google Cloud and the tooling files for Cursor and Spec Kit.

**Changed**

- The name, the texts and the About and Help dialogs.
- Diagrams are saved in the browser only. Settings are stored under keys that start with `sirdar-studio.`, and the format of a saved diagram is the one of arrows.app.

Exports to PNG, SVG, Cypher, GraphQL, JSON and URL work as in arrows.app.

## Contributing

Comments, bug reports and pull requests are welcome in the [issues](https://github.com/nemegrod/sirdar-studio/issues) and [pull requests](https://github.com/nemegrod/sirdar-studio/pulls) of this repository. Run `npm test` before you open a pull request.

Sirdar Studio is maintained by [Niklas Emegård](https://www.linkedin.com/in/niklasemegard/).

## License

Sirdar Studio is licensed under the Apache License, Version 2.0. See [LICENSE](LICENSE).

arrows.app is Copyright 2017-2023 by Neo4j, Inc. and licensed under the Apache License, Version 2.0. The changes made for Sirdar Studio are Copyright 2026 by Niklas Emegård, under the same license.

The fonts have their own license, the SIL Open Font License 1.1. The font files and their license texts are in [apps/arrows-ts/public/fonts](apps/arrows-ts/public/fonts).
