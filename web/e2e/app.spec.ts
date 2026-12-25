import { expect, test, type Page } from '@playwright/test';

const APP_URL = '/MAST-web/';

async function waitForRunToFinish(page: Page): Promise<void> {
  await page.waitForFunction(
    () => {
      const badge = document.querySelector('[data-testid="result-status-badge"]');
      const text = badge?.textContent?.trim() ?? '';
      const runButton = document.querySelector<HTMLButtonElement>('[data-testid="run-button"]');
      const buttonText = runButton?.textContent?.trim() ?? '';
      return (
        text.length > 0 &&
        !text.includes('Running') &&
        !buttonText.includes('Running') &&
        Boolean(runButton && !runButton.disabled)
      );
    },
    null,
    { timeout: 30_000 },
  );
}

async function ensureRunDetails(page: Page): Promise<void> {
  // The configuration inspector is always visible on desktop. On mobile the
  // Configure pane must be selected first.
  await expect(page.getByTestId('runbar-details')).toBeVisible();
}

async function loadExample(page: Page, id: string): Promise<void> {
  // Examples are opened from the explorer with a double-click.
  const row = page.getByTestId(`open-example-${id}`);
  const currentName = await page
    .getByTestId('model-name-input')
    .inputValue()
    .catch(() => '');
  await row.click();
  await expect(row.locator('..')).toHaveClass(/selected/);
  // A single click only selects the row; opening requires a double-click.
  if (currentName !== id) {
    await expect(page.getByTestId('model-name-input')).not.toHaveValue(id);
  }
  await row.dblclick();
  await expect(page.getByTestId('model-name-input')).toHaveValue(id);
}

async function runTool(page: Page, tool: string): Promise<void> {
  await ensureRunDetails(page);
  await page.selectOption('[data-testid="tool-select"]', tool);
  await expect(page.getByTestId('tool-select')).toHaveValue(tool);
  await page.click('[data-testid="run-button"]');
  await waitForRunToFinish(page);
}

function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') {
      const text = message.text();
      // Ignore expected browser errors from intentionally blocked fetches/routes.
      if (!/Failed to load resource.*net::ERR/.test(text)) errors.push(`console: ${text}`);
    }
  });
  return errors;
}

async function firstSystemId(page: Page): Promise<string> {
  const row = page.getByTestId('my-system-item').first();
  const id = await row.getAttribute('data-system-id');
  if (!id) throw new Error('System row has no data-system-id');
  return id;
}

