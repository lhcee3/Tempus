/** Per-minute billing rate in USDC */
export const RATE_USDC_PER_MIN = 0.01;

/** Default task price: 1 cent USDC per minute (legacy alias) */
export const TASK_AMOUNT_USDC = RATE_USDC_PER_MIN;

export const DEFAULT_ESTIMATED_MINUTES = 1;
export const DEFAULT_MAX_MINUTES = 5;

/** Algorand USDC asset IDs (ASA) */
export const USDC_ASSET_ID_MAINNET = 31566704;
export const USDC_ASSET_ID_TESTNET = 10458941;

/** Public AlgoNode indexer base URLs (no API key required) */
export const ALGONODE_BASE_URL_TESTNET = "https://testnet-idx.algonode.cloud";
export const ALGONODE_BASE_URL_MAINNET = "https://mainnet-idx.algonode.cloud";

/** Public AlgoNode algod (node) base URLs for sending transactions */
export const ALGOD_BASE_URL_TESTNET = "https://testnet-api.algonode.cloud";
export const ALGOD_BASE_URL_MAINNET = "https://mainnet-api.algonode.cloud";

/** Algorand address format: 58 uppercase base32 characters */
export const ALGORAND_ADDRESS_REGEX = /^[A-Z2-7]{58}$/;

/** How long a worker has to submit an answer after claiming */
export const CLAIM_TIMEOUT_MINUTES = 2;

/** How long an unpaid task stays open before expiring */
export const TASK_EXPIRY_MINUTES = 10;

/** x402 payment header names */
export const X402_HEADERS = {
  PAYMENT_TX_ID: "x-payment-tx-id",
  TASK_ID: "x-task-id",
} as const;

/** Minimum billable seconds (not a full minute) */
export const MINIMUM_BILLABLE_SECONDS = 15;

/** Workers below this accuracy only see gold (probation) tasks */
export const MIN_ACCURACY_THRESHOLD = 0.5;

/** Bayesian prior weight for new workers (starts ~0.9 accuracy) */
export const REPUTATION_PRIOR_WEIGHT = 5;

/** Inject one gold task per N real tasks served to a worker */
export const GOLD_INJECTION_INTERVAL = 10;

/** Worker task-type filter persisted in localStorage */
export const TASK_TYPE_FILTER_KEY = "tempus_task_type_filters";

/** Session earnings counter (resets on sign-out) */
export const SESSION_EARNINGS_KEY = "tempus_session_earnings";
