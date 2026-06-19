import { vi } from "vitest";

vi.mock("@/server/services/algorand", () => ({
  verifyPayment: vi.fn().mockResolvedValue(true),
  sendPayout: vi.fn().mockResolvedValue("MOCK_PAYOUT_TX_ID"),
  getUsdcAssetId: vi.fn().mockReturnValue(10458941),
  getAlgonodeBaseUrl: vi.fn().mockReturnValue("https://testnet-idx.algonode.cloud"),
  getPlatformAccount: vi.fn(),
}));

vi.mock("@/server/services/payoutOutbox", () => ({
  sendOrEnqueue: vi.fn().mockResolvedValue({ txId: "MOCK_PAYOUT_TX_ID" }),
  enqueueOutbox: vi.fn().mockResolvedValue("outbox-id"),
  processOutbox: vi.fn().mockResolvedValue({ processed: 0, failed: 0, skipped: 0 }),
  cancelPendingPayoutsForTask: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/server/services/queueService", () => ({
  getQueueForWorker: vi.fn().mockResolvedValue([]),
  createGoldTask: vi.fn(),
  shouldInjectGold: vi.fn().mockResolvedValue(false),
}));
