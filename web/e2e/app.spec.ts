import { expect, test, type Page } from '@playwright/test';

const APP_URL = '/MAST-web/';
const SEEDED_CASES = 40;
const EXAMPLE_CATEGORIES = [
  'templates',
  'fixed-priority',
  'edf',
  'scheduling-servers',
  'shared-resources',
  'non-preemptive',
  'multiprocessor',
  'distributed',
  'timing-handlers',
  'large-models',
];

function caseRow(page: Page, name: string) {
  const escaped = name.replace(/"/g, '\\"');
  return page.locator(`[data-testid="case-item"][data-case-name="${escaped}"]`);
}

async function expandAllExampleDirs(page: Page): Promise<void> {
  const rootToggle = page.getByTestId('example-dir-toggle-root');
  if ((await rootToggle.getAttribute('aria-expanded')) === 'false') {
    await rootToggle.click();
  }
  for (const category of EXAMPLE_CATEGORIES) {
    const toggle = page.getByTestId(`example-dir-toggle-${category}`);
    if ((await toggle.getAttribute('aria-expanded')) === 'false') {
      await toggle.click();
    }
  }
}

async function waitForSeededCases(
  page: Page,
  options: { expandExamples?: boolean } = {},
): Promise<void> {
  const { expandExamples = true } = options;
  await expect(page.getByTestId('examples-directory')).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.getByTestId('example-dir-toggle-root')).toHaveAttribute(
    'aria-expanded',
    'true',
  );
  await expect(
    page.getByTestId('example-dir-toggle-root').locator('.count-pill'),
  ).toHaveText(String(SEEDED_CASES));
  await expect(page.getByTestId('status-active-case')).toContainText(
    'single_processor_example',
  );
  if (!expandExamples) return;
  await expandAllExampleDirs(page);
  await expect(page.getByTestId('case-item')).toHaveCount(SEEDED_CASES);
}

async function openCase(page: Page, name: string): Promise<void> {
  const row = caseRow(page, name);
  await expect(row).toBeVisible();
  await row.locator('.explorer-row-main').click();
  await expect(row).toHaveClass(/selected/);
  await row.locator('.explorer-row-main').dblclick();
  await expect(page.getByTestId('status-active-case')).toContainText(name);
  await expect(row).toHaveClass(/open/);
}

async function openPage(
  page: Page,
  pageName: 'visual' | 'simple' | 'text' | 'analysis' | 'timeline',
): Promise<void> {
  await page.getByTestId(`page-tab-${pageName}`).click();
  await expect(page.getByTestId(`page-tab-${pageName}`)).toHaveAttribute(
    'aria-selected',
    'true',
  );
}

