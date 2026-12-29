import { Buffer } from 'node:buffer';
import { createHash, randomBytes, randomUUID, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { AccessToken } from 'livekit-server-sdk';
import { getGeneratedTrackWav, listGeneratedTracks } from './music.js';

const scrypt = promisify(scryptCallback);
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const CALL_TTL_MS = 45 * 1000;
const CALL_RATE_LIMIT = 6;
const CALL_RATE_WINDOW_MS = 60 * 1000;
const tracks = new Map(listGeneratedTracks().map((track) => [track.id, track]));

function hash(value) {
  return createHash('sha256').update(value).digest('hex');
}

function sendJson(response, status, body) {
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'access-control-allow-origin': '*',
    'access-control-allow-headers': 'authorization,content-type',
    'access-control-allow-methods': 'GET,POST,OPTIONS',
  });
  response.end(JSON.stringify(body));
}

function createSchema(database) {
  database.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL UNIQUE,
      password_salt TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS invites (
      code_hash TEXT PRIMARY KEY,
      used_by TEXT UNIQUE REFERENCES users(id),
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS calls (
      id TEXT PRIMARY KEY,
      caller_id TEXT NOT NULL REFERENCES users(id),
      receiver_id TEXT NOT NULL REFERENCES users(id),
      track_id TEXT NOT NULL,
      mode TEXT NOT NULL DEFAULT 'music' CHECK(mode IN ('standard','music')),
      room_name TEXT NOT NULL UNIQUE,
      status TEXT NOT NULL CHECK(status IN ('ringing','accepted','declined','ended','expired')),
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS blocks (
      blocker_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      blocked_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at INTEGER NOT NULL,
      PRIMARY KEY(blocker_id, blocked_id)
    );
    CREATE TABLE IF NOT EXISTS reports (
      id TEXT PRIMARY KEY,
      reporter_id TEXT NOT NULL REFERENCES users(id),
      reported_id TEXT NOT NULL REFERENCES users(id),
      call_id TEXT REFERENCES calls(id),
      reason TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS calls_incoming_idx ON calls(receiver_id, status, created_at);
    CREATE INDEX IF NOT EXISTS calls_caller_idx ON calls(caller_id, created_at);
  `);
  const callColumns = database.prepare('PRAGMA table_info(calls)').all();
  if (!callColumns.some((column) => column.name === 'mode')) {
    database.exec("ALTER TABLE calls ADD COLUMN mode TEXT NOT NULL DEFAULT 'music' CHECK(mode IN ('standard','music'))");
  }
}

async function readJson(request) {
  let raw = '';
  for await (const chunk of request) {
    raw += chunk;
    if (raw.length > 16_384) {
      const error = new Error('Request body is too large.');
      error.status = 413;
      throw error;
    }
  }
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    const error = new Error('Request body must be valid JSON.');
    error.status = 400;
    throw error;
  }
}

function cleanUsername(value) {
  if (typeof value !== 'string') return null;
  const username = value.trim().toLowerCase();
  return /^[a-z0-9_]{3,24}$/.test(username) ? username : null;
}

export function createCallService({
  dbPath = process.env.TUNEME_DB_PATH || './tuneme.sqlite',
  inviteCodes = (process.env.TUNEME_INVITE_CODES || '').split(',').map((code) => code.trim()).filter(Boolean),
  livekitUrl = process.env.LIVEKIT_URL || '',
  livekitApiKey = process.env.LIVEKIT_API_KEY || '',
  livekitApiSecret = process.env.LIVEKIT_API_SECRET || '',
  now = () => Date.now(),
} = {}) {
  const database = new DatabaseSync(dbPath);
  createSchema(database);
  const addInvite = database.prepare('INSERT OR IGNORE INTO invites (code_hash, created_at) VALUES (?, ?)');
  for (const code of inviteCodes) addInvite.run(hash(code), now());
  const authRate = new Map();
  const callRate = new Map();
  const reportRate = new Map();

  function rateAllowed(store, key, limit, windowMs) {
    const current = now();
    const recent = (store.get(key) || []).filter((timestamp) => current - timestamp < windowMs);
    if (recent.length >= limit) {
      store.set(key, recent);
      return false;
    }
    recent.push(current);
    store.set(key, recent);
    return true;
  }

  function getUser(request) {
    const authorization = request.headers.authorization || '';
    const match = /^Bearer ([A-Za-z0-9_-]{40,})$/.exec(authorization);
    if (!match) return null;
    return database.prepare(`
      SELECT users.id, users.username
      FROM sessions JOIN users ON users.id = sessions.user_id
      WHERE sessions.token_hash = ? AND sessions.expires_at > ?
    `).get(hash(match[1]), now()) || null;
  }

  function createSession(userId) {
    const token = randomBytes(32).toString('base64url');
    database.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
      .run(hash(token), userId, now() + SESSION_TTL_MS);
    return token;
  }

  async function handler(request, response) {
    if (request.method === 'OPTIONS') {
      response.writeHead(204, {
        'access-control-allow-origin': '*',
        'access-control-allow-headers': 'authorization,content-type',
        'access-control-allow-methods': 'GET,POST,OPTIONS',
      });
      response.end();
      return;
    }

    const url = new URL(request.url, 'http://localhost');
    const route = `${request.method} ${url.pathname}`;
    const ip = request.socket.remoteAddress || 'unknown';
    try {
      if (route === 'GET /health') {
        sendJson(response, 200, { ok: true, callingConfigured: Boolean(livekitUrl && livekitApiKey && livekitApiSecret) });
        return;
      }

      if (route === 'GET /tracks') {
        sendJson(response, 200, { tracks: listGeneratedTracks() });
        return;
      }

      if (route === 'POST /auth/register' || route === 'POST /auth/login') {
        if (!rateAllowed(authRate, ip, 10, 60_000)) {
          sendJson(response, 429, { error: 'Too many authentication attempts. Try again shortly.' });
          return;
        }
        const body = await readJson(request);
        const username = cleanUsername(body.username);
        if (!username || typeof body.password !== 'string' || body.password.length < 12 || body.password.length > 128) {
          sendJson(response, 400, { error: 'Use a 3–24 character username and a 12–128 character password.' });
          return;
        }

        let user;
        if (route === 'POST /auth/register') {
          if (typeof body.inviteCode !== 'string' || body.inviteCode.length < 8 || body.inviteCode.length > 128) {
            sendJson(response, 400, { error: 'A valid private-beta invitation code is required.' });
            return;
          }
          const invite = database.prepare('SELECT code_hash FROM invites WHERE code_hash = ? AND used_by IS NULL')
            .get(hash(body.inviteCode));
          if (!invite) {
            sendJson(response, 403, { error: 'That invitation code is invalid or has already been used.' });
            return;
          }
          const salt = randomBytes(16).toString('hex');
          const passwordHash = (await scrypt(body.password, salt, 64)).toString('hex');
          const id = randomUUID();
          try {
            database.exec('BEGIN IMMEDIATE');
            database.prepare('INSERT INTO users (id, username, password_salt, password_hash, created_at) VALUES (?, ?, ?, ?, ?)')
              .run(id, username, salt, passwordHash, now());
            const invitationUse = database.prepare('UPDATE invites SET used_by = ? WHERE code_hash = ? AND used_by IS NULL')
              .run(id, hash(body.inviteCode));
            if (Number(invitationUse.changes) !== 1) {
              const error = new Error('Invitation code has already been used.');
              error.code = 'INVITE_USED';
              throw error;
            }
            database.exec('COMMIT');
          } catch (error) {
            database.exec('ROLLBACK');
            if (error.code === 'INVITE_USED') {
              sendJson(response, 403, { error: 'That invitation code is invalid or has already been used.' });
              return;
            }
            if (String(error.message).includes('UNIQUE')) {
              sendJson(response, 409, { error: 'That username is already in use.' });
              return;
            }
            throw error;
          }
          user = { id, username };
        } else {
          user = database.prepare('SELECT id, username, password_salt, password_hash FROM users WHERE username = ?')
            .get(username);
          if (!user) {
            sendJson(response, 401, { error: 'Username or password is incorrect.' });
            return;
          }
          const candidate = await scrypt(body.password, user.password_salt, 64);
          const expected = Buffer.from(user.password_hash, 'hex');
          if (candidate.length !== expected.length || !timingSafeEqual(candidate, expected)) {
            sendJson(response, 401, { error: 'Username or password is incorrect.' });
            return;
          }
        }
        sendJson(response, 200, {
          accessToken: createSession(user.id),
          user: { id: user.id, username: user.username },
        });
        return;
      }

      const audioMatch = /^\/tracks\/(standard|[0-9]+)\/ring\.wav$/.exec(url.pathname);
      if (request.method === 'GET' && audioMatch) {
        const wav = getGeneratedTrackWav(audioMatch[1]);
        if (!wav) {
          sendJson(response, 404, { error: 'Track not found.' });
          return;
        }
        response.writeHead(200, {
          'content-type': 'audio/wav',
          'content-length': wav.length,
          'cache-control': 'public, max-age=86400',
          'access-control-allow-origin': '*',
        });
        response.end(wav);
        return;
      }

      const user = getUser(request);
      if (route === 'GET /auth/me') {
        if (!user) {
          sendJson(response, 401, { error: 'Sign in is required.' });
          return;
        }
        sendJson(response, 200, { user });
        return;
      }
      if (route === 'POST /auth/logout') {
        if (!user) {
          sendJson(response, 401, { error: 'Sign in is required.' });
          return;
        }
        const token = request.headers.authorization.slice('Bearer '.length);
        database.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hash(token));
        sendJson(response, 200, { ok: true });
        return;
      }
      if (!user) {
        sendJson(response, 401, { error: 'Sign in is required.' });
        return;
      }

      if (route === 'POST /blocks') {
        const body = await readJson(request);
        const blockedUsername = cleanUsername(body.username);
        const blockedUser = blockedUsername && database.prepare('SELECT id FROM users WHERE username = ?').get(blockedUsername);
        if (!blockedUser || blockedUser.id === user.id) {
          sendJson(response, 400, { error: 'Choose a valid other TuneMe username to block.' });
          return;
        }
        database.prepare('INSERT OR IGNORE INTO blocks (blocker_id, blocked_id, created_at) VALUES (?, ?, ?)')
          .run(user.id, blockedUser.id, now());
        sendJson(response, 200, { ok: true });
        return;
      }

      if (route === 'POST /reports') {
        if (!rateAllowed(reportRate, user.id, 5, 60 * 60 * 1000)) {
          sendJson(response, 429, { error: 'Report limit reached. Try again later.' });
          return;
        }
        const body = await readJson(request);
        const reportedUsername = cleanUsername(body.username);
        const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 500) : '';
        const callId = typeof body.callId === 'string' ? body.callId : '';
        const reportedUser = reportedUsername && database.prepare('SELECT id FROM users WHERE username = ?').get(reportedUsername);
        if (!reportedUser || reportedUser.id === user.id || !reason) {
          sendJson(response, 400, { error: 'Provide another TuneMe username and a report reason.' });
          return;
        }
        const relatedCall = database.prepare(`
          SELECT id FROM calls
          WHERE id = ? AND (
            (caller_id = ? AND receiver_id = ?) OR
            (caller_id = ? AND receiver_id = ?)
          )
        `).get(callId, user.id, reportedUser.id, reportedUser.id, user.id);
        if (!relatedCall) {
          sendJson(response, 400, { error: 'A report must reference a call between these accounts.' });
          return;
        }
        database.prepare('INSERT INTO reports (id, reporter_id, reported_id, call_id, reason, created_at) VALUES (?, ?, ?, ?, ?, ?)')
          .run(randomUUID(), user.id, reportedUser.id, callId, reason, now());
        sendJson(response, 201, { ok: true });
        return;
      }

      if (route === 'POST /calls') {
        const body = await readJson(request);
        const receiverUsername = cleanUsername(body.toUsername);
        const mode = body.mode === 'standard' ? 'standard' : 'music';
        const trackId = mode === 'standard'
          ? 'standard'
          : typeof body.trackId === 'string' ? body.trackId : '';
        const receiver = receiverUsername && database.prepare('SELECT id, username FROM users WHERE username = ?').get(receiverUsername);
        if (!receiver || receiver.id === user.id || (mode === 'music' && !tracks.has(trackId))) {
          sendJson(response, 400, { error: 'Choose a registered caller and a valid music track.' });
          return;
        }
        if (!rateAllowed(callRate, user.id, CALL_RATE_LIMIT, CALL_RATE_WINDOW_MS)) {
          sendJson(response, 429, { error: 'Call limit reached. Try again in a minute.' });
          return;
        }
        const blocked = database.prepare(`
          SELECT 1 FROM blocks WHERE (blocker_id = ? AND blocked_id = ?)
          OR (blocker_id = ? AND blocked_id = ?)
        `).get(user.id, receiver.id, receiver.id, user.id);
        if (blocked) {
          sendJson(response, 403, { error: 'A call between these accounts is not allowed.' });
          return;
        }
        database.prepare(`
          UPDATE calls SET status = 'expired'
          WHERE status = 'ringing' AND expires_at <= ?
        `).run(now());
        const existing = database.prepare(`
          SELECT id FROM calls
          WHERE (receiver_id = ? OR caller_id = ?)
            AND (status = 'accepted' OR (status = 'ringing' AND expires_at > ?))
        `).get(receiver.id, user.id, now());
        if (existing) {
          sendJson(response, 409, { error: 'That person is already handling a TuneMe call.' });
          return;
        }
        const id = randomUUID();
        const createdAt = now();
        database.prepare(`
          INSERT INTO calls (id, caller_id, receiver_id, track_id, mode, room_name, status, created_at, expires_at)
          VALUES (?, ?, ?, ?, ?, ?, 'ringing', ?, ?)
        `).run(id, user.id, receiver.id, trackId, mode, `call-${id}`, createdAt, createdAt + CALL_TTL_MS);
        sendJson(response, 201, {
          call: {
            id,
            toUsername: receiver.username,
            trackId,
            mode,
            trackTitle: mode === 'standard' ? 'Standard TuneMe Ring' : tracks.get(trackId).title,
            status: 'ringing',
            expiresAt: createdAt + CALL_TTL_MS,
          },
        });
        return;
      }

      if (route === 'GET /calls/incoming') {
        database.prepare("UPDATE calls SET status = 'expired' WHERE status = 'ringing' AND expires_at <= ?").run(now());
        const incoming = database.prepare(`
          SELECT calls.id, users.username AS fromUsername, calls.track_id AS trackId, calls.mode,
                 calls.status, calls.created_at AS createdAt, calls.expires_at AS expiresAt
          FROM calls JOIN users ON users.id = calls.caller_id
          WHERE calls.receiver_id = ? AND calls.status = 'ringing'
          ORDER BY calls.created_at DESC LIMIT 10
        `).all(user.id).map((call) => ({
          ...call,
          trackTitle: call.mode === 'standard' ? 'Standard TuneMe Ring' : tracks.get(call.trackId)?.title || 'TuneMe ring',
        }));
        sendJson(response, 200, { calls: incoming });
        return;
      }

      const callMatch = /^\/calls\/([0-9a-f-]{36})(?:\/(accept|decline|cancel|end|token))?$/.exec(url.pathname);
      if (callMatch) {
        const [, callId, action] = callMatch;
        const call = database.prepare(`
          SELECT calls.*, caller.username AS caller_username, receiver.username AS receiver_username
          FROM calls
          JOIN users AS caller ON caller.id = calls.caller_id
          JOIN users AS receiver ON receiver.id = calls.receiver_id
          WHERE calls.id = ? AND (calls.caller_id = ? OR calls.receiver_id = ?)
        `).get(callId, user.id, user.id);
        if (!call) {
          sendJson(response, 404, { error: 'Call not found.' });
          return;
        }
        if (call.status === 'ringing' && call.expires_at <= now()) {
          database.prepare("UPDATE calls SET status = 'expired' WHERE id = ?").run(call.id);
          call.status = 'expired';
        }
        if (request.method === 'GET' && !action) {
          sendJson(response, 200, {
            call: {
              id: call.id,
              fromUsername: call.caller_username,
              toUsername: call.receiver_username,
              trackId: call.track_id,
              mode: call.mode,
              trackTitle: call.mode === 'standard' ? 'Standard TuneMe Ring' : tracks.get(call.track_id)?.title || 'TuneMe ring',
              status: call.status,
              expiresAt: call.expires_at,
            },
          });
          return;
        }
        if (request.method === 'POST' && action && action !== 'token') {
          const isReceiver = user.id === call.receiver_id;
          const nextState = {
            accept: { allowed: isReceiver && call.status === 'ringing', status: 'accepted' },
            decline: { allowed: isReceiver && call.status === 'ringing', status: 'declined' },
            cancel: { allowed: !isReceiver && call.status === 'ringing', status: 'ended' },
            end: { allowed: call.status === 'accepted', status: 'ended' },
          }[action];
          if (!nextState?.allowed) {
            sendJson(response, 409, { error: 'This action is not valid for the call state or account.' });
            return;
          }
          database.prepare('UPDATE calls SET status = ? WHERE id = ?').run(nextState.status, call.id);
          sendJson(response, 200, { status: nextState.status });
          return;
        }
        if (request.method === 'POST' && action === 'token') {
          if (call.status !== 'accepted') {
            sendJson(response, 409, { error: 'The receiver must accept before either user joins audio.' });
            return;
          }
          if (!livekitUrl || !livekitApiKey || !livekitApiSecret) {
            sendJson(response, 503, { error: 'LiveKit is not configured on the call service.' });
            return;
          }
          const username = user.id === call.caller_id ? call.caller_username : call.receiver_username;
          const accessToken = new AccessToken(livekitApiKey, livekitApiSecret, {
            identity: username,
            ttl: '10m',
          });
          accessToken.addGrant({
            roomJoin: true,
            room: call.room_name,
            canPublish: true,
            canSubscribe: true,
          });
          sendJson(response, 200, { serverUrl: livekitUrl, token: await accessToken.toJwt() });
          return;
        }
      }

      sendJson(response, 404, { error: 'Endpoint not found.' });
    } catch (error) {
      if (response.headersSent) {
        response.destroy();
        return;
      }
      sendJson(response, error.status || 500, {
        error: error.status ? error.message : 'Call service failed unexpectedly.',
      });
      if (!error.status) console.error('TuneMe call service error:', error.name || 'Error');
    }
  }

  const server = createServer(handler);
  server.on('close', () => database.close());
  return server;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const port = Number(process.env.PORT || 8080);
  const server = createCallService();
  server.listen(port, '0.0.0.0', () => {
    console.log(`TuneMe call service listening on port ${port}`);
  });
}
