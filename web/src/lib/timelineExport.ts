import type {
  TimelineResult,
  TimelineSlice,
  TimelineTaskMeta,
  TimelineView,
} from './timeline';

export interface TimelineExportOptions {
  result: TimelineResult;
  systemName: string;
  view: TimelineView;
  from: number;
  to: number;
  processorExpanded?: boolean;
  expandedProcessorIds?: string[];
}

export interface TimelineExportCanvas {
  canvas: HTMLCanvasElement;
  logicalWidth: number;
  logicalHeight: number;
}

const LABEL_W = 176;
const TIME_W = 1440;
const MARGIN = 18;
const HEADER_H = 62;
const AXIS_H = 28;
const ROW_H = 48;
const CHILD_GAP = 6;
const SCALE = 2;

function tickStep(range: number, pixelWidth: number): number {
  const candidates = [
    0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000,
    2000, 5000, 10000,
  ];
  for (const candidate of candidates) {
    if ((candidate / range) * pixelWidth >= 68) return candidate;
  }
  return candidates[candidates.length - 1];
}

function formatTime(value: number): string {
  if (!Number.isFinite(value)) return '—';
  if (Math.abs(value) >= 1000) return value.toFixed(0);
  if (Number.isInteger(value)) return String(value);
  return value.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
}

