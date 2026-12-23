import { expect, test, type Page } from '@playwright/test';

const APP_URL = '/MAST-web/';

async function waitForRunToFinish(page: Page): Promise<void> {
  await page.waitForFunction(
    () => {
      const badge = document.querySelector('[data-testid="result-status-badge"]');
      const text = badge?.textContent?.trim() ?? '';
      return text.length > 0 && !text.includes('Running');
    },
    null,
    { timeout: 30_000 },
  );
}

async function loadExample(page: Page, id: string): Promise<void> {
  await page.selectOption('[data-testid="example-select"]', id);
  await page.waitForFunction(
    (expected) =>
      document.querySelector<HTMLInputElement>('[data-testid="model-name-input"]')
        ?.value === expected,
    id,
    { timeout: 10_000 },
  );
}

async function runTool(page: Page, tool: string): Promise<void> {
  await page.selectOption('[data-testid="tool-select"]', tool);
  await page.click('[data-testid="run-button"]');
  await waitForRunToFinish(page);
}

function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  return errors;
}

test.describe('MAST-web on desktop', () => {
  test('loads an example, runs classic_rm, and exports results', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto(APP_URL);

    await expect(page.getByRole('heading', { name: /MAST-web/i })).toBeVisible();
    await expect(page.getByTestId('connection-chip')).toContainText('offline ready');

    await loadExample(page, 'caseva_example');
    await expect(page.locator('.example-banner')).toContainText('Caseva');
    await expect(page.locator('.editor-status')).toContainText('617 lines');

    await runTool(page, 'classic_rm');
    await expect(page.getByTestId('result-status-badge')).toContainText('Schedulable');
    await expect(page.locator('.result-meta')).toContainText('classic_rm');
    await expect(page.locator('.result-meta')).toContainText('caseva_example');
    await expect(page.getByTestId('result-metric-utilization')).toContainText('51.84%');
    await expect(page.getByTestId('transactions-table')).toBeVisible();
    await expect(page.getByTestId('transactions-table').locator('tbody tr')).toHaveCount(5);
    await expect(page.getByTestId('resources-table').locator('tbody tr')).toHaveCount(1);
    await expect(page.getByTestId('transactions-table')).toContainText('servo_control');
    await expect(page.getByTestId('transactions-table')).toContainText('1502.000');

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.click('[data-testid="export-json-button"]'),
    ]);
    expect(download.suggestedFilename()).toBe('caseva_example-classic_rm.json');
    const downloadPath = await download.path();
    expect(downloadPath).toBeTruthy();
    const fs = await import('node:fs');
    const payload = JSON.parse(fs.readFileSync(downloadPath!, 'utf8'));
    expect(payload.app).toBe('MAST-web');
    expect(payload.tool).toBe('classic_rm');
    expect(payload.modelName).toBe('caseva_example');
    expect(payload.outcome.stdout).toContain('Final analysis status: DONE');
    expect(payload.summary.status).toBe('DONE');
    expect(payload.summary.resources[0].utilization).toBe('51.84%');
    expect(payload.summary.transactions).toHaveLength(5);

    await page.click('[data-testid="result-tab-raw"]');
    await expect(page.getByTestId('raw-output')).toContainText('MAST Version: 1.7.0.1');
    await expect(page.getByTestId('raw-output')).toContainText(
      'Final analysis status: DONE',
    );
    await page.click('[data-testid="result-tab-summary"]');

    // Option -s: slacks and utilization, without blocking the interface.
    await page.check('[data-testid="opt-slacks"]');
    await page.click('[data-testid="run-button"]');
    await waitForRunToFinish(page);
    await expect(page.getByTestId('result-metric-slack')).toContainText('%');
    await expect(page.getByTestId('result-status-badge')).toContainText('Schedulable');

    // Validate with parse.
    await page.click('[data-testid="validate-button"]');
    await waitForRunToFinish(page);
    await expect(page.getByTestId('result-status-badge')).toContainText('Valid syntax');
    await expect(page.locator('.results-body')).toContainText('The model is valid');

    // Download the model as .txt.
    const [modelDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.click('button:has-text("Download .txt")'),
    ]);
    expect(modelDownload.suggestedFilename()).toBe('caseva_example.txt');
    expect(errors).toEqual([]);
  });

  test('shows restrictions not met and syntax errors', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto(APP_URL);

    await loadExample(page, 'e1');
    await runTool(page, 'classic_rm');
    await expect(page.getByTestId('result-status-badge')).toContainText('Error');
    const errorBox = page.getByTestId('result-error');
    await expect(errorBox).toContainText('MAST restriction not met');
    await expect(errorBox).toContainText('Fixed_Priority_Only');
    await expect(errorBox).toContainText('Classic Rate Monotonic Analysis');
    await page.click('[data-testid="result-tab-raw"]');
    await expect(page.getByTestId('raw-output')).toContainText('Restriction Not Met');
    await expect(page.getByTestId('raw-output')).toContainText(
      'Final analysis status: ERROR (Restriction not met)',
    );

    // Model with a syntax error uploaded as a file.
    await page.click('[data-testid="result-tab-summary"]');
    await page
      .getByTestId('text-editor')
      .locator('input[type="file"]')
      .setInputFiles({
        name: 'roto.txt',
        mimeType: 'text/plain',
        buffer: Buffer.from('Model ( Model_Name => roto \n', 'utf8'),
      });
    await expect(page.getByTestId('model-name-input')).toHaveValue('roto');
    await page.click('[data-testid="validate-button"]');
    await waitForRunToFinish(page);
    await expect(page.getByTestId('result-status-badge')).toContainText('Syntax error');
    await expect(page.getByTestId('result-error')).toContainText('Line 1');
    await expect(page.getByTestId('result-error')).toContainText('column');
    await expect(page.getByTestId('result-error')).toContainText('Syntax error at line 1');
    await page.click('[data-testid="result-tab-raw"]');
    await expect(page.getByTestId('raw-output')).toContainText('Syntax Error');
    expect(errors).toEqual([]);
  });

  test('the visual editor generates, validates, and runs single-processor models', async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await page.goto(APP_URL);
    await page.click('[data-testid="tab-visual"]');

    const preview = page.getByTestId('visual-preview');
    await expect(preview).toContainText('Type => Fixed_Priority');
    await expect(preview).toContainText('Type => Fixed_Priority_Policy');
    await expect(preview).toContainText('Name => sensor');
    await expect(page.locator('.utilization-value')).toContainText('50.00 %');

    // Field validation: an invalid name blocks execution.
    await page.getByTestId('task-name-0').fill('1name');
    await expect(page.getByText('Fix the form fields')).toBeVisible();
    await expect(page.getByTestId('run-button')).toBeDisabled();
    await page.getByTestId('task-name-0').fill('sensor');
    await expect(page.getByTestId('run-button')).toBeEnabled();

    await page.click('[data-testid="visual-validate-button"]');
    await expect(page.getByTestId('visual-parse-state')).toContainText('Valid model');

    await runTool(page, 'classic_rm');
    await expect(page.getByTestId('result-status-badge')).toContainText('Schedulable');
    await expect(page.getByTestId('transactions-table').locator('tbody tr')).toHaveCount(3);

    // Add a task and reassign RM priorities.
    await page.click('[data-testid="add-task-button"]');
    await page.getByTestId('task-name-3').fill('extra');
    await page.getByTestId('task-period-3').fill('100');
    await page.getByTestId('task-execution-3').fill('5');
    await page.getByTestId('task-deadline-3').fill('100');
    await page.click('button:has-text("RM priorities")');
    await expect(page.getByTestId('task-priority-0')).toHaveValue('4');
    await expect(page.getByTestId('task-priority-1')).toHaveValue('3');
    await expect(page.getByTestId('task-priority-2')).toHaveValue('2');
    await expect(page.getByTestId('task-priority-3')).toHaveValue('1');
    await expect(preview).toContainText('Name => extra');
    await expect(preview).toContainText('Period => 100.00');

    // Switch to EDF: the generated model uses EDF_Policy and deadlines.
    await page.locator('.visual-editor select').first().selectOption('edf');
    await expect(preview).toContainText('Type => EDF,');
    await expect(preview).toContainText('Type => EDF_Policy');
    await expect(preview).not.toContainText('The_Priority');
    await runTool(page, 'edf_monoprocessor');
    await expect(page.getByTestId('result-status-badge')).toContainText('Schedulable');

    // Move the generated model to the text editor and validate it there.
    await page.click('[data-testid="use-in-text-button"]');
    await expect(page.getByTestId('tab-text')).toHaveAttribute('aria-selected', 'true');
    await page.click('[data-testid="validate-button"]');
    await waitForRunToFinish(page);
    await expect(page.getByTestId('result-status-badge')).toContainText('Valid syntax');
    expect(errors).toEqual([]);
  });

  test('assigns priorities and exposes the assigned model', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto(APP_URL);

    await loadExample(page, 'caseva_example');
    await page.selectOption('[data-testid="tool-select"]', 'holistic');
    await page.check('[data-testid="opt-assign"]');
    await page.selectOption('[data-testid="technique-select"]', 'annealing');
    await page.click('[data-testid="run-button"]');
    await waitForRunToFinish(page);

    await expect(page.getByTestId('result-status-badge')).toContainText('Schedulable');
    await expect(page.getByTestId('assigned-params-section')).toBeVisible();
    await expect(page.getByTestId('assigned-params-table').locator('tbody tr')).toHaveCount(5);
    await page.click('[data-testid="result-tab-assigned"]');
    await expect(page.getByTestId('assigned-model-output')).toContainText('Fixed_Priority_Policy');
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.click('[data-testid="export-assigned-button"]'),
    ]);
    expect(download.suggestedFilename()).toBe('caseva_example-assigned.txt');
    expect(errors).toEqual([]);
  });

  test('local history persistence, export, and import', async ({
    page,
    browser,
  }) => {
    const errors = trackErrors(page);
    await page.goto(APP_URL);
    await expect(page.locator('[data-testid="example-select"] option')).toHaveCount(9);

    await loadExample(page, 'e1');
    await runTool(page, 'default');
    await expect(page.getByTestId('result-status-badge')).toContainText('Schedulable');
    await expect(page.getByTestId('result-metric-utilization')).toContainText('%');

    // Reload: the draft (autosaved with debounce) and history persist.
    await page.waitForFunction(() => {
      try {
        return JSON.parse(localStorage.getItem('mast-web.draft') || '{}').modelName === 'e1';
      } catch {
        return false;
      }
    });
    await page.reload({ waitUntil: 'networkidle' });
    await expect(page.getByTestId('model-name-input')).toHaveValue('e1');
    await page.click('[data-testid="nav-history"]');
    await expect(page.getByTestId('history-run-item')).toHaveCount(1);
    await expect(page.getByTestId('history-model-item')).toHaveCount(1);
    await expect(page.getByTestId('history-run-item')).toContainText('Schedulable');
    await expect(page.getByTestId('history-run-item')).toContainText('default');

    // Opening the run from history restores model and results.
    await page
      .getByTestId('history-run-item')
      .locator('button', { hasText: 'Open' })
      .click();
    await expect(page.getByTestId('result-status-badge')).toContainText('Schedulable');
    await expect(page.getByTestId('model-name-input')).toHaveValue('e1');
    await expect(page.getByTestId('result-tab-raw')).toBeVisible();

    // Export history JSON.
    await page.click('[data-testid="nav-history"]');
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.click('[data-testid="export-history-button"]'),
    ]);
    expect(download.suggestedFilename()).toMatch(/^mast-web-history-\d{4}-\d{2}-\d{2}\.json$/);
    const exportPath = await download.path();
    const fs = await import('node:fs');
    const exported = JSON.parse(fs.readFileSync(exportPath!, 'utf8'));
    expect(exported.app).toBe('MAST-web');
    expect(exported.runs).toHaveLength(1);
    expect(exported.runs[0].tool).toBe('default');
    expect(exported.runs[0].modelContent).toContain('Transaction (');
    expect(exported.models).toHaveLength(1);
    expect(exported.models[0].name).toBe('e1');

    // Import into a clean context (another browser with no data).
    const context = await browser.newContext();
    const freshPage = await context.newPage();
    await freshPage.goto(APP_URL);
    await freshPage.click('[data-testid="nav-history"]');
    await expect(freshPage.getByTestId('history-run-item')).toHaveCount(0);
    await freshPage
      .getByTestId('history-view')
      .locator('input[type="file"]')
      .setInputFiles(exportPath!);
    await expect(freshPage.getByTestId('history-run-item')).toHaveCount(1);
    await expect(freshPage.getByTestId('history-model-item')).toHaveCount(1);
    await expect(freshPage.getByTestId('history-run-item')).toContainText('Schedulable');
    await expect(freshPage.getByTestId('toast')).toContainText('History imported');
    await context.close();
    expect(errors).toEqual([]);
  });

  test('cancels a long run by terminating the worker', async ({ browser }) => {
    const context = await browser.newContext({ serviceWorkers: 'block' });
    const page = await context.newPage();
    await page.route('**/mast_analysis.wasm', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 5000));
      await route.continue();
    });
    await page.goto(APP_URL);
    await page.click('[data-testid="validate-button"]');
    await expect(page.getByTestId('result-status-badge')).toContainText('Running');
    await expect(page.getByTestId('cancel-button')).toBeVisible();
    await expect(page.locator('.running-card')).toContainText('Elapsed time');
    await page.click('[data-testid="cancel-button"]');
    await waitForRunToFinish(page);
    await expect(page.getByTestId('result-status-badge')).toContainText('Cancelled');
    await expect(page.getByTestId('result-error')).toContainText('Run cancelled');
    await expect(page.getByTestId('cancel-button')).toHaveCount(0);
    // The terminated worker does not prevent running again.
    await page.unroute('**/mast_analysis.wasm');
    await page.click('[data-testid="validate-button"]');
    await waitForRunToFinish(page);
    await expect(page.getByTestId('result-status-badge')).toContainText('Valid syntax');
    await context.close();
  });
});

