/** Algorand chain IDs used by Pera Wallet Connect */
export const PERA_CHAIN_ID_MAINNET = 416001 as const;
export const PERA_CHAIN_ID_TESTNET = 416002 as const;

export function getPeraChainId(): 416001 | 416002 {
  return process.env.NEXT_PUBLIC_ALGORAND_NETWORK === "MAINNET"
    ? PERA_CHAIN_ID_MAINNET
    : PERA_CHAIN_ID_TESTNET;
}

export function buildWorkerAuthMessage(address: string, timestamp: number): string {
  return `Tempus worker login\nAddress: ${address}\nTimestamp: ${timestamp}`;
}

export const WORKER_ADDRESS_KEY = "tempus_worker_address";
export const WORKER_VERIFIED_KEY = "tempus_worker_verified";