async function editorText(page: Page): Promise<string> {
  const content = page.locator('.cm-content');
  await expect(content).toBeVisible();
  return content.evaluate((el) => {
    const tile = (
      el as unknown as {
        cmTile?: { view?: { state?: { doc?: { toString(): string } } } };
      }
    ).cmTile;
    const raw = tile?.view?.state?.doc?.toString() ?? (el as HTMLElement).innerText;
    return raw.replace(/\s+/g, ' ').trim();
  });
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
        '[data-testid="run-button"]',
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

async function saveSnapshotViaMenu(page: Page): Promise<void> {
  await page.click('[data-testid="menu-file"]');
  await page.click('[data-testid="menu-save-snapshot"]');
}

async function validateViaMenu(page: Page): Promise<void> {
  await page.click('[data-testid="menu-analysis"]');
  await page.click('[data-testid="menu-validate"]');
}

async function runViaMenu(page: Page): Promise<void> {
  await page.click('[data-testid="menu-analysis"]');
  await page.click('[data-testid="menu-run"]');
}

async function stopViaMenu(page: Page): Promise<void> {
  await page.click('[data-testid="menu-analysis"]');
  await page.click('[data-testid="menu-stop"]');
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

    await expect(page.getByTestId('connection-chip')).toHaveCount(0);
    await expect(page.getByTestId('case-item')).toHaveCount(SEEDED_CASES);

    // Single click selects; double-click opens the case as an editor tab.
    const casevaRow = caseRow(page, 'caseva_example');
    await casevaRow.locator('.explorer-row-main').click();
    await expect(casevaRow).toHaveClass(/selected/);
    await expect(page.getByTestId('status-active-case')).toContainText(
      'single_processor_example',
    );
    await casevaRow.locator('.explorer-row-main').dblclick();
    await expect(page.getByTestId('status-active-case')).toContainText('caseva_example');
    await expect(page.getByTestId('editor-tab')).toHaveCount(2);
    // Built-in examples open in the graphical Visual editor by default.
    await expect(page.getByTestId('page-tab-visual')).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(
      page.locator('[data-testid="visual-editor"] [data-node-kind="processor"]').first(),
    ).toBeVisible();
    await openPage(page, 'text');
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
    await page.getByTestId('result-metric-utilization').click();
    const utilizationModal = page.getByTestId('utilization-details-modal');
    await expect(utilizationModal).toBeVisible();
    await expect(page.getByTestId('utilization-summary')).toContainText('Average');
    await expect(page.getByTestId('utilization-min')).toHaveText('51.84%');
    await expect(page.getByTestId('utilization-max')).toHaveText('51.84%');
    await expect(page.getByTestId('utilization-processor-table')).toContainText(
      'processor_1',
    );
    await page.getByTestId('utilization-details-close').click();
    await expect(utilizationModal).toHaveCount(0);
    await expect(page.getByTestId('resources-table').locator('tbody tr')).toHaveCount(1);

    // Visual result presentation: global, processor, transaction tree and flat tasks.
    await expect(page.getByTestId('result-mode-visual')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('analysis-global')).toBeVisible();
    await expect(page.getByTestId('analysis-processors')).toContainText('Processors');
    await expect(page.getByTestId('analysis-processors')).toBeVisible();
    await expect(page.getByTestId('analysis-transactions')).toContainText(
      'Transactions',
    );
    await expect(
      page.locator('[data-testid="analysis-transactions"] .analysis-tree-item'),
    ).toHaveCount(5);
    await expect(page.getByTestId('tasks-flat-table').locator('tbody tr')).toHaveCount(5);
    await expect(page.getByTestId('tasks-flat-table')).toContainText('servo_control');
    await expect(page.getByTestId('tasks-flat-table')).toContainText('1502.00');
    // Transactions expand as a tree to their tasks and timing details.
    await expect(page.getByTestId('analysis-transaction-tasks-0')).toHaveCount(0);
    await page.getByTestId('analysis-transaction-toggle-0').click();
    const firstTx = page.getByTestId('analysis-transaction-tasks-0');
    await expect(firstTx).toBeVisible();
    await expect(firstTx.getByTestId('transaction-tasks-table-0')).toBeVisible();
    await expect(firstTx.getByTestId('transaction-tasks-table-0')).toContainText('Task');
    await expect(firstTx.getByTestId('transaction-tasks-table-0')).toContainText('WCRT');
    await expect(firstTx.getByTestId('transaction-tasks-table-0')).toContainText('Deadline');
    await expect(firstTx.getByTestId('transaction-tasks-table-0')).toContainText('Status');

    await expect(page.getByTestId('assignment-empty')).toContainText('No assignment ran');
    // Results are always visible (no collapsible header) and vertically resizable.
    await expect(page.getByTestId('results-panel-toggle')).toHaveCount(0);
    await expect(page.getByTestId('results-panel-head')).toHaveCount(0);
    await expect(page.getByTestId('results-panel-body')).toBeVisible();
    const resultsPanel = page.getByTestId('results-panel');
    const resultsResizer = page.getByTestId('results-panel-resizer');
    await expect(resultsResizer).toBeVisible();
    const panelBefore = await resultsPanel.boundingBox();
    const resizerBox = await resultsResizer.boundingBox();
    expect(panelBefore && resizerBox).toBeTruthy();
    await page.mouse.move(
      resizerBox!.x + resizerBox!.width / 2,
      resizerBox!.y + resizerBox!.height / 2,
    );
    await page.mouse.down();
    await page.mouse.move(
      resizerBox!.x + resizerBox!.width / 2,
      resizerBox!.y + resizerBox!.height / 2 - 40,
      { steps: 5 },
    );
    await page.mouse.up();
    const panelAfter = await resultsPanel.boundingBox();
    expect(panelAfter!.height).toBeLessThan(panelBefore!.height - 15);
    const resizerBack = await resultsResizer.boundingBox();
    await page.mouse.move(
      resizerBack!.x + resizerBack!.width / 2,
      resizerBack!.y + resizerBack!.height / 2,
    );
    await page.mouse.down();
    await page.mouse.move(
      resizerBack!.x + resizerBack!.width / 2,
      resizerBack!.y + resizerBack!.height / 2 + 300,
      { steps: 5 },
    );
    await page.mouse.up();
    const panelRestored = await resultsPanel.boundingBox();
    expect(panelRestored!.height).toBeGreaterThan(panelAfter!.height + 15);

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
      (async () => {
        await page.click('[data-testid="menu-file"]');
        await page.click('[data-testid="menu-download-txt"]');
      })(),
    ]);
    expect(caseDownload.suggestedFilename()).toBe('caseva_example.txt');

    // Download every Systems explorer model as a single ZIP archive.
    const [zipDownload] = await Promise.all([
      page.waitForEvent('download'),
      (async () => {
        await page.click('[data-testid="menu-file"]');
        await page.click('[data-testid="menu-download-all-zip"]');
      })(),
    ]);
    expect(zipDownload.suggestedFilename()).toMatch(
      /^mast-web-systems-\d{4}-\d{2}-\d{2}\.zip$/,
    );
    const zipBytes = fs.readFileSync((await zipDownload.path())!);
    expect(zipBytes.subarray(0, 4).toString('latin1')).toBe('PK\x03\x04');
    expect(zipBytes.includes(Buffer.from('caseva_example.txt'))).toBe(true);

    // Options and validation on the same case.
    await page.click('[data-testid="result-mode-visual"]');
    await ensureConfigVisible(page);
    await page.check('[data-testid="opt-slacks"]');
    await page.click('[data-testid="run-button"]');
    await waitForRunToFinish(page);
    await expect(page.getByTestId('result-metric-slack')).toContainText('%');

    await validateViaMenu(page);
    await waitForRunToFinish(page);
    await expect(page.getByTestId('result-status-badge')).toContainText('Valid syntax');
    await page.click('[data-testid="result-mode-visual"]');
    await expect(page.getByTestId('result-visual-view')).toContainText('The model is valid');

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
    await expect(page.getByTestId('status-active-case')).toContainText('roto');
    await expect(page.getByTestId('case-item')).toHaveCount(SEEDED_CASES + 1);
    await openPage(page, 'text');
    await validateViaMenu(page);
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
    await expect(
      page.locator('[data-testid="analysis-transactions"] .analysis-tree-item'),
    ).toHaveCount(3);
    await expect(page.getByTestId('tasks-flat-table').locator('tbody tr')).toHaveCount(3);

    // Problems are scoped to the open system: another system's problems are hidden.
    await openCase(page, 'edf_example');
    await page.click('[data-testid="dock-tab-problems"]');
    await expect(page.getByTestId('problem-row')).toHaveCount(0);
    await expect(page.getByTestId('problems-empty')).toBeVisible();
    // Reopening e1 shows its restriction problem, but not roto's parse error.
    await openCase(page, 'e1');
    await page.click('[data-testid="dock-tab-problems"]');
    await expect(
      page.getByTestId('problem-row').filter({ hasText: 'Fixed_Priority_Only' }),
    ).toHaveCount(1);
    await expect(problemsTable).not.toContainText('roto');
    await page.click('[data-testid="problems-filter-errors"]');
    await expect(page.getByTestId('problem-row').first()).toBeVisible();
    await expect(page.getByTestId('problems-filter-errors')).toHaveClass(/active/);
    expect(errors).toEqual([]);
  });

  test('new system starts empty and visual edits regenerate text automatically', async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await page.goto(APP_URL);
    await waitForSeededCases(page);

    await page.click('[data-testid="new-case-button"]');
    await expect(page.getByTestId('status-active-case')).toContainText('system');
    await expect(page.getByTestId('page-tab-visual')).toHaveAttribute(
      'aria-selected',
      'true',
    );
    // Empty system: no prebuilt visual objects and empty text.
    await expect(
      page.locator('[data-testid="visual-editor"] [data-node-kind]'),
    ).toHaveCount(0);
    await expect(page.getByTestId('add-processor-button')).toBeEnabled();
    await expect(page.getByTestId('save-visual-button')).toBeDisabled();
    await expect(page.getByTestId('discard-visual-button')).toBeDisabled();
    await openPage(page, 'text');
    await expect(page.locator('.cm-content')).toHaveText('');
    await expect(page.getByTestId('save-text-button')).toBeDisabled();
    await expect(page.getByTestId('discard-text-button')).toBeDisabled();
    await expect(page.getByTestId('text-save-error')).toHaveCount(0);

    // Adding something in the visual editor regenerates the text automatically
    // and marks the system as edited in both editors.
    await openPage(page, 'visual');
    await page.click('[data-testid="add-processor-button"]');
    await expect(page.getByTestId('visual-node-processor-cpu_1')).toBeVisible();
    await expect(page.getByTestId('save-visual-button')).toBeEnabled();
    await expect(page.getByTestId('discard-visual-button')).toBeEnabled();
    await openPage(page, 'text');
    await expect(page.locator('.cm-content')).toContainText('Name => cpu_1');
    await expect(page.getByTestId('save-text-button')).toBeEnabled();
    await expect(page.getByTestId('discard-text-button')).toBeEnabled();
    await expect(page.getByTestId('text-dirty-label')).toBeVisible();

    // Discard returns to the initial saved (empty) state.
    await page.getByTestId('discard-text-button').click();
    await expect(page.getByTestId('save-text-button')).toBeDisabled();
    await expect(page.getByTestId('discard-text-button')).toBeDisabled();
    await expect(page.getByTestId('text-dirty-label')).toHaveCount(0);
    await expect(page.locator('.cm-content')).toHaveText('');
    await openPage(page, 'visual');
    await expect(
      page.locator('[data-testid="visual-editor"] [data-node-kind]'),
    ).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('Save and Discard unsaved changes work in Visual and Text editors', async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await page.goto(APP_URL);
    await waitForSeededCases(page);
    await openPage(page, 'visual');

    // Same editor toolbar directly below the Visual/Text/Analysis tabs.
    await expect(page.getByTestId('visual-editor-toolbar')).toBeVisible();
    await expect(page.getByTestId('copy-mast-button')).toBeVisible();
    await expect(page.getByTestId('download-mast-button')).toBeVisible();
    const pageTabsBox = await page.locator('.case-page-tabs').boundingBox();
    const visualToolbarBox = await page
      .getByTestId('visual-editor-toolbar')
      .boundingBox();
    const notebookHeadBox = await page
      .locator('.visual-notebook-head')
      .boundingBox();
    expect(pageTabsBox && visualToolbarBox && notebookHeadBox).toBeTruthy();
    expect(visualToolbarBox!.y).toBeGreaterThanOrEqual(
      pageTabsBox!.y + pageTabsBox!.height - 1,
    );
    expect(notebookHeadBox!.y).toBeGreaterThanOrEqual(
      visualToolbarBox!.y + visualToolbarBox!.height - 1,
    );
    // Untouched built-in: both Save/Discard actions are disabled.
    await expect(page.getByTestId('save-visual-button')).toBeDisabled();
    await expect(page.getByTestId('discard-visual-button')).toBeDisabled();

    // Every Properties attribute has a compact ? help button with technical
    // info, shown in a portaled tooltip on hover.
    await page.getByTestId('visual-node-processor-cpu_1').locator('.visual-node-head').click();
    const processorFields = page.locator(
      '[data-testid="visual-properties"] .visual-field',
    );
    await expect(processorFields).toHaveCount(8);
    await expect(
      page.locator('[data-testid="visual-properties"] .visual-field .help-tip-button'),
    ).toHaveCount(8);
    const speedHelp = page.getByRole('button', { name: 'Speed factor help' });
    const speedHelpBox = await speedHelp.boundingBox();
    expect(speedHelpBox && speedHelpBox.width <= 14 && speedHelpBox.height <= 14).toBe(
      true,
    );
    await speedHelp.hover();
    const speedTooltip = page.locator('[role="tooltip"]');
    await expect(speedTooltip).toBeVisible();
    await expect(speedTooltip).toContainText('Speed_Factor');

    // Discard with no prior save restores the initial built-in state.
    await page.getByTestId('prop-processor-name').fill('draft_cpu');
    await expect(page.getByTestId('visual-node-processor-draft_cpu')).toBeVisible();
    await expect(page.getByTestId('save-visual-button')).toBeEnabled();
    await expect(page.getByTestId('discard-visual-button')).toBeEnabled();
    await page.getByTestId('discard-visual-button').click();
    await expect(page.getByTestId('visual-node-processor-cpu_1')).toBeVisible();
    await expect(page.getByTestId('visual-node-processor-draft_cpu')).toHaveCount(0);
    await expect(page.getByTestId('save-visual-button')).toBeDisabled();
    await expect(page.getByTestId('discard-visual-button')).toBeDisabled();
    await expect(page.getByTestId('status-save-state')).toContainText('Saved');

    // Save becomes the new baseline; later edits are discarded back to it.
    await page.getByTestId('visual-node-processor-cpu_1').locator('.visual-node-head').click();
    await page.getByTestId('prop-processor-name').fill('saved_cpu');
    await page.getByTestId('save-visual-button').click();
    await expect(page.getByTestId('save-visual-button')).toBeDisabled();
    await expect(page.getByTestId('discard-visual-button')).toBeDisabled();
    await expect(page.getByTestId('status-save-state')).toContainText('Saved');
    await expect(page.getByTestId('visual-node-processor-saved_cpu')).toBeVisible();

    await page.getByTestId('visual-node-processor-saved_cpu').locator('.visual-node-head').click();
    await page.getByTestId('prop-processor-name').fill('temporary_cpu');
    await expect(page.getByTestId('save-visual-button')).toBeEnabled();
    await page.getByTestId('discard-visual-button').click();
    await expect(page.getByTestId('visual-node-processor-saved_cpu')).toBeVisible();
    await expect(page.getByTestId('visual-node-processor-temporary_cpu')).toHaveCount(0);
    await expect(page.getByTestId('save-visual-button')).toBeDisabled();

    // Text editor shows the saved text and its own Discard button mirrors the
    // unsaved state, restoring the last saved model.
    await openPage(page, 'text');
    await expect(page.getByTestId('save-text-button')).toBeDisabled();
    await expect(page.getByTestId('discard-text-button')).toBeDisabled();
    const editor = page.locator('.cm-content');
    await editor.click();
    await editor.fill('Model ( Model_Name => unsaved_text );');
    await expect(page.getByTestId('save-text-button')).toBeEnabled();
    await expect(page.getByTestId('discard-text-button')).toBeEnabled();
    await expect(page.getByTestId('text-dirty-label')).toBeVisible();
    await page.getByTestId('discard-text-button').click();
    await expect(page.getByTestId('save-text-button')).toBeDisabled();
    await expect(page.getByTestId('discard-text-button')).toBeDisabled();
    await expect(page.getByTestId('text-dirty-label')).toHaveCount(0);
    const restoredText = await editorText(page);
    expect(restoredText).toContain('Name => saved_cpu');
    expect(restoredText).not.toContain('unsaved_text');
    await openPage(page, 'visual');
    await expect(page.getByTestId('visual-node-processor-saved_cpu')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('simple editor edits periodic tasks and shared resources on eligible systems', async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await page.goto(APP_URL);
    await waitForSeededCases(page);

    // Page tabs use the editor names; Visual editor has its own diagram icon.
    await expect(page.locator('.case-page-tab')).toHaveText([
      'Visual editor',
      'Simple editor',
      'Text editor',
      'Analysis',
      'Timeline',
    ]);
    await expect(page.getByTestId('page-tab-visual').locator('rect')).toHaveCount(3);
    // Analysis is styled like the other tabs; only its label text is green.
    const analysisTabStyle = await page
      .getByTestId('page-tab-analysis')
      .evaluate((el) => {
        const style = getComputedStyle(el);
        const probe = document.createElement('span');
        probe.style.color = 'var(--success)';
        document.body.appendChild(probe);
        const successColor = getComputedStyle(probe).color;
        probe.remove();
        return {
          color: style.color,
          successColor,
          marginLeft: style.marginLeft,
          backgroundColor: style.backgroundColor,
        };
      });
    expect(analysisTabStyle.color).toBe(analysisTabStyle.successColor);
    expect(analysisTabStyle.marginLeft).toBe('0px');
    expect(analysisTabStyle.backgroundColor).toBe('rgba(0, 0, 0, 0)');

    // single_processor_example is a uniprocessor system of independent
    // periodic tasks, so the Simple editor tab is enabled.
    const simpleTab = page.getByTestId('page-tab-simple');
    await expect(simpleTab).toBeEnabled();
    await simpleTab.click();
    await expect(page.getByTestId('simple-editor')).toBeVisible();
    await expect(page.getByTestId('save-simple-button')).toBeDisabled();
    await expect(page.getByTestId('discard-simple-button')).toBeDisabled();

    const taskBoxes = page.locator('.simple-task-box');
    await expect(taskBoxes).toHaveCount(3);
    await expect(taskBoxes.nth(0)).toContainText('sensor');
    await expect(taskBoxes.nth(1)).toContainText('control');
    await expect(taskBoxes.nth(2)).toContainText('logging');

    // Select a task rectangle: its properties open on the right.
    await taskBoxes.nth(0).click();
    await expect(page.getByTestId('simple-task-name')).toHaveValue('sensor');
    await expect(page.getByTestId('simple-task-wcet')).toHaveValue('2');
    await expect(page.getByTestId('simple-task-period')).toHaveValue('10');
    await expect(page.getByTestId('simple-task-deadline')).toHaveValue('10');
    await expect(page.getByTestId('simple-task-priority')).toHaveValue('3');
    await expect(page.getByTestId('simple-task-scheduling-deadline')).toHaveCount(0);
    await expect(taskBoxes.nth(0)).toContainText('Priority');
    await page.getByTestId('simple-task-wcet').fill('2.5');
    await page.getByTestId('simple-task-period').fill('12');
    await page.getByTestId('simple-task-deadline').fill('12');
    await expect(page.getByTestId('save-simple-button')).toBeEnabled();
    await expect(page.getByTestId('discard-simple-button')).toBeEnabled();
    await expect(page.getByTestId('simple-dirty-label')).toBeVisible();
    await expect(taskBoxes.nth(0)).toContainText('WCET');
    await expect(taskBoxes.nth(0)).toContainText('2.5');
    await expect(taskBoxes.nth(0)).toContainText('Period');
    await expect(taskBoxes.nth(0)).toContainText('Deadline');
    await expect(taskBoxes.nth(0)).toContainText('12');

    // Add and rename a shared resource, then assign it to the task.
    await page.getByTestId('add-simple-resource-button').click();
    await expect(page.getByTestId('simple-resource-name')).toBeVisible();
    await page.getByTestId('simple-resource-name').fill('bus');
    await expect(page.locator('.simple-resource-chip')).toContainText('bus');
    await taskBoxes.nth(0).click();
    await page.getByRole('checkbox', { name: 'bus' }).check();
    await expect(taskBoxes.nth(0)).toContainText('bus');

    // Add a new periodic task and edit C/T/D.
    await page.getByTestId('add-simple-task-button').click();
    await expect(taskBoxes).toHaveCount(4);
    await expect(page.getByTestId('simple-task-name')).toHaveValue('task_1');
    await page.getByTestId('simple-task-name').fill('extra');
    await page.getByTestId('simple-task-wcet').fill('3');
    await page.getByTestId('simple-task-period').fill('30');
    await page.getByTestId('simple-task-deadline').fill('40');
    await expect(taskBoxes.nth(3)).toContainText('extra');

    // Save persists the simple projection back to full MAST.
    await page.getByTestId('save-simple-button').click();
    await expect(page.getByTestId('save-simple-button')).toBeDisabled();
    await expect(page.getByTestId('discard-simple-button')).toBeDisabled();
    await expect(page.getByTestId('simple-dirty-label')).toHaveCount(0);
    await expect(page.getByTestId('status-save-state')).toContainText('Saved');

    await openPage(page, 'text');
    const savedText = await editorText(page);
    expect(savedText).toContain('Name => sensor');
    expect(savedText).toContain('Name => extra');
    expect(savedText).toContain('Period => 12.00');
    expect(savedText).toContain('Period => 30.00');
    expect(savedText).toContain('Deadline => 12.00');
    expect(savedText).toContain('Deadline => 40.00');
    expect(savedText).toContain('Worst_Case_Execution_Time => 2.5');
    expect(savedText).toContain('Worst_Case_Execution_Time => 3');
    expect(savedText).toContain('Shared_Resources_List => (bus)');

    // Discard restores the last saved values in the Simple editor.
    await page.getByTestId('page-tab-simple').click();
    await page.locator('.simple-task-box').nth(0).click();
    await page.getByTestId('simple-task-deadline').fill('99');
    await page.getByTestId('discard-simple-button').click();
    await expect(page.getByTestId('simple-task-deadline')).toHaveValue('12');
    await expect(page.getByTestId('save-simple-button')).toBeDisabled();
    await expect(page.locator('.simple-task-box')).toHaveCount(4);

    // Deleting the new task is also discardable back to the saved state.
    await page.locator('.simple-task-box').nth(3).click();
    await page.getByTestId('simple-delete-task-button').click();
    await expect(page.locator('.simple-task-box')).toHaveCount(3);
    await page.getByTestId('discard-simple-button').click();
    await expect(page.locator('.simple-task-box')).toHaveCount(4);

    // Shared-resource context menu: rename, add and delete, plus a clearly
    // visible trash button in the properties header.
    await page.getByTestId('add-simple-resource-button').click();
    await page.getByTestId('simple-resource-name').fill('temp_bus');
    const tempChip = page.locator('.simple-resource-chip').filter({
      hasText: 'temp_bus',
    });
    await expect(tempChip).toBeVisible();
    const deleteResourceButton = page.getByTestId('simple-delete-resource-button');
    const deleteBox = await deleteResourceButton.boundingBox();
    expect(deleteBox && deleteBox.width >= 28 && deleteBox.height >= 28).toBe(true);
    const deleteGlyphBox = await deleteResourceButton.locator('svg').boundingBox();
    expect(
      deleteGlyphBox && deleteGlyphBox.width >= 20 && deleteGlyphBox.height >= 20,
    ).toBe(true);
    await tempChip.click({ button: 'right' });
    const simpleMenu = page.getByTestId('simple-context-menu');
    await expect(simpleMenu).toBeVisible();
    await expect(simpleMenu).toContainText('Rename resource');
    await expect(simpleMenu).toContainText('New shared resource');
    await expect(simpleMenu).toContainText('Delete shared resource');
    await page.getByTestId('simple-menu-rename-resource').click();
    await expect(page.getByTestId('simple-resource-name')).toBeFocused();
    await tempChip.click({ button: 'right' });
    await page.getByTestId('simple-menu-delete-resource').click();
    await expect(page.locator('.simple-resource-chip')).toHaveCount(1);
    await expect(page.locator('.simple-resource-chip')).toContainText('bus');
    await page.getByTestId('discard-simple-button').click();
    await expect(page.locator('.simple-resource-chip')).toHaveCount(1);

    // Scheduling policy selector sits left of New Task and converts all tasks
    // between Fixed Priority and EDF; Discard restores the saved policy.
    const policySelect = page.getByTestId('simple-policy-select');
    await expect(policySelect).toHaveValue('fixed_priority');
    await expect(policySelect).toBeVisible();
    const newTaskBox = await page.getByTestId('add-simple-task-button').boundingBox();
    const policyBox = await policySelect.boundingBox();
    const autoAssignBox = await page
      .getByTestId('simple-auto-assign-button')
      .boundingBox();
    const separatorBox = await page.locator('.simple-toolbar-separator').boundingBox();
    expect(newTaskBox && policyBox && autoAssignBox && separatorBox).toBeTruthy();
    expect(policyBox!.x + policyBox!.width).toBeLessThanOrEqual(autoAssignBox!.x);
    expect(autoAssignBox!.x + autoAssignBox!.width).toBeLessThanOrEqual(
      separatorBox!.x,
    );
    expect(separatorBox!.x + separatorBox!.width).toBeLessThanOrEqual(newTaskBox!.x);
    // Fixed priority editing and RM auto-assignment.
    const autoAssignButton = page.getByTestId('simple-auto-assign-button');
    await expect(autoAssignButton).toContainText('RM priorities');
    await page.locator('.simple-task-box').nth(0).click();
    await page.getByTestId('simple-task-priority').fill('9');
    await expect(page.getByTestId('simple-task-priority')).toHaveValue('9');
    await page.getByTestId('discard-simple-button').click();
    await page.locator('.simple-task-box').nth(0).click();
    await expect(page.getByTestId('simple-task-priority')).toHaveValue('3');
    await autoAssignButton.click();
    // Periods 12/20/30/50 -> RM priorities sensor=4, control=3, extra=2, logging=1.
    await expect(page.getByTestId('simple-task-priority')).toHaveValue('4');
    await expect(page.getByTestId('simple-dirty-label')).toBeVisible();
    await page.getByTestId('discard-simple-button').click();
    await expect(page.getByTestId('simple-task-priority')).toHaveValue('3');

    // Switching to EDF swaps Fixed priority for Scheduling deadline.
    await policySelect.selectOption('edf');
    await expect(policySelect).toHaveValue('edf');
    await expect(page.getByTestId('simple-task-priority')).toHaveCount(0);
    const schedulingDeadline = page.getByTestId('simple-task-scheduling-deadline');
    await expect(schedulingDeadline).toHaveValue('12');
    await expect(page.locator('.simple-task-box').nth(0)).toContainText(
      'Sched. deadline',
    );
    await expect(autoAssignButton).toContainText('Assign task deadlines');
    await schedulingDeadline.fill('99');
    await autoAssignButton.click();
    await expect(schedulingDeadline).toHaveValue('12');
    await expect(page.getByTestId('simple-dirty-label')).toBeVisible();
    await page.getByTestId('discard-simple-button').click();
    await expect(policySelect).toHaveValue('fixed_priority');
    await policySelect.selectOption('edf');
    await page.getByTestId('save-simple-button').click();
    await openPage(page, 'text');
    const edfText = await editorText(page);
    expect(edfText).toContain('Type => EDF,');
    expect(edfText).toContain('Type => EDF_Policy');
    expect(edfText).not.toContain('Fixed_Priority_Policy');
    await page.getByTestId('page-tab-simple').click();
    await expect(page.getByTestId('simple-policy-select')).toHaveValue('edf');
    await page.getByTestId('simple-policy-select').selectOption('fixed_priority');
    await page.getByTestId('save-simple-button').click();
    await openPage(page, 'text');
    const fixedText = await editorText(page);
    expect(fixedText).toContain('Fixed_Priority_Policy');
    expect(fixedText).not.toContain('EDF_Policy');

    expect(errors).toEqual([]);
  });

  test('simple editor is disabled for complex models and materialises hidden platform on new systems', async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await page.goto(APP_URL);
    await waitForSeededCases(page);

    // Sporadic transactions are outside the simple periodic subset, but the
    // Timeline supports Interrupt_FP and Sporadic Server policies.
    await openCase(page, 'example_5_3_5_4');
    const simpleTab = page.getByTestId('page-tab-simple');
    const timelineTab = page.getByTestId('page-tab-timeline');
    await expect(simpleTab).toBeDisabled();
    await expect(timelineTab).toBeEnabled();
    await expect(page.getByTestId('page-tab-visual')).toHaveAttribute(
      'aria-selected',
      'true',
    );
    // Eligible examples open directly in the Simple editor on double-click.
    await openCase(page, 'edf_example');
    await expect(simpleTab).toBeEnabled();
    await expect(timelineTab).toBeEnabled();
    await expect(simpleTab).toHaveAttribute('aria-selected', 'true');
    await openCase(page, 'single_processor_example');
    await expect(simpleTab).toHaveAttribute('aria-selected', 'true');
    await openCase(page, 'caseva_example');
    await expect(simpleTab).toBeDisabled();
    // All bundled examples are now Timeline-eligible, including this complex
    // multi-processor model.
    await expect(timelineTab).toBeEnabled();
    const simpleUnavailableTitle = await simpleTab.getAttribute('title');
    expect(simpleUnavailableTitle).toContain(
      'Simple editor unavailable for this system:\n• ',
    );
    expect(simpleUnavailableTitle).toContain('must be Periodic');

    // New empty systems are eligible; adding a task creates the hidden
    // canonical processor/scheduler and opens the task properties.
    await page.click('[data-testid="new-case-button"]');
    await expect(page.getByTestId('status-active-case')).toContainText('system');
    await expect(simpleTab).toBeEnabled();
    await expect(timelineTab).toBeEnabled();
    await timelineTab.click();
    await expect(page.getByTestId('timeline-not-simulated')).toBeVisible();
    await page.getByTestId('timeline-simulate-button').click();
    await expect(page.getByTestId('timeline-empty')).toBeVisible();
    await simpleTab.click();
    await expect(page.getByTestId('simple-empty-tasks')).toBeVisible();
    // Right-click empty canvas offers New task / New shared resource.
    const simpleCanvas = page.getByTestId('simple-task-canvas');
    const canvasBox = await simpleCanvas.boundingBox();
    expect(canvasBox).toBeTruthy();
    await page.mouse.click(
      canvasBox!.x + canvasBox!.width - 40,
      canvasBox!.y + canvasBox!.height - 40,
      { button: 'right' },
    );
    const canvasMenu = page.getByTestId('simple-context-menu');
    await expect(canvasMenu).toBeVisible();
    await expect(canvasMenu).toContainText('New task');
    await expect(canvasMenu).toContainText('New shared resource');
    await page.getByTestId('simple-canvas-menu-new-resource').click();
    await expect(page.locator('.simple-resource-chip')).toHaveCount(1);
    await page.mouse.click(
      canvasBox!.x + canvasBox!.width - 40,
      canvasBox!.y + canvasBox!.height - 40,
      { button: 'right' },
    );
    await expect(canvasMenu).toBeVisible();
    await page.getByTestId('simple-canvas-menu-new-task').click();
    await expect(page.locator('.simple-task-box')).toHaveCount(1);
    await expect(page.getByTestId('simple-task-name')).toHaveValue('task_1');
    await page.getByTestId('save-simple-button').click();
    await expect(page.getByTestId('save-simple-button')).toBeDisabled();
    await openPage(page, 'visual');
    await expect(page.getByTestId('visual-node-processor-cpu_1')).toBeVisible();
    await expect(page.getByTestId('visual-node-scheduler-sched_cpu_1')).toBeVisible();
    await page.click('[data-testid="visual-tab-transactions"]');
    await expect(page.getByTestId('visual-node-transaction-task_1')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('timeline simulates the saved periodic model with views, zoom, tooltips and PNG/PDF export', async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await page.goto(APP_URL);
    await waitForSeededCases(page);

    // The Timeline page sits to the right of Analysis with orange label text.
    await expect(page.getByTestId('page-tab-timeline')).toBeVisible();
    const timelineTab = page.getByTestId('page-tab-timeline');
    await expect(timelineTab).toBeEnabled();
    await expect(timelineTab).toHaveClass(/case-page-tab-timeline/);
    const timelineTabColor = await timelineTab.evaluate((el) => {
      const style = getComputedStyle(el);
      const probe = document.createElement('span');
      probe.style.color = 'var(--orange)';
      document.body.appendChild(probe);
      const orange = getComputedStyle(probe).color;
      probe.remove();
      return { color: style.color, orange };
    });
    expect(timelineTabColor.color).toBe(timelineTabColor.orange);

    // Create an unsaved edit in the Simple editor; the Timeline must still
    // simulate the last saved model.
    await page.getByTestId('page-tab-simple').click();
    await page.locator('.simple-task-box').nth(0).click();
    await page.getByTestId('simple-task-wcet').fill('9');
    await expect(page.getByTestId('simple-dirty-label')).toBeVisible();

    await timelineTab.click();
    await expect(timelineTab).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('timeline-editor')).toBeVisible();
    await expect(page.getByTestId('timeline-saved-note')).toBeVisible();
    // Opening Timeline never simulates automatically; the user must press Simulate.
    await expect(page.getByTestId('timeline-not-simulated')).toBeVisible();
    await expect(page.getByTestId('timeline-scroll')).toHaveCount(0);
    await expect(page.getByTestId('timeline-stats-panel')).toHaveCount(0);
    await expect(page.getByTestId('timeline-save-button')).toBeDisabled();
    await expect(page.getByTestId('timeline-toolbar-hint')).toContainText(
      'Not simulated yet',
    );

    // Simulate is green and sits at the far right of the main toolbar; the
    // Processor/Task view selector lives in a second toolbar.
    const simulateButton = page.getByTestId('timeline-simulate-button');
    await expect(simulateButton).toHaveClass(/btn-orange/);
    const toolbarBox = await page.locator('.timeline-toolbar').boundingBox();
    const simBox = await simulateButton.boundingBox();
    const saveBox = await page.getByTestId('timeline-save-button').boundingBox();
    expect(toolbarBox && simBox && saveBox).toBeTruthy();
    expect(simBox!.x).toBeLessThan(saveBox!.x);
    expect(simBox!.x - toolbarBox!.x).toBeLessThanOrEqual(12);
    const viewToolbar = page.locator('.timeline-view-toolbar');
    await expect(viewToolbar.getByTestId('timeline-view-processor')).toBeVisible();
    const viewToolbarBox = await viewToolbar.boundingBox();
    expect(viewToolbarBox).toBeTruthy();
    expect(viewToolbarBox!.y).toBeGreaterThanOrEqual(
      toolbarBox!.y + toolbarBox!.height - 1,
    );

    // The magic wand next to Until sets the task hyperperiod and explains it
    // in its tooltip.
    const horizonInput = page.getByTestId('timeline-horizon-input');
    await expect(horizonInput).toHaveValue('100');
    const wandButton = page.getByTestId('timeline-hyperperiod-button');
    await expect(wandButton).toHaveAttribute('title', /hyperperiod/i);
    await horizonInput.fill('17');
    await wandButton.click();
    await expect(horizonInput).toHaveValue('100');

    await simulateButton.click();
    await expect(page.getByTestId('timeline-not-simulated')).toHaveCount(0);
    await expect(page.getByTestId('timeline-scroll')).toBeVisible();
    await expect(page.getByTestId('timeline-toolbar-hint')).toContainText('17 jobs');
    await expect(page.getByTestId('timeline-view-processor')).toHaveClass(
      /timeline-view-active/,
    );
    // Processor view starts collapsed: only the processor-level lane is shown.
    const processorToggle = page.getByTestId('timeline-processor-toggle');
    await expect(processorToggle).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('.timeline-processor-row')).toHaveCount(1);
    await expect(page.locator('.timeline-task-row')).toHaveCount(0);
    await expect(page.locator('.timeline-scroll .timeline-arrow-down')).toHaveCount(0);
    await expect(page.locator('.timeline-scroll .timeline-arrow-up')).toHaveCount(0);
    await expect(page.locator('.timeline-block').first()).toBeVisible();

    // The label column can be resized horizontally from its edge handle.
    const labelResizer = page.getByTestId('timeline-label-resizer');
    const processorLabel = page.locator('.timeline-processor-label').first();
    await expect(labelResizer).toBeVisible();
    const labelBefore = await processorLabel.boundingBox();
    const labelResizerBox = await labelResizer.boundingBox();
    expect(labelBefore && labelResizerBox).toBeTruthy();
    const resizeStartX = labelResizerBox!.x + labelResizerBox!.width / 2;
    const resizeY = labelResizerBox!.y + 30;
    await page.mouse.move(resizeStartX, resizeY);
    await page.mouse.down();
    await page.mouse.move(resizeStartX + 64, resizeY, { steps: 4 });
    await page.mouse.up();
    const labelAfter = await processorLabel.boundingBox();
    expect(labelAfter && labelBefore).toBeTruthy();
    expect(labelAfter!.width).toBeGreaterThan(labelBefore!.width + 50);

    // Tooltip on an execution block shows task and execution details in one
    // wrapping tooltip, without an inherited native title tooltip.
    const firstBlock = page.locator('.timeline-processor-row .timeline-block').first();
    await firstBlock.hover();
    const tooltip = page.getByTestId('timeline-tooltip');
    await expect(tooltip).toBeVisible();
    await expect(tooltip).toHaveCSS('white-space', 'normal');
    await expect(tooltip).toContainText('Task: sensor');
    await expect(tooltip).toContainText('Execution:');
    await expect(tooltip).toContainText('WCET 2');
    await expect(tooltip).not.toContainText('WCET 9');
    await expect(tooltip).toContainText('Job release: 0');
    const blockWithNativeTitle = await firstBlock.evaluate((element) =>
      element.closest('[title]') !== null,
    );
    expect(blockWithNativeTitle).toBe(false);
    const tooltipLinesOverflow = await tooltip.evaluate((element) =>
      Array.from(element.children).some(
        (child) => (child as HTMLElement).scrollWidth > element.clientWidth + 1,
      ),
    );
    expect(tooltipLinesOverflow).toBe(false);
    await page.mouse.move(4, 4);

    // Expanding the processor tree reveals individual task timelines with
    // execution rectangles, releases and deadlines; collapsing hides them.
    await processorToggle.click();
    await expect(processorToggle).toHaveAttribute('aria-expanded', 'true');
    const treeTaskRows = page.locator(
      '.timeline-processor-children .timeline-task-row',
    );
    await expect(treeTaskRows).toHaveCount(3);
    await expect(treeTaskRows.nth(0)).toContainText('sensor');
    await expect(treeTaskRows.nth(1)).toContainText('control');
    await expect(treeTaskRows.nth(2)).toContainText('logging');
    const treeBlocks = page.locator(
      '.timeline-processor-children .timeline-block',
    );
    await expect(treeBlocks.first()).toBeVisible();
    await expect(
      page.locator('.timeline-processor-children .timeline-arrow-down').first(),
    ).toBeVisible();
    await expect(
      page.locator('.timeline-processor-children .timeline-arrow-up').first(),
    ).toBeVisible();
    await treeBlocks.first().hover();
    await expect(tooltip).toBeVisible();
    await expect(tooltip).toContainText('Task: sensor');
    await page.mouse.move(4, 4);
    await processorToggle.click();
    await expect(processorToggle).toHaveAttribute('aria-expanded', 'false');
    await expect(treeTaskRows).toHaveCount(0);

    // Horizon control re-simulates up to the requested instant.
    await expect(horizonInput).toHaveValue('100');
    await horizonInput.fill('20');
    await page.getByTestId('timeline-simulate-button').click();
    await expect(page.locator('.timeline-tick').last()).toHaveText('20');
    await expect(page.getByTestId('timeline-horizon-error')).toHaveCount(0);

    // Invalid horizon shows a validation message.
    await horizonInput.fill('0');
    await page.getByTestId('timeline-simulate-button').click();
    await expect(page.getByTestId('timeline-horizon-error')).toBeVisible();
    await horizonInput.fill('20');
    await page.getByTestId('timeline-simulate-button').click();
    await expect(page.getByTestId('timeline-horizon-error')).toHaveCount(0);

    // Zoom in and scroll the timeline independently of the page.
    await expect(page.getByTestId('timeline-zoom-label')).toHaveText('100%');
    await page.getByTestId('timeline-zoom-in').click();
    await expect(page.getByTestId('timeline-zoom-label')).toHaveText('125%');
    await page.getByTestId('timeline-zoom-in').click();
    await expect(page.getByTestId('timeline-zoom-label')).toHaveText('150%');
    const scroll = page.getByTestId('timeline-scroll');
    const scrollMetrics = await scroll.evaluate((el) => {
      el.scrollLeft = 140;
      return {
        scrollLeft: el.scrollLeft,
        scrollWidth: el.scrollWidth,
        clientWidth: el.clientWidth,
      };
    });
    expect(scrollMetrics.scrollWidth).toBeGreaterThan(scrollMetrics.clientWidth);
    expect(scrollMetrics.scrollLeft).toBeGreaterThan(0);

    // Task view shows one lane per task with releases and deadlines.
    await page.getByTestId('timeline-view-task').click();
    await expect(page.getByTestId('timeline-view-task')).toHaveClass(
      /timeline-view-active/,
    );
    await expect(page.locator('.timeline-task-row')).toHaveCount(3);
    await expect(page.locator('.timeline-task-row').nth(0)).toContainText('sensor');
    await expect(page.locator('.timeline-task-row').nth(1)).toContainText('control');
    await expect(page.locator('.timeline-task-row').nth(2)).toContainText('logging');
    await expect(page.locator('.timeline-task-row .timeline-arrow-down').first()).toBeVisible();
    await expect(page.locator('.timeline-task-row .timeline-arrow-up').first()).toBeVisible();
    await page.locator('.timeline-task-row .timeline-block').first().hover();
    await expect(tooltip).toBeVisible();
    await expect(tooltip).toContainText('Task:');
    await page.mouse.move(4, 4);

    // Selecting a task lane shows its transaction period and deadline.
    const sensorTaskRow = page
      .locator('.timeline-task-row')
      .filter({ hasText: 'sensor' })
      .first();
    await sensorTaskRow.locator('.timeline-task-label').click();
    const taskSelection = page.getByTestId('timeline-task-selection');
    await expect(taskSelection).toBeVisible();
    await expect(page.getByTestId('timeline-selected-task-name')).toHaveText(
      'sensor',
    );
    await expect(
      page.getByTestId('timeline-selected-transaction-name'),
    ).toHaveText('sensor');
    await expect(
      page.getByTestId('timeline-selected-task-period'),
    ).toHaveText('10');
    await expect(
      page.getByTestId('timeline-selected-task-deadline'),
    ).toHaveText('10');
    await expect(sensorTaskRow).toHaveClass(/is-selected/);
    await expect(
      sensorTaskRow.locator('.timeline-block.is-task-selected').first(),
    ).toBeVisible();
    await sensorTaskRow.locator('.timeline-block').first().click();
    await expect(taskSelection).toHaveCount(0);
    await expect(sensorTaskRow).not.toHaveClass(/is-selected/);

    // Save the full timeline as PNG.
    await page.getByTestId('timeline-save-button').click();
    const exportDialog = page.getByTestId('timeline-export-dialog');
    await expect(exportDialog).toBeVisible();
    await expect(page.getByTestId('timeline-export-scope-full')).toBeChecked();
    await expect(exportDialog).toContainText('Task view');
    const [pngDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('timeline-export-png').click(),
    ]);
    expect(pngDownload.suggestedFilename()).toBe(
      'single-processor-example-timeline-0-20.png',
    );
    const fs = await import('node:fs');
    const pngBytes = fs.readFileSync((await pngDownload.path())!);
    expect(pngBytes.subarray(0, 8)).toEqual(
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    );
    await expect(exportDialog).toHaveCount(0);

    // Save a time range as PDF.
    await page.getByTestId('timeline-view-processor').click();
    await page.getByTestId('timeline-save-button').click();
    await expect(exportDialog).toBeVisible();
    await page.getByTestId('timeline-export-scope-range').check();
    await page.getByTestId('timeline-export-from').fill('0');
    await page.getByTestId('timeline-export-to').fill('10');
    const [pdfDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('timeline-export-pdf').click(),
    ]);
    expect(pdfDownload.suggestedFilename()).toBe(
      'single-processor-example-timeline-0-10.pdf',
    );
    const pdfBytes = fs.readFileSync((await pdfDownload.path())!);
    expect(pdfBytes.toString('latin1').startsWith('%PDF-1.4')).toBe(true);
    expect(pdfBytes.toString('latin1')).toContain('%%EOF');
    await expect(exportDialog).toHaveCount(0);

    // Invalid export ranges stay in the dialog with a visible error.
    await page.getByTestId('timeline-save-button').click();
    await page.getByTestId('timeline-export-scope-range').check();
    await page.getByTestId('timeline-export-from').fill('15');
    await page.getByTestId('timeline-export-to').fill('10');
    await page.getByTestId('timeline-export-png').click();
    await expect(page.getByTestId('timeline-export-error')).toBeVisible();
    await expect(exportDialog).toBeVisible();
    await page.getByTestId('timeline-export-close').click();
    await expect(exportDialog).toHaveCount(0);

    // Switching to another tab and returning keeps the computed timeline.
    await page.getByTestId('page-tab-analysis').click();
    await expect(page.getByTestId('page-tab-analysis')).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await page.getByTestId('page-tab-timeline').click();
    await expect(page.getByTestId('timeline-not-simulated')).toHaveCount(0);
    await expect(page.getByTestId('timeline-scroll')).toBeVisible();
    await expect(page.getByTestId('timeline-outdated')).toHaveCount(0);

    // Saving a changed system keeps the old timeline visible but marks it
    // outdated; Simulate refreshes it and clears the warning.
    await page.getByTestId('page-tab-simple').click();
    await page.locator('.simple-task-box').nth(0).click();
    await page.getByTestId('simple-task-wcet').fill('3');
    await page.getByTestId('save-simple-button').click();
    await page.getByTestId('page-tab-timeline').click();
    await expect(page.getByTestId('timeline-not-simulated')).toHaveCount(0);
    await expect(page.getByTestId('timeline-scroll')).toBeVisible();
    await expect(page.getByTestId('timeline-outdated')).toContainText(
      'The saved system has changed since this timeline was computed',
    );
    await expect(page.getByTestId('timeline-toolbar-hint')).toContainText(
      'Outdated',
    );
    await page.getByTestId('timeline-simulate-button').click();
    await expect(page.getByTestId('timeline-outdated')).toHaveCount(0);
    await expect(page.getByTestId('timeline-toolbar-hint')).not.toContainText(
      'Outdated',
    );

    expect(errors).toEqual([]);
  });

  test('timeline statistics panel shows processor, transaction and task jobs with worst observed response and MAST WCRT', async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await page.goto(APP_URL);
    await waitForSeededCases(page);
    await page.getByTestId('page-tab-timeline').click();
    await expect(page.getByTestId('timeline-not-simulated')).toBeVisible();
    await page.getByTestId('timeline-simulate-button').click();
    await expect(page.getByTestId('timeline-scroll')).toBeVisible();

    const statsPanel = page.getByTestId('timeline-stats-panel');
    await expect(statsPanel).toBeVisible();
    // Statistics panel expands automatically after Simulate, with summary badges in its header.
    const statsToggle = page.getByTestId('timeline-stats-toggle');
    await expect(statsToggle).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByTestId('timeline-stats-body')).toBeVisible();
    await expect(statsToggle).toContainText('50.0% busy');
    await expect(statsToggle).toContainText('17 jobs');
    // Switching tabs and returning keeps the statistics panel expanded.
    await page.getByTestId('page-tab-analysis').click();
    await page.getByTestId('page-tab-timeline').click();
    await expect(page.getByTestId('timeline-stats-body')).toBeVisible();
    await expect(page.getByTestId('timeline-stats-toggle')).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    const statsBox = await statsPanel.boundingBox();
    const scrollBox = await page.getByTestId('timeline-scroll').boundingBox();
    const dockBox = await page.locator('.bottom-dock').boundingBox();
    expect(statsBox && scrollBox && dockBox).toBeTruthy();
    // The collapsible statistics panel sits below the timeline and above the dock.
    expect(statsBox!.y).toBeGreaterThan(scrollBox!.y);
    expect(statsBox!.y + statsBox!.height).toBeLessThanOrEqual(dockBox!.y + 1);

    // It can still be collapsed and expanded from its header, revealing the
    // resizable vertical splitter at its top edge.
    await statsToggle.click();
    await expect(statsToggle).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByTestId('timeline-stats-body')).toHaveCount(0);
    await statsToggle.click();
    await expect(statsToggle).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByTestId('timeline-stats-body')).toBeVisible();
    const statsResizer = page.getByTestId('timeline-stats-resizer');
    await expect(statsResizer).toBeVisible();
    const beforeResize = await statsPanel.boundingBox();
    const resizerBox = await statsResizer.boundingBox();
    expect(beforeResize && resizerBox).toBeTruthy();
    await page.mouse.move(
      resizerBox!.x + resizerBox!.width / 2,
      resizerBox!.y + resizerBox!.height / 2,
    );
    await page.mouse.down();
    await page.mouse.move(
      resizerBox!.x + resizerBox!.width / 2,
      resizerBox!.y + resizerBox!.height / 2 + 30,
      { steps: 5 },
    );
    await page.mouse.up();
    const shrunkResize = await statsPanel.boundingBox();
    expect(shrunkResize!.height).toBeLessThan(beforeResize!.height - 10);
    const resizerAfter = await statsResizer.boundingBox();
    await page.mouse.move(
      resizerAfter!.x + resizerAfter!.width / 2,
      resizerAfter!.y + resizerAfter!.height / 2,
    );
    await page.mouse.down();
    await page.mouse.move(
      resizerAfter!.x + resizerAfter!.width / 2,
      resizerAfter!.y + resizerAfter!.height / 2 - 200,
      { steps: 5 },
    );
    await page.mouse.up();
    const restoredResize = await statsPanel.boundingBox();
    expect(restoredResize!.height).toBeGreaterThan(shrunkResize!.height + 10);

    await expect(page.getByTestId('timeline-proc-utilization')).toHaveText('50.0%');
    await expect(page.getByTestId('timeline-proc-jobs')).toHaveText('17');
    await expect(page.getByTestId('timeline-proc-worst')).toContainText('13');
    await expect(statsToggle).toContainText('50.0% busy');
    await expect(statsToggle).toContainText('17 jobs');

    // All three sections use the same full-width row/column format; each
    // processor has a results row, and transactions expand to their jobs.
    await expect(page.getByTestId('timeline-stats-processor')).toContainText(
      'Processors',
    );
    await expect(page.getByTestId('timeline-processor-stats-row')).toContainText(
      '50.0%',
    );
    const transactionSection = page.getByTestId('timeline-stats-transactions');
    await expect(transactionSection).toContainText('Transactions');
    await expect(page.getByTestId('timeline-stats-tasks')).toContainText('Tasks');
    const transactionRows = transactionSection.locator('.timeline-stats-tree-item');
    await expect(transactionRows).toHaveCount(3);
    await expect(transactionRows.nth(0)).toContainText('sensor');
    await expect(transactionRows.nth(1)).toContainText('control');
    await expect(transactionRows.nth(2)).toContainText('logging');
    await expect(transactionRows.nth(2)).toContainText('★ 13');
    await expect(transactionRows.nth(2)).toContainText('1 task · end-to-end');
    await expect(page.getByTestId('timeline-transaction-stats-jobs-2')).toHaveCount(0);
    await page.getByTestId('timeline-transaction-stats-toggle-2').click();
    await expect(
      page.getByTestId('timeline-transaction-stats-toggle-2'),
    ).toHaveAttribute('aria-expanded', 'true');
    const transactionJobs = page.getByTestId('timeline-transaction-stats-jobs-2');
    await expect(transactionJobs).toBeVisible();
    await expect(transactionJobs.locator('tbody tr')).toHaveCount(2);
    await expect(
      page.getByTestId('timeline-transaction-job-row-2-1').locator('.timeline-worst-badge'),
    ).toContainText('worst observed');
    await expect(
      page.getByTestId('timeline-transaction-job-row-2-2'),
    ).toContainText('7');
    await page.getByTestId('timeline-transaction-stats-toggle-2').click();
    await expect(page.getByTestId('timeline-transaction-stats-jobs-2')).toHaveCount(0);

    // Without an analysis result, the panel explains how to get WCRT and links
    // to launch the analysis.
    const analysisBar = page.getByTestId('timeline-stats-analysis');
    await expect(analysisBar).toContainText('No MAST analysis result yet');
    await expect(page.getByTestId('timeline-run-analysis-button')).toBeVisible();
    await expect(page.getByTestId('timeline-task-wcrt-0')).toContainText('—');
    await expect(page.getByTestId('timeline-task-wcrt-2')).toContainText('—');

    // Task tree rows expand to show every simulated job with the worst observed
    // response time marked.
    await expect(
      page.locator('[data-testid="timeline-stats-tasks"] .timeline-stats-tree-item'),
    ).toHaveCount(3);
    await expect(page.getByTestId('timeline-task-stats-jobs-2')).toHaveCount(0);
    await page.getByTestId('timeline-task-stats-toggle-2').click();
    await expect(page.getByTestId('timeline-task-stats-toggle-2')).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    const jobsPanel = page.getByTestId('timeline-task-stats-jobs-2');
    await expect(jobsPanel).toBeVisible();
    const jobRows = jobsPanel.locator('tbody tr');
    await expect(jobRows).toHaveCount(2);
    const worstJob = page.getByTestId('timeline-job-row-2-1');
    await expect(worstJob).toContainText('0');
    await expect(worstJob).toContainText('50');
    await expect(worstJob).toContainText('13');
    await expect(worstJob.locator('[data-worst="true"]')).toHaveCount(1);
    await expect(worstJob.locator('.timeline-worst-badge')).toContainText(
      'worst observed',
    );
    const secondJob = page.getByTestId('timeline-job-row-2-2');
    await expect(secondJob).toContainText('50');
    await expect(secondJob).toContainText('7');
    await expect(secondJob.locator('[data-worst="true"]')).toHaveCount(0);
    await page.getByTestId('timeline-task-stats-toggle-2').click();
    await expect(page.getByTestId('timeline-task-stats-jobs-2')).toHaveCount(0);

    // Collapsing and reopening the whole statistics panel.
    await statsToggle.click();
    await expect(statsToggle).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByTestId('timeline-stats-body')).toHaveCount(0);
    await statsToggle.click();
    await expect(page.getByTestId('timeline-stats-body')).toBeVisible();

    // Launch analysis from the panel, return to Timeline and verify WCRT values.
    await page.getByTestId('timeline-run-analysis-button').click();
    await expect(page.getByTestId('page-tab-analysis')).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await waitForRunToFinish(page);
    await page.getByTestId('page-tab-timeline').click();
    // The computed timeline survives switching tabs; it does not need to be
    // simulated again when the saved system has not changed.
    await expect(page.getByTestId('timeline-not-simulated')).toHaveCount(0);
    await expect(page.getByTestId('timeline-scroll')).toBeVisible();
    await expect(page.getByTestId('timeline-outdated')).toHaveCount(0);
    await expect(page.getByTestId('timeline-stats-toggle')).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    await expect(page.getByTestId('timeline-stats-analysis')).toContainText(
      'MAST WCRT from default analysis',
    );
    await expect(page.getByTestId('timeline-task-wcrt-0')).toContainText('2.000');
    await expect(page.getByTestId('timeline-task-wcrt-1')).toContainText('6.000');
    await expect(page.getByTestId('timeline-task-wcrt-2')).toContainText('13.000');
    await expect(page.getByTestId('timeline-transaction-wcrt-0')).toContainText('2.000');
    await expect(page.getByTestId('timeline-transaction-wcrt-1')).toContainText('6.000');
    await expect(page.getByTestId('timeline-transaction-wcrt-2')).toContainText('13.000');
    const openAnalysis = page.getByTestId('timeline-open-analysis-button');
    await expect(openAnalysis).toBeVisible();
    await openAnalysis.click();
    await expect(page.getByTestId('page-tab-analysis')).toHaveAttribute(
      'aria-selected',
      'true',
    );

    expect(errors).toEqual([]);
  });

  test('browser Back and Forward restore previous editor pages and systems', async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await page.goto(APP_URL);
    await waitForSeededCases(page);
    await openPage(page, 'visual');
    await openPage(page, 'text');
    await openPage(page, 'analysis');

    await page.evaluate(() => window.history.back());
    await expect(page.getByTestId('page-tab-text')).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(page.getByTestId('page-tab-analysis')).toHaveAttribute(
      'aria-selected',
      'false',
    );
    await page.evaluate(() => window.history.back());
    await expect(page.getByTestId('page-tab-visual')).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await page.evaluate(() => window.history.forward());
    await expect(page.getByTestId('page-tab-text')).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await page.evaluate(() => window.history.forward());
    await expect(page.getByTestId('page-tab-analysis')).toHaveAttribute(
      'aria-selected',
      'true',
    );

    await openCase(page, 'edf_example');
    await expect(page.getByTestId('status-active-case')).toContainText(
      'edf_example',
    );
    await page.evaluate(() => window.history.back());
    await expect(page.getByTestId('status-active-case')).toContainText(
      'single_processor_example',
    );
    await expect(page.getByTestId('page-tab-analysis')).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await page.evaluate(() => window.history.forward());
    await expect(page.getByTestId('status-active-case')).toContainText(
      'edf_example',
    );
    expect(errors).toEqual([]);
  });

  test('linear_transactions_only is editable with system timers, Fixed_Priority_Network and network servers', async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await page.goto(APP_URL);
    await waitForSeededCases(page);
    await openCase(page, 'linear_transactions_only');
    await expect(page.getByTestId('page-tab-visual')).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await openPage(page, 'visual');
    await expect(page.getByTestId('text-visual-unsupported')).toHaveCount(0);
    await expect(page.locator('.visual-readonly-banner')).toHaveCount(0);
    await expect(page.getByTestId('visual-editor')).not.toHaveClass(
      /visual-readonly/,
    );
    await expect(page.getByTestId('add-processor-button')).toBeEnabled();
    await expect(page.getByTestId('visual-node-processor-CPU_1')).toBeVisible();
    await expect(page.getByTestId('visual-node-processor-CPU_2')).toBeVisible();
    await expect(page.getByTestId('visual-node-network-RED_1')).toBeVisible();
    await expect(page.getByTestId('visual-network-count')).toContainText(
      '1 network',
    );

    // System_Timer is editable on each Fixed_Priority_Processor.
    await page
      .getByTestId('visual-node-processor-CPU_1')
      .locator('.visual-node-head')
      .click();
    await expect(page.getByTestId('prop-system-timer-type')).toHaveValue(
      'Ticker',
    );
    await expect(
      page.getByTestId('prop-system-timer-worst-overhead'),
    ).toHaveValue('200');
    await expect(page.getByTestId('prop-system-timer-period')).toHaveValue(
      '2000',
    );
    await page.getByTestId('prop-system-timer-period').fill('2500');

    // Fixed_Priority_Network fields are editable on the Resources canvas.
    await page
      .getByTestId('visual-node-network-RED_1')
      .locator('.visual-node-head')
      .click();
    await expect(page.getByTestId('prop-network-name')).toHaveValue('RED_1');
    await expect(page.getByTestId('prop-network-max-priority')).toHaveValue(
      '512',
    );
    await expect(page.getByTestId('prop-network-min-priority')).toHaveValue('1');
    await expect(
      page.getByTestId('prop-network-packet-worst-overhead'),
    ).toHaveValue('20');
    await expect(
      page.getByTestId('prop-network-packet-avg-overhead'),
    ).toHaveValue('15');
    await expect(
      page.getByTestId('prop-network-packet-best-overhead'),
    ).toHaveValue('10');
    await expect(
      page.getByTestId('prop-network-max-packet-transmission-time'),
    ).toHaveValue('200');
    await expect(
      page.getByTestId('prop-network-min-packet-transmission-time'),
    ).toHaveValue('200');
    await page.getByTestId('prop-network-packet-worst-overhead').fill('25');
    await page.getByTestId('prop-network-max-priority').fill('600');

    // Network servers are members of the RED_1 network container (not orphans).
    await page.click('[data-testid="visual-tab-servers"]');
    const networkCard = page.getByTestId('visual-node-server-network-RED_1');
    await expect(networkCard).toBeVisible();
    await expect(networkCard).toContainText('Fixed_Priority_Network');
    await expect(
      networkCard.getByTestId('visual-node-server-Mensaje_11'),
    ).toBeVisible();
    await expect(
      networkCard.getByTestId('visual-node-server-Mensaje_21'),
    ).toBeVisible();
    await expect(
      networkCard.getByTestId('visual-node-server-Mensaje_22'),
    ).toBeVisible();
    await expect(
      page.locator('[data-testid="visual-editor"] [data-node-kind="server"]'),
    ).toHaveCount(8);
    await networkCard.getByTestId('visual-node-server-Mensaje_11').click();
    await expect(page.getByTestId('prop-server-scheduler')).toHaveValue('RED_1');
    await expect(page.getByTestId('prop-server-policy')).toHaveValue(
      'non_preemptible_fp',
    );

    // Save persists the edited timer/network fields and generated MAST text.
    await page.getByTestId('save-visual-button').click();
    await expect(page.getByTestId('visual-dirty-label')).toHaveCount(0);
    await openPage(page, 'text');
    const generated = await editorText(page);
    expect(generated).toContain('Period => 2500.00');
    expect(generated).toContain('Packet_Worst_Overhead => 25.00');
    expect(generated).toContain('Max_Priority => 600');
    expect(generated).toContain('Server_Processing_Resource => RED_1');
    expect(generated).toContain('Max_Jitter => 50.00');
    expect(errors).toEqual([]);
  });

  test('timeline simulates Polling, Sporadic Server, Interrupt_FP and Bursty examples with policy tooltips', async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await page.goto(APP_URL);
    await waitForSeededCases(page);

    const checkTaskTooltip = async (
      example: string,
      taskLabel: string,
      expectedText: string,
    ) => {
      await openCase(page, example);
      const timelineTab = page.getByTestId('page-tab-timeline');
      await expect(timelineTab).toBeEnabled();
      await timelineTab.click();
      await page.getByTestId('timeline-simulate-button').click();
      await expect(page.getByTestId('timeline-scroll')).toBeVisible();
      await page.getByTestId('timeline-view-task').click();
      const row = page
        .locator('.timeline-task-row')
        .filter({ hasText: taskLabel })
        .first();
      await expect(row).toBeVisible();
      await row.locator('.timeline-block').first().hover({ force: true });
      const tooltip = page.getByTestId('timeline-tooltip');
      await expect(tooltip).toBeVisible();
      await expect(tooltip).toContainText(expectedText);
      await page.mouse.move(4, 4);
    };

    await checkTaskTooltip('polling_server_example', 't4', 'Polling');
    await checkTaskTooltip(
      'sporadic_server_example',
      'trans4',
      'Sporadic Server',
    );
    await checkTaskTooltip('example_5_3_5_4', 't_1.i1', 'Interrupt FP');
    await checkTaskTooltip('example_5_3_5_4', 't_1.s1', 'Sporadic Server');
    await checkTaskTooltip('example_5_3_6_4', 'T_2.i2', 'Bursty');

    expect(errors).toEqual([]);
  });

  test('timeline simulates linear_transactions_only with RED_1 lanes, chains, jitter stats and export', async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await page.goto(APP_URL);
    await waitForSeededCases(page);
    await openCase(page, 'linear_transactions_only');
    const timelineTab = page.getByTestId('page-tab-timeline');
    await expect(timelineTab).toBeEnabled();
    await timelineTab.click();
    await expect(page.getByTestId('timeline-not-simulated')).toBeVisible();
    await page.getByTestId('timeline-simulate-button').click();
    await expect(page.getByTestId('timeline-scroll')).toBeVisible();
    await expect(page.getByTestId('timeline-toolbar-hint')).toContainText(
      '26 jobs',
    );

    // Processor view has CPU_1, CPU_2 and the RED_1 network resource lane.
    const processorRows = page.locator('.timeline-processor-row');
    await expect(processorRows).toHaveCount(3);
    await expect(processorRows.nth(0)).toContainText('CPU_1');
    await expect(processorRows.nth(0)).toContainText('System timer Ticker');
    const firstProcessorLabel = processorRows.nth(0).locator('.timeline-processor-label');
    await expect(firstProcessorLabel).toHaveAttribute(
      'title',
      /System_Timer Ticker.*simulated as worst-case overhead slices/,
    );
    await expect(firstProcessorLabel).toHaveAttribute(
      'title',
      /Scheduler context switch worst 150/,
    );
    const tickerBlock = processorRows
      .nth(0)
      .locator('.timeline-overhead-block')
      .first();
    await expect(tickerBlock).toBeVisible();
    await tickerBlock.hover();
    const tickerTooltip = page.getByTestId('timeline-tooltip');
    await expect(tickerTooltip).toBeVisible();
    await expect(tickerTooltip).toContainText('Ticker CPU_1');
    await expect(tickerTooltip).toContainText(
      'System_Timer Ticker Worst_Overhead',
    );
    await page.mouse.move(4, 4);
    await expect(processorRows.nth(1)).toContainText('CPU_2');
    await expect(processorRows.nth(2)).toContainText('RED_1');
    await expect(processorRows.nth(2)).toContainText('Fixed_Priority_Network');
    await expect(processorRows.nth(2)).toContainText('non-preemptive FP');
    await expect(
      page.locator('.timeline-processor-group[data-processor-kind="network"]'),
    ).toContainText('RED_1');

    // Network block tooltip shows the resource, non-preemptive server and chain.
    await processorRows.nth(2).locator('.timeline-block').first().hover();
    const tooltip = page.getByTestId('timeline-tooltip');
    await expect(tooltip).toBeVisible();
    await expect(tooltip).toContainText('Task: Trans_2.Comunic_21');
    await expect(tooltip).toContainText('Transaction: Trans_2');
    await expect(tooltip).toContainText('Resource: RED_1');
    await expect(tooltip).toContainText('Fixed_Priority_Network');
    await expect(tooltip).toContainText('non-preemptive');
    await page.mouse.move(4, 4);

    // Expanding processor trees reveals all eight handler/activity lanes.
    await page.locator('[data-testid="timeline-processor-toggle"]').click();
    await page.locator('[data-testid="timeline-processor-toggle-1"]').click();
    await page.locator('[data-testid="timeline-processor-toggle-2"]').click();
    const taskRows = page.locator('.timeline-processor-children .timeline-task-row');
    await expect(taskRows).toHaveCount(8);
    await expect(taskRows.nth(0)).toContainText('Trans_1.Proc_11');
    await expect(taskRows.nth(1)).toContainText('Trans_2.Proc_21');
    await expect(taskRows.nth(2)).toContainText('Trans_1.Proc_12');
    await expect(taskRows.nth(5)).toContainText('Trans_1.Comunic_11');
    await expect(taskRows.nth(5)).toContainText('RED_1 (network)');
    await expect(taskRows.nth(5)).toContainText('J 50');
    await expect(taskRows.nth(6)).toContainText('Trans_2.Comunic_21');
    await expect(taskRows.nth(7)).toContainText('Trans_2.Comunic_22');

    // Selecting a second-level task lane in the processor view shows the
    // period and end-to-end deadline of its transaction.
    await taskRows.nth(1).locator('.timeline-task-label').click();
    const secondLevelSelection = page.getByTestId('timeline-task-selection');
    await expect(secondLevelSelection).toBeVisible();
    await expect(page.getByTestId('timeline-selected-task-name')).toHaveText(
      'Trans_2.Proc_21',
    );
    await expect(
      page.getByTestId('timeline-selected-transaction-name'),
    ).toHaveText('Trans_2');
    await expect(
      page.getByTestId('timeline-selected-task-period'),
    ).toHaveText('5000');
    await expect(
      page.getByTestId('timeline-selected-task-deadline'),
    ).toHaveText('40000');
    await expect(taskRows.nth(1)).toHaveClass(/is-selected/);
    await taskRows.nth(1).locator('.timeline-task-label').click();
    await expect(secondLevelSelection).toHaveCount(0);

    // Chain legend shows both transaction chains and Trans_1 jitter.
    const trans1Legend = page.getByTestId('timeline-legend-chain-0');
    await expect(trans1Legend).toContainText('Trans_1');
    await expect(trans1Legend).toContainText('J 50');
    await expect(trans1Legend).toContainText(
      'Activity → Activity → Activity',
    );
    const trans2Legend = page.getByTestId('timeline-legend-chain-1');
    await expect(trans2Legend).toContainText('Trans_2');
    await expect(trans2Legend).toContainText(
      'Activity → Activity → Activity → Activity → Activity',
    );

    // Task view shows one lane per activity, including network communication.
    await page.getByTestId('timeline-view-task').click();
    await expect(page.locator('.timeline-task-row')).toHaveCount(8);
    await expect(page.locator('.timeline-task-row').nth(1)).toContainText(
      'Trans_1.Comunic_11',
    );
    await expect(page.locator('.timeline-task-row').nth(4)).toContainText(
      'Trans_2.Comunic_21',
    );

    // Selecting a task in Task view shows the transaction period/deadline.
    const trans2NetworkTask = page
      .locator('.timeline-task-row')
      .filter({ hasText: 'Trans_2.Comunic_21' })
      .first();
    await trans2NetworkTask.locator('.timeline-task-label').click();
    await expect(page.getByTestId('timeline-task-selection')).toBeVisible();
    await expect(page.getByTestId('timeline-selected-task-name')).toHaveText(
      'Trans_2.Comunic_21',
    );
    await expect(
      page.getByTestId('timeline-selected-transaction-name'),
    ).toHaveText('Trans_2');
    await expect(
      page.getByTestId('timeline-selected-task-period'),
    ).toHaveText('5000');
    await expect(
      page.getByTestId('timeline-selected-task-deadline'),
    ).toHaveText('40000');
    await trans2NetworkTask.locator('.timeline-task-label').click();
    await expect(page.getByTestId('timeline-task-selection')).toHaveCount(0);

    // Statistics expand automatically after Simulate and include the RED_1
    // processor/resource row and both transaction chains.
    await expect(page.getByTestId('timeline-stats-toggle')).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    await expect(page.getByTestId('timeline-stats-body')).toBeVisible();
    const processorStats = page.locator(
      '[data-testid^="timeline-processor-stats-row"]',
    );
    await expect(processorStats).toHaveCount(3);
    const networkStats = processorStats.nth(2);
    await expect(networkStats).toContainText('RED_1');
    await expect(networkStats).toContainText('Fixed_Priority_Network');
    await expect(page.getByTestId('timeline-proc-jobs-2')).toHaveText('10');
    await expect(page.getByTestId('timeline-proc-overhead')).not.toHaveText('0');
    const transactionSection = page.getByTestId('timeline-stats-transactions');
    const transactionRows = transactionSection.locator('.timeline-stats-tree-item');
    await expect(transactionRows).toHaveCount(2);
    await expect(transactionRows.nth(0)).toContainText('Trans_1');
    await expect(transactionRows.nth(0)).toContainText(
      '3 tasks · 3 handlers · end-to-end · J 50',
    );
    await expect(transactionRows.nth(0)).toContainText('★ 3450');
    await expect(transactionRows.nth(1)).toContainText('Trans_2');
    await expect(transactionRows.nth(1)).toContainText(
      '5 tasks · 5 handlers · end-to-end',
    );
    await expect(transactionRows.nth(1)).toContainText('★ 2950');
    await page.getByTestId('timeline-transaction-stats-toggle-0').click();
    const trans1Jobs = page.getByTestId('timeline-transaction-stats-jobs-0');
    await expect(trans1Jobs).toBeVisible();
    await expect(page.getByTestId('timeline-transaction-chain-0')).toContainText(
      'Max_Jitter 50',
    );
    await expect(
      page.getByTestId('timeline-transaction-job-row-0-1'),
    ).toContainText('10000');
    await expect(
      page.getByTestId('timeline-transaction-job-row-0-1'),
    ).toContainText('Completed');

    // 100% fits the complete horizon; zooming in increases the scroll width
    // and Fit returns to the whole-horizon view.
    await expect(page.getByTestId('timeline-zoom-label')).toHaveText('100%');
    await expect(page.getByTestId('timeline-zoom-out')).toBeDisabled();
    await expect(page.getByTestId('timeline-zoom-fit')).toBeDisabled();
    const fitMetrics = await page.getByTestId('timeline-scroll').evaluate((el) => ({
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
    }));
    expect(fitMetrics.scrollWidth).toBeLessThanOrEqual(fitMetrics.clientWidth + 2);
    await expect(page.getByTestId('timeline-zoom-range')).toHaveAttribute(
      'title',
      /fit full horizon 20000.*about 20 time units visible/,
    );
    await page.getByTestId('timeline-zoom-in').click();
    await expect(page.getByTestId('timeline-zoom-label')).toHaveText('125%');
    await expect(page.getByTestId('timeline-zoom-fit')).toBeEnabled();
    await page.getByTestId('timeline-zoom-fit').click();
    await expect(page.getByTestId('timeline-zoom-label')).toHaveText('100%');

    // Processor lanes can be reordered by dragging their processor icon.
    await page.getByTestId('timeline-view-processor').click();
    const processorGroups = page.locator('.timeline-processor-group');
    await expect(
      processorGroups.nth(0).locator('.timeline-processor-row'),
    ).toContainText('CPU_1');
    const cpu1DragHandle = page.getByTestId('timeline-processor-drag');
    await expect(cpu1DragHandle).toBeVisible();
    const dragHandleBox = await cpu1DragHandle.boundingBox();
    const redGroupBox = await processorGroups.nth(2).boundingBox();
    expect(dragHandleBox && redGroupBox).toBeTruthy();
    const dragStartX = dragHandleBox!.x + dragHandleBox!.width / 2;
    const dragStartY = dragHandleBox!.y + dragHandleBox!.height / 2;
    const dragTargetY = redGroupBox!.y + redGroupBox!.height - 4;
    await page.mouse.move(dragStartX, dragStartY);
    await page.mouse.down();
    await page.mouse.move(dragStartX, dragTargetY, { steps: 6 });
    await expect(processorGroups.nth(0)).toHaveClass(/is-dragging/);
    await expect(page.locator('.timeline-processor-group.is-drop-after')).toHaveCount(1);
    await page.mouse.up();
    await expect(
      processorGroups.nth(0).locator('.timeline-processor-row'),
    ).toContainText('CPU_2');
    await expect(
      processorGroups.nth(1).locator('.timeline-processor-row'),
    ).toContainText('RED_1');
    await expect(
      processorGroups.nth(2).locator('.timeline-processor-row'),
    ).toContainText('CPU_1');
    await expect(processorGroups.nth(2)).toContainText('Trans_1.Proc_11');
    await expect(processorGroups.nth(2).locator('.timeline-task-row').first()).toBeVisible();
    // Keyboard fallback moves the focused lane up one position.
    await page.getByTestId('timeline-processor-drag').press('ArrowUp');
    await expect(
      processorGroups.nth(1).locator('.timeline-processor-row'),
    ).toContainText('CPU_1');

    // Export the Processor view including the RED_1 network lane as PNG.
    await page.getByTestId('timeline-save-button').click();
    await expect(page.getByTestId('timeline-export-dialog')).toBeVisible();
    const [pngDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('timeline-export-png').click(),
    ]);
    expect(pngDownload.suggestedFilename()).toBe(
      'linear-transactions-only-timeline-0-20000.png',
    );
    const fs = await import('node:fs');
    const pngBytes = fs.readFileSync((await pngDownload.path())!);
    expect(pngBytes.subarray(0, 8)).toEqual(
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    );
    expect(errors).toEqual([]);
  });

  test('timeline simulates handler chains across processors with handler-aware UI, stats and export', async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await page.goto(APP_URL);
    await waitForSeededCases(page);
    await openCase(page, 'simple_fork_join_3proc');
    const timelineTab = page.getByTestId('page-tab-timeline');
    await expect(timelineTab).toBeEnabled();
    await timelineTab.click();
    await expect(page.getByTestId('timeline-not-simulated')).toBeVisible();
    await page.getByTestId('timeline-simulate-button').click();
    await expect(page.getByTestId('timeline-scroll')).toBeVisible();
    await expect(page.getByTestId('timeline-toolbar-hint')).toContainText(
      '4 jobs',
    );

    // Processor view starts collapsed and shows one lane per processor.
    await expect(page.locator('.timeline-processor-row')).toHaveCount(3);
    await expect(page.locator('.timeline-processor-row').nth(0)).toContainText('cpu');
    await expect(page.locator('.timeline-processor-row').nth(1)).toContainText('server1');
    await expect(page.locator('.timeline-processor-row').nth(2)).toContainText('server2');
    await expect(page.locator('.timeline-task-row')).toHaveCount(0);
    // Tooltip reflects transaction, handler and event-chain details.
    await page.locator('.timeline-processor-row .timeline-block').first().hover();
    const tooltip = page.getByTestId('timeline-tooltip');
    await expect(tooltip).toBeVisible();
    await expect(tooltip).toContainText('Task: tr1.t1');
    await expect(tooltip).toContainText('Transaction: tr1');
    await expect(tooltip).toContainText('Handler: Activity');
    await expect(tooltip).toContainText('Events: e1 → e2');
    await page.mouse.move(4, 4);

    // Selecting an interval in a top-level processor lane selects every
    // interval of that transaction activation and draws arrows between its
    // handler tasks in chain order.
    const firstProcessorBlock = page
      .locator('.timeline-processor-row .timeline-block.is-selectable')
      .first();
    const selectedTransactionJobId =
      await firstProcessorBlock.getAttribute('data-transaction-job-id');
    expect(selectedTransactionJobId).toBeTruthy();
    await firstProcessorBlock.click();
    const chainSelection = await page.evaluate(() => {
      const selectedBlocks = Array.from(
        document.querySelectorAll(
          '.timeline-processor-row .timeline-block.is-selected',
        ),
      );
      return {
        count: selectedBlocks.length,
        transactionJobIds: Array.from(
          new Set(
            selectedBlocks.map((block) =>
              block.getAttribute('data-transaction-job-id'),
            ),
          ),
        ),
        jobIds: Array.from(
          new Set(
            selectedBlocks.map((block) => block.getAttribute('data-job-id')),
          ),
        ),
        arrowLines: document.querySelectorAll(
          '.timeline-chain-arrow-line',
        ).length,
      };
    });
    expect(chainSelection.count).toBeGreaterThan(1);
    expect(chainSelection.transactionJobIds).toEqual([
      selectedTransactionJobId,
    ]);
    expect(chainSelection.jobIds.length).toBeGreaterThan(1);
    expect(chainSelection.arrowLines).toBe(chainSelection.jobIds.length - 1);
    await expect(page.getByTestId('timeline-chain-arrows')).toBeVisible();
    await firstProcessorBlock.click();
    await expect(page.locator('.timeline-block.is-selected')).toHaveCount(0);
    await expect(page.getByTestId('timeline-chain-arrows')).toHaveCount(0);

    // Expanding each processor reveals its activity/handler task lanes.
    await page.locator('[data-testid="timeline-processor-toggle"]').click();
    await page.locator('[data-testid="timeline-processor-toggle-1"]').click();
    await page.locator('[data-testid="timeline-processor-toggle-2"]').click();
    const taskRows = page.locator('.timeline-processor-children .timeline-task-row');
    await expect(taskRows).toHaveCount(4);
    await expect(taskRows.nth(0)).toContainText('tr1.t1');
    await expect(taskRows.nth(1)).toContainText('tr1.t2');
    await expect(taskRows.nth(2)).toContainText('tr1.t3');
    await expect(taskRows.nth(3)).toContainText('tr1.t4');
    await expect(taskRows.nth(1)).toContainText('Activity');

    // The legend includes the handler chain summary for multi-handler transactions.
    const chainLegend = page.getByTestId('timeline-legend-chain-0');
    await expect(chainLegend).toContainText('tr1');
    await expect(chainLegend).toContainText('Multicast');
    await expect(chainLegend).toContainText('Barrier');

    // Task view shows one lane per activity handler.
    await page.getByTestId('timeline-view-task').click();
    await expect(page.locator('.timeline-task-row')).toHaveCount(4);
    await expect(page.locator('.timeline-task-row').nth(0)).toContainText('tr1.t1');
    await expect(page.locator('.timeline-task-row').nth(3)).toContainText('tr1.t4');

    // Statistics expand automatically after Simulate and show end-to-end
    // transaction jobs and per-handler task detail.
    await expect(page.getByTestId('timeline-stats-toggle')).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    await expect(page.getByTestId('timeline-stats-body')).toBeVisible();
    await expect(
      page.locator('[data-testid^="timeline-processor-stats-row"]'),
    ).toHaveCount(3);
    const transactionSection = page.getByTestId('timeline-stats-transactions');
    const transactionRows = transactionSection.locator('.timeline-stats-tree-item');
    await expect(transactionRows).toHaveCount(1);
    await expect(transactionRows.first()).toContainText('tr1');
    await expect(transactionRows.first()).toContainText(
      '4 tasks · 6 handlers · end-to-end',
    );
    await expect(transactionRows.first()).toContainText('★ 17.5');
    await page.getByTestId('timeline-transaction-stats-toggle-0').click();
    const transactionJobs = page.getByTestId('timeline-transaction-stats-jobs-0');
    await expect(transactionJobs).toBeVisible();
    await expect(page.getByTestId('timeline-transaction-chain-0')).toContainText(
      'Multicast',
    );
    await expect(page.getByTestId('timeline-transaction-chain-0')).toContainText(
      'Barrier',
    );
    await expect(page.getByTestId('timeline-transaction-job-row-0-1')).toContainText(
      '17.5',
    );
    await expect(page.getByTestId('timeline-transaction-job-row-0-1')).toContainText(
      'Completed',
    );

    const taskSection = page.getByTestId('timeline-stats-tasks');
    const taskStatsRows = taskSection.locator('.timeline-stats-tree-item');
    await expect(taskStatsRows).toHaveCount(4);
    await expect(taskStatsRows.nth(1)).toContainText('tr1.t2');
    await expect(taskStatsRows.nth(1)).toContainText('Activity');

    // Export the multi-handler Task view as PNG.
    await page.getByTestId('timeline-save-button').click();
    await expect(page.getByTestId('timeline-export-dialog')).toBeVisible();
    const [pngDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('timeline-export-png').click(),
    ]);
    expect(pngDownload.suggestedFilename()).toBe(
      'simple-fork-join-3proc-timeline-0-100.png',
    );
    const fs = await import('node:fs');
    const pngBytes = fs.readFileSync((await pngDownload.path())!);
    expect(pngBytes.subarray(0, 8)).toEqual(
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    );

    // A bundled timing-handler model exposes Delay chains in the same views.
    await openCase(page, 'example_with_delays');
    await timelineTab.click();
    await page.getByTestId('timeline-simulate-button').click();
    await expect(page.getByTestId('timeline-scroll')).toBeVisible();
    await expect(page.getByTestId('timeline-legend-chain-0')).toContainText(
      'Delay',
    );
    await expect(page.getByTestId('timeline-stats-toggle')).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    await expect(
      page.getByTestId('timeline-stats-transactions').locator('.timeline-stats-tree-item'),
    ).toHaveCount(3);
    expect(errors).toEqual([]);
  });

  test('graphical visual editor, pages, properties, RM/EDF and unified text Save', async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await page.goto(APP_URL);
    await waitForSeededCases(page);
    await openPage(page, 'visual');
    await expect(page.getByTestId('status-active-case')).toContainText(
      'single_processor_example',
    );
    await expect(page.getByTestId('visual-node-processor-cpu_1')).toBeVisible();
    const processorContainer = page.getByTestId('visual-node-processor-cpu_1');
    await expect(processorContainer.getByTestId('visual-node-scheduler-sched_cpu_1')).toBeVisible();
    await expect(processorContainer.locator('.scheduler-member-box')).toHaveCount(1);
    await expect(page.locator('.visual-link path')).toHaveCount(0);

    // The generated-text footer under the canvas is gone; generated text is
    // checked on the Text page, whose toolbar now hosts Copy/Download.
    await expect(page.getByTestId('visual-generated-details')).toHaveCount(0);
    await expect(page.locator('.visual-footer')).toHaveCount(0);
    await expect(page.getByTestId('visual-utilization')).toContainText('50.00 %');
    await openPage(page, 'text');
    const preview = await editorText(page);
    expect(preview).toContain('Type => Fixed_Priority');
    expect(preview).toContain('Type => Fixed_Priority_Policy');
    expect(preview).toContain('Preassigned => YES');
    expect(preview).toContain('Type => Activity');
    await expect(page.getByTestId('copy-mast-button')).toBeVisible();
    await expect(page.getByTestId('download-mast-button')).toBeVisible();
    await expect(page.locator('.editor-toolbar .editor-hint')).toHaveCount(0);
    await expect(page.getByTestId('text-editor')).not.toContainText('Drag a .txt');
    const saveBox = await page.getByTestId('save-text-button').boundingBox();
    const copyBox = await page.getByTestId('copy-mast-button').boundingBox();
    const downloadBox = await page.getByTestId('download-mast-button').boundingBox();
    expect(saveBox && copyBox && downloadBox).toBeTruthy();
    expect(copyBox!.x).toBeGreaterThan(saveBox!.x + saveBox!.width);
    expect(downloadBox!.x).toBeGreaterThan(copyBox!.x + copyBox!.width);
    const [toolbarDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('download-mast-button').click(),
    ]);
    expect(toolbarDownload.suggestedFilename()).toBe('single_processor_example.txt');
    await openPage(page, 'visual');

    // Drag a node and check inline validation appears in Problems, disabling Run.
    await page.getByTestId('visual-node-processor-cpu_1').locator('.visual-node-head').click();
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
    await page.click('[data-testid="menu-analysis"]');
    await expect(page.getByTestId('menu-run')).toBeDisabled();
    await page.keyboard.press('Escape');
    await page.click('[data-testid="dock-tab-problems"]');
    await expect(
      page
        .getByTestId('problem-row')
        .filter({ hasText: 'single_processor_example' })
        .filter({ hasText: 'must start with a letter' }),
    ).toHaveCount(1);
    await page.getByTestId('prop-processor-name').fill('cpu_1');
    await page.click('[data-testid="menu-analysis"]');
    await expect(page.getByTestId('menu-run')).toBeEnabled();
    await page.keyboard.press('Escape');

    await page.click('[data-testid="add-processor-button"]');
    await expect(page.getByTestId('visual-node-processor-cpu_2')).toBeVisible();
    await expect(page.getByTestId('prop-processor-name')).toHaveValue('cpu_2');
    await page.click('[data-testid="prop-delete-button"]');
    await expect(page.getByTestId('visual-node-processor-cpu_2')).toHaveCount(0);

    // Servers page: selecting the scheduler/processor card shows its info,
    // and its subtitle says what it is instead of only the policy.
    await page.click('[data-testid="visual-tab-servers"]');
    const schedulerCard = page.getByTestId(
      'visual-node-server-scheduler-sched_cpu_1',
    );
    await expect(schedulerCard).toContainText('Primary_Scheduler');
    await expect(schedulerCard).toContainText('Fixed priority');
    // Servers are rendered as boxes inside their scheduler container.
    await expect(schedulerCard.locator('.server-member-box')).toHaveCount(3);
    await expect(
      schedulerCard.getByTestId('visual-node-server-sensor_server'),
    ).toBeVisible();
    await schedulerCard.locator('.visual-node-head').click();
    await expect(page.getByTestId('prop-scheduler-name')).toHaveValue(
      'sched_cpu_1',
    );
    await expect(page.getByTestId('scheduler-host-info')).toContainText('cpu_1');
    await expect(page.getByTestId('scheduler-host-info')).toContainText(
      'Speed factor',
    );

    // Servers page: preassigned and RM priorities.
    await expect(page.getByTestId('visual-node-server-sensor_server')).toBeVisible();
    await page.getByTestId('visual-node-server-sensor_server').click();
    await expect(page.getByTestId('prop-server-preassigned')).toHaveValue('yes');
    await page.click('[data-testid="dock-tab-problems"]');
    await expect(
      page
        .getByTestId('problem-row')
        .filter({ hasText: 'single_processor_example' })
        .filter({ hasText: 'All tasks are Fixed' }),
    ).toHaveCount(1);
    await page.getByTestId('prop-server-preassigned').selectOption('no');
    await expect(
      page
        .getByTestId('problem-row')
        .filter({ hasText: 'single_processor_example' })
        .filter({ hasText: 'All tasks are Fixed' }),
    ).toHaveCount(0);
    await page.getByTestId('prop-server-priority').fill('9');
    await page.click('[data-testid="rm-priorities-button"]');
    await expect(page.getByTestId('prop-server-priority')).toHaveValue('3');
    await openPage(page, 'text');
    expect(await editorText(page)).toContain('Preassigned => NO');
    await openPage(page, 'visual');

    // Shared resources and operations.
    await page.click('[data-testid="visual-tab-shared"]');
    await page.click('[data-testid="add-shared-button"]');
    await expect(page.getByTestId('visual-node-shared-data_1')).toBeVisible();
    await page.getByTestId('prop-shared-name').fill('data_bus');
    await expect(page.getByTestId('visual-node-shared-data_bus')).toBeVisible();

    await page.click('[data-testid="visual-tab-operations"]');
    await page.getByTestId('visual-node-operation-sensor_op').click();
    await expect(
      page.getByRole('button', { name: 'Shared resources to lock help' }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Shared resources to unlock help' }),
    ).toBeVisible();
    await page.getByTestId('prop-operation-lock-data_bus').check();
    await page.getByTestId('prop-operation-unlock-data_bus').check();
    await openPage(page, 'text');
    const afterSharedText = await editorText(page);
    expect(afterSharedText).toContain('Type => Immediate_Ceiling_Resource');
    expect(afterSharedText).toContain('Shared_Resources_To_Lock => (data_bus)');
    expect(afterSharedText).toContain(
      'Shared_Resources_To_Unlock => (data_bus)',
    );
    await openPage(page, 'visual');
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
    await page
      .locator('[data-testid="visual-node-transaction-sensor"] .visual-node-head')
      .click();
    await expect(page.getByTestId('prop-transaction-name')).toHaveValue('sensor');
    await page.getByTestId('tx-external-period-0').fill('11');
    await openPage(page, 'text');
    expect(await editorText(page)).toContain('Period => 11.00');
    await openPage(page, 'visual');
    await page
      .locator('[data-testid="visual-node-transaction-sensor"] .visual-node-head')
      .click();
    await page.getByTestId('tx-external-period-0').fill('10');
    await page.click('[data-testid="add-transaction-button"]');
    await expect(page.getByTestId('visual-node-transaction-transaction_1')).toBeVisible();
    await page.click('[data-testid="prop-delete-button"]');

    // Switching the scheduler to EDF converts its servers and deadlines.
    await page.click('[data-testid="visual-tab-resources"]');
    await page.getByTestId('visual-node-scheduler-sched_cpu_1').click();
    await page.selectOption('[data-testid="prop-scheduler-policy"]', 'edf');
    await expect(page.getByTestId('save-visual-button')).toBeEnabled();
    await expect(page.getByTestId('discard-visual-button')).toBeEnabled();
    await page.getByTestId('save-visual-button').click();
    await expect(page.getByTestId('save-visual-button')).toBeDisabled();
    await expect(page.getByTestId('discard-visual-button')).toBeDisabled();
    await expect(page.getByTestId('status-save-state')).toContainText('Saved');
    await openPage(page, 'text');
    const edfText = await editorText(page);
    expect(edfText).toContain('Type => EDF,');
    expect(edfText).toContain('Type => EDF_Policy');
    expect(edfText).not.toContain('The_Priority');
    expect(edfText).toContain('Deadline => 10.00');

    await openPage(page, 'analysis');
    await runTool(page, 'edf_monoprocessor');
    await expect(page.getByTestId('result-status-badge')).toContainText('Schedulable');

    // Text page is editable; visual edits already regenerated its text.
    await openPage(page, 'text');
    const editor = page.locator('.cm-content');
    await expect(page.getByTestId('save-text-button')).toBeDisabled();
    await expect(editor).toContainText('Type => EDF');

    // Editing valid text and pressing Save updates the system and the Visual page.
    const editedText = `Model ( Model_Name => edited );
Processing_Resource ( Type => Regular_Processor, Name => cpu_text );
Scheduler ( Type => Primary_Scheduler, Name => sched_text, Host => cpu_text, Policy => ( Type => Fixed_Priority, Max_Priority => 100, Min_Priority => 1 ) );
Scheduling_Server ( Type => Regular, Name => server_text, Server_Sched_Parameters => ( Type => Fixed_Priority_Policy, The_Priority => 5, Preassigned => NO ), Scheduler => sched_text );
Operation ( Type => Simple, Name => op_text, Worst_Case_Execution_Time => 1.5 );
Transaction ( Type => Regular, Name => tx_text, External_Events => ( ( Type => Periodic, Name => e_text, Period => 10 ) ), Internal_Events => ( ( Type => Regular, Name => o_text ) ), Event_Handlers => ( ( Type => Activity, Input_Event => e_text, Output_Event => o_text, Activity_Operation => op_text, Activity_Server => server_text ) ) );`;
    await editor.click();
    await editor.fill(editedText);
    await expect(page.getByTestId('text-dirty-label')).toBeVisible();
    await expect(page.getByTestId('save-text-button')).toBeEnabled();
    await page.getByTestId('save-text-button').click();
    await expect(page.getByTestId('save-text-button')).toBeDisabled();
    await expect(page.getByTestId('text-dirty-label')).toHaveCount(0);
    await expect(page.getByTestId('status-save-state')).toContainText('Saved');
    await page.click('[data-testid="dock-tab-log"]');
    await expect(page.getByTestId('log-table')).toContainText(
      'Saved changes to "single_processor_example"',
    );
    await openPage(page, 'visual');
    await expect(page.getByTestId('visual-node-processor-cpu_text')).toBeVisible();
    await page.click('[data-testid="visual-tab-servers"]');
    await expect(page.getByTestId('visual-node-server-server_text')).toBeVisible();

    // Invalid text shows an error in the Text page and Problems, and does not change the system.
    await openPage(page, 'text');
    const editorAgain = page.locator('.cm-content');
    await editorAgain.click();
    await editorAgain.fill('Model ( Model_Name => broken');
    await page.getByTestId('save-text-button').click();
    await expect(page.getByTestId('text-save-error')).toBeVisible();
    await expect(page.getByTestId('text-save-error')).toContainText('Line 1');
    await expect(page.getByTestId('text-dirty-label')).toBeVisible();
    await page.click('[data-testid="dock-tab-problems"]');
    await expect(
      page.getByTestId('problem-row').filter({ hasText: 'Parser' }),
    ).toHaveCount(1);
    await openPage(page, 'visual');
    await page.click('[data-testid="visual-tab-resources"]');
    await expect(page.getByTestId('visual-node-processor-cpu_text')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('Enclosing operations are rendered as containers with member boxes', async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await page.goto(APP_URL);
    await waitForSeededCases(page);
    await openCase(page, 'caseva_example');
    await openPage(page, 'visual');
    await page.click('[data-testid="visual-tab-operations"]');

    const container = page.getByTestId('visual-node-operation-servo_control');
    await expect(container).toBeVisible();
    await expect(container).toContainText('Enclosing operation');
    await expect(container).toContainText('C=1080.0');
    await expect(container).toContainText('12 members');
    await expect(
      page.getByTestId('op-member-servo_control-read_new_point'),
    ).toBeVisible();
    await expect(
      page.getByTestId('op-member-servo_control-insert_error'),
    ).toBeVisible();
    // Contained members are not duplicated as top-level operation boxes.
    await expect(
      page.getByTestId('visual-node-operation-read_new_point'),
    ).toHaveCount(0);

    // Clicking a member selects it in Properties.
    await page.getByTestId('op-member-servo_control-control_servos').click();
    await expect(page.getByTestId('prop-operation-name')).toHaveValue(
      'control_servos',
    );
    // Selecting the enclosing container edits the Enclosing operation itself.
    await container.locator('.visual-node-head').click();
    await expect(page.getByTestId('prop-operation-name')).toHaveValue(
      'servo_control',
    );
    await expect(page.getByTestId('prop-operation-execution')).toHaveValue(
      '1080.0',
    );
    expect(errors).toEqual([]);
  });

  test('Composite operations are rendered as containers with member boxes', async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await page.goto(APP_URL);
    await waitForSeededCases(page);
    await openCase(page, 'example_5_2_4_1');
    await openPage(page, 'visual');
    await page.click('[data-testid="visual-tab-operations"]');

    const container = page.getByTestId('visual-node-operation-a2');
    await expect(container).toBeVisible();
    await expect(container).toContainText('Composite operation');
    await expect(container).toContainText('5 members');
    for (const member of ['a2.1', 'a2.2', 'a2.3', 'a2.4', 'a2.5']) {
      await expect(page.getByTestId(`op-member-a2-${member}`)).toBeVisible();
    }
    // Composite members are nested inside the container, not duplicated at top level.
    await expect(page.getByTestId('visual-node-operation-a2.1')).toHaveCount(0);
    await expect(page.getByTestId('visual-node-operation-a1')).toBeVisible();

    await page.getByTestId('op-member-a2-a2.2').click();
    await expect(page.getByTestId('prop-operation-name')).toHaveValue('a2.2');
    await container.locator('.visual-node-head').click();
    await expect(page.getByTestId('prop-operation-name')).toHaveValue('a2');
    expect(errors).toEqual([]);
  });

  test('transaction flow shows one box per activity and clickable event arrows', async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await page.goto(APP_URL);
    await waitForSeededCases(page);
    await openCase(page, 'example_5_3_5_4');
    await openPage(page, 'visual');
    await page.click('[data-testid="visual-tab-transactions"]');

    // t_1 chains two activities: e1 -> i1 @ isr_1 -> i1 -> s1 @ task_1 -> o1
    await expect(
      page.locator('[data-testid^="tx-activity-t_1-"]'),
    ).toHaveCount(2);
    await expect(page.getByTestId('tx-activity-t_1-0')).toContainText('i1');
    await expect(page.getByTestId('tx-activity-t_1-0')).toContainText('Activity');
    await expect(page.getByTestId('tx-activity-t_1-0')).toContainText('C=');
    await expect(page.getByTestId('tx-activity-t_1-1')).toContainText('s1');
    await expect(page.getByTestId('tx-activity-t_1-1')).toContainText('Activity');
    await expect(page.getByTestId('tx-activity-t_1-1')).toContainText('C=');
    await expect(page.getByTestId('tx-event-t_1-e1')).toBeVisible();
    await expect(page.getByTestId('tx-event-t_1-i1')).toBeVisible();
    await expect(page.getByTestId('tx-event-t_1-o1')).toBeVisible();

    // Event arrows are clickable and open the event data in Properties.
    await page.getByTestId('tx-event-t_1-e1').click();
    const eventData = page.getByTestId('tx-event-data');
    await expect(eventData).toContainText('External event');
    await expect(eventData).toContainText('Sporadic');
    await expect(eventData).toContainText('50.000');
    await expect(eventData).toContainText('0.000');
    await page.getByTestId('tx-event-t_1-i1').click();
    await expect(eventData).toContainText('Internal event');
    await expect(eventData).toContainText('None (optional)');
    await page.getByTestId('tx-event-t_1-o1').click();
    await expect(eventData).toContainText('Hard Global Deadline');
    await expect(eventData).toContainText('5.000');
    await expect(eventData).toContainText('e1');

    // "Edit in transaction" selects the owning transaction; activity boxes do too.
    await page.getByTestId('tx-event-open-transaction').click();
    await expect(page.getByTestId('prop-transaction-name')).toHaveValue('t_1');
    await page.getByTestId('tx-event-t_1-o1').click();
    await page.getByTestId('tx-activity-t_1-1').click();
    await expect(page.getByTestId('tx-handler-operation-1')).toHaveValue('s1');
    await expect(page.getByTestId('tx-handler-server-1')).toHaveValue('task_1');

    // Sidebar arrow buttons navigate to the handler's operation and server,
    // and browser Back restores the transaction handler selection.
    await page.getByTestId('tx-handler-open-operation-1').click();
    await expect(page.getByTestId('visual-tab-operations')).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(page.getByTestId('prop-operation-name')).toHaveValue('s1');
    await page.goBack();
    await expect(page.getByTestId('visual-tab-transactions')).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(page.getByTestId('tx-handler-operation-1')).toHaveValue('s1');
    await page.getByTestId('tx-handler-open-server-1').click();
    await expect(page.getByTestId('visual-tab-servers')).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(page.getByTestId('prop-server-name')).toHaveValue('task_1');
    await page.goBack();
    await expect(page.getByTestId('visual-tab-transactions')).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(page.getByTestId('tx-handler-server-1')).toHaveValue('task_1');
    // Selecting events/activities alone does not convert the text case.
    expect(errors).toEqual([]);
  });

  test('all MAST event handler types are editable and serialized', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto(APP_URL);
    await waitForSeededCases(page);
    await openPage(page, 'visual');
    await page.click('[data-testid="visual-tab-transactions"]');
    const readGenerated = async () => {
      await openPage(page, 'text');
      const content = await editorText(page);
      await openPage(page, 'visual');
      await page.click('[data-testid="visual-tab-transactions"]');
      await page.getByTestId('tx-activity-sensor-0').click();
      return content;
    };
    const expectGenerated = async (...snippets: string[]) => {
      const content = await readGenerated();
      for (const snippet of snippets) expect(content).toContain(snippet);
    };

    // Select the single Activity handler of the sensor transaction.
    await page.getByTestId('tx-activity-sensor-0').click();
    await expect(
      page.getByRole('button', { name: 'Handler type help' }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Input event help' }),
    ).toBeVisible();
    const typeSelect = page.getByTestId('tx-handler-type-0');
    await expect(typeSelect).toHaveValue('Activity');

    // Multicast (fork): takes the existing output event into its output list.
    await typeSelect.selectOption('Multicast');
    await expect(page.getByTestId('tx-handler-output-list-0-o_sensor')).toBeChecked();
    await expectGenerated('Type => Multicast', 'Output_Events_List => ( o_sensor )');
    await expect(page.getByTestId('tx-activity-sensor-0')).toContainText('Multicast');

    // Concentrator (merge): prefills the input list from the existing input event.
    await typeSelect.selectOption('Concentrator');
    await expect(page.getByTestId('tx-handler-input-list-0-e_sensor')).toBeChecked();
    await expectGenerated(
      'Type => Concentrator',
      'Input_Events_List => ( e_sensor )',
      'Output_Event => o_sensor',
    );

    // Barrier uses the same input list / output event fields.
    await typeSelect.selectOption('Barrier');
    await expectGenerated('Type => Barrier');

    // Delivery_Server and Query_Server expose their policy fields.
    await typeSelect.selectOption('Delivery_Server');
    await expectGenerated('Type => Delivery_Server');
    await page.getByTestId('tx-handler-delivery-policy-0').selectOption('RANDOM');
    await expectGenerated('Delivery_Policy => RANDOM');
    await expect(page.getByTestId('tx-activity-sensor-0')).toContainText('RANDOM');

    await typeSelect.selectOption('Query_Server');
    await expectGenerated('Type => Query_Server');
    await page.getByTestId('tx-handler-request-policy-0').selectOption('FIFO');
    await expectGenerated('Request_Policy => FIFO');
    await expect(page.getByTestId('tx-activity-sensor-0')).toContainText('FIFO');

    // Rate_Divisor, Delay and Offset expose their timing fields.
    await typeSelect.selectOption('Rate_Divisor');
    await page.getByTestId('tx-handler-rate-factor-0').fill('3');
    await expectGenerated('Type => Rate_Divisor', 'Rate_Factor => 3');

    await typeSelect.selectOption('Delay');
    await page.getByTestId('tx-handler-delay-min-0').fill('2');
    await page.getByTestId('tx-handler-delay-max-0').fill('4');
    await expectGenerated(
      'Type => Delay',
      'Delay_Min_Interval => 2.00',
      'Delay_Max_Interval => 4.00',
    );

    await typeSelect.selectOption('Offset');
    await page.getByTestId('tx-handler-referenced-0').selectOption('e_sensor');
    await expectGenerated('Type => Offset', 'Referenced_Event => e_sensor');
    await expect(page.getByTestId('tx-activity-sensor-0')).toContainText('Offset');

    // Back to a System_Timed_Activity.
    await typeSelect.selectOption('System_Timed_Activity');
    await expectGenerated('Type => System_Timed_Activity');
    await expect(page.getByTestId('tx-activity-sensor-0')).toContainText(
      'System Timed Activity',
    );
    expect(errors).toEqual([]);
  });

  test('secondary schedulers are editable in the Visual editor and serialized', async ({
    page,
  }) => {
    trackErrors(page);
    await page.goto(APP_URL);
    await waitForSeededCases(page);
    await openPage(page, 'visual');
    await expect(page.getByTestId('status-active-case')).toContainText(
      'single_processor_example',
    );
    await page.click('[data-testid="add-secondary-scheduler-button"]');
    const scheduler = page.getByTestId(
      'visual-node-scheduler-secondary_sensor_server',
    );
    await expect(scheduler).toBeVisible();
    await expect(page.getByTestId('prop-scheduler-server')).toHaveValue(
      'sensor_server',
    );
    await expect(page.getByTestId('prop-scheduler-policy')).toHaveValue('edf');
    await expect(page.getByTestId('secondary-scheduler-hint')).toContainText(
      'Secondary scheduler',
    );
    await openPage(page, 'text');
    const text = await editorText(page);
    expect(text).toContain('Type => Secondary_Scheduler');
    expect(text).toContain('Name => secondary_sensor_server');
    expect(text).toContain('Server => sensor_server');
    await openPage(page, 'visual');
    await page.click('[data-testid="visual-tab-servers"]');
    await expect(
      page.getByTestId(
        'visual-node-server-scheduler-secondary_sensor_server',
      ),
    ).toContainText('Secondary_Scheduler');
  });

  test('right-clicking empty visual canvas offers that page New actions', async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await page.goto(APP_URL);
    await waitForSeededCases(page);
    await openCase(page, 'single_processor_example');
    await openPage(page, 'visual');
    await page.click('[data-testid="visual-tab-resources"]');

    const menu = page.getByTestId('canvas-context-menu');
    const openEmptyCanvasMenu = async () => {
      const pane = page.locator('.visual-canvas-pane');
      const box = await pane.boundingBox();
      expect(box).toBeTruthy();
      await page.mouse.click(box!.x + box!.width - 30, box!.y + box!.height - 30, {
        button: 'right',
      });
      await expect(menu).toBeVisible();
    };

    // Resources: same New actions as the toolbar above the canvas.
    await openEmptyCanvasMenu();
    await expect(menu.locator('[role="menuitem"]')).toHaveCount(4);
    await expect(page.getByTestId('canvas-menu-new-processor')).toContainText(
      'New Processor',
    );
    await expect(page.getByTestId('canvas-menu-new-network')).toContainText(
      'New Fixed Priority Network',
    );
    await expect(page.getByTestId('canvas-menu-new-scheduler')).toContainText(
      'New Primary Scheduler',
    );
    await expect(
      page.getByTestId('canvas-menu-new-secondary-scheduler'),
    ).toContainText('New Secondary Scheduler');
    await page.getByTestId('canvas-menu-new-processor').click();
    await expect(page.getByTestId('visual-node-processor-cpu_2')).toBeVisible();
    await openEmptyCanvasMenu();
    await page.getByTestId('canvas-menu-new-network').click();
    await expect(page.getByTestId('visual-node-network-network_1')).toBeVisible();

    const schedulerCount = await page.locator('[data-node-kind="scheduler"]').count();
    await openEmptyCanvasMenu();
    await page.getByTestId('canvas-menu-new-scheduler').click();
    await expect(page.locator('[data-node-kind="scheduler"]')).toHaveCount(
      schedulerCount + 1,
    );

    // Servers.
    await page.click('[data-testid="visual-tab-servers"]');
    await openEmptyCanvasMenu();
    await expect(menu.locator('[role="menuitem"]')).toHaveCount(1);
    await expect(page.getByTestId('canvas-menu-new-server')).toContainText(
      'New Scheduling Server',
    );
    const serverCount = await page.locator('[data-node-kind="server"]').count();
    await page.getByTestId('canvas-menu-new-server').click();
    await expect(page.locator('[data-node-kind="server"]')).toHaveCount(
      serverCount + 1,
    );

    // Shared: works over the empty-canvas placeholder too.
    await page.click('[data-testid="visual-tab-shared"]');
    await openEmptyCanvasMenu();
    await expect(menu.locator('[role="menuitem"]')).toHaveCount(1);
    await expect(page.getByTestId('canvas-menu-new-shared')).toContainText(
      'New Shared Resource',
    );
    await page.getByTestId('canvas-menu-new-shared').click();
    await expect(page.getByTestId('visual-node-shared-data_1')).toBeVisible();

    // Operations: both New operation kinds.
    await page.click('[data-testid="visual-tab-operations"]');
    await openEmptyCanvasMenu();
    await expect(menu.locator('[role="menuitem"]')).toHaveCount(2);
    await expect(
      page.getByTestId('canvas-menu-new-simple-operation'),
    ).toContainText('New Simple Operation');
    await expect(
      page.getByTestId('canvas-menu-new-composite-operation'),
    ).toContainText('New Composite Operation');
    await page.getByTestId('canvas-menu-new-simple-operation').click();
    await expect(page.getByTestId('visual-node-operation-operation_1')).toBeVisible();
    await openEmptyCanvasMenu();
    await page.getByTestId('canvas-menu-new-composite-operation').click();
    await expect(page.getByTestId('visual-node-operation-composite_1')).toBeVisible();

    // Transactions.
    await page.click('[data-testid="visual-tab-transactions"]');
    await openEmptyCanvasMenu();
    await expect(menu.locator('[role="menuitem"]')).toHaveCount(1);
    await expect(page.getByTestId('canvas-menu-new-transaction')).toContainText(
      'New Transaction',
    );
    await page.getByTestId('canvas-menu-new-transaction').click();
    await expect(
      page.getByTestId('visual-node-transaction-transaction_1'),
    ).toBeVisible();

    // Escape closes the menu without changing the model.
    await openEmptyCanvasMenu();
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('multi-output handlers render every output arrow from one handler box', async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await page.goto(APP_URL);
    await waitForSeededCases(page);
    await openPage(page, 'visual');
    await page.click('[data-testid="visual-tab-transactions"]');

    // Turn the sensor Activity into a Multicast with one existing output.
    await page.getByTestId('tx-activity-sensor-0').click();
    await page.getByTestId('tx-handler-type-0').selectOption('Multicast');
    await expect(
      page.getByTestId('tx-handler-output-list-0-o_sensor'),
    ).toBeChecked();

    // Add two more internal events to the transaction, then choose them as
    // additional outputs of the same handler.
    await page.getByTestId('tx-handler-open-transaction').click();
    await expect(page.getByTestId('prop-transaction-name')).toHaveValue('sensor');
    await page.getByTestId('add-internal-event-button').click();
    await page.getByTestId('add-internal-event-button').click();
    await page.getByTestId('tx-activity-sensor-0').click();
    await page.getByTestId('tx-handler-output-list-0-o_sensor_2').check();
    await page.getByTestId('tx-handler-output-list-0-o_sensor_3').check();

    await openPage(page, 'text');
    expect(await editorText(page)).toContain(
      'Output_Events_List => ( o_sensor, o_sensor_2, o_sensor_3 )',
    );
    await openPage(page, 'visual');
    await page.click('[data-testid="visual-tab-transactions"]');

    // The handler is drawn once and spans the three stacked output arrows.
    await expect(page.locator('[data-testid^="tx-activity-sensor-"]')).toHaveCount(1);
    const handlerBox = await page.getByTestId('tx-activity-sensor-0').boundingBox();
    expect(handlerBox).toBeTruthy();
    expect(handlerBox!.height).toBeGreaterThan(140);

    const arrowIds = [
      'tx-event-sensor-o_sensor',
      'tx-event-sensor-o_sensor_2',
      'tx-event-sensor-o_sensor_3',
    ];
    const arrowBoxes = [];
    for (const id of arrowIds) {
      const arrow = page.getByTestId(id);
      await expect(arrow).toBeVisible();
      const box = await arrow.boundingBox();
      expect(box).toBeTruthy();
      arrowBoxes.push(box!);
    }
    // All output arrows sit at the right edge of the box, stacked vertically.
    for (const box of arrowBoxes) {
      expect(box.x).toBeGreaterThan(handlerBox!.x + handlerBox!.width);
      expect(Math.abs(box.x - arrowBoxes[0].x)).toBeLessThanOrEqual(2);
    }
    expect(new Set(arrowBoxes.map((box) => Math.round(box.y))).size).toBe(3);

    // Each extra output arrow is clickable and shows its own event data.
    await page.getByTestId('tx-event-sensor-o_sensor_3').click();
    await expect(page.getByTestId('tx-event-data')).toContainText('o_sensor_3');
    expect(errors).toEqual([]);
  });

  test('transaction context menus, insert-after and empty new transactions', async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await page.goto(APP_URL);
    await waitForSeededCases(page);
    await openCase(page, 'example_5_3_5_4');
    await openPage(page, 'visual');
    await page.click('[data-testid="visual-tab-transactions"]');

    // Right-click an event handler: menu only offers adding after and delete.
    await page.getByTestId('tx-activity-t_1-1').click({ button: 'right' });
    const menu = page.getByTestId('tx-context-menu');
    await expect(menu).toBeVisible();
    await expect(menu).toContainText('Add event handler after');
    await expect(menu).toContainText('Add internal event after');
    await expect(menu).not.toContainText('Add external event');
    await expect(menu).not.toContainText('before');
    await expect(menu).toContainText('Open operation');
    await expect(menu).toContainText('Open server');
    await expect(menu).toContainText('Delete event handler');
    await page.getByTestId('tx-menu-add-handler-after').click();
    await expect(
      page.locator('[data-testid^="tx-activity-t_1-"]'),
    ).toHaveCount(3);
    // The newly inserted event handler is selected and editable.
    await expect(page.getByTestId('tx-handler-operation-2')).toBeVisible();

    // Right-click event arrows: adding another event after an event is not
    // allowed (it would create a dangling event); only a handler can follow.
    for (const eventId of ['tx-event-t_1-e1', 'tx-event-t_1-i1']) {
      await page.getByTestId(eventId).click({ button: 'right' });
      await expect(menu).not.toContainText('before');
      await expect(menu).toContainText('Add event handler after');
      await expect(menu).not.toContainText('Add external event');
      await expect(menu).not.toContainText('Add internal event');
      await expect(
        page.getByTestId('tx-menu-add-external-event-after'),
      ).toHaveCount(0);
      await expect(
        page.getByTestId('tx-menu-add-internal-event-after'),
      ).toHaveCount(0);
      await page.keyboard.press('Escape');
    }
    // Sidebar for a selected event only offers adding a handler.
    await page.getByTestId('tx-event-t_1-e1').click();
    await expect(page.getByTestId('add-handler-button')).toBeVisible();
    await expect(page.getByTestId('add-external-event-button')).toHaveCount(0);
    await expect(page.getByTestId('add-internal-event-button')).toHaveCount(0);
    await expect(page.getByTestId('tx-event-t_1-i1')).toBeVisible();

    // Sidebar Add buttons mirror the right-click menu for the selected
    // handler: handler/internal event are allowed, external event is not.
    await page.getByTestId('tx-activity-t_1-1').click();
    await expect(page.getByTestId('tx-handler-operation-1')).toBeVisible();
    await expect(page.getByTestId('add-handler-button')).toBeVisible();
    await expect(page.getByTestId('add-internal-event-button')).toBeVisible();
    await expect(page.getByTestId('add-external-event-button')).toHaveCount(0);
    await page.getByTestId('add-handler-button').click();
    await expect(
      page.locator('[data-testid^="tx-activity-t_1-"]'),
    ).toHaveCount(4);
    // Inserted right after the selected handler, before the following one.
    await expect(page.getByTestId('tx-handler-operation-2')).toBeVisible();
    // Delete the selected event handler from its context menu.
    await page.getByTestId('tx-activity-t_1-1').click({ button: 'right' });
    await expect(menu).not.toContainText('before');
    await page.getByTestId('tx-menu-delete').click();
    await expect(
      page.locator('[data-testid^="tx-activity-t_1-"]'),
    ).toHaveCount(3);

    // Right-click a transaction card: add elements / delete transaction.
    const t1 = page.getByTestId('visual-node-transaction-t_1');
    await t1.locator('.visual-node-head').click({ button: 'right' });
    await expect(menu).toContainText('Add external event');
    await expect(menu).toContainText('Add internal event');
    await expect(menu).toContainText('Add event handler');
    await expect(menu).toContainText('Delete transaction');
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);

    // A new transaction starts empty and is built from the context menu.
    await openCase(page, 'single_processor_example');
    await openPage(page, 'visual');
    await page.click('[data-testid="visual-tab-transactions"]');
    await page.click('[data-testid="add-transaction-button"]');
    const newTx = page.getByTestId('visual-node-transaction-transaction_1');
    await expect(newTx).toBeVisible();
    await expect(page.getByTestId('tx-flow-transaction_1')).toContainText(
      'Empty transaction',
    );
    await expect(
      page.locator('[data-testid^="tx-activity-transaction_1-"]'),
    ).toHaveCount(0);
    await expect(
      page.locator('[data-testid^="tx-event-transaction_1-"]'),
    ).toHaveCount(0);
    await newTx.locator('.visual-node-head').click({ button: 'right' });
    await page.getByTestId('tx-menu-add-external-event').click();
    await expect(
      page.getByTestId('tx-event-transaction_1-e_transaction_1'),
    ).toBeVisible();
    await expect(page.getByTestId('prop-transaction-name')).toHaveValue(
      'transaction_1',
    );
    await newTx.locator('.visual-node-head').click({ button: 'right' });
    await page.getByTestId('tx-menu-add-handler').click();
    await expect(
      page.locator('[data-testid^="tx-activity-transaction_1-"]'),
    ).toHaveCount(1);
    await newTx.locator('.visual-node-head').click({ button: 'right' });
    await page.getByTestId('tx-menu-delete').click();
    await expect(newTx).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('engine chip opens an info popup; footer is gone; GitHub and multi-color themes', async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await page.goto(APP_URL);
    await waitForSeededCases(page);
    await expect(page.getByTestId('app-footer')).toHaveCount(0);
    await expect(page.locator('.app-footer')).toHaveCount(0);
    // Header brand: sundial-mast emblem + MAST followed tight by italic
    // lowercase amber "web" (no hyphen, no gap).
    await expect(page.locator('.brand-mark svg ellipse')).toHaveAttribute(
      'fill',
      '#35B255',
    );
    await expect(page.locator('.brand-mark svg path')).toHaveCount(2);
    await expect(page.locator('.brand-text h1')).toHaveText('MASTweb');
    const brandWeb = page.locator('.brand-text h1 .brand-web');
    await expect(brandWeb).toHaveCSS('font-style', 'italic');
    await expect(brandWeb).toHaveCSS('color', 'rgb(251, 191, 36)');
    const chip = page.getByTestId('engine-chip');
    await expect(chip).toHaveAttribute('aria-haspopup', 'dialog');
    await chip.click();
    const dialog = page.getByTestId('engine-info-dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('compiled to WebAssembly');
    await expect(dialog).toContainText('GPL-3.0-or-later');
    await expect(dialog).toContainText('github.com/rivasjm/MAST-web');
    await page.getByTestId('engine-info-close').click();
    await expect(dialog).toHaveCount(0);

    // GitHub icon link to the repository at the far right.
    const github = page.getByTestId('github-link');
    await expect(github).toBeVisible();
    await expect(github).toHaveAttribute(
      'href',
      'https://github.com/rivasjm/MAST-web',
    );
    await expect(github).toHaveAttribute('target', '_blank');

    // Default follows the system theme; the toggle cycles through color themes.
    const themeToggle = page.getByTestId('theme-toggle');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await expect(page.locator('html')).toHaveAttribute('data-scheme', 'light');
    await expect(themeToggle).toContainText('Light');
    await expect(themeToggle).not.toContainText('System');
    const themeCycle = [
      { id: 'dark', label: 'Dark', scheme: 'dark' },
      { id: 'ocean', label: 'Ocean', scheme: 'dark' },
      { id: 'forest', label: 'Forest', scheme: 'dark' },
      { id: 'sunset', label: 'Sunset', scheme: 'dark' },
      { id: 'midnight', label: 'Midnight', scheme: 'dark' },
      { id: 'rose', label: 'Rose', scheme: 'light' },
      { id: 'paper', label: 'Paper', scheme: 'light' },
      { id: 'light', label: 'Light', scheme: 'light' },
    ];
    for (const theme of themeCycle) {
      await themeToggle.click();
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme.id);
      await expect(page.locator('html')).toHaveAttribute('data-scheme', theme.scheme);
      await expect(themeToggle).toContainText(theme.label);
    }

    // Storage usage in the status bar matches the font and vertical
    // alignment (text center) of the other footer items.
    const statusMetrics = await page.evaluate(() => {
      const ids = [
        'status-active-case',
        'status-save-state',
        'status-problems',
        'status-storage',
        'status-log',
      ];
      return ids.map((id) => {
        const el = document.querySelector(
          `[data-testid="${id}"]`,
        ) as HTMLElement | null;
        if (!el) return null;
        const style = getComputedStyle(el);
        const range = document.createRange();
        range.selectNodeContents(el);
        const textRect = range.getBoundingClientRect();
        const rect = el.getBoundingClientRect();
        return {
          id,
          family: style.fontFamily,
          size: style.fontSize,
          lineHeight: style.lineHeight,
          textCenterY: textRect.top + textRect.height / 2,
          boxCenterY: rect.top + rect.height / 2,
        };
      });
    });
    expect(statusMetrics.every(Boolean)).toBe(true);
    const storageMetrics = statusMetrics.find(
      (item) => item!.id === 'status-storage',
    )!;
    for (const item of statusMetrics) {
      expect(item!.family).toBe(storageMetrics.family);
      expect(item!.size).toBe(storageMetrics.size);
      expect(Math.abs(item!.textCenterY - storageMetrics.textCenterY)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(item!.boxCenterY - storageMetrics.boxCenterY)).toBeLessThanOrEqual(0.5);
    }

    // Errors/warnings sit immediately next to Log in the footer.
    const storageBox = await page.getByTestId('status-storage').boundingBox();
    const logBox = await page.getByTestId('status-log').boundingBox();
    const problemsBox = await page.getByTestId('status-problems').boundingBox();
    expect(storageBox && logBox && problemsBox).toBeTruthy();
    expect(logBox!.x).toBeGreaterThan(storageBox!.x + storageBox!.width);
    expect(problemsBox!.x).toBeGreaterThan(logBox!.x + logBox!.width);
    expect(problemsBox!.x - (logBox!.x + logBox!.width)).toBeLessThanOrEqual(14);

    // Log and error/warning counters expand or collapse the bottom panel.
    const bottomDock = page.locator('.bottom-dock');
    const statusProblems = page.getByTestId('status-problems');
    const statusLog = page.getByTestId('status-log');
    // The bottom dock starts collapsed when the application opens.
    await expect(bottomDock).toHaveClass(/collapsed/);
    await expect(statusProblems).toHaveAttribute('aria-expanded', 'false');
    await expect(statusLog).toHaveAttribute('aria-expanded', 'false');
    // Clicking Problems while collapsed opens it on Problems.
    await statusProblems.click();
    await expect(bottomDock).toHaveClass(/open/);
    await expect(page.getByTestId('dock-tab-problems')).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(statusProblems).toHaveAttribute('aria-expanded', 'true');
    // Clicking the already-open Problems tab collapses it.
    await statusProblems.click();
    await expect(bottomDock).toHaveClass(/collapsed/);
    await expect(statusProblems).toHaveAttribute('aria-expanded', 'false');
    // Clicking Log while collapsed opens it on Log.
    await statusLog.click();
    await expect(bottomDock).toHaveClass(/open/);
    await expect(page.getByTestId('dock-tab-log')).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(statusLog).toHaveAttribute('aria-expanded', 'true');
    // Clicking the already-open Log tab collapses it again.
    await statusLog.click();
    await expect(bottomDock).toHaveClass(/collapsed/);
    // Clicking Problems while Log was active opens/switches to Problems.
    await statusProblems.click();
    await expect(bottomDock).toHaveClass(/open/);
    await expect(page.getByTestId('dock-tab-problems')).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await statusProblems.click();
    await expect(bottomDock).toHaveClass(/collapsed/);
    expect(errors).toEqual([]);
  });

  test('second toolbar is gone and the Systems sidebar arrows collapse/expand it', async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await page.goto(APP_URL);
    await waitForSeededCases(page);
    await expect(page.locator('.workbench-toolbar')).toHaveCount(0);
    await expect(page.getByTestId('explorer')).toBeVisible();
    await expect(page.locator('.explorer-user-section')).not.toContainText(
      'My systems',
    );

    // The Systems sidebar can be resized horizontally.
    const sidebar = page.locator('.cases-sidebar');
    const sidebarResizer = page.getByTestId('systems-sidebar-resizer');
    await expect(sidebarResizer).toBeVisible();
    const sidebarBefore = await sidebar.boundingBox();
    const sidebarResizerBox = await sidebarResizer.boundingBox();
    expect(sidebarBefore && sidebarResizerBox).toBeTruthy();
    await page.mouse.move(
      sidebarResizerBox!.x + sidebarResizerBox!.width / 2,
      sidebarResizerBox!.y + 120,
    );
    await page.mouse.down();
    await page.mouse.move(
      sidebarResizerBox!.x + sidebarResizerBox!.width / 2 + 80,
      sidebarResizerBox!.y + 120,
      { steps: 5 },
    );
    await page.mouse.up();
    const sidebarAfter = await sidebar.boundingBox();
    expect(sidebarAfter!.width).toBeGreaterThan(sidebarBefore!.width + 40);

    await page.getByTestId('sidebar-collapse-button').click();
    await expect(page.getByTestId('explorer')).toHaveCount(0);
    await expect(page.getByTestId('sidebar-expand-button')).toBeVisible();
    await expect(page.getByTestId('sidebar-mobile-open')).toBeHidden();
    await page.getByTestId('sidebar-expand-button').click();
    await expect(page.getByTestId('explorer')).toBeVisible();
    await expect(page.getByTestId('sidebar-collapse-button')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('Packet_Based_Network, drivers and Message_Transmission are editable in Visual and Simulatable', async ({
    page,
  }) => {
    trackErrors(page);
    await page.goto(APP_URL);
    await waitForSeededCases(page);
    await openCase(page, 'scada_dist');
    await openPage(page, 'visual');
    await expect(page.getByTestId('text-visual-unsupported')).toHaveCount(0);
    await page.click('[data-testid="visual-tab-resources"]');
    await page.getByTestId('visual-node-network-can_bus').click();
    await expect(page.getByTestId('prop-network-type')).toHaveValue(
      'Packet_Based_Network',
    );
    await expect(page.getByTestId('prop-network-throughput')).toHaveValue(
      '100.00',
    );
    await expect(page.getByTestId('network-driver-0')).toBeVisible();
    await expect(page.getByTestId('network-driver-1')).toBeVisible();
    await expect(
      page.getByTestId('prop-network-driver-packet-server-0'),
    ).toHaveValue('can_bus_isr');
    await page.getByTestId('prop-network-throughput').fill('200');
    await page.getByTestId('prop-network-packet-overhead-max-size').fill('4');
    await page.click('[data-testid="visual-tab-operations"]');
    await page.getByTestId('visual-node-operation-temp_msg').click();
    await expect(
      page.locator('.visual-properties select').first(),
    ).toHaveValue('Message_Transmission');
    await page.getByTestId('prop-operation-max-message-size').fill('16');
    await openPage(page, 'text');
    const generated = await editorText(page);
    expect(generated).toContain('Type => Packet_Based_Network');
    expect(generated).toContain('List_of_Drivers');
    expect(generated).toContain('Packet_Driver');
    expect(generated).toContain('Packet_Overhead_Max_Size => 4.00');
    expect(generated).toContain('Throughput => 200.00');
    expect(generated).toContain('Type => Message_Transmission');
    expect(generated).toContain('Max_Message_Size => 16.00');

    // Simulate simple_message from the saved built-in (unchanged) model.
    await openCase(page, 'simple_message');
    await openPage(page, 'timeline');
    await page.getByTestId('timeline-simulate-button').click();
    await expect(page.getByTestId('timeline-scroll')).toBeVisible();
    await expect(page.getByTestId('timeline-simulate-button')).toBeEnabled();
  });

  test('Fixed_Priority_Network drivers are editable in Visual, saved, reopened and simulatable', async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await page.goto(APP_URL);
    await waitForSeededCases(page);
    await page.click('[data-testid="new-case-button"]');
    await expect(page.getByTestId('status-active-case')).toContainText('system');
    await openPage(page, 'text');
    const editor = page.locator('.cm-content');
    await editor.click();
    await editor.fill(`Model ( Model_Name => fpn_driver_demo );
Processing_Resource ( Type => Regular_Processor, Name => cpu, Max_Interrupt_Priority => 32767, Min_Interrupt_Priority => 1 );
Scheduler ( Type => Primary_Scheduler, Name => sched, Host => cpu,
  Policy => ( Type => Fixed_Priority, Max_Priority => 100, Min_Priority => 1 ) );
Processing_Resource ( Type => Fixed_Priority_Network, Name => net, Max_Priority => 600, Min_Priority => 1,
  Packet_Worst_Overhead => 3, Packet_Avg_Overhead => 2, Packet_Best_Overhead => 1,
  Transmission => Half_Duplex, Max_Blocking => 0, Max_Packet_Transmission_Time => 10, Min_Packet_Transmission_Time => 5,
  Speed_Factor => 1 );
Scheduling_Server ( Type => Regular, Name => pkt_srv, Server_Sched_Parameters => ( Type => Fixed_Priority_Policy, The_Priority => 10, Preassigned => NO ), Scheduler => sched );
Scheduling_Server ( Type => Fixed_Priority, Name => net_srv, Server_Sched_Parameters => ( Type => Non_Preemptible_FP_Policy, The_Priority => 5, Preassigned => NO ), Server_Processing_Resource => net );
Operation ( Type => Simple, Name => send_op, Worst_Case_Execution_Time => 1 );
Operation ( Type => Simple, Name => recv_op, Worst_Case_Execution_Time => 1 );
Operation ( Type => Simple, Name => char_send_op, Worst_Case_Execution_Time => 1 );
Operation ( Type => Simple, Name => char_recv_op, Worst_Case_Execution_Time => 1 );
Operation ( Type => Simple, Name => tx_op, Worst_Case_Execution_Time => 2 );
Transaction ( Type => Regular, Name => tx,
  External_Events => ( ( Type => Periodic, Name => ev, Period => 20 ) ),
  Internal_Events => ( ( Type => Regular, Name => out, Timing_Requirements => ( Type => Hard_Global_Deadline, Deadline => 20, Referenced_Event => ev ) ) ),
  Event_Handlers => ( ( Type => Activity, Input_Event => ev, Output_Event => out, Activity_Operation => tx_op, Activity_Server => net_srv ) ) );`);
    await page.getByTestId('save-text-button').click();
    await expect(page.getByTestId('text-dirty-label')).toHaveCount(0);
    await openPage(page, 'visual');
    await expect(page.getByTestId('text-visual-unsupported')).toHaveCount(0);
    await page.click('[data-testid="visual-tab-resources"]');
    await page
      .getByTestId('visual-node-network-net')
      .locator('.visual-node-head')
      .click();
    await expect(page.getByTestId('prop-network-type')).toHaveValue(
      'Fixed_Priority_Network',
    );
    await expect(page.getByTestId('network-drivers-section')).toBeVisible();
    await expect(page.getByTestId('prop-network-add-driver')).toBeVisible();
    await expect(page.getByTestId('network-driver-0')).toHaveCount(0);

    await page.getByTestId('prop-network-add-driver').click();
    await expect(page.getByTestId('network-driver-0')).toBeVisible();
    await page
      .getByTestId('prop-network-driver-type-0')
      .selectOption('Character_Packet_Driver');
    await page
      .getByTestId('prop-network-driver-packet-server-0')
      .selectOption('pkt_srv');
    await page
      .getByTestId('prop-network-driver-packet-send-0')
      .selectOption('send_op');
    await page
      .getByTestId('prop-network-driver-packet-receive-0')
      .selectOption('recv_op');
    await page
      .getByTestId('prop-network-driver-character-server-0')
      .selectOption('pkt_srv');
    await page
      .getByTestId('prop-network-driver-character-send-0')
      .selectOption('char_send_op');
    await page
      .getByTestId('prop-network-driver-character-receive-0')
      .selectOption('char_recv_op');
    await page
      .getByTestId('prop-network-driver-character-transmission-0')
      .fill('-1');
    await expect(page.getByTestId('prop-network-errors')).toContainText(
      'character transmission time must be >= 0',
    );
    await page.click('[data-testid="dock-tab-problems"]');
    await expect(
      page
        .getByTestId('problem-row')
        .filter({ hasText: 'character transmission time must be >= 0' }),
    ).toBeVisible();
    await page
      .getByTestId('prop-network-driver-character-transmission-0')
      .fill('5');
    await expect(page.getByTestId('prop-network-errors')).toHaveCount(0);
    await page.click('[data-testid="dock-tab-problems"]');

    // Switching network type preserves the edited drivers and their fields.
    await page
      .getByTestId('prop-network-type')
      .selectOption('Packet_Based_Network');
    await expect(page.getByTestId('network-driver-0')).toBeVisible();
    await expect(
      page.getByTestId('prop-network-driver-character-transmission-0'),
    ).toHaveValue('5');
    await expect(page.getByTestId('prop-network-throughput')).toBeVisible();
    await page
      .getByTestId('prop-network-type')
      .selectOption('Fixed_Priority_Network');
    await expect(
      page.getByTestId('prop-network-driver-character-transmission-0'),
    ).toHaveValue('5');
    await expect(page.getByTestId('prop-network-packet-worst-overhead')).toHaveValue(
      '3',
    );
    await page.getByTestId('prop-network-transmission').selectOption('FULL_DUPLEX');
    await page.getByTestId('prop-network-max-blocking').fill('4');
    await page.getByTestId('prop-network-speed-factor').fill('2');

    // Adding and deleting a driver updates the list.
    await page.getByTestId('prop-network-add-driver').click();
    await expect(page.getByTestId('network-driver-1')).toBeVisible();
    await page.getByTestId('prop-network-remove-driver-1').click();
    await expect(page.getByTestId('network-driver-1')).toHaveCount(0);
    await expect(page.getByTestId('network-driver-0')).toBeVisible();

    await page.getByTestId('save-visual-button').click();
    await expect(page.getByTestId('save-visual-button')).toBeDisabled();
    await openPage(page, 'text');
    const generated = await editorText(page);
    expect(generated).toContain('Type => Fixed_Priority_Network');
    expect(generated).toContain('Transmission => FULL_DUPLEX');
    expect(generated).toContain('Max_Blocking => 4.00');
    expect(generated).toContain('Speed_Factor => 2.00');
    expect(generated).toContain('List_of_Drivers');
    expect(generated).toContain('Character_Packet_Driver');
    expect(generated).toContain('Packet_Server => pkt_srv');
    expect(generated).toContain('Packet_Send_Operation => send_op');
    expect(generated).toContain('Packet_Receive_Operation => recv_op');
    expect(generated).toContain('Character_Server => pkt_srv');
    expect(generated).toContain('Character_Send_Operation => char_send_op');
    expect(generated).toContain('Character_Receive_Operation => char_recv_op');
    expect(generated).toContain('Character_Transmission_Time => 5.00');

    // Reopen from the Systems list and verify persisted driver fields.
    await openCase(page, 'e1');
    await openCase(page, 'system');
    await openPage(page, 'visual');
    await page.click('[data-testid="visual-tab-resources"]');
    await page
      .getByTestId('visual-node-network-net')
      .locator('.visual-node-head')
      .click();
    await expect(page.getByTestId('network-driver-0')).toBeVisible();
    await expect(page.getByTestId('prop-network-driver-type-0')).toHaveValue(
      'Character_Packet_Driver',
    );
    await expect(
      page.getByTestId('prop-network-driver-character-transmission-0'),
    ).toHaveValue('5');
    await expect(
      page.getByTestId('prop-network-driver-packet-server-0'),
    ).toHaveValue('pkt_srv');
    await expect(page.getByTestId('prop-network-transmission')).toHaveValue(
      'FULL_DUPLEX',
    );

    // The saved Fixed_Priority_Network with its driver is Timeline-eligible.
    const timelineTab = page.getByTestId('page-tab-timeline');
    await expect(timelineTab).toBeEnabled();
    await timelineTab.click();
    await page.getByTestId('timeline-simulate-button').click();
    await expect(page.getByTestId('timeline-scroll')).toBeVisible();
    const processorStats = page.getByTestId('timeline-stats-processor');
    await expect(processorStats).toContainText('net');
    await expect(processorStats).toContainText('cpu');
    expect(errors).toEqual([]);
  });

  test('timeline simulates Stage 4 Composite and cross-processor deadlock reporting', async ({
    page,
  }) => {
    trackErrors(page);
    await page.goto(APP_URL);
    await waitForSeededCases(page);
    await page.click('[data-testid="new-case-button"]');
    await openPage(page, 'text');
    const editor = page.locator('.cm-content');
    await editor.click();
    await editor.fill(`Model ( Model_Name => stage4 );
Processing_Resource ( Type => Regular_Processor, Name => cpu1 );
Processing_Resource ( Type => Regular_Processor, Name => cpu2 );
Scheduler ( Type => Primary_Scheduler, Name => sched1, Host => cpu1,
  Policy => ( Type => Fixed_Priority, Max_Priority => 100, Min_Priority => 1 ) );
Scheduler ( Type => Primary_Scheduler, Name => sched2, Host => cpu2,
  Policy => ( Type => Fixed_Priority, Max_Priority => 100, Min_Priority => 1 ) );
Shared_Resource ( Type => Priority_Inheritance_Resource, Name => r1 );
Shared_Resource ( Type => Priority_Inheritance_Resource, Name => r2 );
Scheduling_Server ( Type => Regular, Name => sa,
  Server_Sched_Parameters => ( Type => Fixed_Priority_Policy, The_Priority => 2, Preassigned => YES ),
  Scheduler => sched1 );
Scheduling_Server ( Type => Regular, Name => sb,
  Server_Sched_Parameters => ( Type => Fixed_Priority_Policy, The_Priority => 2, Preassigned => YES ),
  Scheduler => sched2 );
Scheduling_Server ( Type => Regular, Name => sc,
  Server_Sched_Parameters => ( Type => Fixed_Priority_Policy, The_Priority => 1, Preassigned => YES ),
  Scheduler => sched1 );
Operation ( Type => Simple, Name => a1, Worst_Case_Execution_Time => 1,
  Shared_Resources_To_Lock => ( r1 ) );
Operation ( Type => Simple, Name => a2, Worst_Case_Execution_Time => 1,
  Shared_Resources_To_Lock => ( r2 ), Shared_Resources_To_Unlock => ( r1, r2 ) );
Operation ( Type => Simple, Name => b1, Worst_Case_Execution_Time => 1,
  Shared_Resources_To_Lock => ( r2 ) );
Operation ( Type => Simple, Name => b2, Worst_Case_Execution_Time => 1,
  Shared_Resources_To_Lock => ( r1 ), Shared_Resources_To_Unlock => ( r1, r2 ) );
Operation ( Type => Simple, Name => c1, Worst_Case_Execution_Time => 1 );
Operation ( Type => Composite, Name => compC, Composite_Operation_List => ( c1 ) );
Transaction ( Type => Regular, Name => A,
  External_Events => ( ( Type => Periodic, Name => ea, Period => 100, Max_Jitter => 0, Phase => 0 ) ),
  Internal_Events => ( ( Type => Regular, Name => ia ),
    ( Type => Regular, Name => oa, Timing_Requirements =>
      ( Type => Hard_Global_Deadline, Deadline => 100, Referenced_Event => ea ) ) ),
  Event_Handlers => (
    ( Type => Activity, Input_Event => ea, Output_Event => ia, Activity_Operation => a1, Activity_Server => sa ),
    ( Type => Activity, Input_Event => ia, Output_Event => oa, Activity_Operation => a2, Activity_Server => sa ) ) );
Transaction ( Type => Regular, Name => B,
  External_Events => ( ( Type => Periodic, Name => eb, Period => 100, Max_Jitter => 0, Phase => 0 ) ),
  Internal_Events => ( ( Type => Regular, Name => ib ),
    ( Type => Regular, Name => ob, Timing_Requirements =>
      ( Type => Hard_Global_Deadline, Deadline => 100, Referenced_Event => eb ) ) ),
  Event_Handlers => (
    ( Type => Activity, Input_Event => eb, Output_Event => ib, Activity_Operation => b1, Activity_Server => sb ),
    ( Type => Activity, Input_Event => ib, Output_Event => ob, Activity_Operation => b2, Activity_Server => sb ) ) );
Transaction ( Type => Regular, Name => C,
  External_Events => ( ( Type => Periodic, Name => ec, Period => 100, Max_Jitter => 0, Phase => 0 ) ),
  Internal_Events => ( ( Type => Regular, Name => oc, Timing_Requirements =>
      ( Type => Hard_Global_Deadline, Deadline => 100, Referenced_Event => ec ) ) ),
  Event_Handlers => (
    ( Type => Activity, Input_Event => ec, Output_Event => oc, Activity_Operation => compC, Activity_Server => sc ) ) );`);
    await page.getByTestId('save-text-button').click();
    await expect(page.getByTestId('text-dirty-label')).toHaveCount(0);
    const timelineTab = page.getByTestId('page-tab-timeline');
    await expect(timelineTab).toBeEnabled();
    await timelineTab.click();
    await page.getByTestId('timeline-simulate-button').click();
    await expect(page.getByTestId('timeline-scroll')).toBeVisible();
    const banner = page.getByTestId('timeline-deadlock-banner');
    await expect(banner).toBeVisible();
    await expect(banner).toContainText('Deadlock detected');
    await expect(banner).toContainText('A');
    await expect(banner).toContainText('B');
  });

  test('all bundled examples open in their default editor (Simple if eligible, otherwise Visual) and show every canvas', async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await page.goto(APP_URL);
    await waitForSeededCases(page);
    const examples = [
      'e1',
      'e2',
      'caseva_example',
      'edf_example',
      'example_5_3_5_4',
      'example_5_2_4_1',
      'example_5_3_5_2',
      'np_example1_mast',
      'np_table_16',
      'aperiodic_example',
      'example_5_1_2_2',
      'lehoczky_example_3',
      'edf_uni_processor_3_tasks',
      'example_5_3_5_1',
      'example_5_3_5_3',
      'example_5_3_6_4',
      'example_5_3_7_1',
      'polling_server_example',
      'sporadic_server_example',
      'example_5_2_4_2',
      'controller',
      'caseva_multi',
      'example_EDF_3Proc_6Tran',
      'example_EDF_5Proc_8Tran',
      'di_natale_preemptible',
      'di_natale_non_preemptible',
      'di_natale_w_shared_resource',
      'simple_fork_join_3proc',
      'simple_fork_merge_3proc',
      'example_with_offsets',
      'example_with_delays',
      'example_rate_divisor_1',
      'simple_fork',
      'simple_fork_join',
      'example_8_3_1',
      'example_9_3_4',
      'linear_transactions_only',
      'simple_message',
      'scada_dist',
    ];
    const eligibleSimpleExamples = new Set(['edf_example', 'lehoczky_example_3']);
    for (const example of examples) {
      await openCase(page, example);
      // Double-clicking a system opens the Simple editor when eligible,
      // otherwise the full Visual editor.
      if (eligibleSimpleExamples.has(example)) {
        await expect(page.getByTestId('page-tab-simple')).toHaveAttribute(
          'aria-selected',
          'true',
        );
      } else {
        await expect(page.getByTestId('page-tab-visual')).toHaveAttribute(
          'aria-selected',
          'true',
        );
      }
      await openPage(page, 'visual');
      await expect(page.getByTestId('text-visual-panel')).toBeVisible();
      await expect(page.getByTestId('text-visual-unsupported')).toHaveCount(0);
      await expect(
        page.locator('[data-testid="visual-editor"] [data-node-kind="processor"]').first(),
      ).toBeVisible();
      await expect(
        page.locator('[data-testid="visual-editor"] [data-node-kind="scheduler"]').first(),
      ).toBeVisible();
      await page.click('[data-testid="visual-tab-servers"]');
      await expect(
        page.locator('[data-testid="visual-editor"] [data-node-kind="server"]').first(),
      ).toBeVisible();
      await page.click('[data-testid="visual-tab-operations"]');
      await expect(
        page.locator('[data-testid="visual-editor"] [data-node-kind="operation"]').first(),
      ).toBeVisible();
      await page.click('[data-testid="visual-tab-transactions"]');
      await expect(
        page.locator('[data-testid="visual-editor"] [data-node-kind="transaction"]').first(),
      ).toBeVisible();
      await expect(page.getByTestId('visual-generated-details')).toHaveCount(0);
      await openPage(page, 'text');
      expect((await editorText(page)).length).toBeGreaterThan(20);
      await expect(page.getByTestId('copy-mast-button')).toBeVisible();
      await expect(page.getByTestId('download-mast-button')).toBeVisible();
    }
    await expect(page.getByTestId('problem-row').filter({ hasText: 'not found' })).toHaveCount(0);

    // Renaming a legacy Fixed_Priority_Processor also updates its implicit
    // scheduler and Server_Processing_Resource references.
    await openCase(page, 'example_5_3_5_2');
    await openPage(page, 'visual');
    await page.click('[data-testid="visual-tab-resources"]');
    await page.getByTestId('visual-node-processor-CPU_1').locator('.visual-node-head').click();
    await page.getByTestId('prop-processor-name').fill('CPU_Main');
    await openPage(page, 'text');
    const renamedText = await editorText(page);
    expect(renamedText).toContain('Server_Processing_Resource => CPU_Main');
    expect(renamedText).not.toContain('CPU_1');
    expect(errors).toEqual([]);
  });

  test('unsupported constructs stay read-only and invalid text Save shows an error', async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await page.goto(APP_URL);
    await waitForSeededCases(page);
    await page.click('[data-testid="new-case-button"]');
    await expect(page.getByTestId('status-active-case')).toContainText('system');
    await openPage(page, 'text');
    const editor = page.locator('.cm-content');
    await editor.click();
    await editor.fill(`Model ( Model_Name => mixed );
Processing_Resource ( Type => Regular_Processor, Name => cpu );
Scheduler ( Type => Primary_Scheduler, Name => cpu, Host => cpu, Policy => ( Type => Fixed_Priority, Max_Priority => 100, Min_Priority => 1 ) );
Scheduling_Server ( Type => Regular, Name => srv, Server_Sched_Parameters => ( Type => Fixed_Priority_Policy, The_Priority => 2, Preassigned => NO ), Scheduler => cpu );
Operation ( Type => Simple, Name => op, Worst_Case_Execution_Time => 1 );
Transaction ( Type => Regular, Name => tx,
  External_Events => ( ( Type => Periodic, Name => ev, Period => 10 ) ),
  Internal_Events => ( ( Type => Regular, Name => out1, Timing_Requirements => ( Type => Hard_Global_Deadline, Deadline => 10, Referenced_Event => ev ) ), ( Type => Regular, Name => out2 ) ),
  Event_Handlers => ( ( Type => Query_Server, Input_Event => ev, Output_Events_List => ( out1, out2 ), Request_Policy => Prioritized ) ) );`);
    await expect(page.getByTestId('save-text-button')).toBeEnabled();
    await page.getByTestId('save-text-button').click();
    await expect(page.getByTestId('text-dirty-label')).toHaveCount(0);
    await openPage(page, 'visual');
    await expect(page.getByTestId('text-visual-panel')).toBeVisible();
    await expect(page.getByTestId('text-visual-unsupported')).toContainText(
      'Handler in "tx": unsupported request policy "Prioritized"',
    );
    await expect(page.locator('.visual-readonly-banner')).toBeVisible();
    await expect(page.getByTestId('add-processor-button')).toBeDisabled();
    const ineligibleTimeline = page.getByTestId('page-tab-timeline');
    await expect(ineligibleTimeline).toBeDisabled();
    expect(await ineligibleTimeline.getAttribute('title')).toContain(
      'Timeline unavailable for this system',
    );
    await expect(page.getByTestId('visual-node-processor-cpu')).toBeVisible();
    await page.getByTestId('visual-node-processor-cpu').locator('.visual-node-head').click();
    await expect(page.getByTestId('prop-processor-name')).toBeDisabled();
    await expect(page.getByTestId('prop-delete-button')).toBeDisabled();

    // Invalid syntax shows an error and leaves the saved system unchanged.
    await openPage(page, 'text');
    await editor.click();
    await editor.fill('Model ( Model_Name => broken');
    await page.getByTestId('save-text-button').click();
    await expect(page.getByTestId('text-save-error')).toBeVisible();
    await expect(page.getByTestId('text-save-error')).toContainText('Line 1');
    await expect(page.getByTestId('text-dirty-label')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('New_Sched_Parameters overrides are editable and saved in Visual editor', async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await page.goto(APP_URL);
    await waitForSeededCases(page);
    await page.click('[data-testid="new-case-button"]');
    await expect(page.getByTestId('status-active-case')).toContainText('system');
    await openPage(page, 'text');
    const editor = page.locator('.cm-content');
    await editor.click();
    await editor.fill(`Model ( Model_Name => override_demo );
Processing_Resource ( Type => Regular_Processor, Name => cpu );
Scheduler ( Type => Primary_Scheduler, Name => sched, Host => cpu, Policy => ( Type => Fixed_Priority, Max_Priority => 1000, Min_Priority => 1 ) );
Scheduling_Server ( Type => Regular, Name => srv, Server_Sched_Parameters => ( Type => Fixed_Priority_Policy, The_Priority => 10, Preassigned => NO ), Scheduler => sched );
Operation ( Type => Simple, Name => op, Worst_Case_Execution_Time => 2 );
Transaction ( Type => Regular, Name => tx,
  External_Events => ( ( Type => Periodic, Name => ev, Period => 10 ) ),
  Internal_Events => ( ( Type => Regular, Name => out,
    Timing_Requirements => ( Type => Hard_Global_Deadline, Deadline => 10, Referenced_Event => ev ) ) ),
  Event_Handlers => ( ( Type => Activity, Input_Event => ev, Output_Event => out, Activity_Operation => op, Activity_Server => srv ) ) );`);
    await page.getByTestId('save-text-button').click();
    await expect(page.getByTestId('text-dirty-label')).toHaveCount(0);
    await openPage(page, 'visual');
    await page.click('[data-testid="visual-tab-operations"]');
    await page.getByTestId('visual-node-operation-op').click();
    await expect(
      page.getByRole('button', { name: 'Scheduling override help' }),
    ).toBeVisible();
    const overrideType = page.getByTestId('prop-operation-new-sched-type');
    await expect(overrideType).toHaveValue('');
    await expect(page.getByTestId('prop-operation-new-sched-priority')).toHaveCount(0);

    // Inline validation and Problems reject an out-of-range priority.
    await overrideType.selectOption('Overridden_Fixed_Priority');
    await expect(
      page.getByRole('button', { name: 'Overridden priority (The_Priority) help' }),
    ).toBeVisible();
    const overridePriority = page.getByTestId('prop-operation-new-sched-priority');
    await expect(overridePriority).toBeVisible();
    await overridePriority.fill('0');
    await expect(page.getByTestId('prop-operation-new-sched-error')).toContainText(
      'MAST Priority range 1..32767',
    );
    await page.click('[data-testid="dock-tab-problems"]');
    await expect(page.getByTestId('problems-table')).toContainText(
      'overridden priority',
    );
    await overridePriority.fill('50');
    await expect(page.getByTestId('prop-operation-new-sched-error')).toHaveCount(0);
    await expect(
      page.getByTestId('problem-row').filter({ hasText: 'overridden priority' }),
    ).toHaveCount(0);

    await expect(page.getByTestId('save-visual-button')).toBeEnabled();
    await page.getByTestId('save-visual-button').click();
    await expect(page.getByTestId('save-visual-button')).toBeDisabled();
    await openPage(page, 'text');
    let generated = await editorText(page);
    expect(generated).toContain(
      'New_Sched_Parameters => ( Type => Overridden_Fixed_Priority, The_Priority => 50 )',
    );
    await openPage(page, 'visual');
    await expect(page.getByTestId('page-tab-simple')).toBeDisabled();
    expect(
      await page.getByTestId('page-tab-simple').getAttribute('title'),
    ).toContain('overridden scheduling parameters (New_Sched_Parameters)');
    await expect(page.getByTestId('page-tab-timeline')).toBeDisabled();
    expect(
      await page.getByTestId('page-tab-timeline').getAttribute('title'),
    ).toContain('overridden scheduling parameters');
    await page.click('[data-testid="visual-tab-operations"]');
    await page.getByTestId('visual-node-operation-op').click();

    // Switch to the permanent override and save again.
    await overrideType.selectOption('Overridden_Permanent_FP');
    await overridePriority.fill('120');
    await page.getByTestId('save-visual-button').click();
    await expect(page.getByTestId('save-visual-button')).toBeDisabled();
    await openPage(page, 'text');
    generated = await editorText(page);
    expect(generated).toContain(
      'New_Sched_Parameters => ( Type => Overridden_Permanent_FP, The_Priority => 120 )',
    );
    expect(generated).not.toContain('Overridden_Fixed_Priority');

    // None hides The_Priority and emits no override.
    await openPage(page, 'visual');
    await page.click('[data-testid="visual-tab-operations"]');
    await page.getByTestId('visual-node-operation-op').click();
    await overrideType.selectOption('');
    await expect(page.getByTestId('prop-operation-new-sched-priority')).toHaveCount(0);
    await page.getByTestId('save-visual-button').click();
    await expect(page.getByTestId('save-visual-button')).toBeDisabled();
    await openPage(page, 'text');
    generated = await editorText(page);
    expect(generated).not.toContain('New_Sched_Parameters');
    await expect(page.getByTestId('page-tab-simple')).toBeEnabled();
    await expect(page.getByTestId('page-tab-timeline')).toBeEnabled();
    expect(errors).toEqual([]);
  });

  test('Singular events and extra timing requirements are editable and saved in Visual editor', async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await page.goto(APP_URL);
    await waitForSeededCases(page);
    await page.click('[data-testid="new-case-button"]');
    await openPage(page, 'text');
    const editor = page.locator('.cm-content');
    await editor.click();
    await editor.fill(`Model ( Model_Name => timing_ui );
Processing_Resource ( Type => Regular_Processor, Name => cpu );
Scheduler ( Type => Primary_Scheduler, Name => sched, Host => cpu,
  Policy => ( Type => Fixed_Priority, Max_Priority => 100, Min_Priority => 1 ) );
Scheduling_Server ( Type => Regular, Name => srv,
  Server_Sched_Parameters => ( Type => Fixed_Priority_Policy, The_Priority => 5, Preassigned => YES ),
  Scheduler => sched );
Operation ( Type => Simple, Name => op, Worst_Case_Execution_Time => 1.5 );
Transaction ( Type => Regular, Name => tx,
  External_Events => ( ( Type => Periodic, Name => ev, Period => 10 ) ),
  Internal_Events => ( ( Type => Regular, Name => out,
    Timing_Requirements => ( Type => Hard_Global_Deadline, Deadline => 10, Referenced_Event => ev ) ) ),
  Event_Handlers => ( ( Type => Activity, Input_Event => ev, Output_Event => out,
    Activity_Operation => op, Activity_Server => srv ) ) );`);
    await page.getByTestId('save-text-button').click();
    await expect(page.getByTestId('text-dirty-label')).toHaveCount(0);

    await openPage(page, 'visual');
    await page.click('[data-testid="visual-tab-transactions"]');
    await page
      .locator('[data-testid="visual-node-transaction-tx"] .visual-node-head')
      .click();

    // Singular exposes only Name/Type/Phase, hiding period/interarrival/jitter fields.
    await page.getByTestId('tx-external-type-0').selectOption('Singular');
    await expect(page.getByTestId('tx-external-period-0')).toHaveCount(0);
    await expect(page.getByTestId('tx-external-phase-0')).toBeVisible();
    await page.getByTestId('tx-external-phase-0').fill('7');
    await page.getByTestId('tx-event-tx-ev').click();
    const eventData = page.getByTestId('tx-event-data');
    await expect(eventData).toContainText('Singular');
    await expect(eventData).toContainText('7');
    await page.getByTestId('tx-event-open-transaction').click();

    // Top-level timing requirement selectors include every new MAST kind.
    const timingSelect = page.getByTestId('tx-internal-timing-0');
    for (const type of [
      'Global_Max_Miss_Ratio',
      'Local_Max_Miss_Ratio',
      'Max_Output_Jitter_Req',
      'Composite',
    ]) {
      await expect(timingSelect.locator(`option[value="${type}"]`)).toHaveCount(1);
    }
    await timingSelect.selectOption('Global_Max_Miss_Ratio');
    await page.getByTestId('tx-internal-deadline-0').fill('8');
    await page.getByTestId('tx-internal-referenced-0').selectOption('ev');
    await page.getByTestId('tx-internal-ratio-0').fill('12.5');
    await openPage(page, 'text');
    const globalRatioText = await editorText(page);
    expect(globalRatioText).toContain('Type => Global_Max_Miss_Ratio');
    expect(globalRatioText).toContain('Ratio => 12.5');
    await openPage(page, 'visual');
    await page.click('[data-testid="visual-tab-transactions"]');
    await page
      .locator('[data-testid="visual-node-transaction-tx"] .visual-node-head')
      .click();

    // Local max miss ratio has no referenced-event field.
    await page.getByTestId('tx-internal-timing-0').selectOption('Local_Max_Miss_Ratio');
    await expect(page.getByTestId('tx-internal-referenced-0')).toHaveCount(0);
    await expect(page.getByTestId('tx-internal-ratio-0')).toBeVisible();

    // Composite creates, edits and removes nested simple requirements.
    await page.getByTestId('tx-internal-timing-0').selectOption('Composite');
    await expect(page.getByTestId('tx-internal-add-composite-req-0')).toBeVisible();
    await page.getByTestId('tx-internal-add-composite-req-0').click();
    await expect(page.getByTestId('tx-internal-composite-referenced-0-0')).toHaveValue(
      'ev',
    );
    await page.getByTestId('tx-internal-composite-deadline-0-0').fill('9');
    await page.getByTestId('tx-internal-add-composite-req-0').click();
    await page
      .getByTestId('tx-internal-composite-type-0-1')
      .selectOption('Max_Output_Jitter_Req');
    await page.getByTestId('tx-internal-composite-max-output-jitter-0-1').fill('3');
    await page.getByTestId('tx-internal-add-composite-req-0').click();
    await page
      .getByTestId('tx-internal-composite-type-0-2')
      .selectOption('Local_Max_Miss_Ratio');
    await page.getByTestId('tx-internal-composite-deadline-0-2').fill('20');
    await page.getByTestId('tx-internal-composite-ratio-0-2').fill('5');
    await page.getByTestId('tx-internal-add-composite-req-0').click();
    await expect(page.getByTestId('tx-internal-composite-type-0-3')).toBeVisible();
    await page.getByTestId('tx-internal-remove-composite-req-0-3').click();
    await expect(page.getByTestId('tx-internal-composite-type-0-3')).toHaveCount(0);

    await expect(page.getByTestId('save-visual-button')).toBeEnabled();
    await page.getByTestId('save-visual-button').click();
    await expect(page.getByTestId('save-visual-button')).toBeDisabled();
    await expect(page.getByTestId('status-save-state')).toContainText('Saved');

    await openPage(page, 'text');
    const saved = await editorText(page);
    expect(saved).toContain('Type => Singular');
    expect(saved).toContain('Phase => 7.00');
    expect(saved).toContain('Type => Composite');
    expect(saved).toContain('Requirements_List');
    expect(saved).toContain('Type => Hard_Global_Deadline');
    expect(saved).toContain('Type => Local_Max_Miss_Ratio');
    expect(saved).toContain('Ratio => 5.00');
    expect(saved).toContain('Type => Max_Output_Jitter_Req');
    expect(saved).toContain('Max_Output_Jitter => 3.00');
    expect(saved).not.toContain('Period =>');

    const timelineTab = page.getByTestId('page-tab-timeline');
    await expect(timelineTab).toBeDisabled();
    expect(await timelineTab.getAttribute('title')).toContain('Composite');
    expect(errors).toEqual([]);
  });

  test('analysis toolbar order, transaction tree and results link to Visual', async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await page.goto(APP_URL);
    await waitForSeededCases(page);
    await openPage(page, 'analysis');
    await ensureConfigVisible(page);

    // Analysis tab is separated with a green accent, and Validate sits left of
    // the green Run analysis button.
    const analysisTab = page.getByTestId('page-tab-analysis');
    await expect(analysisTab).toHaveClass(/case-page-tab-analysis/);
    const textTabBox = await page.getByTestId('page-tab-text').boundingBox();
    const analysisTabBox = await analysisTab.boundingBox();
    expect(textTabBox && analysisTabBox).toBeTruthy();
    // A thin vertical separator sits between Text editor and Analysis.
    const tabSeparators = page.locator('.case-pages-tabs .tab-separator');
    await expect(tabSeparators).toHaveCount(1);
    const separatorBox = await tabSeparators.boundingBox();
    expect(separatorBox).toBeTruthy();
    expect(separatorBox!.x).toBeGreaterThan(textTabBox!.x + textTabBox!.width);
    expect(separatorBox!.x + separatorBox!.width).toBeLessThan(analysisTabBox!.x);
    expect(analysisTabBox!.x - (textTabBox!.x + textTabBox!.width)).toBeGreaterThanOrEqual(
      8,
    );
    const validateBox = await page.getByTestId('validate-button').boundingBox();
    const runBox = await page.getByTestId('run-button').boundingBox();
    expect(validateBox && runBox).toBeTruthy();
    // Run analysis is first, Validate second, followed by a separator and the
    // compact analysis options in the requested order.
    expect(runBox!.x + runBox!.width).toBeLessThanOrEqual(validateBox!.x);
    await expect(page.getByTestId('run-button')).toHaveClass(/btn-success/);
    const runBg = await page
      .getByTestId('run-button')
      .evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(runBg).not.toBe('rgba(0, 0, 0, 0)');
    const toolbarOrder = await page
      .locator('.analysis-toolbar [data-testid]')
      .evaluateAll((els) =>
        els
          .map((el) => el.getAttribute('data-testid'))
          .filter((id) =>
            [
              'run-button',
              'validate-button',
              'tool-select',
              'technique-select',
              'opt-ceilings',
              'opt-slacks',
              'advanced-options-button',
            ].includes(id ?? ''),
          ),
      );
    expect(toolbarOrder).toEqual([
      'run-button',
      'validate-button',
      'tool-select',
      'technique-select',
      'opt-ceilings',
      'opt-slacks',
      'advanced-options-button',
    ]);
    await expect(page.getByTestId('opt-assign')).toHaveCount(0);
    await expect(page.getByTestId('opt-verbose')).toHaveCount(0);
    await expect(page.getByTestId('advanced-options-panel')).toHaveCount(0);

    // Advanced options button opens a popover with verbose and timeout.
    const advancedButton = page.getByTestId('advanced-options-button');
    await advancedButton.click();
    const advancedPanel = page.getByTestId('advanced-options-panel');
    await expect(advancedPanel).toBeVisible();
    await expect(page.getByTestId('opt-verbose')).not.toBeChecked();
    // Local/EDF advanced flags are present in the popover.
    await expect(page.getByTestId('opt-local')).not.toBeChecked();
    await expect(page.getByTestId('opt-force-global')).not.toBeChecked();
    await expect(page.getByTestId('opt-scale-vd')).toHaveValue('');
    await expect(page.getByTestId('opt-stop-factor')).toHaveValue('');
    await page.check('[data-testid="opt-local"]');
    await expect(page.getByTestId('opt-local')).toBeChecked();
    await page.check('[data-testid="opt-force-global"]');
    await expect(page.getByTestId('opt-force-global')).toBeChecked();
    await page.fill('[data-testid="opt-scale-vd"]', '2');
    await page.fill('[data-testid="opt-stop-factor"]', '5');
    await expect(page.getByTestId('opt-scale-vd')).toHaveValue('2');
    await expect(page.getByTestId('opt-stop-factor')).toHaveValue('5');
    await page.uncheck('[data-testid="opt-local"]');
    await page.uncheck('[data-testid="opt-force-global"]');
    await page.fill('[data-testid="opt-scale-vd"]', '');
    await page.fill('[data-testid="opt-stop-factor"]', '');
    await expect(page.getByTestId('opt-local')).not.toBeChecked();
    await expect(page.getByTestId('opt-force-global')).not.toBeChecked();
    const timeoutSelect = page.getByTestId('timeout-select');
    await expect(timeoutSelect).toHaveValue('30000');
    await expect(timeoutSelect.locator('option')).toHaveCount(5);
    await expect(timeoutSelect.locator('option[value="0"]')).toHaveText(
      'No timeout',
    );
    await page.check('[data-testid="opt-verbose"]');
    await expect(page.getByTestId('opt-verbose')).toBeChecked();
    await page.uncheck('[data-testid="opt-verbose"]');
    await page.selectOption('[data-testid="timeout-select"]', '0');
    await expect(timeoutSelect).toHaveValue('0');
    // No timeout is selectable and runs to completion when the analysis finishes.
    await page.click('[data-testid="run-button"]');
    await waitForRunToFinish(page);
    await expect(page.getByTestId('result-status-badge')).toContainText(
      'Schedulable',
    );
    await expect(advancedPanel).toHaveCount(0);
    await advancedButton.click();
    await page.selectOption('[data-testid="timeout-select"]', '30000');
    await expect(timeoutSelect).toHaveValue('30000');
    await page.keyboard.press('Escape');
    await expect(advancedPanel).toHaveCount(0);

    // The assignment technique combo includes No assignment and is always
    // visible next to the Analysis tool combo.
    const toolSelect = page.getByTestId('tool-select');
    const techniqueSelect = page.getByTestId('technique-select');
    await expect(toolSelect).toBeVisible();
    await expect(toolSelect.locator('option')).toHaveCount(14);
    await page.selectOption('[data-testid="tool-select"]', 'offset_based_slanted');
    await expect(toolSelect).toHaveValue('offset_based_slanted');
    await page.selectOption('[data-testid="tool-select"]', 'default');
    await expect(techniqueSelect).toBeVisible();
    await expect(techniqueSelect).toBeEnabled();
    await expect(techniqueSelect).toHaveValue('none');
    await expect(techniqueSelect.locator('option')).toHaveCount(11);
    await expect(
      techniqueSelect.locator('option[value="none"]'),
    ).toHaveText('No assignment');
    await expect(
      techniqueSelect.locator('option[value="default"]'),
    ).toHaveText('Automatic assignment');
    const toolBox = await toolSelect.boundingBox();
    const techniqueBox = await techniqueSelect.boundingBox();
    expect(toolBox && techniqueBox).toBeTruthy();
    expect(Math.abs(toolBox!.y - techniqueBox!.y)).toBeLessThanOrEqual(3);
    expect(toolBox!.x + toolBox!.width).toBeLessThanOrEqual(techniqueBox!.x);

    // The assignment help text lives in a hover/focus tooltip next to the combo.
    const assignHelpButton = page.getByTestId('assign-help-button');
    const assignTooltip = page.getByTestId('assign-help-tooltip');
    const helpButtonBox = await assignHelpButton.boundingBox();
    expect(helpButtonBox).toBeTruthy();
    expect(
      helpButtonBox!.x - (techniqueBox!.x + techniqueBox!.width),
    ).toBeLessThanOrEqual(8);
    await expect(assignHelpButton).toBeVisible();
    await expect(assignTooltip).not.toBeVisible();
    await assignHelpButton.hover();
    await expect(assignTooltip).toBeVisible();
    await expect(assignTooltip).toContainText(
      'Let MAST assign priorities or scheduling parameters (-p)',
    );
    await expect(assignTooltip).toContainText('assignment technique');
    expect(helpButtonBox!.width).toBeLessThanOrEqual(14);
    expect(helpButtonBox!.height).toBeLessThanOrEqual(14);

    // Analysis tool, Slack/Utilization and Ceilings use the same compact help
    // pattern with practitioner-oriented technical explanations.
    const analysisHelp = page.getByTestId('analysis-tool-help-button');
    await analysisHelp.hover();
    const analysisTooltip = page.getByTestId('analysis-tool-help-tooltip');
    await expect(analysisTooltip).toBeVisible();
    await expect(analysisTooltip).toContainText('mast_analysis');
    await expect(analysisTooltip).toContainText('default');

    const slackHelp = page.getByTestId('slack-help-button');
    await slackHelp.hover();
    const slackTooltip = page.getByTestId('slack-help-tooltip');
    await expect(slackTooltip).toBeVisible();
    await expect(slackTooltip).toContainText('response time');
    await expect(slackTooltip).toContainText('utilization');

    const ceilingsHelp = page.getByTestId('ceilings-help-button');
    await ceilingsHelp.hover();
    const ceilingsTooltip = page.getByTestId('ceilings-help-tooltip');
    await expect(ceilingsTooltip).toBeVisible();
    await expect(ceilingsTooltip).toContainText('priority ceiling');
    await expect(ceilingsTooltip).toContainText('SRP');

    // Selecting a technique enables assignment and locks ceilings on; No
    // assignment turns assignment off again. The informational bar stays gone.
    await expect(page.locator('.analysis-info-line')).toHaveCount(0);
    await expect(page.getByTestId('tool-description')).toHaveCount(0);
    await expect(page.getByTestId('cli-preview')).toHaveCount(0);
    await page.selectOption('[data-testid="technique-select"]', 'annealing');
    await expect(techniqueSelect).toHaveValue('annealing');
    await expect(page.getByTestId('opt-ceilings')).toBeChecked();
    await expect(page.getByTestId('opt-ceilings')).toBeDisabled();
    await expect(page.getByTestId('technique-description')).toHaveCount(0);
    await page.selectOption('[data-testid="technique-select"]', 'none');
    await expect(techniqueSelect).toHaveValue('none');
    await expect(page.getByTestId('opt-ceilings')).toBeEnabled();
    await page.uncheck('[data-testid="opt-ceilings"]');
    await page.selectOption('[data-testid="tool-select"]', 'default');

    // Configuration remains visible after Run analysis and after Validate.
    await page.click('[data-testid="run-button"]');
    await waitForRunToFinish(page);
    await expect(page.getByTestId('runbar-details')).toBeVisible();
    await expect(page.getByTestId('results-panel-body')).toBeVisible();
    await page.click('[data-testid="validate-button"]');
    await waitForRunToFinish(page);
    await expect(page.getByTestId('runbar-details')).toBeVisible();
    await page.click('[data-testid="run-button"]');
    await waitForRunToFinish(page);
    await expect(page.getByTestId('runbar-details')).toBeVisible();

    // The transaction tree row shows the transaction and deadline; expanding
    // reveals its tasks and timing details.
    await expect(page.getByTestId('analysis-transactions')).toContainText(
      'Transactions',
    );
    const firstTxRow = page.getByTestId('analysis-transaction-row-0');
    await expect(firstTxRow).toContainText('sensor');
    await expect(firstTxRow).toContainText('10.00');
    const transactionsSection = page.getByTestId('analysis-transactions');
    await expect(transactionsSection).toContainText('WCRT');
    await expect(transactionsSection).toContainText('Response / deadline');
    await expect(transactionsSection).toContainText('Status');
    await expect(firstTxRow.locator('[title="Worst-case response time"]')).toBeVisible();
    await expect(firstTxRow.locator('[title="End-to-end deadline"]')).toBeVisible();
    await expect(page.getByTestId('transaction-wcrt-0')).not.toHaveText('—');
    await expect(page.getByTestId('transaction-deadline-0')).toHaveText('10.00');
    await expect(page.getByTestId('transaction-status-0')).toHaveText('Schedulable');
    await expect(firstTxRow.locator('.ratio-cell')).toBeVisible();
    const ratioFillBox = await firstTxRow.locator('.ratio-cell .bar-fill').boundingBox();
    expect(ratioFillBox?.width ?? 0).toBeGreaterThan(0);
    expect(ratioFillBox?.height ?? 0).toBeGreaterThan(0);
    await page.getByTestId('analysis-transaction-toggle-0').click();
    const firstTxExpanded = page.getByTestId('analysis-transaction-tasks-0');
    await expect(firstTxExpanded).toBeVisible();
    await expect(
      firstTxExpanded.getByTestId('transaction-tasks-table-0'),
    ).toContainText('sensor_server');
    const expandedTasksTable = firstTxExpanded.getByTestId('transaction-tasks-table-0');
    await expect(expandedTasksTable).toContainText('Sched Param');
    await expect(expandedTasksTable).toContainText('New assignment');
    await expect(expandedTasksTable).toContainText('Deadline');
    await expect(expandedTasksTable).toContainText('10');

    // Clicking a task opens its details popup, whose links open the Visual
    // editor on the matching notebook page and select the object.
    const flatTasks = page.getByTestId('tasks-flat-table');
    await flatTasks.getByTestId('transaction-task-button-0').click();
    await page
      .getByTestId('task-details-popup')
      .getByTestId('entity-link-operation-sensor_op')
      .click();
    await expect(page.getByTestId('page-tab-visual')).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(page.getByTestId('visual-tab-operations')).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(page.getByTestId('prop-operation-name')).toHaveValue(
      'sensor_op',
    );

    // The Visual editor remembers the selected notebook page across page switches.
    await openPage(page, 'analysis');
    await openPage(page, 'visual');
    await expect(page.getByTestId('visual-tab-operations')).toHaveAttribute(
      'aria-selected',
      'true',
    );

    // Processor link from By processor -> Resources.
    await openPage(page, 'analysis');
    await page
      .getByTestId('resources-table')
      .getByTestId('entity-link-processor-cpu_1')
      .click();
    await expect(page.getByTestId('visual-tab-resources')).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(page.getByTestId('prop-processor-name')).toHaveValue('cpu_1');

    // Transaction link from the transaction tree -> Transactions.
    await openPage(page, 'analysis');
    await page
      .getByTestId('analysis-transaction-row-0')
      .getByTestId('entity-link-transaction-sensor')
      .click();
    await expect(page.getByTestId('visual-tab-transactions')).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(page.getByTestId('prop-transaction-name')).toHaveValue(
      'sensor',
    );

    // Server link from a flat task details popup -> Servers.
    await openPage(page, 'analysis');
    await page
      .getByTestId('tasks-flat-table')
      .getByTestId('transaction-task-button-0')
      .click();
    await page
      .getByTestId('task-details-popup')
      .getByTestId('entity-link-server-sensor_server')
      .click();
    await expect(page.getByTestId('visual-tab-servers')).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(page.getByTestId('prop-server-name')).toHaveValue(
      'sensor_server',
    );
    expect(errors).toEqual([]);
  });

  test('Reset restores initial built-in systems and clears history', async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await page.goto(APP_URL);
    await waitForSeededCases(page);
    await expect(page.locator('.explorer-title')).toHaveCount(0);

    // Create an extra system and a snapshot, then reset everything.
    await page.click('[data-testid="new-case-button"]');
    await expect(page.getByTestId('status-active-case')).toContainText('system');
    await saveSnapshotViaMenu(page);
    await page.click('[data-testid="dock-tab-history"]');
    await expect(page.getByTestId('history-snapshot-row')).toHaveCount(1);
    await expect(page.getByTestId('case-item')).toHaveCount(SEEDED_CASES + 1);

    await page.click('[data-testid="menu-file"]');
    await page.getByTestId('menu-reset-systems').click();
    await expect(page.getByTestId('reset-systems-dialog')).toBeVisible();
    await page.getByTestId('reset-systems-confirm').click();
    // Reset collapses the examples tree instead of leaving Templates expanded.
    await expect(page.getByTestId('example-dir-toggle-root')).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    await expect(page.getByTestId('case-item')).toHaveCount(0);
    await expandAllExampleDirs(page);
    await expect(page.getByTestId('case-item')).toHaveCount(SEEDED_CASES);
    await expect(caseRow(page, 'system')).toHaveCount(0);
    await expect(page.getByTestId('status-active-case')).toContainText(
      'No system open',
    );
    await expect(page.getByTestId('editor-empty')).toBeVisible();
    await expect(page.getByTestId('editor-tab')).toHaveCount(0);
    await expect(page.locator('.bottom-dock')).toHaveClass(/collapsed/);
    await page.click('[data-testid="dock-tab-history"]');
    await expect(page.getByTestId('history-empty')).toBeVisible();
    await page.click('[data-testid="dock-tab-log"]');
    await expect(page.getByTestId('log-table')).toContainText(
      `Reset to ${SEEDED_CASES} initial systems`,
    );

    // Refreshing the browser keeps the post-Reset empty workspace.
    await page.reload({ waitUntil: 'networkidle' });
    await expect(
      page.getByTestId('example-dir-toggle-root').locator('.count-pill'),
    ).toHaveText(String(SEEDED_CASES));
    await expect(page.getByTestId('status-active-case')).toContainText(
      'No system open',
    );
    await expect(page.getByTestId('editor-empty')).toBeVisible();
    await expect(page.getByTestId('editor-tab')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('Restore built-in examples resets built-ins without touching user systems', async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await page.goto(APP_URL);
    await waitForSeededCases(page);

    // Snapshot the built-in that will be modified.
    await saveSnapshotViaMenu(page);
    await page.click('[data-testid="dock-tab-history"]');
    await expect(page.getByTestId('history-snapshot-row')).toHaveCount(1);

    // Rename the built-in and delete another built-in.
    const builtinRow = caseRow(page, 'single_processor_example');
    const builtinId = await builtinRow.getAttribute('data-case-id');
    await page.getByTestId(`case-menu-button-${builtinId}`).click();
    await page.getByRole('menuitem', { name: 'Rename' }).click();
    const renameInput = page.getByTestId('rename-case-input');
    await renameInput.fill('renamed_builtin');
    await renameInput.press('Enter');
    await expect(caseRow(page, 'renamed_builtin')).toBeVisible();
    const e1Row = caseRow(page, 'e1');
    const e1Id = await e1Row.getAttribute('data-case-id');
    await page.getByTestId(`case-menu-button-${e1Id}`).click();
    await page.getByRole('menuitem', { name: 'Delete' }).click();
    await expect(caseRow(page, 'e1')).toHaveCount(0);

    // Create a user system and snapshot it.
    await page.click('[data-testid="new-case-button"]');
    await expect(page.getByTestId('status-active-case')).toContainText('system');
    await saveSnapshotViaMenu(page);
    await expect(page.getByTestId('case-item')).toHaveCount(SEEDED_CASES);
    await page.click('[data-testid="dock-tab-history"]');
    await expect(page.getByTestId('history-snapshot-row')).toHaveCount(1);

    // File → Restore built-in examples resets/restores built-ins only.
    await page.click('[data-testid="menu-file"]');
    await page.getByTestId('menu-restore-builtins').click();
    await expect(page.getByTestId('case-item')).toHaveCount(SEEDED_CASES + 1);
    await expect(caseRow(page, 'single_processor_example')).toBeVisible();
    await expect(caseRow(page, 'renamed_builtin')).toHaveCount(0);
    await expect(caseRow(page, 'e1')).toBeVisible();
    await expect(caseRow(page, 'system')).toBeVisible();
    // Active user system and its snapshot are untouched; built-in snapshots are cleared.
    await expect(page.getByTestId('status-active-case')).toContainText('system');
    await page.click('[data-testid="dock-tab-history"]');
    await expect(page.getByTestId('history-snapshot-row')).toHaveCount(1);
    await page.getByTestId('history-show-all').check();
    await expect(page.getByTestId('history-snapshot-row')).toHaveCount(1);
    await page.click('[data-testid="dock-tab-log"]');
    await expect(page.getByTestId('log-table')).toContainText(
      `Restored ${SEEDED_CASES} built-in systems to their initial state`,
    );
    expect(errors).toEqual([]);
  });

  test('Systems explorer groups built-in examples in a collapsed examples directory tree', async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await page.goto(APP_URL);
    await waitForSeededCases(page, { expandExamples: false });

    // The active system's folder is opened automatically and its row is selected.
    await expect(page.getByTestId('examples-directory')).toBeVisible();
    await expect(
      page.locator('.explorer-examples-section .explorer-dir-root .explorer-dir-label'),
    ).toHaveText('examples');
    const rootToggle = page.getByTestId('example-dir-toggle-root');
    await expect(rootToggle).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByTestId('example-dir-toggle-templates')).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    const activeRow = caseRow(page, 'single_processor_example');
    await expect(activeRow).toBeVisible();
    await expect(activeRow).toHaveClass(/selected/);
    await expect(activeRow).toHaveClass(/open/);
    await expect(page.getByTestId('example-dir-toggle-edf')).toHaveAttribute(
      'aria-expanded',
      'false',
    );

    // Collapsing the active category and root leaves no visible example rows.
    await page.getByTestId('example-dir-toggle-templates').click();
    await rootToggle.click();
    await expect(rootToggle).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByTestId('case-item')).toHaveCount(0);
    await expect(page.locator('.explorer-examples-section .explorer-dir')).toHaveCount(0);

    // Expanding the root reveals all category folders still collapsed.
    await rootToggle.click();
    await expect(rootToggle).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('.explorer-examples-section .explorer-dir')).toHaveCount(10);
    for (const category of EXAMPLE_CATEGORIES) {
      await expect(page.getByTestId(`example-dir-toggle-${category}`)).toHaveAttribute(
        'aria-expanded',
        'false',
      );
      await expect(page.getByTestId(`example-dir-list-${category}`)).toHaveCount(0);
    }
    await expect(page.getByTestId('case-item')).toHaveCount(0);

    // Expanding a category shows only its rows.
    await page.getByTestId('example-dir-toggle-edf').click();
    await expect(page.getByTestId('example-dir-toggle-edf')).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    await expect(caseRow(page, 'edf_example')).toBeVisible();
    await expect(page.getByTestId('example-dir-edf')).toContainText('e1');
    await expect(caseRow(page, 'caseva_example')).toHaveCount(0);
    await expect(page.getByTestId('example-dir-list-edf')).toContainText('edf_example');

    // Collapsing a category hides its rows without affecting the root.
    await page.getByTestId('example-dir-toggle-edf').click();
    await expect(page.getByTestId('example-dir-list-edf')).toHaveCount(0);
    await expect(page.getByTestId('case-item')).toHaveCount(0);

    // Filtering forces collapsed folders open, then restores the collapsed state.
    await page.getByTestId('explorer-search-input').fill('edf_example');
    await expect(caseRow(page, 'edf_example')).toBeVisible();
    await expect(caseRow(page, 'caseva_example')).toHaveCount(0);
    await page.getByTestId('explorer-search-clear').click();
    await expect(caseRow(page, 'edf_example')).toHaveCount(0);
    await expect(rootToggle).toHaveAttribute('aria-expanded', 'true');

    // Filtering also works when the examples root itself is collapsed.
    await rootToggle.click();
    await expect(rootToggle).toHaveAttribute('aria-expanded', 'false');
    await page.getByTestId('explorer-search-input').fill('caseva_multi');
    await expect(caseRow(page, 'caseva_multi')).toBeVisible();
    await page.getByTestId('explorer-search-clear').click();
    await expect(rootToggle).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByTestId('case-item')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('Systems context menu, rename, duplicate, delete undo, filter and preferences', async ({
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
    await expect(page.getByTestId('status-active-case')).toContainText('renamed_case');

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

    // Filter: plain text input with a single clear button shown only when
    // text has been entered (no leading list icon or native search cancel X).
    const filterInput = page.getByTestId('explorer-search-input');
    const filterClear = page.getByTestId('explorer-search-clear');
    await expect(filterInput).toHaveAttribute('type', 'text');
    await expect(filterClear).toHaveCount(0);
    await expect(page.locator('.explorer-search > svg')).toHaveCount(0);
    const sidebarBox = await page.locator('.cases-sidebar').boundingBox();
    const inputBox = await filterInput.boundingBox();
    expect(sidebarBox && inputBox).toBeTruthy();
    expect(inputBox!.x).toBeLessThanOrEqual(sidebarBox!.x + 1);
    expect(inputBox!.width).toBeGreaterThanOrEqual(sidebarBox!.width - 2);
    await filterInput.fill('caseva');
    const filteredCount = await page.getByTestId('case-item').count();
    expect(filteredCount).toBeGreaterThan(0);
    expect(filteredCount).toBeLessThan(SEEDED_CASES + 1);
    await expect(filterClear).toBeVisible();
    await expect(page.locator('.explorer-search .explorer-search-clear svg')).toHaveCount(1);
    await filterClear.click();
    await expect(filterInput).toHaveValue('');
    await expect(filterClear).toHaveCount(0);
    await expect(page.getByTestId('case-item')).toHaveCount(SEEDED_CASES + 1);
    await filterInput.fill('does_not_exist');
    await expect(page.getByTestId('case-item')).toHaveCount(0);
    await expect(filterClear).toBeVisible();
    await filterInput.fill('');
    await expect(filterClear).toHaveCount(0);
    await expect(page.getByTestId('case-item')).toHaveCount(SEEDED_CASES + 1);

    // Preferences dialog sets global defaults for new cases.
    await page.click('[data-testid="preferences-button"]');
    await expect(page.getByTestId('preferences-dialog')).toBeVisible();
    await expect(page.getByTestId('pref-theme').locator('option')).toHaveCount(9);
    await expect(page.getByTestId('pref-theme').locator('option')).toHaveText([
      'System (auto)',
      'Light',
      'Dark',
      'Ocean',
      'Forest',
      'Sunset',
      'Midnight',
      'Rose',
      'Paper',
    ]);
    await page.selectOption('[data-testid="pref-theme"]', 'ocean');
    await expect(page.getByTestId('pref-theme-preview')).toContainText('Ocean');
    await page.selectOption('[data-testid="pref-tool"]', 'holistic');
    await page.click('[data-testid="preferences-save"]');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'ocean');
    await expect(page.locator('html')).toHaveAttribute('data-scheme', 'dark');
    await page.click('[data-testid="new-case-button"]');
    await expect(page.getByTestId('status-active-case')).toContainText('system');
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
    await expect(page.locator('.analysis-info-line')).toHaveCount(0);
    await page.selectOption('[data-testid="tool-select"]', 'holistic');
    await page.selectOption('[data-testid="technique-select"]', 'annealing');
    await expect(page.getByTestId('opt-ceilings')).toBeChecked();
    await expect(page.getByTestId('opt-ceilings')).toBeDisabled();
    await page.getByTestId('advanced-options-button').click();
    await page.selectOption('[data-testid="timeout-select"]', '60000');
    await page.keyboard.press('Escape');
    await page.check('[data-testid="opt-slacks"]');
    await page.click('[data-testid="run-button"]');
    await waitForRunToFinish(page);

    await expect(page.getByTestId('result-status-badge')).toContainText('Schedulable');
    const verdictCard = page.getByTestId('result-verdict');
    await expect(verdictCard).toContainText('Date:');
    await expect(verdictCard).toContainText('Duration:');
    await expect(verdictCard).toContainText('Analysis: holistic');
    await expect(verdictCard).toContainText('Flags: Ceilings, Slack');
    await expect(verdictCard).toContainText('Assignment: Simulated annealing');
    await expect(verdictCard).not.toContainText('-s');
    await expect(page.getByTestId('result-metric-assignment')).toContainText('Parameters changed');
    await expect(
      page.getByTestId('tasks-flat-table').locator('.chip-success, .chip-danger').first(),
    ).toBeVisible();
    await expect(
      page.getByTestId('resources-table').locator('.chip-success, .chip-danger').first(),
    ).toBeVisible();
    await expect(page.getByTestId('assignment-changed')).toHaveCount(0);
    await expect(page.getByTestId('assigned-model-details')).toHaveCount(0);
    await expect(page.getByTestId('analysis-global')).not.toContainText('MAST log');
    // Assignment details are shown in a popup opened from the Assignment metric card.
    await page.getByTestId('result-metric-assignment').click();
    const assignmentModal = page.getByTestId('assignment-details-modal');
    await expect(assignmentModal).toBeVisible();
    await expect(assignmentModal).toContainText('Simulated annealing');
    await expect(page.getByTestId('assignment-details-status')).toContainText(
      'Scheduling parameters changed',
    );
    await expect(page.getByTestId('assignment-summary')).toContainText(
      'servers changed of',
    );
    await expect(page.getByTestId('assignment-diff-table')).toBeVisible();
    await expect(page.getByTestId('assigned-model-output')).toContainText(
      'Fixed_Priority_Policy',
    );
    await page.getByTestId('assignment-details-close').click();
    await expect(assignmentModal).toHaveCount(0);
    // Assignment before/after parameters are integrated into the task tables.
    const flatTasksWithAssignment = page.getByTestId('tasks-flat-table');
    await expect(flatTasksWithAssignment.locator('tbody tr')).toHaveCount(5);
    await expect(flatTasksWithAssignment.locator('thead')).toContainText('Sched Param');
    await expect(flatTasksWithAssignment.locator('thead')).toContainText('New assignment');
    await expect(flatTasksWithAssignment.locator('.diff-changed').first()).toBeVisible();
    await expect(page.getByTestId('analysis-transactions')).not.toContainText(
      'Assignment',
    );
    await page.getByTestId('analysis-transaction-toggle-0').click();
    await expect(
      page
        .getByTestId('transaction-tasks-table-0')
        .locator('.diff-changed')
        .first(),
    ).toBeVisible();

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.click('[data-testid="export-assigned-button"]'),
    ]);
    expect(download.suggestedFilename()).toBe('caseva_example-assigned.txt');

    const createFromAssigned = page.getByTestId('save-assigned-system-button');
    await expect(createFromAssigned).toHaveText('Create from assigned');
    await createFromAssigned.click();
    await expect(page.getByTestId('status-active-case')).toContainText(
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
    await expect(page.getByTestId('status-active-case')).toContainText(
      'single_processor_example',
    );
    await openPage(page, 'analysis');
    await ensureConfigVisible(page);
    await page.selectOption('[data-testid="tool-select"]', 'holistic');
    await page.selectOption('[data-testid="technique-select"]', 'annealing');
    await page.click('[data-testid="run-button"]');
    await waitForRunToFinish(page);
    await expect(page.getByTestId('result-status-badge')).toContainText('Schedulable');
    await expect(page.getByTestId('assignment-no-change')).toHaveCount(0);
    await expect(page.getByTestId('result-metric-assignment')).toContainText(
      'No parameters changed',
    );
    await page.getByTestId('result-metric-assignment').click();
    await expect(page.getByTestId('assignment-details-modal')).toBeVisible();
    await expect(page.getByTestId('assignment-details-status')).toContainText(
      'No parameters changed',
    );
    await page.getByTestId('assignment-details-footer-close').click();
    await expect(page.getByTestId('assignment-details-modal')).toHaveCount(0);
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
    await validateViaMenu(page);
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
    await expect(page.getByTestId('status-active-case')).toContainText('e1 (copy)');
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
    await saveSnapshotViaMenu(page);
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
    await waitForSeededCases(freshPage);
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
    await expect(page.getByTestId('status-active-case')).toContainText(/copy/);
    expect(errors).toEqual([]);
  });

  test('stale results band after model/config changes sits below status without Run again', async ({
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
    await page
      .locator('[data-testid="visual-node-transaction-sensor"] .visual-node-head')
      .click();
    await page.getByTestId('tx-external-period-0').fill('11');
    await openPage(page, 'analysis');
    await expect(page.getByTestId('results-stale-banner')).toContainText(
      'Results from an earlier version',
    );
    await expect(page.getByTestId('result-verdict')).toBeVisible();
    // Stale warning is a full-width band below the verdict header; Run again
    // and the transaction/worst-response summary are gone.
    const panelBox = await page.getByTestId('results-panel').boundingBox();
    const staleBox = await page.getByTestId('results-stale-banner').boundingBox();
    expect(panelBox && staleBox).toBeTruthy();
    expect(staleBox!.x).toBeLessThanOrEqual(panelBox!.x + 2);
    expect(staleBox!.width).toBeGreaterThanOrEqual(panelBox!.width - 4);
    await expect(page.getByTestId('rerun-button')).toHaveCount(0);
    await expect(page.locator('.results-panel-summary')).toHaveCount(0);

    await page.click('[data-testid="run-button"]');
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
    await expect(page.getByTestId('examples-directory')).toBeVisible({
      timeout: 15_000,
    });
    await expandAllExampleDirs(page);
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
    expect(dbInfo.version).toBe(3);
    expect(dbInfo.names).toContain('systems');
    expect(dbInfo.names).toContain('snapshots');
    expect(dbInfo.names).toContain('timelineSimulations');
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
    await validateViaMenu(page);
    await expect(page.getByTestId('result-status-badge')).toContainText('Running');
    await expect(page.getByTestId('cancel-button')).toBeEnabled();
    await expect(page.locator('.running-card')).toContainText('Elapsed time');
    await stopViaMenu(page);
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
    await runViaMenu(page2);
    await expect(page2.getByTestId('result-status-badge')).toContainText('Running');
    await stopViaMenu(page2);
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
    await expect(page.getByTestId('connection-chip')).toHaveCount(0);
    await expect(page.getByTestId('examples-directory')).toBeVisible();
    await expandAllExampleDirs(page);
    await expect(page.getByTestId('case-item')).toHaveCount(SEEDED_CASES);
    const row = caseRow(page, 'caseva_example');
    await expect(row).toBeVisible();
    await row.locator('.explorer-row-main').dblclick();
    await expect(page.getByTestId('status-active-case')).toContainText('caseva_example');
    await runTool(page, 'classic_rm');
    await expect(page.getByTestId('result-status-badge')).toContainText('Schedulable');
    await expect(page.getByTestId('result-metric-utilization')).toContainText('51.84%');
  });
});