test.describe('PWA and offline operation', () => {
  test('works offline after the first load with the service worker', async ({
    page,
    context,
  }) => {
    await page.goto(APP_URL, { waitUntil: 'networkidle' });
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await page.reload({ waitUntil: 'networkidle' });
    expect(
      await page.evaluate(() => Boolean(navigator.serviceWorker.controller)),
    ).toBe(true);

    await context.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('connection-chip')).toContainText('Offline');
    await loadExample(page, 'caseva_example');
    await runTool(page, 'classic_rm');
    await expect(page.getByTestId('result-status-badge')).toContainText('Schedulable');
    await expect(page.getByTestId('result-metric-utilization')).toContainText('51.84%');
  });
});

test.describe('Responsive design', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('the mobile interface does not overflow and allows editing and running', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto(APP_URL);
    await expect(page.getByRole('heading', { name: /MAST-web/i })).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);

    await page.click('[data-testid="tab-visual"]');
    await expect(page.getByTestId('visual-preview')).toBeVisible();
    await page.click('[data-testid="visual-validate-button"]');
    await expect(page.getByTestId('visual-parse-state')).toContainText('Valid model');

    // On mobile, results appear below the editor; execution still works.
    await runTool(page, 'classic_rm');
    await expect(page.getByTestId('result-status-badge')).toContainText('Schedulable');
    await page.getByTestId('results-panel').scrollIntoViewIfNeeded();
    await expect(page.getByTestId('transactions-table')).toBeVisible();
    const overflowAfter = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflowAfter).toBeLessThanOrEqual(1);
    expect(errors).toEqual([]);
  });
});
