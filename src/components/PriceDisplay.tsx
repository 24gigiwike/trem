import { useSyncExternalStore } from 'react';
import { formatMoney } from '../shared/commercial';
import {
  formatUsdEstimate,
  getConfiguredNgnPerUsd,
  subscribeExchangeRate,
} from '../shared/currency';

interface PriceDisplayProps {
  amountNgn: number;
  suffix?: string;
  prefix?: string;
  className?: string;
  usdClassName?: string;
  inlineUsd?: boolean;
}

export function PriceDisplay({
  amountNgn,
  suffix = '',
  prefix = '',
  className = '',
  usdClassName = 'text-[11px] font-medium text-[#5A6782] tabular-nums',
  inlineUsd = false,
}: PriceDisplayProps) {
  const ngnPerUsd = useSyncExternalStore(
    subscribeExchangeRate,
    getConfiguredNgnPerUsd,
    getConfiguredNgnPerUsd
  );
  const usdEstimate = formatUsdEstimate(amountNgn, ngnPerUsd);
  const ngnText = `${prefix}${formatMoney(amountNgn)}${suffix}`;

  if (inlineUsd) {
    return (
      <span className={`tabular-nums ${className}`}>
        <span>{ngnText}</span>
        {usdEstimate && <span className={`ml-1.5 ${usdClassName}`}>· {usdEstimate}</span>}
      </span>
    );
  }

  return (
    <div className="tabular-nums">
      <div className={className}>{ngnText}</div>
      {usdEstimate && <div className={usdClassName}>{usdEstimate}</div>}
    </div>
  );
}
