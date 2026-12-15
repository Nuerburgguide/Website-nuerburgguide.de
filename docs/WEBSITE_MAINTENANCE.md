# Website maintenance rules (read before any edit)

These rules apply to every edit of nuerburgguide.de, by people or by AI tools.

## 1. Where the live site comes from

- The live site is `origin/main` on GitHub (GitHub Pages, `CNAME` = `nuerburgguide.de`). Nothing else is deployed. Always compare against `origin/main`, not the local `main` branch, which may be out of date.
- On the developer's machine the same repository has **two checkouts**: `nuerburg-guide-release/` (the working copy to edit) and `Website-nuerburgguide.de/` (the original checkout, which holds the `.git` database but has an old branch checked out, so its files show outdated content). Do not edit files in `Website-nuerburgguide.de/`, and do not delete that folder: `nuerburg-guide-release/` depends on it.
- Older branches (`website-v2`, `feature/*`, `fix/*`) contain outdated pages and statistics. Only `origin/main` is live.
- There is no build step. What you edit is what gets served. GitHub Pages runs Jekyll; `_config.yml` excludes internal material (`tests/`, `tools/`, `docs/`, the `.md` notes) from the public site. When you add a new internal file or folder, add it to that `exclude:` list. Never exclude runtime files (HTML, CSS, JS, `assets/`, `robots.txt`, `sitemap.xml`, `llms.txt`, `CNAME`). The repository on GitHub is still readable, so never commit secrets.

## 2. Languages and page variants

German is the default language at the root. English is under `/en/`, Spanish under `/es/`.

| Page | DE | EN | ES |
|---|---|---|---|
| Home | `index.html` | `en/index.html` | `es/index.html` |
| About us | `ueber-uns.html` | `en/ueber-uns.html` | `es/ueber-uns.html` |
| GetSpeed booking | `getspeed.html` | `en/getspeed.html` | `es/getspeed.html` |
| Contact, Legal notice, Privacy, Terms | `kontakt.html`, `impressum.html`, `datenschutz.html`, `nutzungsbedingungen.html` | same names in `en/` | same names in `es/` |
| Track status (noindex) | `trackstatus/index.html` | `en/trackstatus/index.html` | `es/trackstatus/index.html` |
| CarPlay preview | `de/carplay/index.html` | `carplay/index.html` | `es/carplay/index.html` |
| App-rating redirect (noindex) | `rate/index.html` | – | – |

Exceptions to know:
- **CarPlay is the other way round:** English lives at `/carplay/`, German at `/de/carplay/`. `en/carplay/index.html` is only a redirect to `/carplay/`.
- EN/ES legal pages are shorter convenience translations; the German version is legally binding. Legal changes start in German.

## 3. General rule

A change to shared content or structure must be applied to **all three languages and every public variant** of that page. This includes user counts, country counts, feature descriptions, navigation, new pages, partners, download links, footer, contact details, product claims, screenshots and metadata.

A request like "change the user count to 9,500+" means: update that value everywhere it appears, in every language. Never update only the file that happens to be open.

## 4. Before editing

1. Identify the source of truth (the value the request gives, or the newest value on `main`).
2. Search the whole repository for the old value and its localised spellings, e.g. `8800`, `8.800`, `8,800` (the counters use `data-target="8800"` plus display text).
3. Decide for each hit whether it is the same information. Hits in `tests/`, docs or old branches are not public pages.
4. Update all relevant public files consistently.
5. In the final report, list every file and language changed, and anything deliberately left out.

## 5. Translation rule

- Propagate global changes to DE, EN and ES.
- Keep the existing translated wording. Never overwrite German or Spanish text with English.
- Translate new UI text. If you are not confident about a translation, say so in the report instead of guessing.
- Number formats: DE `8.800`, EN `8,800`, ES `8.800`.

## 6. Links, canonicals and SEO

