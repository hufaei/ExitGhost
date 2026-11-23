// Appends one line per hook run, so there is evidence that Kiro hooks really fired.
import { appendFileSync } from 'node:fs';

appendFileSync('.kiro/hook-runs.log', `${new Date().toISOString()} ${process.argv[2] ?? 'hook'}\n`);
