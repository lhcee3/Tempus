import algosdk from "algosdk";
import {
  ALGOD_BASE_URL_MAINNET,
  ALGOD_BASE_URL_TESTNET,
  ALGONODE_BASE_URL_MAINNET,
  ALGONODE_BASE_URL_TESTNET,
  USDC_ASSET_ID_MAINNET,
  USDC_ASSET_ID_TESTNET,
} from "@/utils/constants";
import { env } from "@/server/env";

type IndexerTransactionResponse = {
  transaction: {
    "tx-type": string;
    note?: string;
    "asset-transfer-transaction"?: {
      receiver: string;
      amount: number;
      "asset-id": number;
    };
  };
  "confirmed-round"?: number;
};

/** Indexer base URL for the configured network */
export function getAlgonodeBaseUrl(): string {
  if (env.ALGORAND_NETWORK === "MAINNET") {
    return env.ALGONODE_BASE_URL_MAINNET ?? ALGONODE_BASE_URL_MAINNET;
  }
  return env.ALGONODE_BASE_URL_TESTNET ?? ALGONODE_BASE_URL_TESTNET;
}

/** Algod (node) base URL for sending signed transactions */
function getAlgodBaseUrl(): string {
  return env.ALGORAND_NETWORK === "MAINNET"
    ? ALGOD_BASE_URL_MAINNET
    : ALGOD_BASE_URL_TESTNET;
}

/** USDC ASA ID for the configured network */
export function getUsdcAssetId(): number {
  return env.ALGORAND_NETWORK === "MAINNET"
    ? USDC_ASSET_ID_MAINNET
    : USDC_ASSET_ID_TESTNET;
}

/** Platform wallet account derived from the mnemonic in env */
export function getPlatformAccount(): algosdk.Account {
  return algosdk.mnemonicToSecretKey(env.PLATFORM_MNEMONIC);
}

/** Maximum attempts to wait for the indexer to catch up */
export const INDEXER_RETRY_ATTEMPTS = 6;

/** Delay between retries (ms) */
export const INDEXER_RETRY_DELAY_MS = 1500;

/**
 * Fetch a transaction from the indexer with bounded retry.
 * Retries on 404 (not yet indexed) and transient errors (429/5xx).
 * If the tx is found but fails validation, returns null immediately (no retry).
 */
async function fetchIndexerTx(
  txId: string,
  attempts = INDEXER_RETRY_ATTEMPTS,
  delayMs = INDEXER_RETRY_DELAY_MS,
): Promise<IndexerTransactionResponse | null> {
  const indexerUrl = `${getAlgonodeBaseUrl()}/v2/transactions/${txId}`;
  for (let i = 0; i < attempts; i++) {
    const response = await fetch(indexerUrl);
    if (response.ok) {
      return (await response.json()) as IndexerTransactionResponse;
    }
    if (response.status !== 404 && response.status < 500) {
      // Non-retryable error (e.g. 400) — no point retrying
      return null;
    }
    // 404 (not indexed yet) or 5xx (transient) — wait and retry
    if (i < attempts - 1) {
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
  return null;
}

/**
 * Verify an incoming USDC payment on Algorand.
 * Checks receiver, asset, amount, note (task ID), and confirmation status.
 * Retries the indexer lookup on 404 / transient errors to handle indexer lag.
 */
export async function verifyPayment(
  txId: string,
  expectedNote: string,
  expectedAmount: number,
): Promise<boolean> {
  const data = await fetchIndexerTx(txId);
  if (!data) {
    return false;
  }

  const tx = data.transaction;

  if (tx["tx-type"] !== "axfer") {
    return false;
  }

  const transfer = tx["asset-transfer-transaction"];
  if (!transfer) {
    return false;
  }

  if (transfer.receiver !== env.PLATFORM_ADDRESS) {
    return false;
  }

  if (transfer["asset-id"] !== getUsdcAssetId()) {
    return false;
  }

  const expectedMicroUnits = Math.round(expectedAmount * 1e6);
  if (transfer.amount !== expectedMicroUnits) {
    return false;
  }

  if (!tx.note) {
    return false;
  }

  const decodedNote = Buffer.from(tx.note, "base64").toString("utf8");
  if (decodedNote !== expectedNote) {
    return false;
  }

  if (!data["confirmed-round"] || data["confirmed-round"] <= 0) {
    return false;
  }

  return true;
}

/**
 * Send a USDC payout from the platform wallet to a worker.
 * Waits for on-chain confirmation before returning the transaction ID.
 */
export async function sendPayout(
  toAddress: string,
  amount: number,
  note: string,
): Promise<string> {
  const account = getPlatformAccount();
  const algodClient = new algosdk.Algodv2("", getAlgodBaseUrl(), "");
  const suggestedParams = await algodClient.getTransactionParams().do();

  const txn = algosdk.makeAssetTransferTxnWithSuggestedParamsFromObject({
    sender: account.addr,
    receiver: toAddress,
    amount: Math.round(amount * 1e6),
    assetIndex: getUsdcAssetId(),
    suggestedParams,
    note: new Uint8Array(Buffer.from(note)),
  });

  const signedTxn = txn.signTxn(account.sk);
  const { txid } = await algodClient.sendRawTransaction(signedTxn).do();
  await algosdk.waitForConfirmation(algodClient, txid, 4);

  return txid;
}
