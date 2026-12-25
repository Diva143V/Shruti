# Day 1 Execution Plan — Billi Billa (Website & UI)

**Role:** Member 1 — Frontend, UI/UX, Accessibility & Browser Audio Capture  
**Owned files:** `apps/web/` (`index.html`, `src/main.tsx`, `src/style.css`, `src/api.ts`, `src/components/*`)  
**Repo:** https://github.com/chvnagarjunababu14-boop/Socratic-BookTale  
**Day 1 Goal:** Activate live Sarvam API first, verify the redesigned Book Tale website end-to-end with real Sarvam responses, catch and polish UI/UX/accessibility edge cases, and prepare the microphone/audio UI states for Day 2 push-to-talk.

> **Rule #1 — Always test with live Sarvam API.**  
> Do **not** start coding or QA in `demo` mode. Every time you test the website today, confirm the header badge says **Live AI** and `/api/health` returns `"mode":"live"`. Never commit `.env` or share your `SARVAM_API_KEY`.

---

## Step 1 (DO THIS FIRST): Set Up Repo & Enable Live Sarvam API

1. **Pull the latest `main` branch and install dependencies** (Node.js 22.12+ required):
   ```sh
   git clone https://github.com/chvnagarjunababu14-boop/Socratic-BookTale.git
   cd Socratic-BookTale
   npm ci
   ```
   *(If you already cloned the repo, run `git checkout main && git pull origin main && npm ci`.)*

2. **Create your local `.env` file at the repository root** (copy `.env.example`):
   ```powershell
   # PowerShell
   Copy-Item .env.example .env
   ```
   ```sh
   # macOS / Linux / Git Bash
   cp .env.example .env
   ```

3. **Edit `.env` to activate live Sarvam mode** using **your own** Sarvam API key:
   ```env
   SARVAM_MODE=live
   SARVAM_API_KEY=your_personal_sarvam_api_key_here
   PORT=3001
   ```
   - Double-check there are no extra quotes or spaces around the key.
   - Verify `.env` is ignored by running `git status` — `.env` must **never** appear in git output.

4. **Start the website and API together:**
   ```sh
   npm run dev
   ```
   - Frontend dev server: `http://localhost:5173` (proxies `/api` to `3001`)
   - API server: `http://localhost:3001`

5. **Confirm live Sarvam mode BEFORE anything else:**
   - Check the API terminal log — it must say:
     `Book Tale API running at http://localhost:3001 (live)`
   - Open `http://localhost:3001/api/health` — it must return:
     `{"status":"ok","mode":"live","voiceReady":false}`
   - Open `http://localhost:5173` — the top-right badge in the header must display **Live AI** (green pill), **not** Demo mode.
   - If you ever change `.env`, stop `npm run dev` (`Ctrl+C`) and restart it so Node reloads the updated environment variables.

6. **Create your Day 1 feature branch:**
   ```sh
   git checkout -b feat/day1-ui-polish
   ```

---

## Step 2: Live Sarvam Smoke Test on the Website

Use the actual site (with **Live AI** active) and record anything broken, awkward, or slow:

1. **Library view (`#/library`):**
   - Verify all 12 illustrated classic covers load cleanly in the grid with no stretched images, clipped titles, or broken spine shadows.
   - Test search (`Austen`, `Mill`, gibberish query → empty state → clear button).
   - Test genre chips (`All books`, `Novels`, `Philosophy`, `Personal essays`) and confirm live counts match.
   - Test sort dropdown (`Featured`, `Title A–Z`, `Author A–Z`).
   - Switch to **My uploads** tab and verify the empty PDF dropzone looks clean.
   - Open a book preview modal (e.g., *On Liberty*) and confirm backdrop blur, focus trap/Escape close, and **Start a debate →**.

2. **Debate view (`#/debate/on-liberty`) with REAL Sarvam replies:**
   - Click one of the 3 starter prompt chips and confirm:
     - The thinking indicator appears smoothly while Sarvam 105B responds.
     - The real AI reply renders cleanly inside the bubble (check line height, spacing, paragraph breaks).
     - The thesis card auto-collapses and can be re-expanded.
     - The sidebar progress meter increments to `1 / 12 turns`.
   - Send a 2nd follow-up using **Enter** (and verify **Shift+Enter** adds a newline without sending).
   - Test the **Copy** button on an AI reply and confirm the `Copied` feedback.
   - Test clicking **Book context** inside Debate — verify the button reads **Return to debate** (not "Start a debate").
   - Test **Stop** mid-generation on a live request: confirm the request aborts cleanly and the UI lets you type and send a fresh turn immediately without stuck loading state.
   - Test **Restart** and switching books in the left bookshelf sidebar.

