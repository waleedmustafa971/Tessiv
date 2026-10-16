// Signs Tessiv's indicator pack with a dedicated P-256 key, separate from the app signing key.
//   node scripts/sign-indicators.mjs --init   creates the key pair once (private key stays outside the repository)
//   node scripts/sign-indicators.mjs          signs android/app/src/main/assets/indicators/pack.json -> pack.sig
// The app pins the public key and refuses a pack whose signature does not verify.
import {createPrivateKey, createPublicKey, generateKeyPairSync, sign, verify} from 'node:crypto';
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {dirname, join} from 'node:path';

const privatePath = process.env.TESSIV_PACK_KEY ?? join(homedir(), '.tessiv', 'indicator-pack-signing.pem');
const publicPath = 'scripts/indicators/pack-public-key.pem';
const packPath = 'android/app/src/main/assets/indicators/pack.json';

if (process.argv.includes('--init')) {
  if (existsSync(privatePath)) throw new Error(`Refusing to overwrite the existing signing key at ${privatePath}`);
  const {privateKey, publicKey} = generateKeyPairSync('ec', {namedCurve: 'P-256'});
  mkdirSync(dirname(privatePath), {recursive: true});
  writeFileSync(privatePath, privateKey.export({type: 'pkcs8', format: 'pem'}), {mode: 0o600});
  writeFileSync(publicPath, publicKey.export({type: 'spki', format: 'pem'}));
  console.log(`Created ${privatePath} (keep it private and backed up) and ${publicPath}`);
  process.exit(0);
}

const pack = readFileSync(packPath);
const privateKey = createPrivateKey(readFileSync(privatePath));
const publicKey = createPublicKey(readFileSync(publicPath));
const signature = sign('sha256', pack, privateKey);
if (!verify('sha256', pack, publicKey, signature)) throw new Error('The signing key does not match the pinned public key.');
writeFileSync(packPath.replace(/pack\.json$/, 'pack.sig'), signature.toString('base64'));
console.log(`Signed ${packPath} (${pack.length} bytes)`);
