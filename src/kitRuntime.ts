// Side-effect module, imported first by src/index.ts: it installs the real kit behind kit() and registers the
// app's tables, before any module that calls kit() at load time (appResolver registers the kit resolvers then).
// Tests never import this file; they install a fake with setKitRuntime().
import * as realKit from './kit';
import { setKitRuntime } from './kitAdapter';
import { APP_MIGRATIONS } from './store/migrations';

setKitRuntime(realKit);
realKit.registerMigrations(APP_MIGRATIONS);
