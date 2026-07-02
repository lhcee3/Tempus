#!/usr/bin/env node
import algosdk from "algosdk";
import { readFileSync } from "node:fs";

const USDC_TESTNET = 10458941;
const algod = new algosdk.Algodv2("", "https://testnet-api.algonode.cloud", "");

const env = readFileSync(".tmp_pay_env", "utf8");
const m = env.match(/PLATFORM_MNEMONIC="([^"]+)"/);
if (!m) { console.error("Missing PLATFORM_MNEMONIC in .tmp_pay_env"); process.exit(1); }
const acct = algosdk.mnemonicToSecretKey(m[1]);
console.log("Opting in:", acct.addr);

const sp = await algod.getTransactionParams().do();
const txn = algosdk.makeAssetTransferTxnWithSuggestedParamsFromObject({
  sender: acct.addr,
  receiver: acct.addr,
  amount: 0,
  assetIndex: USDC_TESTNET,
  suggestedParams: sp,
});
const signed = txn.signTxn(acct.sk);
const { txid } = await algod.sendRawTransaction(signed).do();
console.log("Opt-in tx:", txid);
await algosdk.waitForConfirmation(algod, txid, 4);
console.log("Confirmed ✓");

const info = await algod.accountInformation(acct.addr).do();
const usdc = info.assets.find(a => Number(a["asset-id"]) === USDC_TESTNET);
console.log("USDC opted in:", !!usdc, "Balance:", (usdc?.amount ?? 0) / 1_000_000);
