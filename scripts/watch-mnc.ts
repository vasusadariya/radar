// One pass of the MNC job watcher: `npm run watch:mnc` (GitHub Actions runs it every 10 min).
import { closeDb } from "../src/db";
import { runWatch } from "../src/jobs/watch";

const started = Date.now();
runWatch({ log: (s) => console.log(s) })
  .then((reports) => {
    const failed = reports.filter((r) => !r.ok);
    const alerts = reports.reduce((n, r) => n + r.alerts, 0);
    const fresh = reports.reduce((n, r) => n + r.new, 0);
    console.log(`Checked ${reports.length} companies in ${((Date.now() - started) / 1000).toFixed(1)}s — ${fresh} new jobs, ${alerts} alerts, ${failed.length} failed`);
    for (const f of failed) console.log(`  ✗ ${f.employer}: ${f.error}`);
  })
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => closeDb());