test.describe('MAST-web workspace', () => {
  test('explorer, example run, all result tabs, downloads, and validation', async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await page.goto(APP_URL);

    await expect(page.getByRole('heading', { name: /MAST-web/i })).toBeVisible();
    await expect(page.getByTestId('connection-chip')).toContainText('offline ready');
    await expect(page.getByTestId('my-system-item')).toHaveCount(1);
    await expect(page.getByTestId('example-item')).toHaveCount(10);

    await loadExample(page, 'caseva_example');
    await expect(page.getByTestId('example-readonly-banner')).toContainText('Read-only example');
    await expect(page.getByTestId('system-source-badge')).toContainText('Example');
    await expect(page.locator('.editor-status')).toContainText('617 lines');

    await runTool(page, 'classic_rm');
    await expect(page.getByTestId('result-status-badge')).toContainText('Schedulable');
    await expect(page.getByTestId('result-verdict')).toContainText('Schedulable');
    await expect(page.locator('.result-meta')).toContainText('classic_rm');
    await expect(page.locator('.result-meta')).toContainText('caseva_example');
    await expect(page.getByTestId('result-metric-utilization')).toContainText('51.84%');
    await expect(page.getByTestId('resources-table').locator('tbody tr')).toHaveCount(1);

    // Flows & Tasks tab: per-flow cards and flat sortable task table.
    await page.click('[data-testid="result-tab-flows"]');
    await expect(page.getByTestId('flow-card')).toHaveCount(5);
    await expect(page.getByTestId('tasks-flat-table').locator('tbody tr')).toHaveCount(5);
    await expect(page.getByTestId('tasks-flat-table')).toContainText('servo_control');
    await expect(page.getByTestId('tasks-flat-table')).toContainText('1502.00');
    const firstFlow = page.getByTestId('flow-card').first();
    await firstFlow.locator('summary').click();
    await expect(firstFlow.getByTestId('flow-timing-table')).toBeVisible();

    // Assignment tab empty state.
    await page.click('[data-testid="result-tab-assignment"]');
    await expect(page.getByTestId('assignment-empty')).toContainText('No assignment ran');

    // Raw tab.
    await page.click('[data-testid="result-tab-raw"]');
    await expect(page.getByTestId('raw-output')).toContainText('MAST Version: 1.7.0.1');
    await expect(page.getByTestId('raw-output')).toContainText('Final analysis status: DONE');
    await page.getByTestId('parser-diagnostics').locator('summary').click();
    await expect(page.getByTestId('parser-diagnostics')).toBeVisible();

    // Results JSON download.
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

    // Raw output download.
    const [rawDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.click('[data-testid="export-raw-button"]'),
    ]);
    expect(rawDownload.suggestedFilename()).toBe('caseva_example-classic_rm.txt');

    // System download from header.
    const [systemDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.click('[data-testid="download-system-button"]'),
    ]);
    expect(systemDownload.suggestedFilename()).toBe('caseva_example.txt');

    // Option -s: slacks and utilization.
    await page.click('[data-testid="result-tab-overview"]');
    await ensureRunDetails(page);
    await page.check('[data-testid="opt-slacks"]');
    await page.click('[data-testid="run-button"]');
    await waitForRunToFinish(page);
    await expect(page.getByTestId('result-metric-slack')).toContainText('%');

    // Validate with parse (separate secondary action).
    await page.click('[data-testid="validate-button"]');
    await waitForRunToFinish(page);
    await expect(page.getByTestId('result-status-badge')).toContainText('Valid syntax');
    await page.click('[data-testid="result-tab-overview"]');
    await expect(page.locator('.results-body')).toContainText('The model is valid');
    expect(errors).toEqual([]);
  });

  test('shows restrictions, syntax errors with jump-to-line, and NOT-SCHEDULABLE results', async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await page.goto(APP_URL);

    await loadExample(page, 'e1');
    await runTool(page, 'classic_rm');
    await expect(page.getByTestId('result-status-badge')).toContainText('Restriction not met');
    const errorBox = page.getByTestId('result-error');
    await expect(errorBox).toContainText('MAST restriction not met');
    await expect(errorBox).toContainText('Fixed_Priority_Only');
    await expect(errorBox).toContainText('Classic Rate Monotonic Analysis');
    await page.click('[data-testid="result-tab-raw"]');
    await expect(page.getByTestId('raw-output')).toContainText('Restriction Not Met');

    // Import a model with a syntax error as a new system.
    await page
      .getByTestId('explorer')
      .locator('input[type="file"]')
      .setInputFiles({
        name: 'roto.txt',
        mimeType: 'text/plain',
        buffer: Buffer.from('Model ( Model_Name => roto \n', 'utf8'),
      });
    await expect(page.getByTestId('model-name-input')).toHaveValue('roto');
    await page.click('[data-testid="validate-button"]');
    await waitForRunToFinish(page);
    await expect(page.getByTestId('result-status-badge')).toContainText('Parse error');
    await expect(page.getByTestId('result-error')).toContainText('Line 1');
    await expect(page.getByTestId('result-error')).toContainText('column');
    await page.click('[data-testid="result-tab-raw"]');
    await expect(page.getByTestId('raw-output')).toContainText('Syntax Error');

    // NOT-SCHEDULABLE still shows verdict, metrics, and tables.
    await loadExample(page, 'np_example1_mast');
    await runTool(page, 'classic_rm');
    await expect(page.getByTestId('result-status-badge')).toContainText('Not schedulable');
    await expect(page.getByTestId('result-verdict')).toContainText('Not schedulable');
    await expect(page.getByTestId('result-metric-utilization')).toBeVisible();
    await expect(page.getByTestId('resources-table')).toBeVisible();
    await page.click('[data-testid="result-tab-flows"]');
    await expect(page.getByTestId('flow-card')).toHaveCount(3);
    await expect(page.getByTestId('tasks-flat-table').locator('tbody tr')).toHaveCount(3);
    expect(errors).toEqual([]);
  });

  test('graphical visual editor, ownership, conversion, revert and accept', async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await page.goto(APP_URL);

    // New visual template opens the GMastEditor-style notebook.
    await page.click('[data-testid="new-system-button"]');
    await page.click('[data-testid="new-visual-button"]');
    await expect(page.getByTestId('my-system-item')).toHaveCount(2);
    await expect(page.getByTestId('model-name-input')).toHaveValue('visual_model');
    await expect(page.getByTestId('tab-visual')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('visual-editor')).toBeVisible();
    await expect(page.getByTestId('visual-page-resources')).toBeVisible();
    await expect(page.getByTestId('visual-node-processor-cpu_1')).toBeVisible();
    await expect(page.getByTestId('visual-node-scheduler-sched_cpu_1')).toBeVisible();
    await expect(page.locator('.visual-link path')).toHaveCount(1);
    await expect(page.locator('.visual-link path').first()).toHaveAttribute('d', /^M /);

    // Generated MAST text is available in the collapsible preview.
    await page.getByTestId('visual-generated-details').locator('summary').click();
    const preview = page.getByTestId('visual-preview');
    await expect(preview).toContainText('Type => Fixed_Priority');
    await expect(preview).toContainText('Type => Fixed_Priority_Policy');
    await expect(preview).toContainText('Preassigned => YES');
    await expect(preview).toContainText('Type => Activity');
    await expect(page.getByTestId('visual-utilization')).toContainText('50.00 %');

    // Properties inspector validates identifiers inline and canvas nodes can be dragged.
    await page.getByTestId('visual-node-processor-cpu_1').click();
    const processorNode = page.getByTestId('visual-node-processor-cpu_1');
    const boxBefore = await processorNode.boundingBox();
    expect(boxBefore).toBeTruthy();
    await page.mouse.move(boxBefore!.x + 20, boxBefore!.y + 20);
    await page.mouse.down();
    await page.mouse.move(boxBefore!.x + 60, boxBefore!.y + 55, { steps: 4 });
    await page.mouse.up();
    const boxAfter = await processorNode.boundingBox();
    expect(boxAfter!.x).toBeGreaterThan(boxBefore!.x + 15);
    await page.getByTestId('prop-processor-name').fill('1cpu');
    await expect(page.getByTestId('visual-errors')).toContainText('Fix the form fields');
    await expect(page.getByTestId('run-button')).toBeDisabled();
    await page.getByTestId('prop-processor-name').fill('cpu_1');
    await expect(page.getByTestId('visual-errors')).toHaveCount(0);
    await expect(page.getByTestId('run-button')).toBeEnabled();

    // Adding and deleting a processor from the toolbar.
    await page.click('[data-testid="add-processor-button"]');
    await expect(page.getByTestId('visual-node-processor-cpu_2')).toBeVisible();
    await expect(page.getByTestId('prop-processor-name')).toHaveValue('cpu_2');
    await page.click('[data-testid="prop-delete-button"]');
    await expect(page.getByTestId('visual-node-processor-cpu_2')).toHaveCount(0);

    // Scheduling servers canvas: per-server preassigned flag and RM priorities.
    await page.click('[data-testid="visual-tab-servers"]');
    await expect(page.getByTestId('visual-node-server-sensor_server')).toBeVisible();
    await page.getByTestId('visual-node-server-sensor_server').click();
    await expect(page.getByTestId('prop-server-preassigned')).toHaveValue('yes');
    await expect(page.getByTestId('visual-warnings')).toContainText('All tasks are Fixed');
    await page.getByTestId('prop-server-preassigned').selectOption('no');
    await expect(preview).toContainText('Preassigned => NO');
    await expect(page.getByTestId('visual-warnings')).toHaveCount(0);
    await page.getByTestId('prop-server-priority').fill('9');
    await page.click('[data-testid="rm-priorities-button"]');
    await expect(page.getByTestId('prop-server-priority')).toHaveValue('3');

    // Shared resources and operations canvases.
    await page.click('[data-testid="visual-tab-shared"]');
    await page.click('[data-testid="add-shared-button"]');
    await expect(page.getByTestId('visual-node-shared-data_1')).toBeVisible();
    await page.getByTestId('prop-shared-name').fill('data_bus');
    await expect(page.getByTestId('visual-node-shared-data_bus')).toBeVisible();
    await expect(preview).toContainText('Type => Immediate_Ceiling_Resource');
    await expect(preview).toContainText('Name => data_bus');

    await page.click('[data-testid="visual-tab-operations"]');
    await page.getByTestId('visual-node-operation-sensor_op').click();
    await page.getByTestId('visual-properties').getByText('data_bus').click();
    await expect(preview).toContainText('Shared_Resources_List => (data_bus)');
    await page.click('[data-testid="add-simple-operation-button"]');
    await expect(page.getByTestId('prop-operation-name')).toHaveValue('operation_1');
    await page.getByTestId('prop-operation-execution').fill('2');
    await page.click('[data-testid="prop-delete-button"]');
    await expect(page.getByTestId('visual-node-operation-operation_1')).toHaveCount(0);

    // Remove the temporary shared resource before the EDF analysis check.
    await page.click('[data-testid="visual-tab-shared"]');
    await page.getByTestId('visual-node-shared-data_bus').click();
    await page.click('[data-testid="prop-delete-button"]');
    await expect(page.getByTestId('visual-node-shared-data_bus')).toHaveCount(0);

    // Transactions canvas and transaction properties editor.
    await page.click('[data-testid="visual-tab-transactions"]');
    await expect(page.getByTestId('visual-node-transaction-sensor')).toBeVisible();
    await page.getByTestId('visual-node-transaction-sensor').click();
    await expect(page.getByTestId('prop-transaction-name')).toHaveValue('sensor');
    await page.getByTestId('tx-external-period-0').fill('11');
    await expect(preview).toContainText('Period => 11.00');
    await page.getByTestId('tx-external-period-0').fill('10');
    await page.click('[data-testid="add-transaction-button"]');
    await expect(page.getByTestId('visual-node-transaction-transaction_1')).toBeVisible();
    await page.click('[data-testid="prop-delete-button"]');
    await expect(page.getByTestId('visual-node-transaction-transaction_1')).toHaveCount(0);

    // Switching scheduler policy to EDF converts its servers and deadlines.
    await page.click('[data-testid="visual-tab-resources"]');
    await page.getByTestId('visual-node-scheduler-sched_cpu_1').click();
    await page.selectOption('[data-testid="prop-scheduler-policy"]', 'edf');
    await expect(preview).toContainText('Type => EDF,');
    await expect(preview).toContainText('Type => EDF_Policy');
    await expect(preview).not.toContainText('The_Priority');
    await expect(preview).toContainText('Deadline => 10.00');

    // Validation and run on the visual system.
    await page.click('[data-testid="visual-validate-button"]');
    await expect(page.getByTestId('visual-parse-state')).toContainText('Valid model');
    await waitForRunToFinish(page);
    await runTool(page, 'edf_monoprocessor');
    await expect(page.getByTestId('result-status-badge')).toContainText('Schedulable');

    // Text tab is a read-only preview of the visual model.
    await page.click('[data-testid="tab-text"]');
    await expect(page.getByTestId('text-preview-notice')).toBeVisible();
    await expect(page.locator('.cm-content')).toBeVisible();
    await page.click('[data-testid="convert-to-text-button"]');
    await expect(page.getByTestId('tab-text')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('conversion-banner')).toBeVisible();
    await expect(page.getByTestId('editor-ownership-note')).toContainText('Converted from visual');

    // Revert before accepting restores the visual form.
    await page.click('[data-testid="revert-to-visual-button"]');
    await expect(page.getByTestId('tab-visual')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('visual-editor')).toBeVisible();

    // Convert again and accept: text owns the system, visual form unavailable.
    await page.click('[data-testid="tab-text"]');
    await page.click('[data-testid="convert-to-text-button"]');
    await page.click('[data-testid="accept-text-button"]');
    await expect(page.getByTestId('conversion-banner')).toHaveCount(0);
    await page.click('[data-testid="tab-visual"]');
    await expect(page.getByTestId('visual-unavailable-panel')).toBeVisible();
    await expect(page.getByTestId('structure-summary')).toContainText('Transactions: 3');

    // Blank text system.
    await page.click('[data-testid="new-system-button"]');
    await page.click('[data-testid="new-blank-button"]');
    await expect(page.getByTestId('model-name-input')).toHaveValue('new_model');
    await expect(page.getByTestId('tab-text')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('text-editor')).toBeVisible();
    await expect(page.getByTestId('run-button')).toBeDisabled();

    expect(errors).toEqual([]);
  });

  test('explorer search, rename, duplicate, delete with undo, and download', async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await page.goto(APP_URL);
    const id = await firstSystemId(page);

    // Rename the starter system from its row menu.
    await page.getByTestId(`system-menu-button-${id}`).click();
    await page.getByRole('menuitem', { name: 'Rename' }).click();
    const renameInput = page.getByTestId('rename-system-input');
    await renameInput.fill('renamed_model');
    await renameInput.press('Enter');
    await expect(page.getByTestId('my-system-item')).toHaveCount(1);
    await expect(page.getByTestId('my-system-item')).toContainText('renamed_model');
    await expect(page.getByTestId('model-name-input')).toHaveValue('renamed_model');

    // Duplicate.
    await page.getByTestId(`system-menu-button-${id}`).click();
    await page.getByRole('menuitem', { name: 'Duplicate' }).click();
    await expect(page.getByTestId('my-system-item')).toHaveCount(2);
    await expect(page.getByTestId('my-system-item').filter({ hasText: 'renamed_model (copy)' })).toBeVisible();

    // Download from the row menu.
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      (async () => {
        await page.getByTestId(`system-menu-button-${id}`).click();
        await page.getByRole('menuitem', { name: 'Download' }).click();
      })(),
    ]);
    expect(download.suggestedFilename()).toBe('renamed_model.txt');

    // Delete the copy and undo.
    const copyItem = page
      .getByTestId('my-system-item')
      .filter({ hasText: 'renamed_model (copy)' });
    const copyId = await copyItem.getAttribute('data-system-id');
    await page.getByTestId(`system-menu-button-${copyId}`).click();
    await page.getByRole('menuitem', { name: 'Delete' }).click();
    await expect(page.getByTestId('my-system-item')).toHaveCount(1);
    await expect(page.getByTestId('toast')).toContainText('Deleted');
    await page.getByTestId('toast-action').click();
    await expect(page.getByTestId('my-system-item')).toHaveCount(2);

    // Search filters both roots.
    await page.getByTestId('explorer-search-input').fill('EDF');
    await expect(page.getByTestId('my-system-item')).toHaveCount(0);
    const filteredExamples = await page.getByTestId('example-item').count();
    expect(filteredExamples).toBeGreaterThan(0);
    expect(filteredExamples).toBeLessThan(10);
    await page.getByTestId('explorer-search-input').fill('renamed_model');
    await expect(page.getByTestId('example-item')).toHaveCount(0);
    await page.getByTestId('explorer-search-input').fill('');
    await expect(page.getByTestId('example-item')).toHaveCount(10);
    expect(errors).toEqual([]);
  });

  test('run configuration, assignment, diff, downloads, save as new system, and no-change state', async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await page.goto(APP_URL);

    await loadExample(page, 'caseva_example');
    await ensureRunDetails(page);
    await expect(page.getByTestId('run-summary')).toContainText('Tool');
    await page.selectOption('[data-testid="tool-select"]', 'holistic');
    await page.check('[data-testid="opt-assign"]');
    await expect(page.getByTestId('opt-ceilings')).toBeChecked();
    await expect(page.getByTestId('opt-ceilings')).toBeDisabled();
    await page.selectOption('[data-testid="technique-select"]', 'annealing');
    await page.getByTestId('run-advanced').locator('summary').click();
    await expect(page.getByTestId('cli-preview')).toContainText(
      'mast_analysis holistic -c -p -t annealing -d assigned_model.txt model.txt',
    );
    await page.selectOption('[data-testid="timeout-select"]', '60000');
    await page.check('[data-testid="opt-slacks"]');
    await expect(page.getByTestId('cli-preview')).toContainText(
      'mast_analysis holistic -c -s -p -t annealing -d assigned_model.txt model.txt',
    );
    expect(errors).toEqual([]);

    await page.click('[data-testid="run-button"]');
    await waitForRunToFinish(page);

    await expect(page.getByTestId('result-status-badge')).toContainText('Schedulable');
    await expect(page.getByTestId('result-metric-assignment')).toContainText('Parameters changed');
    await page.click('[data-testid="result-tab-assignment"]');
    await expect(page.getByTestId('assigned-params-section')).toBeVisible();
    await expect(page.getByTestId('assigned-params-table').locator('tbody tr')).toHaveCount(5);
    await expect(page.getByTestId('assignment-changed')).toBeVisible();
    await expect(page.getByTestId('assignment-diff-table')).toBeVisible();
    await expect(page.getByTestId('assignment-diff-table').locator('.diff-changed-row').first()).toBeVisible();

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.click('[data-testid="export-assigned-button"]'),
    ]);
    expect(download.suggestedFilename()).toBe('caseva_example-assigned.txt');

    await page.getByTestId('assigned-model-details').locator('summary').click();
    await expect(page.getByTestId('assigned-model-output')).toContainText('Fixed_Priority_Policy');

    await page.click('[data-testid="save-assigned-system-button"]');
    await expect(page.getByTestId('toast')).toContainText('Saved assigned model as a new system');
    await expect(page.getByTestId('my-system-item')).toHaveCount(2);
    await expect(page.getByTestId('explorer')).toContainText('caseva_example (assigned)');

    // Assignment on the all-fixed starter visual system: no parameters changed.
    await loadExample(page, 'caseva_example');
    await page
      .getByTestId('my-system-item')
      .filter({ hasText: 'single_processor_example' })
      .locator('.explorer-row-main')
      .dblclick();
    await ensureRunDetails(page);
    await page.selectOption('[data-testid="tool-select"]', 'holistic');
    await page.check('[data-testid="opt-assign"]');
    await expect(page.getByTestId('opt-ceilings')).toBeChecked();
    await expect(page.getByTestId('opt-ceilings')).toBeDisabled();
    await page.selectOption('[data-testid="technique-select"]', 'annealing');
    await page.click('[data-testid="run-button"]');
    await waitForRunToFinish(page);
    await expect(page.getByTestId('result-status-badge')).toContainText('Schedulable');
    await expect(page.getByTestId('overview-assignment-no-change')).toContainText('No parameters changed');
    await page.click('[data-testid="result-tab-assignment"]');
    await expect(page.getByTestId('assignment-no-change')).toContainText('No parameters changed');
    expect(errors).toEqual([]);
  });

  test('history snapshots: view, restore copy, prefs isolation, pin, compare, delete, export/import, rerun', async ({
    page,
    browser,
  }) => {
    const errors = trackErrors(page);
    await page.goto(APP_URL);
    await loadExample(page, 'e1');
    await runTool(page, 'default');
    await expect(page.getByTestId('result-status-badge')).toContainText('Schedulable');

    // Validation is not snapshotted by default.
    await page.click('[data-testid="validate-button"]');
    await waitForRunToFinish(page);
    await expect(page.getByTestId('result-status-badge')).toContainText('Valid syntax');

    await page.click('[data-testid="nav-history"]');
    await expect(page.getByTestId('history-run-item')).toHaveCount(1);
    await expect(page.getByTestId('snapshot-detail')).toContainText('e1');
    await page.click('[data-testid="result-tab-raw"]');
    await expect(page.getByTestId('raw-output')).toContainText('Final analysis status: DONE');

    const prefsBefore = await page.evaluate(() => localStorage.getItem('mast-web.prefs'));
    await page.click('[data-testid="snapshot-restore-button"]');
    await expect(page.getByTestId('model-name-input')).toHaveValue('e1 (copy)');
    await expect(page.getByTestId('result-status-badge')).toContainText('Schedulable');
    await expect(page.getByTestId('explorer')).toContainText('e1 (copy)');
    const prefsAfter = await page.evaluate(() => localStorage.getItem('mast-web.prefs'));
    expect(prefsAfter).toBe(prefsBefore);

    // Create a second snapshot with a different tool/config for comparison.
    await runTool(page, 'edf_monoprocessor');
    await page.click('[data-testid="nav-history"]');
    await expect(page.getByTestId('history-run-item')).toHaveCount(2);
    const compareBoxes = page.locator('[data-testid^="compare-snapshot-"]');
    await compareBoxes.nth(0).check();
    await compareBoxes.nth(1).check();
    await expect(page.getByTestId('compare-panel')).toBeVisible();
    await expect(page.getByTestId('compare-table')).toContainText('default');
    await expect(page.getByTestId('compare-table')).toContainText('edf_monoprocessor');

    // Pin the first snapshot.
    await page.getByTestId('snapshot-pin-button').first().click();
    await expect(page.getByTestId('snapshot-pinned-badge')).toHaveCount(1);

    // Export history JSON (v2 schema with systems + snapshots).
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.click('[data-testid="export-history-button"]'),
    ]);
    expect(download.suggestedFilename()).toMatch(/^mast-web-history-\d{4}-\d{2}-\d{2}\.json$/);
    const exportPath = await download.path();
    const fs = await import('node:fs');
    const exported = JSON.parse(fs.readFileSync(exportPath!, 'utf8'));
    expect(exported.app).toBe('MAST-web');
    expect(exported.version).toBe(2);
    expect(exported.snapshots).toHaveLength(2);
    expect(exported.systems.length).toBeGreaterThanOrEqual(1);
    expect(exported.snapshots[0].schemaVersion).toBe(2);
    expect(exported.snapshots[0].runConfig.tool).toBeTruthy();
    expect(exported.snapshots[0].outcome.stdout).toContain('Final analysis status');
    expect(exported.snapshots[0].summary).toBeUndefined();

    // Import into a fresh context.
    const context = await browser.newContext();
    const freshPage = await context.newPage();
    await freshPage.goto(APP_URL);
    await freshPage.click('[data-testid="nav-history"]');
    await expect(freshPage.getByTestId('history-run-item')).toHaveCount(0);
    await freshPage.getByTestId('import-history-input').setInputFiles(exportPath!);
    await expect(freshPage.getByTestId('history-run-item')).toHaveCount(2);
    await expect(freshPage.getByTestId('toast')).toContainText('History imported');
    await context.close();

    // Delete a snapshot (confirm dialog).
    page.once('dialog', (dialog) => void dialog.accept());
    const countBeforeDelete = await page.getByTestId('history-run-item').count();
    await page.getByTestId('snapshot-delete-button').first().click();
    await expect(page.getByTestId('history-run-item')).toHaveCount(countBeforeDelete - 1);

    // Run again from a snapshot restores config and creates a new copy/snapshot.
    const remaining = await page.getByTestId('history-run-item').count();
    await page.getByTestId('snapshot-rerun-button').click();
    await waitForRunToFinish(page);
    await expect(page.getByTestId('result-status-badge')).toContainText('Schedulable');
    await expect(page.getByTestId('model-name-input')).toHaveValue(/copy/);
    await page.click('[data-testid="nav-history"]');
    await expect(page.getByTestId('history-run-item')).toHaveCount(remaining + 1);
    expect(errors).toEqual([]);
  });

  test('stale results banner after content or config changes and Run again', async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await page.goto(APP_URL);
    // The starter system is a saved visual system, so edits stay in the same
    // system instead of promoting an example to a working copy.
    await runTool(page, 'default');
    await expect(page.getByTestId('result-status-badge')).toContainText('Schedulable');
    await expect(page.getByTestId('results-stale-banner')).toHaveCount(0);

    // Change the content through the graphical visual editor: results stay visible stale.
    await page.click('[data-testid="tab-visual"]');
    await page.click('[data-testid="visual-tab-transactions"]');
    await page.getByTestId('visual-node-transaction-sensor').click();
    await page.getByTestId('tx-external-period-0').fill('11');
    await expect(page.getByTestId('results-stale-banner')).toContainText(
      'Results are from an earlier version',
    );
    await expect(page.getByTestId('result-verdict')).toBeVisible();

    await page.click('[data-testid="rerun-button"]');
    await waitForRunToFinish(page);
    await expect(page.getByTestId('results-stale-banner')).toHaveCount(0);
    await expect(page.getByTestId('result-status-badge')).toContainText('Schedulable');

    // Changing the run config also marks results stale until re-run.
    await ensureRunDetails(page);
    await page.selectOption('[data-testid="tool-select"]', 'holistic');
    await expect(page.getByTestId('results-stale-banner')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('migrates IndexedDB v1 data and legacy Spanish draft enum values', async ({
    page,
    context,
  }) => {
    const errors = trackErrors(page);
    // Seed the v1 database from a same-origin non-app page before the app
    // opens (the app itself opens a v2 connection).
    const holder = await context.newPage();
    await holder.goto(`${APP_URL}manifest.webmanifest`);
    await holder.evaluate(async () => {
      await new Promise<void>((resolve) => {
        const req = indexedDB.deleteDatabase('mast-web');
        req.onsuccess = () => resolve();
        req.onerror = () => resolve();
        req.onblocked = () => resolve();
      });
      localStorage.clear();
      await new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('mast-web', 1);
        request.onupgradeneeded = () => {
          const db = request.result;
          const runs = db.createObjectStore('runs', { keyPath: 'id' });
          const models = db.createObjectStore('models', { keyPath: 'id' });
          runs.put({
            id: 'run-1',
            createdAt: 1700000000000,
            modelName: 'legacy_model',
            modelContent: 'Model ( Model_Name => legacy_model);',
            tool: 'default',
            options: ['-s'],
            timeoutMs: 30000,
            kind: 'analysis',
            outcome: {
              exitCode: 0,
              stdout: 'MAST Version: 1.7.0.1\nThe system is schedulable\nFinal analysis status: DONE\n',
              stderr: '',
              durationMs: 5,
            },
          });
          models.put({
            id: 'model:legacy_model',
            name: 'legacy_model',
            content: 'Model ( Model_Name => legacy_model);',
            source: 'ejemplo',
            createdAt: 1700000000000,
            updatedAt: 1700000000000,
          });
        };
        request.onsuccess = () => {
          request.result.close();
          resolve();
        };
        request.onerror = () => reject(request.error);
      });
      localStorage.setItem(
        'mast-web.draft',
        JSON.stringify({
          tab: 'texto',
          view: 'historial',
          modelName: 'legacy_model',
          textContent: 'Model ( Model_Name => legacy_model);',
          visualModel: {
            processorName: 'cpu_1',
            schedulerPolicy: 'fixed_priority',
            contextSwitch: '0.00',
            tasks: [],
          },
        }),
      );
    });
    await holder.close();

    await page.goto(APP_URL, { waitUntil: 'networkidle' });
    // Legacy view "historial" maps to History.
    await expect(page.getByTestId('history-view')).toBeVisible();
    await expect(page.getByTestId('history-run-item')).toHaveCount(1);
    await expect(page.getByTestId('history-run-item')).toContainText('legacy_model');

    const dbInfo = await page.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open('mast-web');
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      const names = Array.from(db.objectStoreNames);
      const version = db.version;
      const systems = await new Promise<unknown[]>((resolve, reject) => {
        const tx = db.transaction('systems', 'readonly');
        const req = tx.objectStore('systems').getAll();
        req.onsuccess = () => resolve(req.result as unknown[]);
        req.onerror = () => reject(req.error);
      });
      const snapshots = await new Promise<Array<{ systemId: string | null; systemName: string }>>(
        (resolve, reject) => {
          const tx = db.transaction('snapshots', 'readonly');
          const req = tx.objectStore('snapshots').getAll();
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error);
        },
      );
      db.close();
      return { names, version, systems, snapshots };
    });
    expect(dbInfo.version).toBe(2);
    expect(dbInfo.names).toContain('systems');
    expect(dbInfo.names).toContain('snapshots');
    expect(dbInfo.systems).toHaveLength(1);
    const systemId = (dbInfo.systems[0] as { id: string }).id;
    expect(systemId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );
    expect(dbInfo.snapshots[0].systemId).toBe(systemId);

    await page.click('[data-testid="nav-workspace"]');
    await expect(page.getByTestId('my-system-item')).toHaveCount(1);
    await expect(page.getByTestId('my-system-item')).toContainText('legacy_model');
    expect(errors).toEqual([]);
  });

  test('blocked IndexedDB upgrade shows a visible close-other-tabs message', async ({
    page,
    context,
  }) => {
    // A second page on the same origin keeps a v1 connection open so the app's
    // v2 upgrade is blocked.
    const holder = await context.newPage();
    await holder.goto(`${APP_URL}manifest.webmanifest`);
    await holder.evaluate(async () => {
      await new Promise<void>((resolve) => {
        const req = indexedDB.deleteDatabase('mast-web');
        req.onsuccess = () => resolve();
        req.onerror = () => resolve();
        req.onblocked = () => resolve();
      });
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open('mast-web', 1);
        req.onupgradeneeded = () => {
          const database = req.result;
          database.createObjectStore('runs', { keyPath: 'id' });
          database.createObjectStore('models', { keyPath: 'id' });
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      (window as unknown as { __oldDb: IDBDatabase }).__oldDb = db;
    });

    await page.goto(APP_URL);
    const banner = page.getByTestId('storage-issue-banner');
    await expect(banner).toBeVisible({ timeout: 10_000 });
    await expect(banner).toContainText('Close other tabs');

    await holder.close();
  });
});

