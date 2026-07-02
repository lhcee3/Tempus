#!/usr/bin/env node
import algosdk from "algosdk";

const USDC_TESTNET = 10458941;
const ALGOD_URL = "https://testnet-idx.algonode.cloud";
const INDEXER_URL = "https://testnet-idx.algonode.cloud";

const algod = new algosdk.Algodv2("", ALGOD_URL, "");
const indexer = new algosdk.Indexer("", INDEXER_URL, "");

const address = process.argv[2] ?? process.env.PLATFORM_ADDRESS;
if (!address) {
  console.error("Usage: node optin-check.mjs <address>");
  process.exit(1);
}

try {
  const acctInfo = await algod.accountInformation(address).do();
  const assets = acctInfo.assets ?? [];
  const usdc = assets.find(a => Number(a["asset-id"]) === USDC_TESTNET);
  if (usdc) {
    console.log(`✓ ${address} is opted into USDC (asset ${USDC_TESTNET})`);
    console.log(`  Balance: ${Number(usdc.amount) / 1_000_000} USDC`);
  } else {
    console.log(`✗ ${address} is NOT opted into USDC`);
    console.log(`  Opt-in required before platform can send payouts`);
  }

  const algoBalance = Number(acctInfo.amount) / 1_000_000;
  console.log(`  ALGO: ${algoBalance}`);
} catch (e) {
  console.error("Failed to check account:", e.message);
  process.exit(1);
}
