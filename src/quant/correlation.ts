import { calculatePearsonCorrelation } from './metrics';
import { CorrelationMatrixResult, CorrelationPair, ReturnSeriesInput } from './types';

export function computeCorrelationMatrix(
  series: ReturnSeriesInput[],
  lookbackDays: number | 'all',
  highCorrThreshold = 0.7
): CorrelationMatrixResult {
  const warnings: string[] = [];
  const n = series.length;
  const lookbackLabel = lookbackDays === 'all' ? 'Full History' : `Last ${lookbackDays} Trading Days`;

  const matrix: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  const overlapCounts: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  const highCorrelationPairs: CorrelationPair[] = [];

  const slicedMaps = series.map((s) => {
    const pts = lookbackDays === 'all' ? s.points : s.points.slice(-lookbackDays);
    return new Map(pts.map((p) => [p.date, p.ret]));
  });

  let lowOverlapWarned = false;

  for (let i = 0; i < n; i++) {
    matrix[i][i] = 1;
    overlapCounts[i][i] = slicedMaps[i].size;
    for (let j = i + 1; j < n; j++) {
      const x: number[] = [];
      const y: number[] = [];
      for (const [date, retA] of slicedMaps[i].entries()) {
        const retB = slicedMaps[j].get(date);
        if (retB !== undefined) {
          x.push(retA);
          y.push(retB);
        }
      }
      overlapCounts[i][j] = x.length;
      overlapCounts[j][i] = x.length;

      if (x.length < 30 && !lowOverlapWarned) {
        lowOverlapWarned = true;
        warnings.push(
          `One or more pairs share fewer than 30 overlapping trading days (minimum observed: ${x.length}); sample correlation may be noisy.`
        );
      }

      const corr = x.length >= 2 ? Number(calculatePearsonCorrelation(x, y).toFixed(3)) : 0;
      matrix[i][j] = corr;
      matrix[j][i] = corr;

      if (Math.abs(corr) >= highCorrThreshold && x.length >= 10) {
        highCorrelationPairs.push({
          idA: series[i].id,
          nameA: series[i].name,
          idB: series[j].id,
          nameB: series[j].name,
          correlation: corr,
          overlapDays: x.length,
        });
      }
    }
  }

  highCorrelationPairs.sort((a, b) => Math.abs(b.correlation) - Math.abs(a.correlation));

  return {
    lookbackLabel,
    seriesIds: series.map((s) => s.id),
    seriesNames: series.map((s) => s.name),
    seriesTypes: series.map((s) => s.type),
    matrix,
    overlapCounts,
    highCorrelationPairs,
    warnings,
  };
}

export function computeRollingPairCorrelation(
  seriesA: ReturnSeriesInput,
  seriesB: ReturnSeriesInput,
  window = 30
): { date: string; correlation: number; retA: number; retB: number }[] {
  const mapB = new Map(seriesB.points.map((p) => [p.date, p.ret]));
  const aligned: { date: string; a: number; b: number }[] = [];
  for (const p of seriesA.points) {
    const rb = mapB.get(p.date);
    if (rb !== undefined) {
      aligned.push({ date: p.date, a: p.ret, b: rb });
    }
  }
  const out: { date: string; correlation: number; retA: number; retB: number }[] = [];
  for (let i = window - 1; i < aligned.length; i++) {
    const slice = aligned.slice(i - window + 1, i + 1);
    const corr = calculatePearsonCorrelation(
      slice.map((s) => s.a),
      slice.map((s) => s.b)
    );
    out.push({
      date: aligned[i].date,
      correlation: Number(corr.toFixed(3)),
      retA: Number((aligned[i].a * 100).toFixed(3)),
      retB: Number((aligned[i].b * 100).toFixed(3)),
    });
  }
  return out;
}
