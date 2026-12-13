import React, { useEffect, useRef } from 'react';
import {
  CandlestickSeries,
  ColorType,
  createChart,
  createSeriesMarkers,
  HistogramSeries,
  LineSeries,
  SeriesMarker,
  Time,
} from 'lightweight-charts';
import { calculateSMA } from '../../quant/indicators';
import { OHLCVBar, Trade } from '../../quant/types';

interface CandlestickChartProps {
  bars: OHLCVBar[];
  trades?: Trade[];
  highlightTradeId?: string | null;
  showSMA?: boolean;
  height?: number;
}

export function CandlestickChart({
  bars,
  trades = [],
  highlightTradeId = null,
  showSMA = true,
  height = 360,
}: CandlestickChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || bars.length === 0) return;

    const chart = createChart(el, {
      width: el.clientWidth,
      height,
      layout: {
        background: { type: ColorType.Solid, color: '#0F141D' },
        textColor: '#94A3B8',
        fontFamily: "'IBM Plex Mono', monospace",
        fontSize: 11,
      },
      grid: {
        vertLines: { color: 'rgba(30, 41, 59, 0.55)' },
        horzLines: { color: 'rgba(30, 41, 59, 0.55)' },
      },
      crosshair: {
        vertLine: { color: '#475569', labelBackgroundColor: '#1E293B' },
        horzLine: { color: '#475569', labelBackgroundColor: '#1E293B' },
      },
      rightPriceScale: {
        borderColor: '#1E293B',
      },
      timeScale: {
        borderColor: '#1E293B',
        timeVisible: false,
      },
    });

    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: '#10B981',
      downColor: '#EF4444',
      borderUpColor: '#10B981',
      borderDownColor: '#EF4444',
      wickUpColor: '#10B981',
      wickDownColor: '#EF4444',
    });

    candleSeries.setData(
      bars.map((b) => ({
        time: b.date as Time,
        open: b.open,
        high: b.high,
        low: b.low,
        close: b.close,
      }))
    );

    // Volume histogram at bottom 18%
    const volSeries = chart.addSeries(HistogramSeries, {
      priceFormat: { type: 'volume' },
      priceScaleId: 'vol',
    });
    chart.priceScale('vol').applyOptions({
      scaleMargins: { top: 0.82, bottom: 0 },
    });
    volSeries.setData(
      bars.map((b) => ({
        time: b.date as Time,
        value: b.volume,
        color: b.close >= b.open ? 'rgba(16, 185, 129, 0.25)' : 'rgba(239, 68, 68, 0.25)',
      }))
    );

    if (showSMA && bars.length >= 25) {
      const closes = bars.map((b) => b.close);
      const sma20 = calculateSMA(closes, 20);
      const sma50 = calculateSMA(closes, 50);

      const s20 = chart.addSeries(LineSeries, {
        color: '#3B82F6',
        lineWidth: 1,
        priceLineVisible: false,
        lastValueVisible: false,
      });
      s20.setData(
        bars
          .map((b, i) => ({ time: b.date as Time, value: sma20[i] }))
          .filter((p) => Number.isFinite(p.value))
      );

      if (bars.length >= 55) {
        const s50 = chart.addSeries(LineSeries, {
          color: '#F59E0B',
          lineWidth: 1,
          priceLineVisible: false,
          lastValueVisible: false,
        });
        s50.setData(
          bars
            .map((b, i) => ({ time: b.date as Time, value: sma50[i] }))
            .filter((p) => Number.isFinite(p.value))
        );
      }
    }

    // Trade entry/exit markers
    if (trades.length > 0) {
      const relevant = highlightTradeId
        ? trades.filter((t) => t.id === highlightTradeId)
        : trades.slice(0, 80);

      const markers: SeriesMarker<Time>[] = [];
      for (const t of relevant) {
        markers.push({
          time: t.entryDate as Time,
          position: t.side === 'LONG' ? 'belowBar' : 'aboveBar',
          color: t.side === 'LONG' ? '#10B981' : '#F59E0B',
          shape: t.side === 'LONG' ? 'arrowUp' : 'arrowDown',
          text: `${t.id} ${t.side === 'LONG' ? 'IN' : 'SH'}`,
        });
        markers.push({
          time: t.exitDate as Time,
          position: t.side === 'LONG' ? 'aboveBar' : 'belowBar',
          color: t.netPnL >= 0 ? '#60A5FA' : '#EF4444',
          shape: 'circle',
          text: `${t.id} OUT`,
        });
      }
      markers.sort((a, b) => String(a.time).localeCompare(String(b.time)));
      createSeriesMarkers(candleSeries, markers);
    }

    chart.timeScale().fitContent();

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        chart.applyOptions({ width: Math.floor(entry.contentRect.width) });
      }
    });
    resizeObserver.observe(el);

    return () => {
      resizeObserver.disconnect();
      chart.remove();
    };
  }, [bars, trades, highlightTradeId, showSMA, height]);

  return <div ref={containerRef} className="w-full" style={{ height }} />;
}
