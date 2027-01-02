/** Every rule that is said out loud, as JSON: npx tsx tools/voice/lines.ts > lines.json */
import { HOSTS } from '../../src/games/hosts';
import { MODE_IDS } from '../../src/games/core/types';
import { MODES } from '../../src/games/registry';
import { translate } from '../../src/i18n';
import { howKey } from '../../src/ui/how';
/** the friend who tells the rules is heard with a voice that suits them */
const MEN = ['vannak', 'rith', 'sokha', 'chan', 'veha'],
  out: { key: string; file: string; km: string; voice: string }[] = [],
  had = new Map<string, string>();
for (const m of MODE_IDS)
  for (const v of MODES[m].variants)
    for (const n of [1, 2, 3] as const) {
      const key = howKey(m, v, n),
        km = translate('km', key),
        file = had.get(km) ?? `rule-${key.slice(4).replaceAll('.', '-')}`;
      had.set(km, file);
      out.push({ key, file, km, voice: MEN.includes(HOSTS[m]) ? 'uncle' : 'aunt' });
    }
process.stdout.write(JSON.stringify(out, null, 1));
