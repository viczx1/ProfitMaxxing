# LPG Trip Planner

Excel-style workbook for comparing LPG tanker trips (Plan A / B / C) by net contribution.
It is a static React app: no server, database or environment variables.

## Run it

```bash
cd lpg-planner/client
npm install
npm run dev         # http://localhost:5173
```

## Deploy to Vercel

Import the Git repository in Vercel, set **Root Directory** to `lpg-planner/client` with the **Vite**
preset, and deploy. No environment variables are needed. If the Root Directory is left at the
repository root, `vercel.json` there builds the same site.

## Where the data lives

The whole workbook is one JSON document in the browser's `localStorage`, under the key
`lpg-planner-workbook`. A new browser starts with the sample data.

- Each browser on each device has its own copy. Nothing is shared between users.
- Clearing site data deletes it, private windows discard it on closing, and Safari can remove it
  after 7 days without a visit.
- **Backup** downloads the workbook as JSON and **Import** loads it, which is how to move data to
  another device or restore it.
- Data belongs to one web address: a preview URL and the production URL do not share it.

## Code map

| File (`client/src/`) | Role |
|---|---|
| `lib/plannerApi.js` | Reads and writes the stored JSON; the only file that knows where data is kept |
| `lib/plannerStore.js` | Rules applied on each edit: renames, links between tabs, delete checks |
| `lib/plannerSchemas.js` | Validation for edits and imported backups |
| `lib/plannerEngine.js` | Trip calculations |
| `pages/planner/` | The workbook tabs |

The older screens in `client/src/pages/*.jsx` belonged to an Express + SQLite backend that has been
removed (last present in commit `2ccb676`). The app does not load them.

## Calculation rules

- **Actual KM** drives diesel, mileage and loaded/empty distance
- **Billing KM** drives freight revenue and driver bonus
- Loaded freight: `capacity × billing KM × rate`, or a fixed flat rate
- Empty movements: no freight revenue, no driver bonus
- Driver salary: `monthly salary ÷ salary divisor × total plan days`
- Driver bonus: `loaded billing KM × bonus rate`
- Net contribution = total revenue − total expenses
