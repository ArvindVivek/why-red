// Per-app settings, given once at load with init() (contract C17). They are the same for every
// site the app is installed on, so holding them in module state is safe; per-site values (the
// AI switch, the caps) live in KVS. The LLM_DAILY_TOKENS_PER_INSTALL variable still overrides
// dailyTokens, so an owner can change a limit without a new build.
import { logWarn } from './internal/log';

export interface KitConfig {
  /** Tokens (input plus output, reserved plus used) one site may spend per UTC day. */
  dailyTokens?: number;
  /** How many eval runs canRerun() allows per set, per site, per UTC day. */
  evalRerunsPerDay?: number;
  /** The app's name as users see it, e.g. 'Day Zero'. Used in kit messages. */
  appName?: string;
}

export type ResolvedKitConfig = Required<KitConfig>;

export const KIT_CONFIG_DEFAULTS: ResolvedKitConfig = {
  // About 60 Haiku screening calls of ~2,500 tokens: enough for a judge to try every flow twice,
  // and under $0.05 a day per site at Haiku prices (design section 3). Apps with bigger calls
  // pass their own budget to init().
  dailyTokens: 150_000,
  // One run per set per day: a judge can re-check the numbers once, and a looping button cannot
  // run up the bill (design section 9).
  evalRerunsPerDay: 1,
  appName: 'This app',
};

let config: ResolvedKitConfig = { ...KIT_CONFIG_DEFAULTS };

function wholeNumber(value: unknown, fallback: number, field: string): number {
  if (value === undefined) return fallback;
  if (typeof value === 'number' && Number.isInteger(value) && value >= 0) return value;
  logWarn('config', 'ignored a bad init() value', { field });
  return fallback;
}

/**
 * Set the app's kit settings. Call it once at module load, before any handler runs. Fields you
 * leave out keep their defaults; a later call replaces the earlier one.
 */
export function init(options: KitConfig = {}): void {
  const appName = typeof options.appName === 'string' && options.appName.trim() !== '' ? options.appName.trim() : KIT_CONFIG_DEFAULTS.appName;
  config = {
    dailyTokens: wholeNumber(options.dailyTokens, KIT_CONFIG_DEFAULTS.dailyTokens, 'dailyTokens'),
    evalRerunsPerDay: wholeNumber(options.evalRerunsPerDay, KIT_CONFIG_DEFAULTS.evalRerunsPerDay, 'evalRerunsPerDay'),
    appName,
  };
}

/** The settings in force: init() values over the defaults. */
export function appConfig(): ResolvedKitConfig {
  return config;
}
