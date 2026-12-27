# Tally

A private budget and expense tracker that installs like an app and works offline. It keeps records only: no bank connections, no payments, no server, no analytics. Everything stays in the browser's storage on your device.

## Run it

```bash
npm install
npm run dev        # development
npm test           # calculations and storage
npm run build      # production build in dist/
```

The browser test needs Python with Playwright, and the build served at `/tally/`:

```bash
mkdir -p /tmp/site && ln -sfn "$PWD/dist" /tmp/site/tally
(cd /tmp/site && python3 -m http.server 4173 &)
SHOTS=/tmp npm run test:e2e
```

## Put it on GitHub Pages

1. Push this folder to the `main` branch of a repository.
2. In the repository, open Settings > Pages and set Source to **GitHub Actions**.
3. Open the Actions tab and run "Deploy to GitHub Pages" again if the first run failed before step 2.

No configuration depends on the repository name: assets use relative URLs and screens use `#/` routes, so refreshing any screen works.

## Install it

- **iPhone and iPad:** open the site, tap Share, then Add to Home Screen.
- **Android:** open the site in Chrome, then Settings > Install Tally, or the browser menu > Install app.
- **Desktop:** use the install icon in the Chrome or Edge address bar.

On iOS the Home Screen app has its own storage, separate from the browser. Install first, then start entering data.

## How the numbers work

| Figure | Meaning |
|---|---|
| Available balance | Income minus expenses this month, plus earlier months if "Carry leftover balance forward" is on |
| Planned | The total of this month's category limits |
| Left after plans | Available balance minus planned money you haven't spent yet |
| Left to allocate | Income minus planned |
| Average a month | A bill's cost spread evenly: 52 weeks or 365 days over 12 months |

- A financial month is named after the month it starts in. With a start day of 25, "25 Dec – 24 Jan" is the December month.
- Savings count as spending, because the money is set aside. Going over a savings limit is never shown as a warning.
- Reports compare a month in progress with the same number of days last month.

## Notifications

There is no server, so nothing can be pushed to a closed app.

| When | What happens |
|---|---|
| Tally is open, or you return to it | Due reminders and summaries are shown |
| Closed, installed in Chrome or Edge | The browser may wake it occasionally. Timing isn't guaranteed |
| Closed on iPhone or iPad | Nothing. Use Settings > Notifications > Add bills to your calendar |

Reliable push while closed would need a small backend that stores your bill names and dates.

## Code map

| Folder | Contents |
|---|---|
| `src/lib` | Pure calculations: dates, money, budgets, bills, reports, reminders, backup, calendar. No React |
| `src/db` | IndexedDB tables, every write, and the reminder runner shared with the service worker |
| `src/state` | App state, installation, notification permission, file saving |
| `src/components` | Design system and shared blocks |
| `src/sheets`, `src/screens` | Forms and pages |
| `src/sw.ts` | Offline cache, background checks, notification taps |

Money is stored as whole hundredths and dates as `YYYY-MM-DD` text, which avoids rounding and time zone errors. Colours are tokens in `src/index.css`. To rename the app, change `Tally` in `vite.config.ts`, `index.html` and the text in `src`. Leave the `tally:data` database name alone, or existing data will no longer be found.