test.describe('Responsive design', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('mobile workbench: drawer Systems view, editor pages, analysis and no overflow', async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await page.goto(APP_URL);
    await expect(page.getByTestId('status-active-case')).toContainText(
      'single_processor_example',
      { timeout: 15_000 },
    );
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);

    await page.getByTestId('sidebar-mobile-open').click();
    await expect(page.getByTestId('explorer')).toBeVisible();
    await expandAllExampleDirs(page);
    const row = caseRow(page, 'caseva_example');
    await row.locator('.explorer-row-main').dblclick();
    await expect(page.getByTestId('status-active-case')).toContainText('caseva_example');
    await expect(page.getByTestId('explorer')).not.toBeVisible();

    await page.click('[data-testid="page-tab-analysis"]');
    await ensureConfigVisible(page);
    await page.selectOption('[data-testid="tool-select"]', 'classic_rm');
    await page.click('[data-testid="run-button"]');
    await waitForRunToFinish(page);
    await expect(page.getByTestId('result-status-badge')).toContainText('Schedulable');
    await expect(page.getByTestId('result-verdict')).toContainText('Schedulable');
    await expect(page.getByTestId('result-metric-utilization')).toContainText('51.84%');

    await expect(page.getByTestId('analysis-transactions')).toBeVisible();
    await expect(
      page.locator('[data-testid="analysis-transactions"] .analysis-tree-item').first(),
    ).toBeVisible();
    const overflowAfter = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflowAfter).toBeLessThanOrEqual(1);
    expect(errors).toEqual([]);
  });
});
