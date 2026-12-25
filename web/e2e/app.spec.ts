import { expect, test, type Page } from '@playwright/test';

const APP_URL = '/MAST-web/';
const SEEDED_CASES = 11;

function caseRow(page: Page, name: string) {
  const escaped = name.replace(/"/g, '\\"');
  return page.locator(`[data-testid="case-item"][data-case-name="${escaped}"]`);
}

async function waitForSeededCases(page: Page): Promise<void> {
  await expect(page.getByTestId('case-item')).toHaveCount(SEEDED_CASES, {
    timeout: 15_000,
  });
  await expect(page.getByTestId('case-name-input')).toHaveValue(
    'single_processor_example',
  );
}

async function openCase(page: Page, name: string): Promise<void> {
  const row = caseRow(page, name);
  await expect(row).toBeVisible();
  await row.locator('.explorer-row-main').click();
  await expect(row).toHaveClass(/selected/);
  await row.locator('.explorer-row-main').dblclick();
  await expect(page.getByTestId('case-name-input')).toHaveValue(name);
  await expect(row).toHaveClass(/open/);
}

async function openPage(
  page: Page,
  pageName: 'visual' | 'text' | 'analysis',
): Promise<void> {
  await page.getByTestId(`page-tab-${pageName}`).click();
  await expect(page.getByTestId(`page-tab-${pageName}`)).toHaveAttribute(
    'aria-selected',
    'true',
  );
}

async function ensureConfigVisible(page: Page): Promise<void> {
  const details = page.getByTestId('runbar-details');
  if (!(await details.isVisible().catch(() => false))) {
    await page.getByTestId('analysis-config-collapse').click();
  }
  await expect(details).toBeVisible();
}

async function waitForRunToFinish(page: Page): Promise<void> {
  await page.waitForFunction(
    () => {
      const running = document.querySelector('[data-testid="status-running"]');
      const badge = document.querySelector('[data-testid="result-status-badge"]');
      const text = badge?.textContent?.trim() ?? '';
      const runButton = document.querySelector<HTMLButtonElement>(
        '[data-testid="toolbar-run"]',
      );
      return (
        !running &&
        text.length > 0 &&
        !text.includes('Running') &&
        Boolean(runButton && !runButton.disabled)
      );
    },
    null,
    { timeout: 30_000 },
  );
}

async function runTool(page: Page, tool: string): Promise<void> {
  await openPage(page, 'analysis');
  await ensureConfigVisible(page);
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
      if (!/Failed to load resource.*net::ERR/.test(text)) {
        errors.push(`console: ${text}`);
      }
    }
  });
  return errors;
}

