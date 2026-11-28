const { chromium } = require('@playwright/test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const url = process.env.AUSHADH_URL || 'http://127.0.0.1:4310';
assert(['localhost', '127.0.0.1'].includes(new URL(url).hostname), 'Use the local Compose app');
const fixture = path.join(root, 'tests', 'fixtures', 'voice-example.wav');
const wav = fs.readFileSync(fixture);
const seconds = wav.length / wav.readUInt32LE(28);
(async () => {
  const status = await fetch(url + '/api/speech/status').then((r) => r.json());
  assert.equal(status.ready, true, 'Start Docker Compose and wait for the speech service');
  const before = await fetch(url + '/api/records').then((r) => r.json());
  const browser = await chromium.launch({
    channel: process.env.CI ? undefined : 'msedge',
    headless: !!process.env.CI,
    args: [
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
      '--use-file-for-fake-audio-capture=' + fixture + '%noloop',
    ],
  });
  try {
    const context = await browser.newContext({ permissions: ['microphone'] });
    const page = await context.newPage();
    await page.goto(url);
    await page.getByLabel('Dictate dispense').fill('');
    await page.getByRole('button', { name: 'Start dictation', exact: true }).click();
    await page.getByRole('button', { name: 'Stop listening', exact: true }).waitFor();
    await page.waitForTimeout(seconds * 1000 + 200);
    const pending = page.waitForResponse((r) => r.url().includes('/api/speech/transcribe'), {
      timeout: 90000,
    });
    await page.getByRole('button', { name: 'Stop listening', exact: true }).click();
    const response = await pending;
    const result = await response.json();
    assert.equal(response.status(), 200, JSON.stringify(result));
    assert.match(result.text, /paracetamol/i);
    assert.equal(result.provider, 'local-whisper');
    await page.getByRole('button').filter({ hasText: 'BATCHP123' }).waitFor({ timeout: 10000 });
    const after = await fetch(url + '/api/records').then((r) => r.json());
    assert.equal(after.length, before.length, 'Dictation must not bypass human approval');
    fs.mkdirSync(path.join(root, 'runtime'), { recursive: true });
    fs.writeFileSync(
      path.join(root, 'runtime', 'voice-smoke.json'),
      JSON.stringify(
        {
          source: 'Synthetic recorded speech supplied through the browser microphone fixture',
          recognition:
            'Real MediaRecorder audio and local ASR; no transcript or recognition result mocked',
          result,
          automaticBatchCapture: 'P123',
          recordCountUnchanged: true,
        },
        null,
        2,
      ),
    );
    console.log('Real audio → local ASR → automatic batch capture passed:', result.text);
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
