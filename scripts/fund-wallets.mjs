#!/usr/bin/env node
import algosdk from "algosdk";
import { readFileSync } from "node:fs";

const algod = new algosdk.Algodv2("", "https://testnet-api.algonode.cloud", "");

const env = readFileSync(".tmp_pay_env", "utf8");
const m = env.match(/PLATFORM_MNEMONIC="([^"]+)"/);
if (!m) { console.error("Missing PLATFORM_MNEMONIC"); process.exit(1); }
const platform = algosdk.mnemonicToSecretKey(m[1]);

const recipients = process.argv.slice(2);
if (recipients.length === 0) {
  console.error("Usage: node fund-wallets.mjs <addr1> [addr2 ...]");
  process.exit(1);
}

const sp = await algod.getTransactionParams().do();
for (const addr of recipients) {
  const txn = algosdk.makePaymentTxnWithSuggestedParamsFromObject({
    sender: platform.addr,
    receiver: addr,
    amount: 2_000_000, // 2 ALGO
    suggestedParams: sp,
  });
  const signed = txn.signTxn(platform.sk);
  const { txid } = await algod.sendRawTransaction(signed).do();
  await algosdk.waitForConfirmation(algod, txid, 2);
  console.log(`Sent 2 ALGO to ${addr} — tx: ${txid}`);
}
