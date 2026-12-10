# Desk Setup Fit Planner

A single-page, no-backend desk planner: enter your space and gear, get a to-scale top-down plan,
plain-English fit checks, desk options and a shopping list against your budget. Plain HTML, CSS and
JavaScript, with no build step.

All sizes and prices come from a built-in catalog of generic items (`catalog.js`) and are **estimates**.

## Files

| File | What it does |
| --- | --- |
| `index.html`, `styles.css` | The page and its styling |
| `catalog.js` | The catalog (sizes in inches, prices in USD) and the made-to-measure price formula |
| `planner.js` | The layout and fit engine (no DOM) |
| `app.js` | The form, drawing and results |
| `netlify.toml` | Netlify settings (publish folder, headers; framing is allowed so the planner can be embedded) |

## Run it locally

Open `index.html` in a browser, or serve the folder (`python3 -m http.server`).

## Deploy to Netlify

In Netlify choose **Add new site, Import an existing project**, pick this repository and the `main`
branch, and leave the build command empty. The publish directory is `.` (already set in `netlify.toml`).
Or drag the folder onto <https://app.netlify.com/drop>.

## For desk brands (embedding)

Add `?embed=1` to the site URL to get the compact version, and `&accent=0b6b4f` (any hex color) to
match a brand color. The "For desk brands" section on the page shows the copy-and-paste `<iframe>`
snippet. To turn on its "Get started" buttons, set `BRAND_CONTACT` at the top of `app.js`.