function drawTriangle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  up: boolean,
  color: string,
) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  if (up) {
    // Arrow pointing up: tip at y, base at y + 7.
    ctx.moveTo(x, y);
    ctx.lineTo(x + 4.5, y + 7);
    ctx.lineTo(x - 4.5, y + 7);
  } else {
    // Arrow pointing down: base at y, tip at y + 7.
    ctx.moveTo(x - 4.5, y);
    ctx.lineTo(x + 4.5, y);
    ctx.lineTo(x, y + 7);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export function renderTimelineExport({
  result,
  systemName,
  view,
  from,
  to,
  processorExpanded = false,
  expandedProcessorIds,
}: TimelineExportOptions): TimelineExportCanvas {
  const range = Math.max(0.01, to - from);
  const taskRows = result.tasks.length;
  const isProcessorExpanded = (processorId: string) =>
    view === 'processor' &&
    (expandedProcessorIds
      ? expandedProcessorIds.includes(processorId)
      : processorExpanded);
  const processorChildRows = (processorId: string) => {
    if (!isProcessorExpanded(processorId)) return 0;
    const count = result.tasks.filter(
      (task) => task.processorId === processorId,
    ).length;
    return count > 0 ? CHILD_GAP + count * ROW_H : 0;
  };
  const rowsHeight =
    view === 'processor'
      ? result.processors.reduce(
          (sum, processor) =>
            sum + ROW_H + processorChildRows(processor.id),
          0,
        )
      : taskRows * ROW_H;
  const logicalWidth = LABEL_W + TIME_W + MARGIN;
  const logicalHeight = HEADER_H + AXIS_H + rowsHeight + 34;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(logicalWidth * SCALE);
  canvas.height = Math.round(logicalHeight * SCALE);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { canvas, logicalWidth, logicalHeight };
  }
  ctx.scale(SCALE, SCALE);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, logicalWidth, logicalHeight);
  ctx.textBaseline = 'middle';

  const xFor = (time: number) => LABEL_W + ((time - from) / range) * TIME_W;
  const taskColor = (index: number) =>
    result.tasks[index]?.color ?? '#2563eb';
  const transactions = result.transactions ?? [];
  const hasHandlerChains = transactions.some(
    (tx) =>
      tx.handlers.length > 1 ||
      tx.handlers.some(
        (handler) =>
          handler.type !== 'Activity' &&
          handler.type !== 'System_Timed_Activity',
      ),
  );

  // Header
  ctx.fillStyle = '#16202b';
  ctx.font = '700 16px -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif';
  ctx.fillText(`MAST-web timeline · ${systemName}`, MARGIN, 22);
  ctx.fillStyle = '#5c6878';
  ctx.font = '10.5px -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif';
  const policyLabel = result.mixedPolicies
    ? 'Per-processor policies'
    : result.policy === 'edf'
      ? 'EDF'
      : 'Fixed Priority';
  ctx.fillText(
    `${policyLabel} · ${
      view === 'processor' ? 'Processor view' : 'Task view'
    } · time ${formatTime(from)}..${formatTime(to)} · WCET execution${
      hasHandlerChains
        ? ` · ${transactions.length} transaction chain${
            transactions.length === 1 ? '' : 's'
          }`
        : ''
    }${
      (result.overheadSlices?.length ?? 0) > 0
        ? ` · overheads: ${Array.from(
            new Set((result.overheadSlices ?? []).map((slice) => slice.kind)),
          )
            .map((kind) =>
              kind === 'context_switch'
                ? 'context switch'
                : kind === 'isr_switch'
                  ? 'ISR switch'
                  : kind === 'system_timer'
                    ? 'ticker'
                    : kind,
            )
            .join(', ')}`
        : ''
    }`,
    MARGIN,
    42,
  );

  const axisY = HEADER_H;
  const rowsY = axisY + AXIS_H;
  const step = tickStep(range, TIME_W);
  const firstTick = Math.ceil((from - 1e-9) / step) * step;

  // Axis and vertical grid lines
  ctx.font = '10px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'center';
  for (let t = firstTick; t <= to + 1e-9; t += step) {
    const x = xFor(t);
    ctx.strokeStyle = '#d9e1ea';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + 0.5, axisY + 10);
    ctx.lineTo(x + 0.5, rowsY + rowsHeight);
    ctx.stroke();
    ctx.fillStyle = '#5c6878';
    ctx.fillText(formatTime(Number(t.toFixed(6))), x, axisY + 10);
  }
  ctx.strokeStyle = '#a9b5c3';
  ctx.beginPath();
  ctx.moveTo(LABEL_W + 0.5, axisY);
  ctx.lineTo(LABEL_W + 0.5, rowsY + rowsHeight);
  ctx.stroke();

  const drawRowLabel = (
    y: number,
    height: number,
    title: string,
    color?: string,
    sub?: string,
  ) => {
    ctx.fillStyle = '#f5f7fa';
    ctx.fillRect(MARGIN - 4, y + 2, LABEL_W - MARGIN, height - 4);
    if (color) {
      ctx.fillStyle = color;
      ctx.fillRect(MARGIN, y + height / 2 - 5, 9, 10);
    }
    ctx.textAlign = 'left';
    ctx.fillStyle = '#16202b';
    ctx.font = '700 10.5px -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif';
    ctx.fillText(title, color ? MARGIN + 15 : MARGIN, sub ? y + height / 2 - 5 : y + height / 2);
    if (sub) {
      ctx.fillStyle = '#5c6878';
      ctx.font = '9px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillText(sub, color ? MARGIN + 15 : MARGIN, y + height / 2 + 8);
    }
  };

  const drawSliceBlock = (
    slice: TimelineSlice,
    y: number,
    height: number,
    clipRange = true,
  ) => {
    const start = clipRange ? Math.max(from, slice.start) : slice.start;
    const end = clipRange ? Math.min(to, slice.end) : slice.end;
    if (end <= from || start >= to || end <= start) return;
    const x1 = xFor(start);
    const x2 = xFor(end);
    const width = Math.max(1.5, x2 - x1);
    const positionX = Math.max(xFor(from), x1);
    const maxRight = xFor(to);
    const clippedWidth = Math.min(width, maxRight - positionX);
    if (clippedWidth <= 0) return;
    const color = taskColor(slice.taskIndex);
    ctx.fillStyle = color;
    ctx.fillRect(positionX, y, clippedWidth, height);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1;
    ctx.strokeRect(positionX + 0.5, y + 0.5, Math.max(0, clippedWidth - 1), height - 1);
    if (clippedWidth >= 54) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(positionX + 2, y, clippedWidth - 4, height);
      ctx.clip();
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 9.5px -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(
        result.tasks[slice.taskIndex]?.name ?? '',
        positionX + 5,
        y + height / 2,
      );
      ctx.restore();
    }
  };

  const overheadColor: Record<string, string> = {
    polling: '#7c3aed',
    context_switch: '#64748b',
    isr_switch: '#0f766e',
    system_timer: '#b45309',
  };

  const drawOverheadBlock = (
    overhead: NonNullable<TimelineResult['overheadSlices']>[number],
    y: number,
    height: number,
  ) => {
    const start = Math.max(from, overhead.start);
    const end = Math.min(to, overhead.end);
    if (end <= from || start >= to || end <= start) return;
    const x1 = xFor(start);
    const x2 = xFor(end);
    const width = Math.max(1.5, x2 - x1);
    const positionX = Math.max(xFor(from), x1);
    const clippedWidth = Math.min(width, xFor(to) - positionX);
    if (clippedWidth <= 0) return;
    ctx.save();
    ctx.fillStyle = overheadColor[overhead.kind] ?? '#64748b';
    ctx.globalAlpha = 0.78;
    ctx.fillRect(positionX, y, clippedWidth, height);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1;
    ctx.strokeRect(positionX + 0.5, y + 0.5, Math.max(0, clippedWidth - 1), height - 1);
    if (clippedWidth >= 42) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(positionX + 2, y, clippedWidth - 4, height);
      ctx.clip();
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 8.5px -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(overhead.label, positionX + 4, y + height / 2);
      ctx.restore();
    }
    ctx.restore();
  };

  const drawTaskLane = (task: TimelineTaskMeta, y: number) => {
    const periodLabel =
      task.eventKind === 'sporadic'
        ? 'Tmin'
        : task.eventKind === 'bursty'
          ? 'B'
          : task.eventKind === 'unbounded'
            ? 'Ta'
            : task.eventKind === 'singular'
              ? 'Ph'
              : 'T';
    const eventSchedule =
      task.eventKind === 'singular'
        ? `Ph=${formatTime(task.phase)}`
        : `${periodLabel}=${task.period}`;
    const handlerType = task.handlerType ?? 'Activity';
    const multiHandler =
      (task.transactionHandlerCount ?? 1) > 1 || handlerType !== 'Activity';
    const chainPrefix = multiHandler
      ? `${
          task.transactionName && task.transactionName !== task.name
            ? `${task.transactionName} · `
            : ''
        }${handlerType} · `
      : '';
    const deadlineLabel = task.deadline.trim() || '—';
    const processorSuffix =
      result.processors.length > 1
        ? ` @ ${task.processorName}${
            result.processors.find(
              (processor) => processor.id === task.processorId,
            )?.kind === 'network'
              ? ' (network)'
              : ''
          }`
        : '';
    const jitterSuffix =
      task.maxJitter !== undefined && task.maxJitter > 0
        ? ` J=${formatTime(task.maxJitter)}`
        : '';
    const burstSuffix =
      task.eventKind === 'bursty' ? ` x${task.burstCount ?? 1}` : '';
    const serverSuffix =
      task.serverPolicy === 'polling'
        ? ` POLL=${formatTime(task.pollingPeriod ?? 0)}`
        : task.serverPolicy === 'sporadic_server'
          ? ` SS=${formatTime(task.sporadicInitialCapacity ?? 0)}/${formatTime(
              task.sporadicReplenishmentPeriod ?? 0,
            )}`
          : task.serverPolicy === 'interrupt_fp'
            ? ` ISR=${task.interruptPriority ?? task.priority}`
            : task.serverPolicy === 'non_preemptive_fp'
              ? ' NP'
              : '';
    const extra = `${chainPrefix}${
      task.policy === 'edf'
        ? `C=${task.wcet} ${eventSchedule} D=${deadlineLabel} S=${task.schedulingDeadline}`
        : `C=${task.wcet} ${eventSchedule} D=${deadlineLabel} P=${task.priority}`
    }${serverSuffix}${burstSuffix}${jitterSuffix}${processorSuffix}`;
    drawRowLabel(y, ROW_H, task.name, task.color, extra);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(LABEL_W, y + 4, TIME_W, ROW_H - 8);
    ctx.strokeStyle = '#cfd7e0';
    ctx.beginPath();
    ctx.moveTo(LABEL_W, y + ROW_H - 0.5);
    ctx.lineTo(LABEL_W + TIME_W, y + ROW_H - 0.5);
    ctx.stroke();
    const taskSlices = result.slices.filter(
      (slice) => slice.taskIndex === task.index,
    );
    for (const slice of taskSlices) {
      drawSliceBlock(slice, y + 16, ROW_H - 30);
    }
    for (const job of result.jobs) {
      if (job.taskIndex !== task.index) continue;
      const color = task.color;
      if (job.release >= from - 1e-9 && job.release <= to + 1e-9) {
        drawTriangle(ctx, xFor(job.release), y + 6, false, color);
      }
      if (job.deadline >= from - 1e-9 && job.deadline <= to + 1e-9) {
        drawTriangle(ctx, xFor(job.deadline), y + ROW_H - 14, true, color);
      }
    }
  };

  if (view === 'processor') {
    let y = rowsY;
    for (const processor of result.processors) {
      drawRowLabel(
        y,
        ROW_H,
        processor.name,
        undefined,
        processor.kind === 'network'
          ? `${processor.schedulerName} · non-preemptive FP`
          : `${processor.schedulerName} · ${
              processor.policy === 'edf' ? 'EDF' : 'Fixed Priority'
            }${processor.systemTimer ? ` · Timer ${processor.systemTimer.type}` : ''}${
              processor.contextSwitch && processor.contextSwitch.worst > 0
                ? ` · CS ${formatTime(processor.contextSwitch.worst)}`
                : ''
            }${
              processor.isrSwitch && processor.isrSwitch.worst > 0
                ? ` · ISR ${formatTime(processor.isrSwitch.worst)}`
                : ''
            }`,
      );
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(LABEL_W, y + 4, TIME_W, ROW_H - 8);
      ctx.strokeStyle = '#cfd7e0';
      ctx.strokeRect(LABEL_W + 0.5, y + 4.5, TIME_W - 1, ROW_H - 9);
      for (const slice of result.slices) {
        if (slice.processorIndex !== processor.index) continue;
        drawSliceBlock(slice, y + 7, ROW_H - 14);
      }
      for (const overhead of result.overheadSlices ?? []) {
        if (overhead.processorIndex !== processor.index) continue;
        drawOverheadBlock(overhead, y + 10, ROW_H - 20);
      }
      if (isProcessorExpanded(processor.id)) {
        const procTasks = result.tasks.filter(
          (task) => task.processorId === processor.id,
        );
        if (procTasks.length > 0) {
          let childY = y + ROW_H + CHILD_GAP;
          for (const task of procTasks) {
            drawTaskLane(task, childY);
            childY += ROW_H;
          }
        }
      }
      y += ROW_H + processorChildRows(processor.id);
    }
  } else {
    let y = rowsY;
    for (const task of result.tasks) {
      drawTaskLane(task, y);
      y += ROW_H;
    }
  }

  // Bottom border and axis labels for export footer
  ctx.strokeStyle = '#cfd7e0';
  ctx.beginPath();
  ctx.moveTo(MARGIN, logicalHeight - 20);
  ctx.lineTo(logicalWidth - MARGIN, logicalHeight - 20);
  ctx.stroke();
  ctx.fillStyle = '#5c6878';
  ctx.font = '9.5px -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'left';
  const taskLegend = result.tasks
    .map(
      (task) =>
        `${task.name}${
          task.operationMembers && task.operationMembers.length > 0
            ? ` {${task.operationMembers.map((member) => member.name).join('+')}}`
            : ''
        }${task.resourceNames.length ? ` [${task.resourceNames.join(', ')}]` : ''}`,
    )
    .join('   ·   ');
  const chainLegend = hasHandlerChains
    ? transactions
        .map(
          (tx) =>
            `${tx.name}: ${tx.handlers
              .map(
                (handler) =>
                  `${handler.type}${
                    handler.operationName ? `(${handler.operationName})` : ''
                  }`,
              )
              .join(' → ')}${
            tx.maxJitter !== undefined && tx.maxJitter > 0
              ? ` · J=${formatTime(tx.maxJitter)}`
              : ''
          }`,
        )
        .join('   ·   ')
    : '';
  const legend = [chainLegend, taskLegend].filter(Boolean).join('   |   ');
  ctx.fillText(
    legend || 'No simulatable tasks',
    MARGIN,
    logicalHeight - 8,
  );

  return { canvas, logicalWidth, logicalHeight };
}

