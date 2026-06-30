import { env } from "@/server/env";
import * as algorand from "@/server/services/algorand";
import { X402_HEADERS } from "@/utils/constants";

export type PaymentRequiredDetails = {
  taskId: string;
  amount: number;
  currency: "USDC";
  network: "MAINNET" | "TESTNET";
  assetId: number;
  platformAddress: string;
  note: string;
  rateUsdcPerMin: number;
  maxMinutes: number;
  escrowAmount: number;
  message: string;
  surgeMultiplier?: number;
  expiresAt?: string;
  refundPolicy?: string;
  minimumBillableSeconds?: number;
  batchId?: string;
  tasks?: Array<{ taskId: string; escrowAmount: number; description?: string }>;
};

/** Build HTTP 402 Payment Required response per x402-style agent commerce */
export function build402Response(details: PaymentRequiredDetails): Response {
  const body = {
    error: "payment_required",
    ...details,
    instructions: [
      `Send ${details.escrowAmount} USDC (escrow for up to ${details.maxMinutes} min) to ${details.platformAddress}`,
      `Set transaction note to: ${details.note}`,
      `Retry this request with header ${X402_HEADERS.PAYMENT_TX_ID}: <txId> and ${X402_HEADERS.TASK_ID}: ${details.taskId}`,
    ],
  };

  return new Response(JSON.stringify(body), {
    status: 402,
    headers: {
      "Content-Type": "application/json",
      "Payment-Required": JSON.stringify({
        amount: details.escrowAmount,
        currency: details.currency,
        network: details.network,
        assetId: details.assetId,
        receiver: details.platformAddress,
        note: details.note,
      }),
    },
  });
}

export function extractPaymentHeaders(request: Request): {
  taskId: string | null;
  txId: string | null;
} {
  return {
    taskId: request.headers.get(X402_HEADERS.TASK_ID),
    txId: request.headers.get(X402_HEADERS.PAYMENT_TX_ID),
  };
}

export function buildPaymentInstructions(details: PaymentRequiredDetails) {
  return {
    taskId: details.taskId,
    platformAddress: env.PLATFORM_ADDRESS,
    escrowAmount: details.escrowAmount,
    rateUsdcPerMin: details.rateUsdcPerMin,
    maxMinutes: details.maxMinutes,
    note: details.note,
    network: env.ALGORAND_NETWORK,
    usdcAssetId: algorand.getUsdcAssetId(),
  };
}
