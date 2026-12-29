import { Buffer } from 'node:buffer';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { getGeneratedTrackWav } from '../src/music.js';
import { createCallService } from '../src/server.js';

let directory;
let server;
let baseUrl;
const inviteCodes = ['beta-invite-alice-01', 'beta-invite-bob-01', 'beta-invite-charlie-01'];

beforeEach(async () => {
  directory = await mkdtemp(path.join(os.tmpdir(), 'tuneme-call-test-'));
  server = createCallService({
    dbPath: path.join(directory, 'test.sqlite'),
    inviteCodes,
    livekitUrl: '',
    livekitApiKey: '',
    livekitApiSecret: '',
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

afterEach(async () => {
  server.close();
  await once(server, 'close');
  await rm(directory, { recursive: true, force: true });
});

async function request(route, { method = 'GET', token, body } = {}) {
  const response = await fetch(`${baseUrl}${route}`, {
    method,
    headers: {
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const contentType = response.headers.get('content-type') || '';
  return {
    response,
    result: contentType.includes('application/json') ? await response.json() : Buffer.from(await response.arrayBuffer()),
  };
}

async function register(username, inviteCode) {
  const { response, result } = await request('/auth/register', {
    method: 'POST',
    body: { username, inviteCode, password: 'correct horse battery staple' },
  });
  assert.equal(response.status, 200);
  return result.accessToken;
}

test('invite-only accounts reject invalid and already-used invite codes', async () => {
  const invalid = await request('/auth/register', {
    method: 'POST',
    body: { username: 'alice', inviteCode: 'not-a-valid-invite', password: 'correct horse battery staple' },
  });
  assert.equal(invalid.response.status, 403);

  await register('alice', inviteCodes[0]);
  const reused = await request('/auth/register', {
    method: 'POST',
    body: { username: 'charlie', inviteCode: inviteCodes[0], password: 'correct horse battery staple' },
  });
  assert.equal(reused.response.status, 403);
});

test('one invite code cannot create two accounts concurrently', async () => {
  const attempts = await Promise.all(['alice', 'charlie'].map((username) => request('/auth/register', {
    method: 'POST',
    body: {
      username,
      inviteCode: inviteCodes[0],
      password: 'correct horse battery staple',
    },
  })));
  assert.deepEqual(attempts.map(({ response }) => response.status).sort(), [200, 403]);
});

test('registered testers can call a handle, accept it, and receive a synthesized demo ring', async () => {
  const alice = await register('alice', inviteCodes[0]);
  const bob = await register('bob', inviteCodes[1]);
  const started = await request('/calls', {
    method: 'POST',
    token: alice,
    body: { toUsername: 'bob', trackId: '2' },
  });
  assert.equal(started.response.status, 201);

  const incoming = await request('/calls/incoming', { token: bob });
  assert.equal(incoming.result.calls.length, 1);
  assert.equal(incoming.result.calls[0].trackTitle, 'Paper Plane Parade');

  const badReport = await request('/reports', {
    method: 'POST',
    token: bob,
    body: { username: 'alice', callId: '00000000-0000-4000-8000-000000000000', reason: 'Unwanted call' },
  });
  assert.equal(badReport.response.status, 400);
  const report = await request('/reports', {
    method: 'POST',
    token: bob,
    body: { username: 'alice', callId: started.result.call.id, reason: 'Unwanted call' },
  });
  assert.equal(report.response.status, 201);

  const ring = await request('/tracks/2/ring.wav');
  assert.equal(ring.response.status, 200);
  assert.equal(ring.response.headers.get('content-type'), 'audio/wav');
  assert.equal(ring.result.toString('ascii', 0, 4), 'RIFF');

  const accepted = await request(`/calls/${started.result.call.id}/accept`, {
    method: 'POST',
    token: bob,
  });
  assert.equal(accepted.result.status, 'accepted');
  const token = await request(`/calls/${started.result.call.id}/token`, {
    method: 'POST',
    token: alice,
  });
  assert.equal(token.response.status, 503);
  assert.match(token.result.error, /LiveKit is not configured/);
});

test('generated catalogue contains distinct original WAV loops and the normal ring', async () => {
  const catalogue = await request('/tracks');
  assert.equal(catalogue.result.tracks.length, 8);
  assert.ok(catalogue.result.tracks.every((track) => track.artist === 'TuneMe Generator'));

  const first = getGeneratedTrackWav('1');
  const second = getGeneratedTrackWav('2');
  assert.equal(first.toString('ascii', 0, 4), 'RIFF');
  assert.equal(first.readUInt16LE(22), 1);
  assert.ok(first.length > 300_000);
  assert.notDeepEqual(first, second);
  assert.equal(getGeneratedTrackWav('standard').toString('ascii', 0, 4), 'RIFF');
});

test('standard calls use the app ring rather than a selected music track', async () => {
  const alice = await register('alice', inviteCodes[0]);
  const bob = await register('bob', inviteCodes[1]);
  const started = await request('/calls', {
    method: 'POST',
    token: alice,
    body: { toUsername: 'bob', mode: 'standard' },
  });
  assert.equal(started.response.status, 201);
  assert.equal(started.result.call.trackId, 'standard');
  assert.equal(started.result.call.trackTitle, 'Standard TuneMe Ring');

  const ring = await request('/tracks/standard/ring.wav');
  assert.equal(ring.response.status, 200);
  assert.equal(ring.result.toString('ascii', 0, 4), 'RIFF');
  const incoming = await request('/calls/incoming', { token: bob });
  assert.equal(incoming.result.calls[0].mode, 'standard');
});

test('blocking a tester prevents them from placing calls', async () => {
  const alice = await register('alice', inviteCodes[0]);
  const bob = await register('bob', inviteCodes[1]);
  const blocked = await request('/blocks', {
    method: 'POST',
    token: bob,
    body: { username: 'alice' },
  });
  assert.equal(blocked.response.status, 200);

  const call = await request('/calls', {
    method: 'POST',
    token: alice,
    body: { toUsername: 'bob', trackId: '1' },
  });
  assert.equal(call.response.status, 403);
});

test('password login is required for private API operations', async () => {
  const unauthorized = await request('/calls/incoming');
  assert.equal(unauthorized.response.status, 401);

  await register('alice', inviteCodes[0]);
  const invalidLogin = await request('/auth/login', {
    method: 'POST',
    body: { username: 'alice', password: 'incorrect password' },
  });
  assert.equal(invalidLogin.response.status, 401);
});

test('only accepted call participants receive a room-scoped LiveKit token', async () => {
  server.close();
  await once(server, 'close');
  server = createCallService({
    dbPath: path.join(directory, 'livekit.sqlite'),
    inviteCodes,
    livekitUrl: 'wss://livekit.example.test',
    livekitApiKey: 'test-api-key',
    livekitApiSecret: 'test-api-secret-at-least-long-enough',
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  baseUrl = `http://127.0.0.1:${server.address().port}`;

  const alice = await register('alice', inviteCodes[0]);
  const bob = await register('bob', inviteCodes[1]);
  const charlie = await register('charlie', inviteCodes[2]);
  const started = await request('/calls', {
    method: 'POST',
    token: alice,
    body: { toUsername: 'bob', trackId: '4' },
  });
  const beforeAccept = await request(`/calls/${started.result.call.id}/token`, {
    method: 'POST',
    token: alice,
  });
  assert.equal(beforeAccept.response.status, 409);
  const outsider = await request(`/calls/${started.result.call.id}/token`, {
    method: 'POST',
    token: charlie,
  });
  assert.equal(outsider.response.status, 404);

  await request(`/calls/${started.result.call.id}/accept`, { method: 'POST', token: bob });
  const issued = await request(`/calls/${started.result.call.id}/token`, {
    method: 'POST',
    token: alice,
  });
  assert.equal(issued.response.status, 200);
  assert.equal(issued.result.serverUrl, 'wss://livekit.example.test');
  const claims = JSON.parse(Buffer.from(issued.result.token.split('.')[1], 'base64url').toString('utf8'));
  assert.equal(claims.sub, 'alice');
  assert.equal(claims.video.room, `call-${started.result.call.id}`);
  assert.equal(claims.video.roomJoin, true);
});
