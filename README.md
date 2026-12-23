<div align="center">

<img src="src-tauri/icons/128x128.png" width="96" alt="" />

# DnDj

Scenes and background music for tabletop RPG sessions, one click away.

[**Download for Windows**](https://github.com/distortriver/dndj/releases/latest)

</div>

![DnDj main window: scenes on the left, music on the right](docs/screenshot.png)

DnDj is a small control panel for the game master. Prepare buttons for maps, portraits and handouts, and during the game put any of them on the players' screen with one click, with music playing along.

## Features

- **Scenes.** A button shows a local image or a web page on the display you choose, fullscreen or in a window. Images can be dropped right into the form and rotated.
- **Groups.** Scenes live in nested groups, and you reorder both by dragging. The scene that is on screen right now is marked.
- **Music.** Tracks are YouTube links, with looping, pause and volume.
- **Profiles.** Keep a separate set of scenes and music for every campaign.
- **Import and export.** A profile with all its images packs into a single `.dndj` file.
- **Updates.** DnDj tells you about a new version and installs it when you agree.

## Install

Download `dndj_x.y.z_x64-setup.exe` from the [latest release](https://github.com/distortriver/dndj/releases/latest) and run it. No administrator rights are needed.

The installer has no paid code-signing certificate, so Windows SmartScreen may warn about an unknown publisher. If you trust this repository, press **More info → Run anyway**.

Your profiles and images stay on your computer, in `%APPDATA%\com.ditiar.dndj`.

## Development

DnDj is built with [Tauri 2](https://tauri.app), [Vue 3](https://vuejs.org) and TypeScript. You need [Node.js](https://nodejs.org), [Yarn 1](https://classic.yarnpkg.com) and the [Tauri prerequisites](https://tauri.app/start/prerequisites/) (Rust and a C++ toolchain).

```sh
yarn install
yarn tdev    # run the app with hot reload
yarn tbuild  # build the installer
```

Run `yarn format` before you commit. Windows is the only platform the app is built and tested on.

### Releasing

```sh
yarn version --minor
git push --follow-tags
```

`yarn version` raises the version in `package.json`, commits it and adds a tag. The tag starts the [release workflow](.github/workflows/release.yml), which builds a signed installer and publishes it. Installed copies find the new version the next time they start.

The workflow signs updates with the `TAURI_SIGNING_PRIVATE_KEY` repository secret. Installed copies accept only updates signed with that key, so do not lose or replace it.

## License

[MIT](LICENSE)
