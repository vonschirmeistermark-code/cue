# Building Cue for your Mac

Cue's Mac app is a Tauri v2 wrapper around the web app. You build it once on your Mac; after that it is a normal `Cue.app`.

Needs macOS 13.3 (Ventura) or later: the app runs in the system web view, and the Vite build targets Safari 16.4+.

## One-time setup

1. **Xcode command line tools** (compiler, git):
   ```sh
   xcode-select --install
   ```
2. **Rust** (via rustup; accept the defaults):
   ```sh
   curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
   source "$HOME/.cargo/env"
   ```
3. **Node.js 22.13 or newer** (from nodejs.org or `brew install node`).
4. In the project folder:
   ```sh
   npm install
   ```

## Run while developing

```sh
npm run tauri dev
```
This starts Vite on http://localhost:5173 and opens the Cue window with live reload. The first run compiles the Rust side and takes a few minutes; later runs are quick.

## Build the app

```sh
npm run tauri build
```
Results:
- App: `src-tauri/target/release/bundle/macos/Cue.app` (drag it to Applications)
- Disk image: `src-tauri/target/release/bundle/dmg/Cue_0.1.0_aarch64.dmg`

For an Intel Mac, or one app for both, add `-- --target universal-apple-darwin` after running `rustup target add x86_64-apple-darwin aarch64-apple-darwin`.

## First launch

The app is not signed with an Apple Developer ID, so macOS Gatekeeper blocks a plain double-click the first time. **Right-click (or Control-click) `Cue.app` > Open**, then click **Open** in the dialog. After that it opens normally. If macOS still refuses, use System Settings > Privacy & Security > "Open Anyway".

Cue asks for the microphone and speech recognition the first time you use Say-it mode.

## Notes on PDFs

When you open a PDF script in Cue, your line notes are saved back onto that same PDF as sticky notes (with a light highlight on the line). They show up in Preview and other PDF readers, and saving again replaces Cue's notes rather than adding copies. Notes you add yourself in Preview are left alone. Keep a copy of the original PDF if you want a clean version.

## Icons

`src-tauri/icons/` holds a placeholder icon. To replace it, make a 1024x1024 PNG and run:
```sh
npx tauri icon path/to/icon.png -o src-tauri/icons
```
(then delete the `android`, `ios` and `Square*`/`StoreLogo` files it also creates; they are not needed).