test.describe('MAST-web Eclipse-style workbench', () => {
  test('cases view, double-click, Analysis visual/text results and downloads', async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await page.goto(APP_URL);
    await waitForSeededCases(page);

    await expect(page.getByTestId('connection-chip')).toContainText('offline ready');
    await expect(page.getByTestId('case-item')).toHaveCount(SEEDED_CASES);

    // Single click selects; double-click opens the case as an editor tab.
    const casevaRow = caseRow(page, 'caseva_example');
    await casevaRow.locator('.explorer-row-main').click();
    await expect(casevaRow).toHaveClass(/selected/);
    await expect(page.getByTestId('case-name-input')).toHaveValue(
      'single_processor_example',
    );
    await casevaRow.locator('.explorer-row-main').dblclick();
    await expect(page.getByTestId('case-name-input')).toHaveValue('caseva_example');
    await expect(page.getByTestId('case-kind-badge')).toContainText('Text model');
    await expect(page.getByTestId('editor-tab')).toHaveCount(2);
    await expect(page.getByTestId('page-tab-text')).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(page.locator('.editor-status')).toContainText('617 lines');

    await openPage(page, 'analysis');
    await expect(page.getByTestId('analysis-page')).toBeVisible();
    await ensureConfigVisible(page);
    await page.selectOption('[data-testid="tool-select"]', 'classic_rm');
    await page.click('[data-testid="run-button"]');
    await waitForRunToFinish(page);

    await expect(page.getByTestId('result-status-badge')).toContainText('Schedulable');
    await expect(page.getByTestId('result-verdict')).toContainText('Schedulable');
    await expect(page.locator('.result-meta')).toContainText('classic_rm');
    await expect(page.locator('.result-meta')).toContainText('caseva_example');
    await expect(page.getByTestId('result-metric-utilization')).toContainText('51.84%');
    await expect(page.getByTestId('resources-table').locator('tbody tr')).toHaveCount(1);

    // Visual result presentation: flows and flat sortable tasks.
    await expect(page.getByTestId('result-mode-visual')).toHaveAttribute('aria-pressed', 'true');
    await page.click('[data-testid="result-tab-flows"]');
    await expect(page.getByTestId('flow-card')).toHaveCount(5);
    await expect(page.getByTestId('tasks-flat-table').locator('tbody tr')).toHaveCount(5);
    await expect(page.getByTestId('tasks-flat-table')).toContainText('servo_control');
    await expect(page.getByTestId('tasks-flat-table')).toContainText('1502.00');
    const firstFlow = page.getByTestId('flow-card').first();
    await firstFlow.locator('summary').click();
    await expect(firstFlow.getByTestId('flow-timing-table')).toBeVisible();

    await page.click('[data-testid="result-tab-assignment"]');
    await expect(page.getByTestId('assignment-empty')).toContainText('No assignment ran');

    // Text result presentation (raw output and diagnostics).
    await page.click('[data-testid="result-mode-text"]');
    await expect(page.getByTestId('result-text-view')).toBeVisible();
    await expect(page.getByTestId('raw-output')).toContainText('MAST Version: 1.7.0.1');
    await expect(page.getByTestId('raw-output')).toContainText('Final analysis status: DONE');
    await page.getByTestId('parser-diagnostics').locator('summary').click();
    await expect(page.getByTestId('parser-diagnostics')).toBeVisible();

    const [jsonDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.click('[data-testid="export-json-button"]'),
    ]);
    expect(jsonDownload.suggestedFilename()).toBe('caseva_example-classic_rm.json');
    const jsonPath = await jsonDownload.path();
    const fs = await import('node:fs');
    const payload = JSON.parse(fs.readFileSync(jsonPath!, 'utf8'));
    expect(payload.app).toBe('MAST-web');
    expect(payload.tool).toBe('classic_rm');
    expect(payload.summary.status).toBe('DONE');
    expect(payload.summary.resources[0].utilization).toBe('51.84%');

    const [rawDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.click('[data-testid="export-raw-button"]'),
    ]);
    expect(rawDownload.suggestedFilename()).toBe('caseva_example-classic_rm.txt');

    const [caseDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.click('[data-testid="case-download-button"]'),
    ]);
    expect(caseDownload.suggestedFilename()).toBe('caseva_example.txt');

    // Options and validation on the same case.
    await page.click('[data-testid="result-mode-visual"]');
    await page.click('[data-testid="result-tab-overview"]');
    await ensureConfigVisible(page);
    await page.check('[data-testid="opt-slacks"]');
    await page.click('[data-testid="run-button"]');
    await waitForRunToFinish(page);
    await expect(page.getByTestId('result-metric-slack')).toContainText('%');

    await page.click('[data-testid="toolbar-validate"]');
    await waitForRunToFinish(page);
    await expect(page.getByTestId('result-status-badge')).toContainText('Valid syntax');
    await page.click('[data-testid="result-mode-visual"]');
    await page.click('[data-testid="result-tab-overview"]');
    await expect(page.locator('.results-body')).toContainText('The model is valid');

    // Log records events instead of scattering them through the workbench.
    await page.click('[data-testid="dock-tab-log"]');
    await expect(page.getByTestId('log-entry').first()).toBeVisible();
    await expect(page.getByTestId('log-table')).toContainText('Validation completed');
    expect(errors).toEqual([]);
  });

  test('restrictions, syntax errors in Problems, and NOT-SCHEDULABLE results', async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await page.goto(APP_URL);
    await waitForSeededCases(page);

    await openCase(page, 'e1');
    await runTool(page, 'classic_rm');
    await expect(page.getByTestId('result-status-badge')).toContainText('Restriction not met');
    await expect(page.getByTestId('result-error')).toContainText('MAST restriction not met');
    await expect(page.getByTestId('result-error')).toContainText('Fixed_Priority_Only');

    await page.click('[data-testid="dock-tab-problems"]');
    const problemsTable = page.getByTestId('problems-table');
    await expect(problemsTable).toContainText('Fixed_Priority_Only');
    await expect(problemsTable).toContainText('MAST');
    const restrictionProblem = page
      .getByTestId('problem-row')
      .filter({ hasText: 'Fixed_Priority_Only' });
    await restrictionProblem.locator('.problem-link').click();
    await expect(page.getByTestId('page-tab-analysis')).toHaveAttribute(
      'aria-selected',
      'true',
    );

    // Importing an invalid .txt creates a case; parse errors go to Problems.
    await page
      .locator('input[aria-label="Import MAST model files"]')
      .setInputFiles({
        name: 'roto.txt',
        mimeType: 'text/plain',
        buffer: Buffer.from('Model ( Model_Name => roto \n', 'utf8'),
      });
    await expect(page.getByTestId('case-name-input')).toHaveValue('roto');
    await expect(page.getByTestId('case-item')).toHaveCount(SEEDED_CASES + 1);
    await openPage(page, 'text');
    await page.click('[data-testid="toolbar-validate"]');
    await waitForRunToFinish(page);
    await expect(page.getByTestId('result-status-badge')).toContainText('Parse error');
    await expect(page.getByTestId('result-error')).toContainText('Line 1');
    await expect(page.getByTestId('problems-table')).toContainText('Parser');
    await expect(page.getByTestId('problems-table')).toContainText('line 1');
    const parseProblem = page
      .getByTestId('problem-row')
      .filter({ hasText: 'line 1' });
    await parseProblem.locator('.problem-link').click();
    await expect(page.getByTestId('page-tab-text')).toHaveAttribute(
      'aria-selected',
      'true',
    );

    // NOT-SCHEDULABLE is a result verdict, not a problem entry, and still renders tables.
    await openCase(page, 'np_example1_mast');
    await runTool(page, 'classic_rm');
    await expect(page.getByTestId('result-status-badge')).toContainText('Not schedulable');
    await expect(page.getByTestId('result-verdict')).toContainText('Not schedulable');
    await expect(page.getByTestId('result-metric-utilization')).toBeVisible();
    await expect(page.getByTestId('resources-table')).toBeVisible();
    await expect(
      page.getByTestId('problem-row').filter({ hasText: 'Not schedulable' }),
    ).toHaveCount(0);
    await page.click('[data-testid="result-tab-flows"]');
    await expect(page.getByTestId('flow-card')).toHaveCount(3);
    await expect(page.getByTestId('tasks-flat-table').locator('tbody tr')).toHaveCount(3);

    // Problems filters.
    await page.click('[data-testid="dock-tab-problems"]');
    await page.click('[data-testid="problems-filter-errors"]');
    await expect(page.getByTestId('problem-row').first()).toBeVisible();
    await expect(page.getByTestId('problems-filter-errors')).toHaveClass(/active/);
    expect(errors).toEqual([]);
  });

  test('graphical visual editor, pages, properties, RM/EDF and conversion', async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await page.goto(APP_URL);
    await waitForSeededCases(page);

    // Create a new visual case from the toolbar; it opens in Visual by default.
    await page.click('[data-testid="toolbar-new-visual"]');
    await expect(page.getByTestId('case-name-input')).toHaveValue('visual_model');
    await expect(page.getByTestId('case-kind-badge')).toContainText('Visual model');
    await expect(page.getByTestId('page-tab-visual')).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(page.getByTestId('visual-node-processor-cpu_1')).toBeVisible();
    await expect(page.getByTestId('visual-node-scheduler-sched_cpu_1')).toBeVisible();
    await expect(page.locator('.visual-link path')).toHaveCount(1);

    await page.getByTestId('visual-generated-details').locator('summary').click();
    const preview = page.getByTestId('visual-preview');
    await expect(preview).toContainText('Type => Fixed_Priority');
    await expect(preview).toContainText('Type => Fixed_Priority_Policy');
    await expect(preview).toContainText('Preassigned => YES');
    await expect(preview).toContainText('Type => Activity');
    await expect(page.getByTestId('visual-utilization')).toContainText('50.00 %');

    // Drag a node and check inline validation appears in Problems, disabling Run.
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
    await expect(page.getByTestId('toolbar-run')).toBeDisabled();
    await expect(page.getByTestId('dock-tab-problems')).toContainText('1');
    await page.click('[data-testid="dock-tab-problems"]');
    await expect(
      page.getByTestId('problem-row').filter({ hasText: 'visual_model' }).filter({ hasText: 'Processor' }),
    ).toHaveCount(1);
    await page.getByTestId('prop-processor-name').fill('cpu_1');
    await expect(page.getByTestId('toolbar-run')).toBeEnabled();

    await page.click('[data-testid="add-processor-button"]');
    await expect(page.getByTestId('visual-node-processor-cpu_2')).toBeVisible();
    await expect(page.getByTestId('prop-processor-name')).toHaveValue('cpu_2');
    await page.click('[data-testid="prop-delete-button"]');
    await expect(page.getByTestId('visual-node-processor-cpu_2')).toHaveCount(0);

    // Servers page: preassigned and RM priorities.
    await page.click('[data-testid="visual-tab-servers"]');
    await expect(page.getByTestId('visual-node-server-sensor_server')).toBeVisible();
    await page.getByTestId('visual-node-server-sensor_server').click();
    await expect(page.getByTestId('prop-server-preassigned')).toHaveValue('yes');
    await page.click('[data-testid="dock-tab-problems"]');
    await expect(
      page.getByTestId('problem-row').filter({ hasText: 'visual_model' }).filter({ hasText: 'All tasks are Fixed' }),
    ).toHaveCount(1);
    await page.getByTestId('prop-server-preassigned').selectOption('no');
    await expect(preview).toContainText('Preassigned => NO');
    await expect(
      page.getByTestId('problem-row').filter({ hasText: 'visual_model' }).filter({ hasText: 'All tasks are Fixed' }),
    ).toHaveCount(0);
    await page.getByTestId('prop-server-priority').fill('9');
    await page.click('[data-testid="rm-priorities-button"]');
    await expect(page.getByTestId('prop-server-priority')).toHaveValue('3');

    // Shared resources and operations.
    await page.click('[data-testid="visual-tab-shared"]');
    await page.click('[data-testid="add-shared-button"]');
    await expect(page.getByTestId('visual-node-shared-data_1')).toBeVisible();
    await page.getByTestId('prop-shared-name').fill('data_bus');
    await expect(page.getByTestId('visual-node-shared-data_bus')).toBeVisible();
    await expect(preview).toContainText('Type => Immediate_Ceiling_Resource');

    await page.click('[data-testid="visual-tab-operations"]');
    await page.getByTestId('visual-node-operation-sensor_op').click();
    await page.getByTestId('visual-properties').getByText('data_bus').click();
    await expect(preview).toContainText('Shared_Resources_List => (data_bus)');
    await page.click('[data-testid="add-simple-operation-button"]');
    await expect(page.getByTestId('prop-operation-name')).toHaveValue('operation_1');
    await page.getByTestId('prop-operation-execution').fill('2');
    await page.click('[data-testid="prop-delete-button"]');
    await expect(page.getByTestId('visual-node-operation-operation_1')).toHaveCount(0);
    await page.click('[data-testid="visual-tab-shared"]');
    await page.getByTestId('visual-node-shared-data_bus').click();
    await page.click('[data-testid="prop-delete-button"]');

    // Transactions page and flow inspector.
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

    // Switching the scheduler to EDF converts its servers and deadlines.
    await page.click('[data-testid="visual-tab-resources"]');
    await page.getByTestId('visual-node-scheduler-sched_cpu_1').click();
    await page.selectOption('[data-testid="prop-scheduler-policy"]', 'edf');
    await expect(preview).toContainText('Type => EDF,');
    await expect(preview).toContainText('Type => EDF_Policy');
    await expect(preview).not.toContainText('The_Priority');
    await expect(preview).toContainText('Deadline => 10.00');

    await openPage(page, 'analysis');
    await runTool(page, 'edf_monoprocessor');
    await expect(page.getByTestId('result-status-badge')).toContainText('Schedulable');

    // Text page is a read-only preview; Convert to text is explicit and one-way.
    await openPage(page, 'text');
    await expect(page.getByTestId('text-preview-notice')).toBeVisible();
    await expect(page.locator('.cm-content')).toBeVisible();
    await page.click('[data-testid="convert-to-text-button"]');
    await expect(page.getByTestId('case-kind-badge')).toContainText('Text model');
    await expect(page.getByTestId('page-tab-text')).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(page.getByTestId('text-preview-notice')).toHaveCount(0);

    // History contains the pre-conversion snapshot.
    await page.click('[data-testid="dock-tab-history"]');
    await expect(page.getByTestId('history-snapshot-row').first()).toContainText(
      'visual_model',
    );
    await expect(
      page.getByTestId('history-snapshot-row').filter({ hasText: 'convert' }),
    ).toHaveCount(1);

    await openPage(page, 'visual');
    await expect(page.getByTestId('visual-unavailable-panel')).toBeVisible();
    await expect(page.getByTestId('structure-summary')).toContainText('Transactions: 3');

    // Blank text case opens in Text and cannot run while empty.
    await page.click('[data-testid="toolbar-new-text"]');
    await expect(page.getByTestId('case-name-input')).toHaveValue('new_model');
    await expect(page.getByTestId('page-tab-text')).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(page.getByTestId('text-editor')).toBeVisible();
    await expect(page.getByTestId('toolbar-run')).toBeDisabled();
    expect(errors).toEqual([]);
  });

  test('Cases context menu, rename, duplicate, delete undo, filter and preferences', async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await page.goto(APP_URL);
    await waitForSeededCases(page);

    const row = caseRow(page, 'single_processor_example');
    const id = await row.getAttribute('data-case-id');
    expect(id).toBeTruthy();

    // Right-click opens the context menu.
    await row.locator('.explorer-row-main').click({ button: 'right' });
    await expect(page.getByRole('menuitem', { name: 'Duplicate' })).toBeVisible();
    await page.keyboard.press('Escape');

    // Rename the active case from its context/menu button.
    await page.getByTestId(`case-menu-button-${id}`).click();
    await page.getByRole('menuitem', { name: 'Rename' }).click();
    const renameInput = page.getByTestId('rename-case-input');
    await renameInput.fill('renamed_case');
    await renameInput.press('Enter');
    await expect(caseRow(page, 'renamed_case')).toBeVisible();
    await expect(page.getByTestId('case-name-input')).toHaveValue('renamed_case');

    // Duplicate.
    await page.getByTestId(`case-menu-button-${id}`).click();
    await page.getByRole('menuitem', { name: 'Duplicate' }).click();
    await expect(page.getByTestId('case-item')).toHaveCount(SEEDED_CASES + 1);
    await expect(caseRow(page, 'renamed_case (copy)')).toBeVisible();

    // Download from the row menu.
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      (async () => {
        await page.getByTestId(`case-menu-button-${id}`).click();
        await page.getByRole('menuitem', { name: 'Download .txt' }).click();
      })(),
    ]);
    expect(download.suggestedFilename()).toBe('renamed_case.txt');

    // Delete the duplicate and Undo.
    const copyRow = caseRow(page, 'renamed_case (copy)');
    const copyId = await copyRow.getAttribute('data-case-id');
    await page.getByTestId(`case-menu-button-${copyId}`).click();
    await page.getByRole('menuitem', { name: 'Delete' }).click();
    await expect(page.getByTestId('case-item')).toHaveCount(SEEDED_CASES);
    await expect(page.getByTestId('toast')).toContainText('Deleted');
    await page.getByTestId('toast-action').click();
    await expect(page.getByTestId('case-item')).toHaveCount(SEEDED_CASES + 1);

    // Filter.
    await page.getByTestId('explorer-search-input').fill('caseva');
    const filteredCount = await page.getByTestId('case-item').count();
    expect(filteredCount).toBeGreaterThan(0);
    expect(filteredCount).toBeLessThan(SEEDED_CASES + 1);
    await page.getByTestId('explorer-search-input').fill('does_not_exist');
    await expect(page.getByTestId('case-item')).toHaveCount(0);
    await page.getByTestId('explorer-search-input').fill('');
    await expect(page.getByTestId('case-item')).toHaveCount(SEEDED_CASES + 1);

    // Preferences dialog sets global defaults for new cases.
    await page.click('[data-testid="preferences-button"]');
    await expect(page.getByTestId('preferences-dialog')).toBeVisible();
    await page.selectOption('[data-testid="pref-theme"]', 'dark');
    await page.selectOption('[data-testid="pref-tool"]', 'holistic');
    await page.click('[data-testid="preferences-save"]');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.click('[data-testid="toolbar-new-text"]');
    await expect(page.getByTestId('case-name-input')).toHaveValue('new_model');
    await openPage(page, 'analysis');
    await ensureConfigVisible(page);
    await expect(page.getByTestId('tool-select')).toHaveValue('holistic');
    await page.click('[data-testid="dock-tab-log"]');
    await expect(page.getByTestId('log-table')).toContainText('Preferences saved');
    expect(errors).toEqual([]);
  });

  test('analysis configuration, assignment diff, save assigned case and no-change state', async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await page.goto(APP_URL);
    await waitForSeededCases(page);

    await openCase(page, 'caseva_example');
    await openPage(page, 'analysis');
    await ensureConfigVisible(page);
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
    await page.click('[data-testid="run-button"]');
    await waitForRunToFinish(page);

    await expect(page.getByTestId('result-status-badge')).toContainText('Schedulable');
    await expect(page.getByTestId('result-metric-assignment')).toContainText('Parameters changed');
    await page.click('[data-testid="result-tab-assignment"]');
    await expect(page.getByTestId('assigned-params-table').locator('tbody tr')).toHaveCount(5);
    await expect(page.getByTestId('assignment-changed')).toBeVisible();
    await expect(page.getByTestId('assignment-diff-table').locator('.diff-changed-row').first()).toBeVisible();

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.click('[data-testid="export-assigned-button"]'),
    ]);
    expect(download.suggestedFilename()).toBe('caseva_example-assigned.txt');

    await page.getByTestId('assigned-model-details').locator('summary').click();
    await expect(page.getByTestId('assigned-model-output')).toContainText('Fixed_Priority_Policy');

    await page.click('[data-testid="save-assigned-system-button"]');
    await expect(page.getByTestId('case-name-input')).toHaveValue(
      'caseva_example (assigned)',
    );
    await expect(page.getByTestId('case-item')).toHaveCount(SEEDED_CASES + 1);
    await page.click('[data-testid="dock-tab-log"]');
    await expect(page.getByTestId('log-table')).toContainText(
      'caseva_example (assigned)',
    );

    // Assignment on the all-fixed visual starter: no parameters changed.
    const starterRow = caseRow(page, 'single_processor_example');
    await starterRow.locator('.explorer-row-main').dblclick();
    await expect(page.getByTestId('case-name-input')).toHaveValue(
      'single_processor_example',
    );
    await openPage(page, 'analysis');
    await ensureConfigVisible(page);
    await page.selectOption('[data-testid="tool-select"]', 'holistic');
    await page.check('[data-testid="opt-assign"]');
    await page.selectOption('[data-testid="technique-select"]', 'annealing');
    await page.click('[data-testid="run-button"]');
    await waitForRunToFinish(page);
    await expect(page.getByTestId('result-status-badge')).toContainText('Schedulable');
    await expect(page.getByTestId('overview-assignment-no-change')).toContainText(
      'No parameters changed',
    );
    await page.click('[data-testid="result-tab-assignment"]');
    await expect(page.getByTestId('assignment-no-change')).toContainText(
      'No parameters changed',
    );
    expect(errors).toEqual([]);
  });

  test('History dock: view, restore copy, prefs isolation, pin, export/import, delete, rerun, manual snapshot', async ({
    page,
    browser,
  }) => {
    const errors = trackErrors(page);
    await page.goto(APP_URL);
    await waitForSeededCases(page);

    await openCase(page, 'e1');
    await runTool(page, 'default');
    await expect(page.getByTestId('result-status-badge')).toContainText('Schedulable');

    // Validation does not create a snapshot.
    await page.click('[data-testid="toolbar-validate"]');
    await waitForRunToFinish(page);
    await expect(page.getByTestId('result-status-badge')).toContainText('Valid syntax');

    await page.click('[data-testid="dock-tab-history"]');
    await expect(page.getByTestId('history-snapshot-row')).toHaveCount(1);
    await expect(page.getByTestId('history-snapshot-row').first()).toContainText('e1');
    await page.click('[data-testid="snapshot-view-button"]');
    const snapshotModal = page.getByTestId('snapshot-detail-modal');
    await expect(snapshotModal).toBeVisible();
    await snapshotModal.getByTestId('result-mode-text').click();
    await expect(snapshotModal).toContainText('Final analysis status: DONE');
    await snapshotModal.getByTestId('snapshot-modal-close').click();
    await expect(page.getByTestId('snapshot-detail-modal')).toHaveCount(0);

    const prefsBefore = await page.evaluate(() => localStorage.getItem('mast-web.prefs'));
    await page.click('[data-testid="snapshot-restore-button"]');
    await expect(page.getByTestId('case-name-input')).toHaveValue('e1 (copy)');
    await expect(page.getByTestId('result-status-badge')).toContainText('Schedulable');
    await expect(caseRow(page, 'e1 (copy)')).toBeVisible();
    const prefsAfter = await page.evaluate(() => localStorage.getItem('mast-web.prefs'));
    expect(prefsAfter).toBe(prefsBefore);

    // Back to e1: create a second snapshot with another tool.
    await openCase(page, 'e1');
    await openPage(page, 'analysis');
    await ensureConfigVisible(page);
    await page.selectOption('[data-testid="tool-select"]', 'edf_monoprocessor');
    await page.click('[data-testid="run-button"]');
    await waitForRunToFinish(page);
    await expect(page.getByTestId('result-status-badge')).toContainText('Schedulable');

    await page.click('[data-testid="dock-tab-history"]');
    await page.check('[data-testid="history-show-all"]');
    await expect(page.getByTestId('history-snapshot-row')).toHaveCount(2);

    // Pin a snapshot.
    await page.getByTestId('snapshot-pin-button').first().click();
    await expect(page.getByTestId('history-runs-list')).toContainText('Pinned');

    // Manual model snapshot.
    await page.click('[data-testid="toolbar-snapshot"]');
    await expect(page.getByTestId('history-snapshot-row')).toHaveCount(3);
    const manualRow = page
      .getByTestId('history-snapshot-row')
      .filter({ hasText: 'manual' });
    await expect(manualRow).toContainText('Model snapshot');
    await manualRow.getByTestId('snapshot-view-button').click();
    await expect(page.getByTestId('snapshot-model-view')).toBeVisible();
    await expect(page.getByTestId('snapshot-model-view')).toContainText('Transaction (');
    await page.click('[data-testid="snapshot-modal-close"]');

    // Export workspace JSON (v2 schema with cases + snapshots).
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      (async () => {
        await page.click('[data-testid="menu-file"]');
        await page.click('[data-testid="menu-export-workspace"]');
      })(),
    ]);
    expect(download.suggestedFilename()).toMatch(
      /^mast-web-workspace-\d{4}-\d{2}-\d{2}\.json$/,
    );
    const exportPath = await download.path();
    const fs = await import('node:fs');
    const exported = JSON.parse(fs.readFileSync(exportPath!, 'utf8'));
    expect(exported.app).toBe('MAST-web');
    expect(exported.version).toBe(2);
    expect(exported.systems.length).toBeGreaterThanOrEqual(SEEDED_CASES + 1);
    expect(exported.snapshots).toHaveLength(3);
    expect(exported.snapshots[0].schemaVersion).toBe(2);
    expect(exported.snapshots[0].outcome.stdout).toBeDefined();

    // Import workspace into a fresh context.
    const context = await browser.newContext();
    const freshPage = await context.newPage();
    await freshPage.goto(APP_URL);
    await expect(freshPage.getByTestId('case-item')).toHaveCount(SEEDED_CASES, {
      timeout: 15_000,
    });
    await freshPage
      .locator('input[aria-label="Import workspace JSON"]')
      .setInputFiles(exportPath!);
    await expect(freshPage.getByTestId('case-item')).toHaveCount(
      SEEDED_CASES + exported.systems.length,
    );
    await freshPage.click('[data-testid="dock-tab-log"]');
    await expect(freshPage.getByTestId('log-table')).toContainText('Imported workspace');
    await context.close();

    // Delete a snapshot.
    const beforeDelete = await page.getByTestId('history-snapshot-row').count();
    await page.getByTestId('snapshot-delete-button').first().click();
    await expect(page.getByTestId('history-snapshot-row')).toHaveCount(beforeDelete - 1);

    // Run again from a snapshot creates a new case and a new snapshot.
    await page.click('[data-testid="dock-tab-history"]');
    await page.getByTestId('snapshot-rerun-button').first().click();
    await waitForRunToFinish(page);
    await expect(page.getByTestId('result-status-badge')).toContainText('Schedulable');
    await expect(page.getByTestId('case-name-input')).toHaveValue(/copy/);
    expect(errors).toEqual([]);
  });

  test('stale results label after model/config changes and Run again', async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await page.goto(APP_URL);
    await waitForSeededCases(page);

    await openPage(page, 'analysis');
    await ensureConfigVisible(page);
    await page.click('[data-testid="run-button"]');
    await waitForRunToFinish(page);
    await expect(page.getByTestId('result-status-badge')).toContainText('Schedulable');
    await expect(page.getByTestId('results-stale-banner')).toHaveCount(0);

    await openPage(page, 'visual');
    await page.click('[data-testid="visual-tab-transactions"]');
    await page.getByTestId('visual-node-transaction-sensor').click();
    await page.getByTestId('tx-external-period-0').fill('11');
    await openPage(page, 'analysis');
    await expect(page.getByTestId('results-stale-banner')).toContainText(
      'Results from an earlier version',
    );
    await expect(page.getByTestId('result-verdict')).toBeVisible();

    await page.click('[data-testid="rerun-button"]');
    await waitForRunToFinish(page);
    await expect(page.getByTestId('results-stale-banner')).toHaveCount(0);
    await expect(page.getByTestId('result-status-badge')).toContainText('Schedulable');

    await ensureConfigVisible(page);
    await page.selectOption('[data-testid="tool-select"]', 'holistic');
    await expect(page.getByTestId('results-stale-banner')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('migrates IndexedDB v1 data and legacy Spanish draft enum values', async ({
    page,
    context,
  }) => {
    const errors = trackErrors(page);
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
              stdout:
                'MAST Version: 1.7.0.1\nThe system is schedulable\nFinal analysis status: DONE\n',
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
    await expect(page.getByTestId('case-item')).toHaveCount(SEEDED_CASES + 1, {
      timeout: 15_000,
    });
    await expect(caseRow(page, 'legacy_model')).toBeVisible();

    const dbInfo = await page.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open('mast-web');
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      const names = Array.from(db.objectStoreNames);
      const version = db.version;
      const systems = await new Promise<Array<{ id: string; name: string }>>(
        (resolve, reject) => {
          const tx = db.transaction('systems', 'readonly');
          const req = tx.objectStore('systems').getAll();
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error);
        },
      );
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
    const legacy = dbInfo.systems.find((item) => item.name === 'legacy_model');
    expect(legacy).toBeTruthy();
    expect(legacy!.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );
    expect(dbInfo.snapshots[0].systemId).toBe(legacy!.id);

    // History shows the migrated snapshot when all cases are shown.
    await page.click('[data-testid="dock-tab-history"]');
    await page.check('[data-testid="history-show-all"]');
    await expect(page.getByTestId('history-snapshot-row')).toHaveCount(1);
    await expect(page.getByTestId('history-snapshot-row')).toContainText('legacy_model');
    expect(errors).toEqual([]);
  });

  test('blocked IndexedDB upgrade shows a visible close-other-tabs message', async ({
    page,
    context,
  }) => {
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
  test('cancels validation and analysis runs and does not snapshot cancellations', async ({
    browser,
  }) => {
    const context = await browser.newContext({ serviceWorkers: 'block' });
    const page = await context.newPage();
    await page.route('**/mast_analysis.wasm', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 5000));
      await route.continue();
    });
    await page.goto(APP_URL);
    await waitForSeededCases(page);
    await page.click('[data-testid="toolbar-validate"]');
    await expect(page.getByTestId('result-status-badge')).toContainText('Running');
    await expect(page.getByTestId('toolbar-stop')).toBeEnabled();
    await expect(page.locator('.running-card')).toContainText('Elapsed time');
    await page.click('[data-testid="toolbar-stop"]');
    await waitForRunToFinish(page);
    await expect(page.getByTestId('result-status-badge')).toContainText('Cancelled');
    await expect(page.getByTestId('result-error')).toContainText('Run cancelled');
    await page.click('[data-testid="dock-tab-history"]');
    await expect(page.getByTestId('history-snapshot-row')).toHaveCount(0);
    await context.close();

    const context2 = await browser.newContext({ serviceWorkers: 'block' });
    const page2 = await context2.newPage();
    await page2.route('**/mast_analysis.wasm', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 5000));
      await route.continue();
    });
    await page2.goto(APP_URL);
    await waitForSeededCases(page2);
    await page2.click('[data-testid="toolbar-run"]');
    await expect(page2.getByTestId('result-status-badge')).toContainText('Running');
    await page2.click('[data-testid="toolbar-stop"]');
    await waitForRunToFinish(page2);
    await expect(page2.getByTestId('result-status-badge')).toContainText('Cancelled');
    await page2.click('[data-testid="dock-tab-history"]');
    await expect(page2.getByTestId('history-snapshot-row')).toHaveCount(0);
    await context2.close();
  });

  test('works offline after the first load with the service worker', async ({
    page,
    context,
  }) => {
    await page.goto(APP_URL, { waitUntil: 'networkidle' });
    await waitForSeededCases(page);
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
    await expect(page.getByTestId('case-item').first()).toBeAttached();
    const row = caseRow(page, 'caseva_example');
    await expect(row).toBeVisible();
    await row.locator('.explorer-row-main').dblclick();
    await expect(page.getByTestId('case-name-input')).toHaveValue('caseva_example');
    await runTool(page, 'classic_rm');
    await expect(page.getByTestId('result-status-badge')).toContainText('Schedulable');
    await expect(page.getByTestId('result-metric-utilization')).toContainText('51.84%');
  });
});

