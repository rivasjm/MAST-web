import { expect, test, type Page } from '@playwright/test';

const APP_URL = '/MAST-web/';

async function waitForRunToFinish(page: Page): Promise<void> {
  await page.waitForFunction(
    () => {
      const badge = document.querySelector('[data-testid="result-status-badge"]');
      const text = badge?.textContent?.trim() ?? '';
      return text.length > 0 && !text.includes('Ejecutando');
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

test.describe('MAST-web en escritorio', () => {
  test('carga un ejemplo, ejecuta classic_rm y exporta resultados', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto(APP_URL);

    await expect(page.getByRole('heading', { name: /MAST-web/i })).toBeVisible();
    await expect(page.getByTestId('connection-chip')).toContainText('offline listo');

    await loadExample(page, 'caseva_example');
    await expect(page.locator('.example-banner')).toContainText('Caseva');
    await expect(page.locator('.editor-status')).toContainText('617 líneas');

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

    // Opción -s: slacks y utilización, sin bloquear la interfaz.
    await page.check('[data-testid="opt-slacks"]');
    await page.click('[data-testid="run-button"]');
    await waitForRunToFinish(page);
    await expect(page.getByTestId('result-metric-slack')).toContainText('%');
    await expect(page.getByTestId('result-status-badge')).toContainText('Schedulable');

    // Validar con parse.
    await page.click('[data-testid="validate-button"]');
    await waitForRunToFinish(page);
    await expect(page.getByTestId('result-status-badge')).toContainText('Sintaxis válida');
    await expect(page.locator('.results-body')).toContainText('El modelo es válido');

    // Descargar el modelo como .txt.
    const [modelDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.click('button:has-text("Descargar .txt")'),
    ]);
    expect(modelDownload.suggestedFilename()).toBe('caseva_example.txt');
    expect(errors).toEqual([]);
  });

  test('muestra restricciones no cumplidas y errores de sintaxis', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto(APP_URL);

    await loadExample(page, 'e1');
    await runTool(page, 'classic_rm');
    await expect(page.getByTestId('result-status-badge')).toContainText('Error');
    const errorBox = page.getByTestId('result-error');
    await expect(errorBox).toContainText('Restricción de MAST no cumplida');
    await expect(errorBox).toContainText('Fixed_Priority_Only');
    await expect(errorBox).toContainText('Classic Rate Monotonic Analysis');
    await page.click('[data-testid="result-tab-raw"]');
    await expect(page.getByTestId('raw-output')).toContainText('Restriction Not Met');
    await expect(page.getByTestId('raw-output')).toContainText(
      'Final analysis status: ERROR (Restriction not met)',
    );

    // Modelo con error de sintaxis subido como fichero.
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
    await expect(page.getByTestId('result-status-badge')).toContainText('Error de sintaxis');
    await expect(page.getByTestId('result-error')).toContainText('Línea 1');
    await expect(page.getByTestId('result-error')).toContainText('columna');
    await expect(page.getByTestId('result-error')).toContainText('Error de sintaxis en la línea 1');
    await page.click('[data-testid="result-tab-raw"]');
    await expect(page.getByTestId('raw-output')).toContainText('Syntax Error');
    expect(errors).toEqual([]);
  });

  test('el editor visual genera, valida y ejecuta modelos monoprocesador', async ({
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

    // Validación de campos: un nombre inválido bloquea la ejecución.
    await page.getByTestId('task-name-0').fill('1nombre');
    await expect(page.getByText('Corrige los campos del formulario')).toBeVisible();
    await expect(page.getByTestId('run-button')).toBeDisabled();
    await page.getByTestId('task-name-0').fill('sensor');
    await expect(page.getByTestId('run-button')).toBeEnabled();

    await page.click('[data-testid="visual-validate-button"]');
    await expect(page.getByTestId('visual-parse-state')).toContainText('Modelo válido');

    await runTool(page, 'classic_rm');
    await expect(page.getByTestId('result-status-badge')).toContainText('Schedulable');
    await expect(page.getByTestId('transactions-table').locator('tbody tr')).toHaveCount(3);

    // Añadir una tarea y reasignar prioridades RM.
    await page.click('[data-testid="add-task-button"]');
    await page.getByTestId('task-name-3').fill('extra');
    await page.getByTestId('task-period-3').fill('100');
    await page.getByTestId('task-execution-3').fill('5');
    await page.getByTestId('task-deadline-3').fill('100');
    await page.click('button:has-text("Prioridades RM")');
    await expect(page.getByTestId('task-priority-0')).toHaveValue('4');
    await expect(page.getByTestId('task-priority-1')).toHaveValue('3');
    await expect(page.getByTestId('task-priority-2')).toHaveValue('2');
    await expect(page.getByTestId('task-priority-3')).toHaveValue('1');
    await expect(preview).toContainText('Name => extra');
    await expect(preview).toContainText('Period => 100.00');

    // Cambiar a EDF: el modelo generado usa EDF_Policy y plazos.
    await page.locator('.visual-editor select').first().selectOption('edf');
    await expect(preview).toContainText('Type => EDF,');
    await expect(preview).toContainText('Type => EDF_Policy');
    await expect(preview).not.toContainText('The_Priority');
    await runTool(page, 'edf_monoprocessor');
    await expect(page.getByTestId('result-status-badge')).toContainText('Schedulable');

    // Llevar el modelo generado al editor de texto y validarlo allí.
    await page.click('[data-testid="use-in-text-button"]');
    await expect(page.getByTestId('tab-text')).toHaveAttribute('aria-selected', 'true');
    await page.click('[data-testid="validate-button"]');
    await waitForRunToFinish(page);
    await expect(page.getByTestId('result-status-badge')).toContainText('Sintaxis válida');
    expect(errors).toEqual([]);
  });

  test('persistencia local del historial, exportación e importación', async ({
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

    // Recargar: el borrador (autoguardado con debounce) y el historial persisten.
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

    // Abrir la ejecución desde el historial restaura modelo y resultados.
    await page
      .getByTestId('history-run-item')
      .locator('button', { hasText: 'Abrir' })
      .click();
    await expect(page.getByTestId('result-status-badge')).toContainText('Schedulable');
    await expect(page.getByTestId('model-name-input')).toHaveValue('e1');
    await expect(page.getByTestId('result-tab-raw')).toBeVisible();

    // Exportar historial JSON.
    await page.click('[data-testid="nav-history"]');
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.click('[data-testid="export-history-button"]'),
    ]);
    expect(download.suggestedFilename()).toMatch(/^mast-web-historial-\d{4}-\d{2}-\d{2}\.json$/);
    const exportPath = await download.path();
    const fs = await import('node:fs');
    const exported = JSON.parse(fs.readFileSync(exportPath!, 'utf8'));
    expect(exported.app).toBe('MAST-web');
    expect(exported.runs).toHaveLength(1);
    expect(exported.runs[0].tool).toBe('default');
    expect(exported.runs[0].modelContent).toContain('Transaction (');
    expect(exported.models).toHaveLength(1);
    expect(exported.models[0].name).toBe('e1');

    // Importar en un contexto limpio (otro navegador sin datos).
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
    await expect(freshPage.getByTestId('toast')).toContainText('Historial importado');
    await context.close();
    expect(errors).toEqual([]);
  });

  test('cancela una ejecución larga terminando el worker', async ({ browser }) => {
    const context = await browser.newContext({ serviceWorkers: 'block' });
    const page = await context.newPage();
    await page.route('**/mast_analysis.wasm', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 5000));
      await route.continue();
    });
    await page.goto(APP_URL);
    await page.click('[data-testid="validate-button"]');
    await expect(page.getByTestId('result-status-badge')).toContainText('Ejecutando');
    await expect(page.getByTestId('cancel-button')).toBeVisible();
    await expect(page.locator('.running-card')).toContainText('Tiempo transcurrido');
    await page.click('[data-testid="cancel-button"]');
    await waitForRunToFinish(page);
    await expect(page.getByTestId('result-status-badge')).toContainText('Cancelado');
    await expect(page.getByTestId('result-error')).toContainText('Ejecución cancelada');
    await expect(page.getByTestId('cancel-button')).toHaveCount(0);
    // El worker terminado no impide volver a ejecutar.
    await page.unroute('**/mast_analysis.wasm');
    await page.click('[data-testid="validate-button"]');
    await waitForRunToFinish(page);
    await expect(page.getByTestId('result-status-badge')).toContainText('Sintaxis válida');
    await context.close();
  });
});

test.describe('PWA y funcionamiento sin conexión', () => {
  test('funciona offline tras la primera carga con el service worker', async ({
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
    await expect(page.getByTestId('connection-chip')).toContainText('Sin conexión');
    await loadExample(page, 'caseva_example');
    await runTool(page, 'classic_rm');
    await expect(page.getByTestId('result-status-badge')).toContainText('Schedulable');
    await expect(page.getByTestId('result-metric-utilization')).toContainText('51.84%');
  });
});

test.describe('Diseño responsive', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('la interfaz móvil no desborda y permite editar y ejecutar', async ({ page }) => {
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
    await expect(page.getByTestId('visual-parse-state')).toContainText('Modelo válido');

    // En móvil los resultados quedan debajo del editor; se puede ejecutar.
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
