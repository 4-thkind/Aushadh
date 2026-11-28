import { test, expect } from '@playwright/test';

test('commands accept punctuation added by speech transcription', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Dictate dispense').fill('Day close.');
  await page.getByRole('button', { name: 'Review words', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Close day summary' })).toBeVisible();
  await page.getByRole('button', { name: 'Close day summary' }).click();
  await page.getByLabel('Dictate dispense').fill('Recall B4471.');
  await page.getByRole('button', { name: 'Review words', exact: true }).click();
  await expect(page.getByLabel('Batch number', { exact: true })).toHaveValue('B4471');
  await expect(page.getByRole('heading', { name: /matching record\(s\).*B4471/ })).toBeVisible();
});

test('decorative motion respects the reduced motion preference', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const sculpture = page.locator('.sculpture');
  await expect(page.locator('.apothecary-scene')).toHaveAttribute('aria-hidden', 'true');
  await expect(page.locator('.blister-pack')).toHaveCSS('animation-name', 'none');
  await expect(page.locator('.scene-spark')).toHaveCSS('animation-name', 'none');
  const bounds = await page.locator('.apothecary-scene').boundingBox();
  if (!bounds) throw new Error('Artwork is missing');
  await page.mouse.move(bounds.x + bounds.width - 10, bounds.y + 20);
  expect(await sculpture.evaluate((element) => element.style.getPropertyValue('--scene-x'))).toBe(
    '',
  );
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.mouse.move(bounds.x + 20, bounds.y + 20);
  expect(
    await sculpture.evaluate((element) => element.style.getPropertyValue('--scene-x')),
  ).not.toBe('');
});
test('review, record, print, recall, verify, and retract a dispense', async ({ page, request }) => {
  const external: string[] = [];
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== '127.0.0.1') {
      external.push(url.href);
      return route.abort();
    }
    return route.continue();
  });
  await page.goto('/');
  await expect(page.getByText('Local service connected')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'The dispensing bench.' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Approve & create label' })).toBeDisabled();
  await page.getByRole('button', { name: 'Add prescription & pack details' }).click();
  await page.getByLabel('Operator identity', { exact: true }).fill('SYNTHETIC-PHARMACIST');
  await page.getByLabel('Prescription reference', { exact: true }).fill('SYNTHETIC-RX-01');
  await page.getByLabel('Prescribed medicine', { exact: true }).selectOption('amoxyclav');
  await page.getByLabel('Patient name', { exact: true }).fill('Synthetic patient');
  await page.getByLabel('Prescriber name', { exact: true }).fill('Synthetic doctor');
  await page.getByLabel('Units per strip', { exact: true }).fill('10');
  await page.getByLabel('Label language', { exact: true }).selectOption('hi');
  await page.getByLabel('Times per day', { exact: true }).fill('2');
  await page.getByLabel('Duration in days', { exact: true }).fill('5');
  await page.getByLabel('I have seen the prescription').check();
  await page.getByLabel('I checked this medicine').check();
  await page.getByRole('button', { name: 'Apply details' }).click();
  await expect(page.getByRole('button', { name: 'Approve & create label' })).toBeEnabled();
  await page.getByRole('button', { name: 'Approve & create label' }).click();
  await expect(page.getByText('Dispense recorded. The label is ready')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open & print label' })).toBeVisible();
  const label = await request.get(
    (await page.getByRole('link', { name: 'Open & print label' }).getAttribute('href')) as string,
  );
  expect(label.status()).toBe(200);
  expect((await label.body()).subarray(0, 4).toString()).toBe('%PDF');
  await page.getByRole('button', { name: 'Batch recall', exact: true }).click();
  await page.getByLabel('Batch number', { exact: true }).fill('B4471');
  await page.getByRole('button', { name: 'Trace batch' }).click();
  await expect(page.getByText('1 matching record(s)')).toBeVisible();
  await expect(
    page.getByRole('cell', { name: 'Synthetic patient Synthetic doctor' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Audit trail', exact: true }).click();
  await page.getByRole('button', { name: 'Verify chain', exact: true }).click();
  await expect(page.getByText('All 1 events verified.')).toBeVisible();
  await page.getByRole('button', { name: 'Replay decisions' }).click();
  await expect(page.getByText('1 / 1 historical decisions replayed identically.')).toBeVisible();
  await page.getByRole('button', { name: 'Dispense register', exact: true }).click();
  await page.getByRole('button', { name: 'Retract Amoxyclav' }).click();
  await page.getByLabel('Reason', { exact: true }).fill('Synthetic test customer did not collect');
  await page.getByRole('button', { name: 'Append retraction' }).click();
  await expect(page.getByText('Retraction appended.')).toBeVisible();
  await expect(page.getByText('Retracted', { exact: true })).toBeVisible();
  expect(external).toEqual([]);
});
test('microphone adapter explicitly requests local processing', async ({ page }) => {
  await page.addInitScript(() => {
    class LocalRecognition {
      static async available() {
        return 'available';
      }
      processLocally = false;
      lang = '';
      interimResults = false;
      continuous = false;
      onstart = () => {};
      onend = () => {};
      onerror = () => {};
      onresult = (_event: unknown) => {};
      start() {
        if (!this.processLocally) throw new Error('Remote recognition forbidden');
        this.onstart();
        this.onresult({
          results: [
            {
              0: { transcript: 'paracetamol five hundred batch P001 expiry March 2028 one strip' },
              isFinal: true,
            },
          ],
        });
        this.onend();
      }
      stop() {
        this.onend();
      }
      abort() {}
    }
    Object.defineProperty(window, 'SpeechRecognition', {
      value: LocalRecognition,
      configurable: true,
    });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Start dictation' }).click();
  await expect(page.getByLabel('Dictate dispense')).toHaveValue(
    'paracetamol five hundred batch P001 expiry March 2028 one strip',
  );
  await expect(page.getByRole('button').filter({ hasText: 'BATCHP001' })).toBeVisible();
});
test('missing expiry and prescription mismatch never silently pass', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Load an example').selectOption('1');
  await expect(page.getByRole('button', { name: 'Approve & create label' })).toBeDisabled();
  await expect(page.getByRole('button').filter({ hasText: 'EXPIRYNot captured' })).toBeVisible();
  await page.getByLabel('Load an example').selectOption('2');
  await page.getByRole('button', { name: 'Review words' }).click();
  await expect(page.getByRole('alertdialog')).toBeVisible();
  await expect(page.getByText('This needs a pharmacist’s decision.')).toBeVisible();
  await page.getByRole('button', { name: 'Use prescribed medicine' }).click();
  await expect(page.getByRole('alertdialog')).not.toBeVisible();
});
test('desktop and narrow layouts remain usable', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1100 });
  await page.goto('/');
  await expect(page.getByText('Local service connected')).toBeVisible();
  await expect(page.getByRole('button').filter({ hasText: 'BATCHB4471' })).toBeVisible();
  await page.screenshot({ path: 'test-results/bench-desktop.png', fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await page.screenshot({ path: 'test-results/bench-mobile.png', fullPage: true });
  await page.getByRole('button', { name: 'Medicine catalog', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Know the source.' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
});

test('review keeps required checks visible and supports keyboard context entry', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Review checks' })).toBeVisible();
  await expect(page.getByText('Units per strip', { exact: true })).toBeVisible();
  await expect(page.getByText('No unresolved numeric values', { exact: true })).not.toBeVisible();
  await page.locator('.completed-checks summary').click();
  await expect(page.getByText('No unresolved numeric values', { exact: true })).toBeVisible();
  const openDetails = page.getByRole('button', { name: 'Complete pack and prescription details' });
  await openDetails.click();
  await expect(page.getByLabel('Operator identity', { exact: true })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(page.getByRole('button', { name: 'Close prescription details' })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(page.getByRole('button', { name: 'Apply details' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await expect(openDetails).toBeFocused();
});

test('all workspace sections remain reachable on desktop, tablet and small phones', async ({
  page,
}) => {
  const pages = [
    ['Dispensing bench', 'The dispensing bench.'],
    ['Dispense register', 'Every dispense, accounted for.'],
    ['Batch recall', 'Follow the batch.'],
    ['Audit trail', 'A record you can verify.'],
    ['Medicine catalog', 'Know the source.'],
    ['Evaluation lab', 'Show the working.'],
  ];
  for (const width of [1440, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 950 });
    await page.goto('/');
    const nav = page.getByRole('navigation', { name: 'Workspace navigation' });
    for (const [label, heading] of pages) {
      const item = nav.getByRole('button', { name: label, exact: true });
      await expect(item).toBeInViewport({ ratio: 1 });
      await item.click();
      await expect(item).toHaveAttribute('aria-current', 'page');
      await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      );
    }
  }
});
