import {createHmac} from 'node:crypto';
import {isIP} from 'node:net';
import {transaction} from './transactions.mjs';
import {cookie, readSession, sessionToken, verifyPassword} from './auth.mjs';

const IDLE = 15 * 60_000;
const WINDOW = 15 * 60_000;
const MAX_FAILURES = 5;
const ACCOUNT_PAUSE = 10_000;

// Only the loopback Nginx adapter may supply a client address. The API request
// itself is never a trusted source of forwarding headers.
export function proxyAddress(req, enabled) {
  const peer = req.socket.remoteAddress;
  if (!enabled || peer !== '127.0.0.1') return peer;
  const value = req.headers['x-tec-client-ip'];
  return typeof value === 'string' && isIP(value) ? value : null;
}

function buckets(secret, username, address) {
  const hash = value => createHmac('sha256', secret).update(value).digest('hex');
  const account = 'account:' + hash(username);
  return ['source:' + hash(address || 'unknown'), account, 'pause:' + account];
}

async function limits(tx, ids, now) {
  const {rows} = await tx.query(
    'SELECT id, attempts, reset_at FROM login_limits WHERE id IN ($1,$2,$3) AND reset_at > $4',
    [...ids, now]);
  const find = id => rows.find(row => row.id === id);
  const [source, account, pause] = ids.map(find);
  const until = Math.max(source?.attempts >= MAX_FAILURES ? Number(source.reset_at) : 0,
    Number(pause?.reset_at || 0));
  return {source, account, retryAfter: Math.max(0, Math.ceil((until-now)/1000))};
}

export function loginDelay(db, secret, username, address) {
  return limits(db, buckets(secret, username, address), Date.now()).then(state=>state.retryAfter);
}

async function save(tx, id, attempts, end) {
  await tx.query(`INSERT INTO login_limits(id,attempts,reset_at) VALUES($1,$2,$3)
    ON CONFLICT(id) DO UPDATE SET attempts=excluded.attempts, reset_at=excluded.reset_at`,
    [id, attempts, end]);
}

function times(claims, idleUntil, now) {
  return {authenticated:true, serverTime:now, idleUntil:Number(idleUntil), expiresAt:claims.exp*1000};
}

export async function signIn(db, config, secret, address, input) {
  const ids = buckets(secret, config.COBRANZA_USERNAME, address);
  return transaction(db, async tx => {
    // Serialize admission for the single administrator, including parallel requests.
    await tx.query('LOCK TABLE login_limits IN SHARE ROW EXCLUSIVE MODE');
    const now = Date.now();
    await tx.query('DELETE FROM login_limits WHERE reset_at <= $1', [now]);
    const {source, account, retryAfter} = await limits(tx, ids, now);
    if (retryAfter) return {retryAfter};
    const passwordOk = verifyPassword(input.password, config.COBRANZA_PASSWORD_HASH);
    const nameOk = input.username === config.COBRANZA_USERNAME;
    if (!passwordOk || !nameOk) {
      const failures = (source?.attempts ?? 0) + 1;
      const locked = failures >= MAX_FAILURES;
      await save(tx, ids[0], failures, locked ? now+WINDOW : source?.reset_at ?? now+WINDOW);
      // The same throttling response applies to every username.
      const total = (account?.attempts ?? 0)+1;
      await save(tx, ids[1], total, account?.reset_at ?? now+WINDOW);
      // Spread-out failures: throttle the account without locking every IP for 15 minutes.
      if (total >= MAX_FAILURES && total > failures) {
        await save(tx, ids[2], 1, now+ACCOUNT_PAUSE);
        if (!locked) return {retryAfter:ACCOUNT_PAUSE/1000};
      }
      return {retryAfter:locked ? WINDOW/1000 : 0};
    }
    await tx.query('DELETE FROM login_limits WHERE id IN ($1,$2,$3)', ids);
    const issued = Date.now();
    const token = sessionToken(secret, issued);
    const claims = readSession(cookie(token), secret, issued);
    await tx.query('DELETE FROM access_sessions WHERE idle_until <= $1', [issued]);
    await tx.query('INSERT INTO access_sessions(id,idle_until) VALUES($1,$2)',[claims.jti,issued+IDLE]);
    return {token, session:times(claims, issued+IDLE, issued)};
  });
}

// Reads, including background polling, never renew an idle session.
export async function checkSession(db, raw, secret, operation) {
  const now = Date.now();
  const claims = readSession(raw, secret, now);
  if (!claims) return null;
  if (operation === 'logout') {
    await db.query('DELETE FROM access_sessions WHERE id=$1',[claims.jti]);
    return null;
  }
  const {rows} = operation === 'activity'
    ? await db.query(`UPDATE access_sessions SET idle_until=GREATEST(idle_until,$3)
        WHERE id=$1 AND idle_until>$2 RETURNING idle_until`,
        [claims.jti,now,Math.min(claims.exp*1000, now+IDLE)])
    : await db.query('SELECT idle_until FROM access_sessions WHERE id=$1 AND idle_until>$2',[claims.jti,now]);
  return rows.length ? times(claims,rows[0].idle_until,now) : null;
}
