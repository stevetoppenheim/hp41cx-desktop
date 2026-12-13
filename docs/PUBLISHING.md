# Publishing guide

This guide covers putting HP-41CX Desktop Calculator online in five places. Do them in this order, because each later step links back to GitHub.

| # | Where | Cost | Result |
|---|---|---|---|
| 1 | GitHub | Free | The open-source home: code, issues, releases, and a "try it online" page |
| 2 | opey.org/opeyit | — | Product page and homepage card on your site |
| 3 | Microsoft Edge Add-ons | Free | One-click install for Edge users |
| 4 | Chrome Web Store | One-time US$5 developer registration | One-click install for Chrome users |
| 5 | hpcalc.org and the HP Museum forum | Free | Reaches the HP calculator community |

Everything you upload is in the **publishing kit**: `1-github-repository/`, `2-release-files/`, `3-website/`, `4-store-submissions/` and `5-community/`.

---

## 1. GitHub

### 1.1 Create the repository
1. Sign in at github.com as **stevetoppenheim**, click **+** → **New repository**.
2. Name: `hp41cx-desktop`. Description: *The HP-41CX calculator for the desktop: Chrome/Edge extension running the original ROM.* Choose **Public**. Leave "Add a README", ".gitignore" and "license" **unticked** (the kit has them). Click **Create repository**.

### 1.2 Upload the code
**With the website (no tools needed):** on the new repository page click **uploading an existing file**, drag in **everything inside** `1-github-repository/` (folders included), write the commit message `Initial release 1.0.0`, and click **Commit changes**.

**Or with git:**
```bash
cd 1-github-repository
git init -b main
git add .
git commit -m "Initial release 1.0.0"
git remote add origin https://github.com/stevetoppenheim/hp41cx-desktop.git
git push -u origin main
```
Check that no ROM files were uploaded. `.gitignore` blocks `.mod`/`.rom`/`.bin`, but verify on the website.

### 1.3 Repository settings
- **About** (gear icon on the right): website `https://www.opey.org/opeyit/hp41cx/`; topics `hp-41`, `hp41cx`, `rpn`, `calculator`, `emulator`, `chrome-extension`, `edge-extension`, `retrocomputing`.
- **Settings → Features:** keep Issues on.
- **Settings → Security → Private vulnerability reporting:** turn it on (SECURITY.md refers to it).

### 1.4 Turn on "Try it online" (GitHub Pages)
**Settings → Pages → Build and deployment:** Source = *Deploy from a branch*, Branch = `main`, folder `/docs` → **Save**. After a minute the calculator runs at
`https://stevetoppenheim.github.io/hp41cx-desktop/try/`
On first visit it downloads the HP-41CX ROM from the Nonpareil project and opens as an HP-41CX (Basic mode if that fails). Nothing is uploaded anywhere.

> **Never** upload the PERSONAL-with-ROM zip to GitHub, the Chrome Web Store, Edge Add-ons, hpcalc.org or your website. Only the public zip goes anywhere public.

### 1.5 Create the release
1. **Releases → Draft a new release → Choose a tag** → type `v1.0.0` → *Create new tag*.
2. Title: `HP-41CX Desktop Calculator 1.0.0`.
3. Description: paste `2-release-files/RELEASE-NOTES.md`.
4. Attach every file in `2-release-files/`: the end-user zip, the user guide PDF and `HP41CX.html`.
5. Click **Publish release**.

The permanent download link for your website is then:
`https://github.com/stevetoppenheim/hp41cx-desktop/releases/latest`

---

## 2. Your website (opey.org/opeyit)
Follow `3-website/WORDPRESS-INSTRUCTIONS.md`. In short:
1. **Media → Add New:** upload the images in `3-website/media/`. Optionally upload the end-user zip so the download is also on your own site.
2. **Pages → Add New:** title *HP-41CX Desktop Calculator*. Add a **Custom HTML** block and paste `3-website/hp41cx-product-page.html`. Search it for `EDIT:` and fill in the image URLs. Publish.
3. **Homepage:** paste `3-website/homepage-product-card.html` into the Products grid of your homepage block, next to the other product cards.
4. Optionally add the page to the menu (**Appearance → Menus**).

---

## 3. Microsoft Edge Add-ons (free)
1. Register: go to https://partner.microsoft.com/dashboard/microsoftedge/overview and sign in with a Microsoft account. Complete the *Microsoft Edge program* registration (no fee).
2. **Create new extension** → upload `4-store-submissions/edge-addons-v1.0.0.zip`.
3. **Availability:** Public, all markets.
4. **Properties:** category *Productivity*; privacy policy URL `https://github.com/stevetoppenheim/hp41cx-desktop/blob/main/PRIVACY.md`; website `https://opey.org/opeyit`; support `https://github.com/stevetoppenheim/hp41cx-desktop/issues`.
5. **Store listing (English):** copy the texts from `4-store-submissions/STORE-LISTING.md`; upload the 1280×800 screenshots and the 300×300 logo from `4-store-submissions/images/`.
6. **Submit.** Microsoft reviews it, usually within a few business days.

## 4. Chrome Web Store (US$5 one-time)
1. Register: open https://chrome.google.com/webstore/devconsole, sign in with the Google account you want listed, accept the agreement and pay the one-time US$5 fee.
2. **New item** → upload `4-store-submissions/chrome-web-store-v1.0.0.zip`.
3. **Store listing:** texts from `STORE-LISTING.md`; category *Productivity → Tools*; language English; icon 128×128, screenshots 1280×800 and the 440×280 small promo tile from `images/`.
4. **Privacy practices:** paste the *single purpose* and *permission justification* texts from `STORE-LISTING.md`. Under *Data usage*, tick none of the data types, and tick all three certifications (no sale, no unrelated use, no creditworthiness). Privacy policy URL: the PRIVACY.md link above.
5. **Distribution:** Public, all regions. **Submit for review.**

### About the name
Both stores enforce trademark rules. "HP-41CX" is HP Inc.'s trademark, and a listing named after it can be challenged or rejected. The store builds therefore use **"41CX Desktop Calculator"** as the listing name, and mention compatibility with HP-41CX ROMs in the description, which is a descriptive, nominative use. If a reviewer still objects, reply that the extension is an independent, non-commercial emulator that ships no HP software, and point to the notice in the listing.

---

## 5. The HP calculator community
### hpcalc.org
1. Open https://www.hpcalc.org/contribute.php.
2. New program; name *HP-41CX Desktop Calculator*; version *1.0.0*.
3. Upload `5-community/hpcalc-upload-v1.0.0.zip` (under the 10 MB limit) and the PNG screenshot `5-community/screenshot.png`. The form asks for PNG or GIF, not JPEG.
4. Calculator: *Other* (HP-41). Paste the description from `5-community/ANNOUNCEMENT.md`. Author: your name, email, and the GitHub page as the home page.

### HP Museum forum
Post `5-community/ANNOUNCEMENT.md` in the **General Forum** at https://www.hpmuseum.org/forum/. Long-time HP-41 users there are the people most likely to test it hard and send useful feedback.

---

## Releasing an update later
1. Change the version in `extension/manifest.json`, the guide cover (`docs/user-guide.html`) and `CHANGELOG.md`.
2. Run `python scripts/build.py` and the test suites.
3. Commit and push, then create a new GitHub release with the new files.
4. Upload the new store zips under the existing items in Partner Center and the Chrome developer console.
5. Update the download link or version on your website page.
