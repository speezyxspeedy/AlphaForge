import React, { useState } from 'react';
import { AlertTriangle, Info } from 'lucide-react';

export function formatCurrency(value: number, decimals = 0): string {
  const sign = value < 0 ? '-' : '';
  return `${sign}$${Math.abs(value).toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

export function formatPct(value: number, showPlus = true, decimals = 2): string {
  const prefix = showPlus && value > 0 ? '+' : '';
  return `${prefix}${value.toFixed(decimals)}%`;
}

export function formatNumber(value: number, decimals = 2): string {
  return value.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  meta?: string[];
  actions?: React.ReactNode;
}

export function PageHeader({ title, subtitle, meta, actions }: PageHeaderProps) {
  return (
    <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between pb-5 border-b border-[#1E293B]">
      <div className="min-w-0">
        {meta && meta.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 mb-1.5">
            {meta.map((item, idx) => (
              <React.Fragment key={idx}>
                {idx > 0 && (
                  <span aria-hidden="true" className="text-slate-600">
                    ·
                  </span>
                )}
                <span>{item}</span>
              </React.Fragment>
            ))}
          </div>
        )}
        <h1 className="text-xl font-semibold tracking-tight text-slate-100">{title}</h1>
        {subtitle && <p className="text-sm text-slate-400 mt-1 max-w-3xl">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2.5 shrink-0">{actions}</div>}
    </div>
  );
}

interface PanelProps {
  title?: string;
  subtitle?: string;
  right?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  noPadding?: boolean;
}

export function Panel({ title, subtitle, right, children, className = '', noPadding = false }: PanelProps) {
  return (
    <section
      className={`bg-[#0F141D] border border-[#1E293B] rounded-lg print-surface ${className}`}
    >
      {(title || right) && (
        <div className="flex items-center justify-between gap-4 px-5 py-3.5 border-b border-[#1E293B]">
          <div className="min-w-0">
            {title && <h2 className="text-sm font-semibold text-slate-100 truncate">{title}</h2>}
            {subtitle && <p className="text-xs text-slate-400 mt-0.5 truncate">{subtitle}</p>}
          </div>
          {right && <div className="flex items-center gap-2 shrink-0">{right}</div>}
        </div>
      )}
      <div className={noPadding ? '' : 'p-5'}>{children}</div>
    </section>
  );
}

interface MetricCellProps {
  label: string;
  value: string;
  sublabel?: string;
  tone?: 'neutral' | 'positive' | 'negative' | 'warning';
  tooltip?: string;
}

export function MetricCell({
  label,
  value,
  sublabel,
  tone = 'neutral',
  tooltip,
}: MetricCellProps) {
  const [showTip, setShowTip] = useState(false);

  const toneClass =
    tone === 'positive'
      ? 'text-emerald-400'
      : tone === 'negative'
      ? 'text-rose-400'
      : tone === 'warning'
      ? 'text-amber-400'
      : 'text-slate-100';

  return (
    <div className="relative bg-[#0F141D] border border-[#1E293B] rounded-lg px-4 py-3.5">
      <div className="flex items-center justify-between gap-1.5">
        <span className="text-xs text-slate-400 font-medium">{label}</span>
        {tooltip && (
          <button
            type="button"
            onMouseEnter={() => setShowTip(true)}
            onMouseLeave={() => setShowTip(false)}
            onFocus={() => setShowTip(true)}
            onBlur={() => setShowTip(false)}
            className="text-slate-500 hover:text-slate-300 transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-blue-500 rounded"
            aria-label={`Definition for ${label}`}
          >
            <Info className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
      <div className={`mt-1.5 text-lg font-semibold font-mono tabular-nums ${toneClass}`}>
        {value}
      </div>
      {sublabel && <div className="mt-1 text-xs text-slate-500 truncate">{sublabel}</div>}
      {tooltip && showTip && (
        <div
          role="tooltip"
          className="absolute z-30 right-2 top-9 w-64 p-2.5 text-xs leading-relaxed text-slate-200 bg-[#141B26] border border-[#2D3B52] rounded-md shadow-xl"
        >
          {tooltip}
        </div>
      )}
    </div>
  );
}

interface WarningNoticeProps {
  title?: string;
  messages: string[];
}

export function WarningNotice({ title = 'Methodological & Data Warnings', messages }: WarningNoticeProps) {
  if (messages.length === 0) return null;
  return (
    <div className="bg-amber-950/20 border border-amber-500/30 rounded-lg px-4 py-3 text-xs text-amber-200/90">
      <div className="flex items-center gap-2 font-medium text-amber-300 mb-1">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
        <span>{title}</span>
      </div>
      <ul className="space-y-1 pl-5 list-disc text-amber-100/80">
        {messages.map((m, i) => (
          <li key={i}>{m}</li>
        ))}
      </ul>
    </div>
  );
}

interface EmptyStateProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}

export function EmptyState({ icon, title, description, action }: EmptyStateProps) {
  return (
    <div className="bg-[#0F141D] border border-[#1E293B] rounded-lg px-6 py-12 text-center flex flex-col items-center justify-center">
      <div className="w-11 h-11 rounded-lg bg-[#141B26] border border-[#1E293B] flex items-center justify-center text-slate-400 mb-4">
        {icon}
      </div>
      <h3 className="text-sm font-semibold text-slate-100">{title}</h3>
      <p className="text-xs text-slate-400 mt-1.5 max-w-md leading-relaxed">{description}</p>
      {action && <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">{action}</div>}
    </div>
  );
}

export function ResearchDisclaimer({ compact = false }: { compact?: boolean }) {
  return (
    <div
      className={`text-xs text-slate-400 border border-[#1E293B] bg-[#0C1018] rounded-lg ${
        compact ? 'px-3.5 py-2.5' : 'px-4 py-3'
      }`}
    >
      <span className="font-medium text-slate-300">Research & Educational Simulation Only: </span>
      AlphaForge executes local TypeScript quantitative simulations over sample or user-imported
      historical datasets. Past or simulated performance does not guarantee future results, and no
      real-money brokerage execution or live market data feed is connected.
    </div>
  );
}

export const primaryBtnClass =
  'inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-500 active:bg-blue-700 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500';

export const secondaryBtnClass =
  'inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-200 bg-[#141B26] hover:bg-[#1A2332] border border-[#2D3B52] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500';

export const inputClass =
  'w-full bg-[#090C11] border border-[#1E293B] focus:border-blue-500 rounded-md px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none transition-colors';

export const selectClass =
  'bg-[#090C11] border border-[#1E293B] focus:border-blue-500 rounded-md px-3 py-2 text-xs text-slate-100 focus:outline-none transition-colors';
