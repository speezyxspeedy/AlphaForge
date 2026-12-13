import { Dataset, DatasetAnomaly, DatasetQualityReport, OHLCVBar } from './types';

export interface ParsedCSVOutput {
  bars: OHLCVBar[];
  quality: DatasetQualityReport;
  detectedColumns: Record<string, string>;
}

function detectDelimiter(headerLine: string): string {
  const commaCount = (headerLine.match(/,/g) || []).length;
  const semiCount = (headerLine.match(/;/g) || []).length;
  const tabCount = (headerLine.match(/\t/g) || []).length;
  if (tabCount > commaCount && tabCount >= semiCount) return '\t';
  if (semiCount > commaCount) return ';';
  return ',';
}

function parseDateValue(raw: string): { iso: string; timestamp: number } | null {
  const trimmed = raw.trim().replace(/^["']|["']$/g, '');
  if (!trimmed) return null;

  // Handle YYYY-MM-DD directly
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const ts = Date.parse(`${trimmed}T00:00:00Z`);
    if (!Number.isNaN(ts)) return { iso: trimmed, timestamp: ts };
  }

  // Handle YYYY/MM/DD
  if (/^\d{4}\/\d{2}\/\d{2}$/.test(trimmed)) {
    const normalized = trimmed.replace(/\//g, '-');
    const ts = Date.parse(`${normalized}T00:00:00Z`);
    if (!Number.isNaN(ts)) return { iso: normalized, timestamp: ts };
  }

  // Handle MM/DD/YYYY
  const mdy = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (mdy) {
    const mm = mdy[1].padStart(2, '0');
    const dd = mdy[2].padStart(2, '0');
    const yyyy = mdy[3];
    const iso = `${yyyy}-${mm}-${dd}`;
    const ts = Date.parse(`${iso}T00:00:00Z`);
    if (!Number.isNaN(ts)) return { iso, timestamp: ts };
  }

  // Fallback native ISO timestamp
  const parsed = Date.parse(trimmed);
  if (!Number.isNaN(parsed)) {
    const d = new Date(parsed);
    return { iso: d.toISOString().slice(0, 10), timestamp: parsed };
  }
  return null;
}

function parseNum(raw: string | undefined): number {
  if (raw === undefined) return NaN;
  const cleaned = raw.trim().replace(/^["']|["']$/g, '').replace(/,/g, '').replace(/^\$/, '');
  if (cleaned === '' || cleaned.toLowerCase() === 'null' || cleaned.toLowerCase() === 'nan') {
    return NaN;
  }
  return Number(cleaned);
}

export function parseOHLCVCsv(csvText: string): ParsedCSVOutput {
  const lines = csvText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 2) {
    throw new Error('CSV must include a header row and at least one data row.');
  }

  const delimiter = detectDelimiter(lines[0]);
  const rawHeaders = lines[0]
    .split(delimiter)
    .map((h) => h.trim().replace(/^["']|["']$/g, ''));
  const lowerHeaders = rawHeaders.map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ''));

  const findCol = (candidates: string[]): number => {
    for (const c of candidates) {
      const idx = lowerHeaders.findIndex((h) => h === c || h.includes(c));
      if (idx !== -1) return idx;
    }
    return -1;
  };

  const dateIdx = findCol(['date', 'timestamp', 'time', 'datetime']);
  const openIdx = findCol(['open']);
  const highIdx = findCol(['high']);
  const lowIdx = findCol(['low']);
  const closeIdx = findCol(['close', 'adjclose', 'price']);
  const volumeIdx = findCol(['volume', 'vol']);

  if (dateIdx === -1 || closeIdx === -1) {
    throw new Error(
      'CSV requires at least Date (or Timestamp) and Close columns. Found headers: ' +
        rawHeaders.join(', ')
    );
  }

  const detectedColumns: Record<string, string> = {
    date: rawHeaders[dateIdx],
    open: openIdx !== -1 ? rawHeaders[openIdx] : '(derived from close)',
    high: highIdx !== -1 ? rawHeaders[highIdx] : '(derived from close)',
    low: lowIdx !== -1 ? rawHeaders[lowIdx] : '(derived from close)',
    close: rawHeaders[closeIdx],
    volume: volumeIdx !== -1 ? rawHeaders[volumeIdx] : '(default 0)',
  };

  const anomalies: DatasetAnomaly[] = [];
  const totalRawRows = lines.length - 1;
  let droppedRows = 0;
  let missingValuesDetected = 0;
  let ohclViolationsRepaired = 0;

  const parsedMap = new Map<number, OHLCVBar>();
  let duplicateTimestampsRemoved = 0;

  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(delimiter);
    const parsedDate = parseDateValue(cols[dateIdx] ?? '');
    if (!parsedDate) {
      droppedRows++;
      anomalies.push({
        row: i + 1,
        date: cols[dateIdx],
        issue: 'Unparseable or missing date',
        action: 'dropped',
      });
      continue;
    }

    const close = parseNum(cols[closeIdx]);
    if (!Number.isFinite(close) || close <= 0) {
      droppedRows++;
      missingValuesDetected++;
      anomalies.push({
        row: i + 1,
        date: parsedDate.iso,
        issue: 'Missing or non-positive Close price',
        action: 'dropped',
      });
      continue;
    }

    let open = openIdx !== -1 ? parseNum(cols[openIdx]) : close;
    let high = highIdx !== -1 ? parseNum(cols[highIdx]) : close;
    let low = lowIdx !== -1 ? parseNum(cols[lowIdx]) : close;
    let volume = volumeIdx !== -1 ? parseNum(cols[volumeIdx]) : 0;

    if (!Number.isFinite(open) || open <= 0) {
      missingValuesDetected++;
      open = close;
      anomalies.push({
        row: i + 1,
        date: parsedDate.iso,
        issue: 'Missing Open price; backfilled with Close',
        action: 'repaired',
      });
    }
    if (!Number.isFinite(high) || high <= 0) {
      missingValuesDetected++;
      high = Math.max(open, close);
    }
    if (!Number.isFinite(low) || low <= 0) {
      missingValuesDetected++;
      low = Math.min(open, close);
    }
    if (!Number.isFinite(volume) || volume < 0) {
      missingValuesDetected++;
      volume = 0;
    }

    const maxOC = Math.max(open, close);
    const minOC = Math.min(open, close);
    if (high < maxOC || low > minOC || high < low) {
      ohclViolationsRepaired++;
      high = Math.max(high, maxOC);
      low = Math.min(low, minOC);
      anomalies.push({
        row: i + 1,
        date: parsedDate.iso,
        issue: 'OHLC envelope inconsistency (High < max(O,C) or Low > min(O,C)) repaired',
        action: 'repaired',
      });
    }

    if (parsedMap.has(parsedDate.timestamp)) {
      duplicateTimestampsRemoved++;
      anomalies.push({
        row: i + 1,
        date: parsedDate.iso,
        issue: 'Duplicate timestamp detected; kept latest occurrence',
        action: 'deduplicated',
      });
    }

    parsedMap.set(parsedDate.timestamp, {
      date: parsedDate.iso,
      timestamp: parsedDate.timestamp,
      open: Number(open.toFixed(4)),
      high: Number(high.toFixed(4)),
      low: Number(low.toFixed(4)),
      close: Number(close.toFixed(4)),
      volume: Math.round(volume),
    });
  }

  const bars = Array.from(parsedMap.values()).sort((a, b) => a.timestamp - b.timestamp);

  if (bars.length === 0) {
    throw new Error('No valid OHLCV rows remained after validation.');
  }

  // Detect calendar gaps > 5 days (potential missing trading weeks/holidays)
  let dateGapsDetected = 0;
  for (let i = 1; i < bars.length; i++) {
    const diffDays = (bars[i].timestamp - bars[i - 1].timestamp) / (1000 * 60 * 60 * 24);
    if (diffDays > 5.5) {
      dateGapsDetected++;
      if (anomalies.length < 50) {
        anomalies.push({
          row: i + 1,
          date: bars[i].date,
          issue: `Calendar gap of ${Math.round(diffDays)} days since ${bars[i - 1].date}`,
          action: 'flagged',
        });
      }
    }
  }

  const completenessPct =
    totalRawRows > 0 ? Number(((bars.length / totalRawRows) * 100).toFixed(2)) : 100;

  return {
    bars,
    detectedColumns,
    quality: {
      totalRawRows,
      validRows: bars.length,
      droppedRows,
      duplicateTimestampsRemoved,
      missingValuesDetected,
      ohclViolationsRepaired,
      dateGapsDetected,
      completenessPct,
      anomalies: anomalies.slice(0, 60),
    },
  };
}

export function buildDatasetFromCsv(params: {
  name: string;
  symbol: string;
  assetClass: Dataset['assetClass'];
  description?: string;
  csvText: string;
}): Dataset {
  const parsed = parseOHLCVCsv(params.csvText);
  return {
    id: `imported-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: params.name.trim() || `${params.symbol.toUpperCase()} Imported CSV`,
    symbol: params.symbol.trim().toUpperCase() || 'CUSTOM',
    assetClass: params.assetClass,
    description:
      params.description?.trim() ||
      `User-imported historical CSV dataset (${parsed.bars.length} normalized bars).`,
    source: 'imported',
    frequency: 'Daily',
    createdAt: new Date().toISOString(),
    startDate: parsed.bars[0].date,
    endDate: parsed.bars[parsed.bars.length - 1].date,
    barCount: parsed.bars.length,
    bars: parsed.bars,
    quality: parsed.quality,
  };
}

export function exportDatasetToCsv(dataset: Dataset): string {
  const header = 'date,open,high,low,close,volume';
  const rows = dataset.bars.map(
    (b) => `${b.date},${b.open},${b.high},${b.low},${b.close},${b.volume}`
  );
  return [header, ...rows].join('\n');
}

export function downloadTextFile(filename: string, content: string, mime = 'text/csv;charset=utf-8;') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
