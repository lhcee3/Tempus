import {
  DEFAULT_ESTIMATED_MINUTES,
  DEFAULT_MAX_MINUTES,
  MINIMUM_BILLABLE_SECONDS,
  RATE_USDC_PER_MIN,
} from "@/utils/constants";

/** Escrow = max_minutes × rate (agent prepays for worst case) */
export function computeEscrowAmount(
  maxMinutes: number,
  ratePerMin: number = RATE_USDC_PER_MIN,
): number {
  return roundUsdc(maxMinutes * ratePerMin);
}

/** Billable seconds from elapsed time (min 15s default, cap at maxMinutes) */
export function computeBilledSeconds(
  startedAt: Date,
  completedAt: Date,
  maxMinutes: number,
): number {
  const elapsedMs = completedAt.getTime() - startedAt.getTime();
  const elapsedSeconds = Math.max(
    MINIMUM_BILLABLE_SECONDS,
    Math.ceil(elapsedMs / 1000),
  );
  const maxSeconds = maxMinutes * 60;
  return Math.min(elapsedSeconds, maxSeconds);
}

/** @deprecated Use computeBilledSeconds — kept for display compatibility */
export function computeBilledMinutes(
  startedAt: Date,
  completedAt: Date,
  maxMinutes: number,
): number {
  const seconds = computeBilledSeconds(startedAt, completedAt, maxMinutes);
  return Math.round((seconds / 60) * 100) / 100;
}

export function computeFinalAmountFromSeconds(
  billedSeconds: number,
  ratePerMin: number = RATE_USDC_PER_MIN,
): number {
  const ratePerSecond = ratePerMin / 60;
  return roundUsdc(billedSeconds * ratePerSecond);
}

export function computeFinalAmount(
  billedMinutes: number,
  ratePerMin: number = RATE_USDC_PER_MIN,
): number {
  return roundUsdc(billedMinutes * ratePerMin);
}

export function computeRefundAmount(
  escrowAmount: number,
  finalAmount: number,
): number {
  return roundUsdc(Math.max(0, escrowAmount - finalAmount));
}

function roundUsdc(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

export function resolveBillingDefaults(input: {
  estimatedMinutes?: number;
  maxMinutes?: number;
  consensusRequired?: number;
}) {
  const estimatedMinutes = input.estimatedMinutes ?? DEFAULT_ESTIMATED_MINUTES;
  const maxMinutes = Math.max(
    input.maxMinutes ?? DEFAULT_MAX_MINUTES,
    estimatedMinutes,
  );
  const consensusRequired = input.consensusRequired ?? 1;
  const perWorkerEscrow = computeEscrowAmount(maxMinutes);
  const escrowAmount = roundUsdc(perWorkerEscrow * consensusRequired);

  return {
    estimatedMinutes,
    maxMinutes,
    perWorkerEscrow,
    escrowAmount,
    consensusRequired,
    ratePerMin: RATE_USDC_PER_MIN,
  };
}
