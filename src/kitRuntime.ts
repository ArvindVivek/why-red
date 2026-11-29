// Side-effect module, imported first by src/index.ts: it installs the real kit behind kit() and registers the
// app's tables, before any module that calls kit() at load time (appResolver registers the kit resolvers then).
// Tests never import this file; they install a fake with setKitRuntime().
import { BRAND } from './brand';
import * as realKit from './kit';
import { setKitRuntime } from './kitAdapter';
import { APP_MIGRATIONS } from './store/migrations';

// The kit defaults fit Why Red: 150,000 tokens a site a day is far above a Week A load (about 9 billed calls), and
// one "Re-score on this site" per week per day is what design 3.3 asks. Only the name the kit shows users is ours.
realKit.init({ appName: BRAND.displayName });
setKitRuntime(realKit);
realKit.registerMigrations(APP_MIGRATIONS);
