import { expect, test } from '@playwright/test';

test('Playwright Chromium delivers pointer and mouse input to a minimal page', async ({ page }) => {
  await page.setContent(`
    <main style="padding: 40px">
      <button id="target" type="button" style="width: 180px; height: 48px">
        Input target
      </button>
      <output id="events"></output>
    </main>
    <script>
      const output = document.querySelector('#events');
      const events = [];
      for (const type of ['pointermove', 'pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) {
        document.addEventListener(type, event => {
          events.push(type + ':' + (event.target && event.target.id));
          output.textContent = events.join(',');
        }, true);
      }
    </script>
  `);

  const target = page.locator('#target');
  await expect(target).toBeVisible();
  await target.click();
  await expect(page.locator('#events')).toContainText('click:target');
  const locatorEvents = await page.locator('#events').innerText();
  expect(locatorEvents).toContain('pointerdown:target');
  expect(locatorEvents).toContain('mousedown:target');
  expect(locatorEvents).toContain('pointerup:target');
  expect(locatorEvents).toContain('mouseup:target');

  await page.locator('#events').evaluate(element => { element.textContent = ''; });
  const box = await target.boundingBox();
  if (!box) throw new Error('Minimal input target has no bounding box.');
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.locator('#events')).toContainText('click:target');
});