3. **PDF Upload + Live Citation Test:**
   - Upload a small text-based PDF (you can generate one using `data/qa/check.mjs` or use any 2–5 page text PDF).
   - Verify the cloth-bound cover renders cleanly, the success banner shows **Start debating →**, and sending a live question displays real Sarvam replies with expandable **retrieved PDF passages** (`PDF page X`).
   - Verify an invalid file (e.g. `.txt` or renamed fake `.pdf`) shows a clear dismissible error banner.

4. **Check browser DevTools Console & Network:**
   - Confirm zero console errors or warnings.
   - Confirm `POST /api/debate` returns `200` with `"mode":"live"` in the JSON response.
   - Confirm `SARVAM_API_KEY` never appears anywhere in browser network headers, payloads, or bundle source.

---

## Step 3: Day 1 Frontend Polish & Prep Tasks

Work through these focused improvements on `feat/day1-ui-polish`:

1. **Responsive & Mobile QA (DevTools Device Toolbar):**
   - Check `1440px` desktop, `1024px` tablet, `760px` landscape phone, and `390px` mobile.
   - Verify no horizontal scrollbars on any view, header stays aligned, book grid collapses cleanly (`6 → 4 → 3 → 2`), and the debate composer stays pinned above the viewport bottom without clipping.
   - Fix any spacing, overflow, or truncation bugs you spot in `apps/web/src/style.css`.

2. **Keyboard & Accessibility Audit:**
   - Tab through the entire Library → Dialog → Debate flow using only the keyboard.
   - Verify visible warm gold focus rings on every button, link, tab, chip, and input.
   - Verify screen-reader landmarks/labels (`aria-live="polite"` on debate thread, `aria-current="page"` on active nav, `role="alert"` on errors).
   - Verify `prefers-reduced-motion` disables bouncing/spinning transitions cleanly.

3. **Live Error & Slow-Response UX:**
   - Check how the UI behaves on a long live reply (scrolling stays smooth and doesn't hide the latest message under the composer).
   - Confirm that if a live `/api/debate` call fails (e.g., temporary timeout), the user's draft text stays in the textarea so they never lose their typed argument.
   - If you add a retry hint or latency label, keep it minimal and honest.

4. **Prepare UI & State Hooks for Day 2 Voice (Design/Stub Only — Don't Break Live Text):**
   - Review `docs/architecture-plan.md` state machine: `ready → listening → finalizing → responding → ready`.
   - Document in your PR/handoff notes where Day 2 will mount:
     - Live partial caption line (for Saaras v4 `transcript.partial`)
     - Push-to-talk hold/release button replacing the inline `Voice · Soon` chip
     - Interrupt/stop playback control synced with the `Stop` button

---

## Step 4: Verify Build, Re-Test Live & Ship

1. **Build and check types:**
   ```sh
   npm run build
   ```
2. **Test the production build in live Sarvam mode:**
   ```sh
   npm start
   ```
   Open `http://localhost:3001` (with `.env` still set to `SARVAM_MODE=live`), confirm the **Live AI** badge, and send 1 real debate turn against a classic book to verify the built bundle works identically to dev mode.
3. **Track your Sarvam credit usage:**
   - Check your Sarvam dashboard and note how many credits today's live UI tests used (Day 1 target: stay well inside your 600-credit dev slice; hold 150 for final demo).
4. **Commit & push your branch:**
   ```sh
   git status
   git add apps/web
   git commit -m "Polish Library and Debate UI after live Sarvam QA"
   git push -u origin feat/day1-ui-polish
   ```
   Open a PR into `main` (or sync with Rajesh & Diva before merging).

---

## Day 1 Definition of Done

- [ ] `.env` configured locally with `SARVAM_MODE=live` and personal `SARVAM_API_KEY` (not committed)
- [ ] Confirmed **Live AI** badge and `"mode":"live"` responses on `http://localhost:5173` and `http://localhost:3001`
- [ ] Tested Library, Book Dialog, PDF Upload, and multi-turn Debate with real Sarvam 105B replies
- [ ] Mobile (`390px`), tablet (`760px`–`1024px`), desktop (`1440px`), and keyboard accessibility verified and polished
- [ ] `npm run build` passes cleanly with zero errors
- [ ] Day 1 notes shared with Rajesh & Diva: live latency observations, UX bugs found/fixed, credits used, and Day 2 voice UI mounting plan
