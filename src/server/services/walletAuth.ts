import algosdk from "algosdk";
import { buildWorkerAuthMessage } from "@/utils/peraWallet";

const MAX_AGE_MS = 5 * 60 * 1000;

export function verifyWorkerSignature(input: {
  address: string;
  timestamp: number;
  signatureBase64: string;
}): boolean {
  const age = Date.now() - input.timestamp;
  if (age < 0 || age > MAX_AGE_MS) {
    return false;
  }

  const message = buildWorkerAuthMessage(input.address, input.timestamp);
  const bytes = new TextEncoder().encode(message);

  let signature: Uint8Array;
  try {
    signature = Uint8Array.from(Buffer.from(input.signatureBase64, "base64"));
  } catch {
    return false;
  }

  try {
    return algosdk.verifyBytes(bytes, signature, input.address);
  } catch {
    return false;
  }
}