function dataUrlToBytes(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(',')[1] ?? '';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function canvasToPngPromise(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Could not encode timeline PNG'));
    }, 'image/png');
  });
}

export function canvasToPdfBlob(
  canvas: HTMLCanvasElement,
  logicalWidth: number,
  logicalHeight: number,
): Blob {
  const jpeg = dataUrlToBytes(canvas.toDataURL('image/jpeg', 0.92));
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  let offset = 0;
  const push = (value: string | Uint8Array) => {
    const bytes = typeof value === 'string' ? encoder.encode(value) : value;
    chunks.push(bytes);
    offset += bytes.length;
  };
  push('%PDF-1.4\n');
  const objectOffsets: number[] = [];
  const startObject = (number: number) => {
    objectOffsets.push(offset);
    push(`${number} 0 obj\n`);
  };
  const endObject = () => push('\nendobj\n');

  startObject(1);
  push('<< /Type /Catalog /Pages 2 0 R >>');
  endObject();
  startObject(2);
  push('<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  endObject();
  startObject(3);
  push(
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${logicalWidth} ${logicalHeight}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`,
  );
  endObject();
  startObject(4);
  push(
    `<< /Type /XObject /Subtype /Image /Width ${canvas.width} /Height ${canvas.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`,
  );
  push(jpeg);
  push('\nendstream');
  endObject();
  const content = `q ${logicalWidth} 0 0 ${logicalHeight} 0 0 cm /Im0 Do Q`;
  const contentBytes = encoder.encode(content);
  startObject(5);
  push(`<< /Length ${contentBytes.length} >>\nstream\n`);
  push(contentBytes);
  push('\nendstream');
  endObject();

  const xrefOffset = offset;
  push(`xref\n0 ${objectOffsets.length + 1}\n`);
  push('0000000000 65535 f \n');
  for (const objectOffset of objectOffsets) {
    push(`${String(objectOffset).padStart(10, '0')} 00000 n \n`);
  }
  push(
    `trailer\n<< /Size ${objectOffsets.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`,
  );
  return new Blob(chunks as BlobPart[], { type: 'application/pdf' });
}

export function downloadTimelineBlob(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function formatTimelineTime(value: number): string {
  return formatTime(value);
}
