export interface AppConfig {
  /** Default owner signature displayed in bottom-left telemetry */
  ownerName: string;
  year: string;
  /** Terminal prompt label on bottom-left status bar */
  commandLabel: string;
  /** Reveal timing window in seconds */
  revealStartSec: number;
  revealEndSec: number;
  revealMaxVal: number;
}

export const DEFAULT_CONFIG: AppConfig = {
  ownerName: 'by zakaria bnh',
  year: '2026',
  commandLabel: './rose.ts',
  revealStartSec: 0.3,
  revealEndSec: 5.4,
  revealMaxVal: 1.66,
};

export interface DedicationParams {
  to: string;
  from: string;
  msg: string;
  signature: string;
}

export function parseUrlParams(): DedicationParams {
  const params = new URLSearchParams(window.location.search);
  const to = (params.get('to') ?? '').trim().slice(0, 40);
  const from = (params.get('from') ?? '').trim().slice(0, 40);
  const msg = (params.get('msg') ?? '').trim().slice(0, 90);
  const customBy = (params.get('by') ?? params.get('handle') ?? '').trim().slice(0, 48);

  const signature = customBy
    ? `${customBy} • ${DEFAULT_CONFIG.year}`
    : `${DEFAULT_CONFIG.ownerName} • ${DEFAULT_CONFIG.year}`;

  return { to, from, msg, signature };
}