test.describe('Responsive design', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('mobile workbench: drawer Cases view, editor pages, analysis and no overflow', async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await page.goto(APP_URL);
    await expect(page.getByTestId('case-name-input')).toHaveValue(
      'single_processor_example',
      { timeout: 15_000 },
    );
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);

    await page.getByTestId('toolbar-cases-toggle').click();
    await expect(page.getByTestId('explorer')).toBeVisible();
    const row = caseRow(page, 'caseva_example');
    await row.locator('.explorer-row-main').dblclick();
    await expect(page.getByTestId('case-name-input')).toHaveValue('caseva_example');
    await expect(page.getByTestId('explorer')).not.toBeVisible();

    await page.click('[data-testid="page-tab-analysis"]');
    await ensureConfigVisible(page);
    await page.selectOption('[data-testid="tool-select"]', 'classic_rm');
    await page.click('[data-testid="run-button"]');
    await waitForRunToFinish(page);
    await expect(page.getByTestId('result-status-badge')).toContainText('Schedulable');
    await expect(page.getByTestId('result-verdict')).toContainText('Schedulable');
    await expect(page.getByTestId('result-metric-utilization')).toContainText('51.84%');

    await page.click('[data-testid="result-tab-flows"]');
    await expect(page.getByTestId('flow-card').first()).toBeVisible();
    const overflowAfter = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflowAfter).toBeLessThanOrEqual(1);
    expect(errors).toEqual([]);
  });
});
