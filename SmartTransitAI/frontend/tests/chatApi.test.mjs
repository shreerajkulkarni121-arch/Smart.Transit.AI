import test from 'node:test';
import assert from 'node:assert/strict';
import { sendAssistantMessage } from '../src/services/api.js';

test('1. sendAssistantMessage rejects empty messages without calling backend', async () => {
  let called = false;
  const spyFetch = async () => {
    called = true;
    return { ok: true, json: async () => ({ reply: 'Hi' }) };
  };
  await assert.rejects(
    () => sendAssistantMessage('   ', { fetchImpl: spyFetch }),
    /Please enter a message/
  );
  assert.equal(called, false);
});

test('2. sendAssistantMessage posts exact { message } payload and returns reply', async () => {
  let capturedUrl = '';
  let capturedBody = null;
  const mockFetch = async (url, opts) => {
    capturedUrl = url;
    capturedBody = JSON.parse(opts.body);
    return {
      ok: true,
      status: 200,
      json: async () => ({ reply: 'Hello from SmartTransit AI!' }),
    };
  };

  const result = await sendAssistantMessage('Hello', {
    apiBaseUrl: 'http://localhost:8000',
    fetchImpl: mockFetch,
  });

  assert.equal(capturedUrl, 'http://localhost:8000/api/chat');
  assert.deepEqual(capturedBody, { message: 'Hello' });
  assert.equal(result.role, 'assistant');
  assert.equal(result.text, 'Hello from SmartTransit AI!');
  assert.equal(result.isPlaceholder, false);
});

test('3. sendAssistantMessage surfaces backend API error detail safely', async () => {
  const errFetch = async () => ({
    ok: false,
    status: 502,
    json: async () => ({
      detail: 'AI service is temporarily unavailable. Please try again shortly.',
    }),
  });

  await assert.rejects(
    () => sendAssistantMessage('Hello', { fetchImpl: errFetch }),
    /AI service is temporarily unavailable/
  );
});

test('4. sendAssistantMessage handles network/backend unavailable error', async () => {
  const downFetch = async () => {
    throw new TypeError('Failed to fetch');
  };

  await assert.rejects(
    () => sendAssistantMessage('Hello', { fetchImpl: downFetch }),
    /Unable to reach the SmartTransit AI backend/
  );
});

test('5. sendAssistantMessage rejects empty backend reply', async () => {
  const emptyFetch = async () => ({
    ok: true,
    status: 200,
    json: async () => ({ reply: '   ' }),
  });

  await assert.rejects(
    () => sendAssistantMessage('Hello', { fetchImpl: emptyFetch }),
    /returned an empty response/
  );
});
