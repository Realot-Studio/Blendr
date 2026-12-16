# Blendr Studio + Town Studio

Your editor, with the Roblox-style "In This Town" engine built in. Claude builds, watches and renders town videos through the editor's MCP connection.

## First run (2 minutes)
1. Install Node.js 18+ (https://nodejs.org) if you do not have it.
2. Double-click **START.bat** (Windows) or run **./start.sh** (Mac/Linux). Your browser opens http://localhost:8765/index.html. Use Chrome or Edge.
3. In the editor open the **MCP** tab and press **Connect** (same as before). Give Claude the connection URL.
4. In Claude, load the **blendr-town-studio** skill (in `skill/`). Ask for a video. That is all.

Keep the START window open while you work. The orange **Town** button (bottom-left) shows what Claude is rendering. Finished videos are in `town/exports/`.

## Editor and engine share the avatars
The editor and the town engine use the same R6 characters: hair, clothes, accessories, 47 face expressions, 24 outfit presets and a ready-made cast. `town/engine/20_r6.js` is the one source file; after you edit it run `node town/sync-r6.mjs` to copy it into `index.html`. Claude knows it can use both sides (see `town/docs/GUIDE.md`).

## What is where
- `index.html` the editor (same as before + `town_*` tools). `town/` everything the town needs (three.js, fonts, music, engine): **nothing to upload again**.
- `town/episodes/<name>/` Claude's stories (`src/*.js`, `voice/words.json`). Put the ElevenLabs file at `voice/voice.mp3`.
- `town/exports/` finished mp4 files. `skill/` the Claude skill.
- Rendering uses your GPU through WebCodecs (H.264 + AAC), so it is much faster than the cloud sandbox. Keep the tab open; it may be in the background.

Third-party: three.js (MIT), Poppins font (SIL OFL). Your kit's music bed is included for your own videos.
