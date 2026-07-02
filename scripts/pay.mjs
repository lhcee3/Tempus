#!/usr/bin/env node
import algosdk from "algosdk";
import { readFileSync } from "node:fs";

const USDC_TESTNET = 10458941;
const ALGOD_URL = "https://testnet-api.algonode.cloud";
const algod = new algosdk.Algodv2("", ALGOD_URL, "");

const [, , to, amountStr, note] = process.argv;

if (!to || !amountStr || !note) {
  console.error("Usage: AGENT_MNEMONIC=... node pay.mjs <toAddress> <escrowAmount> <note>");
  process.exit(1);
}

const env = readFileSync(".tmp_pay_env", "utf8");
const m = env.match(/AGENT_MNEMONIC="([^"]+)"/);
if (!m) { console.error("Missing AGENT_MNEMONIC in .tmp_pay_env"); process.exit(1); }

const acct = algosdk.mnemonicToSecretKey(m[1]);
const sp = await algod.getTransactionParams().do();
const txn = algosdk.makeAssetTransferTxnWithSuggestedParamsFromObject({
  sender: acct.addr,
  receiver: to,
  amount: Math.round(Number(amountStr) * 1_000_000),
  assetIndex: USDC_TESTNET,
  suggestedParams: sp,
  note: new Uint8Array(Buffer.from(note)),
});
const signed = txn.signTxn(acct.sk);
const { txid } = await algod.sendRawTransaction(signed).do();
await algosdk.waitForConfirmation(algod, txid, 4);
console.log(txid);