- Link to clean URLs: `/`, `/en/`, `/es/`. Never link to `index.html`, `/en/index.html`, etc. Those are duplicates of the canonical URL.
- Each page has a `canonical` pointing to itself, `hreflang` links to its DE/EN/ES siblings, and `hreflang="x-default"` pointing to the **English version of the same page** (not the English homepage). When adding a page, add these in all three languages and add the indexable URLs to `sitemap.xml`.
- Home, About, GetSpeed and CarPlay carry Open Graph tags (`og:title`, `og:description`, `og:url` = canonical, `og:image`). If you change a title, description or URL, update the matching `og:` tags in all three languages.
- Keep `noindex` pages (track status, `/rate/`) out of `sitemap.xml`.
- Update `llms.txt` if public product facts or important pages change.
- Assets carry cache-busting `?v=` parameters. If you change a CSS/JS file, bump its `?v=` on every page that loads it, or visitors may keep seeing the old version for a while.

## 7. Verify before calling it done

A change is not finished because a file was edited. Historically, edits were made to a duplicate or an old copy while a different file was live. Before reporting success:

- Confirm the edited file is the one served at the public URL (see the table above).
- Grep again for the old value: no public page may still contain it.
- After deployment, check the live URL in every language (GitHub Pages caches for about 10 minutes).

## 8. Track status map and local preview

**Map: local aerial image, no third parties.**
- `assets/trackstatus/map-local.js` draws the track (`geometry.js`) as SVG over `assets/trackstatus/map/nordschleife-{2700,5400}.webp`.
- The images are a Web Mercator (EPSG:3857) crop of the RLP orthophotos: WMS `https://geo4.service24.rlp.de/wms/rp_dop20.fcgi`, layer `rp_dop20`, BBOX `764000,6501000,792000,6518000` (5400×3279 and 2700×1639 px; a flight-block seam at x≈782700 is softened in CSS), retrieved 2026-12-15. If you regenerate them, keep BBOX and pixel size in sync with `IMAGE` in `map-local.js`.
- The image is continuous; there is no solid fill or fade. The hazier east flight block is toned by one CSS overlay (`.track-aerial-stage::after` in `trackstatus.css`); adjust its `left` if the BBOX changes.
- The attribution shown in the map is required by the licence (Datenlizenz Deutschland – Namensnennung 2.0). Update its year when the image is regenerated.
- There is no map key or consent dialog. Do not add external map scripts.

**Status panel and timers (same rules as the app).**
- Status row neutral, colour only in the dot. Yellow sectors are filled `#FCE91C` with a countdown to `expires_at`. Red is a filled `#E50000` tile; its timer counts **up** from `track_red.activated_at`, and without that field no duration is shown. Outside opening hours (from the calendar) the dot and the green track turn `#64D2FF`. Unavailable is grey `#858B93`.
- Clock format as in the app: `mm:ss`, from one hour `h:mm:ss`.

**Booking widget: page-scoped cookie dialog.**
- `data-consent-gate="raceticket"` on the booking shell (all three `getspeed.html`) makes `getspeed.js` ask first (`assets/consent/consent.js`): "Nur notwendige", "Alle akzeptieren", "Weitere Informationen / Einstellungen". Only these three pages show it.
- Accept loads the widget. Necessary-only keeps it unloaded and shows the direct link `https://raceticket.de/under8-gmbh`. "Cookie-Einstellungen" below the booking area changes the decision; withdrawing reloads the page.
- The decision is stored in localStorage `ng.consent` (`{raceticket: {v, d, a}}`). Bump `VERSION` in `consent.js` when the texts or the services change materially, so everyone is asked again.
- Remove the attribute only once the RaceTicket tenant runs without non-essential tracking.

**Local preview on a phone (same Wi-Fi):**
- Run `python3 tools/preview-server.py 8778`, then open `http://<Mac IP>:8778/`. It serves public file types only and supports byte ranges, which Safari needs for video.
- The production API allows CORS only for `https://nuerburgguide.de`, so track status is "unavailable" in a local preview. That is expected.
- For status states with **test data**, run `python3 tools/build-previews.py` and open `/_preview/trackstatus.html?state=green|yellow|red|red-legacy|outside|unavailable` (`red` has `activated_at`, `red-legacy` has not). `_preview/` is generated, gitignored and excluded from Pages.