test.describe('Cancellation and PWA', () => {
  test('cancels a long run by terminating the worker and does not snapshot cancellations', async ({
    browser,
  }) => {
    const context = await browser.newContext({ serviceWorkers: 'block' });
    const page = await context.newPage();
    await page.goto(APP_URL);
    await page.route('**/mast_analysis.wasm', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 5000));
      await route.continue();
    });
    await page.click('[data-testid="validate-button"]');
    await expect(page.getByTestId('result-status-badge')).toContainText('Running');
    await expect(page.getByTestId('cancel-button')).toBeVisible();
    await expect(page.locator('.running-card')).toContainText('Elapsed time');
    await page.click('[data-testid="cancel-button"]');
    await waitForRunToFinish(page);
    await expect(page.getByTestId('result-status-badge')).toContainText('Cancelled');
    await expect(page.getByTestId('result-error')).toContainText('Run cancelled');
    await expect(page.getByTestId('cancel-button')).toHaveCount(0);
    await page.unroute('**/mast_analysis.wasm');
    await page.click('[data-testid="validate-button"]');
    await waitForRunToFinish(page);
    await expect(page.getByTestId('result-status-badge')).toContainText('Valid syntax');
    await context.close();

    // A fresh worker is required for the analysis cancellation below (the
    // worker above cached the compiled WASM module).
    const context2 = await browser.newContext({ serviceWorkers: 'block' });
    const page2 = await context2.newPage();
    await page2.route('**/mast_analysis.wasm', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 5000));
      await route.continue();
    });
    await page2.goto(APP_URL);
    await page2.click('[data-testid="run-button"]');
    await expect(page2.getByTestId('result-status-badge')).toContainText('Running');
    await page2.click('[data-testid="cancel-button"]');
    await waitForRunToFinish(page2);
    await expect(page2.getByTestId('result-status-badge')).toContainText('Cancelled');
    await page2.click('[data-testid="nav-history"]');
    await expect(page2.getByTestId('history-run-item')).toHaveCount(0);
    await context2.close();
  });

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

  test('mobile layout: drawer explorer, Model/Configure/Results tabs, sticky run, no overflow', async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await page.goto(APP_URL);
    await expect(page.getByRole('heading', { name: /MAST-web/i })).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);

    await page.getByTestId('explorer-toggle').click();
    await expect(page.getByTestId('explorer')).toBeVisible();
    await loadExample(page, 'caseva_example');
    await expect(page.getByTestId('explorer')).not.toBeVisible();

    await expect(page.getByTestId('mobile-tab-model')).toBeVisible();
    await page.getByTestId('mobile-tab-configure').click();
    await expect(page.getByTestId('runbar-details')).toBeVisible();
    await page.selectOption('[data-testid="tool-select"]', 'classic_rm');
    await page.click('[data-testid="run-button"]');
    await waitForRunToFinish(page);
    await expect(page.getByTestId('result-status-badge')).toContainText('Schedulable');
    await expect(page.getByTestId('result-verdict')).toContainText('Schedulable');
    await expect(page.getByTestId('result-metric-utilization')).toContainText('51.84%');

    await page.getByTestId('result-tab-flows').click();
    await expect(page.getByTestId('flow-card').first()).toBeVisible();
    const overflowAfter = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflowAfter).toBeLessThanOrEqual(1);
    expect(errors).toEqual([]);
  });
});
