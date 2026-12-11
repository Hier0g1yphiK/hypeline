/**
 * Creates the VAPID key pair for web push and writes it where it's needed:
 *   supabase/functions/.env  VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT  (→ supabase secrets)
 *   .env                     VITE_VAPID_PUBLIC_KEY  (public; the browser needs it to subscribe)
 *
 *   npm run vapid -- --subject mailto:you@example.com
 *
 * Refuses to replace existing keys unless --force: new keys invalidate every existing
 * browser subscription. The private key is never printed.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { generateVapidKeys } from '../supabase/functions/_shared/webpush.ts';

const args = process.argv.slice(2);
const force = args.includes('--force');
const subjectArg = args[args.indexOf('--subject') + 1];
const subject = args.includes('--subject') && subjectArg ? subjectArg : 'mailto:hypeline@example.com';
if (!/^(mailto:|https:\/\/)/.test(subject)) {
  console.error('--subject must start with mailto: or https://');
  process.exit(1);
}

function setVars(file: string, vars: Record<string, string>) {
  let text = existsSync(file) ? readFileSync(file, 'utf8') : '';
  for (const [k, v] of Object.entries(vars)) {
    const line = `${k}=${v}`;
    const re = new RegExp(`^${k}\\s*=.*$`, 'm');
    text = re.test(text) ? text.replace(re, line) : `${text.replace(/\n?$/, '\n')}${line}\n`;
  }
  writeFileSync(file, text, { mode: 0o600 });
}

const fnEnv = 'supabase/functions/.env';
if (!force && existsSync(fnEnv) && /^VAPID_PRIVATE_KEY\s*=\s*\S/m.test(readFileSync(fnEnv, 'utf8'))) {
  console.error(`VAPID keys already exist in ${fnEnv}. Re-run with --force to replace them (existing push subscriptions will stop working).`);
  process.exit(1);
}

const keys = await generateVapidKeys();
setVars(fnEnv, { VAPID_PUBLIC_KEY: keys.publicKey, VAPID_PRIVATE_KEY: keys.privateKey, VAPID_SUBJECT: subject });
setVars('.env', { VITE_VAPID_PUBLIC_KEY: keys.publicKey });
console.log(`VAPID keys written to ${fnEnv} and .env (subject ${subject}).`);
console.log('Next: npx supabase secrets set --env-file supabase/functions/.env');
