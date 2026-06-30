"use client";

import Link from "next/link";
import { useState } from "react";
import { trpc } from "@/trpc/react";
import { ALGORAND_ADDRESS_REGEX } from "@/utils/constants";
import {
  WORKER_ADDRESS_KEY,
  WORKER_VERIFIED_KEY,
} from "@/utils/peraWallet";
import { usePeraWallet } from "@/app/dashboard/_components/usePeraWallet";

type Props = {
  onAuthenticated: (address: string) => void;
};

export function WorkerAuth({ onAuthenticated }: Props) {
  const pera = usePeraWallet();
  const [manualAddress, setManualAddress] = useState("");
  const [manualError, setManualError] = useState("");
  const [step, setStep] = useState<"idle" | "signing">("idle");

  const verifyMutation = trpc.worker.verify.useMutation();

  async function completeAuth(address: string, signed: {
    message: string;
    timestamp: number;
    signatureBase64: string;
  }) {
    await verifyMutation.mutateAsync({
      address,
      timestamp: signed.timestamp,
      signatureBase64: signed.signatureBase64,
    });
    localStorage.setItem(WORKER_ADDRESS_KEY, address);
    localStorage.setItem(WORKER_VERIFIED_KEY, "true");
    onAuthenticated(address);
  }

  async function handlePeraConnect() {
    setManualError("");
    const addr = pera.address ?? (await pera.connect());
    if (!addr) return;

    setStep("signing");
    const signed = await pera.signAuthMessage(addr);
    setStep("idle");
    if (!signed) return;

    try {
      await completeAuth(addr, signed);
    } catch (e) {
      pera.setError(e instanceof Error ? e.message : "Verification failed");
    }
  }

  async function handleManualConnect() {
    setManualError("");
    const trimmed = manualAddress.trim().toUpperCase();
    if (!ALGORAND_ADDRESS_REGEX.test(trimmed)) {
      setManualError("Enter a valid 58-character Algorand address");
      return;
    }
    localStorage.setItem(WORKER_ADDRESS_KEY, trimmed);
    localStorage.setItem(WORKER_VERIFIED_KEY, "false");
    onAuthenticated(trimmed);
  }

  return (
    <div className="mx-auto flex min-h-screen max-w-lg flex-col justify-center gap-6 p-8">
      <div>
        <h1 className="text-2xl font-semibold text-zinc-900">Worker sign-in</h1>
        <p className="mt-2 text-sm text-zinc-600">
          Connect Pera Wallet to receive USDC payouts. Scan the QR code with the
          Pera app on your phone.
        </p>
      </div>

      {(pera.error || manualError || verifyMutation.error) && (
        <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {pera.error ?? manualError ?? verifyMutation.error?.message}
        </p>
      )}

      <button
        type="button"
        onClick={() => void handlePeraConnect()}
        disabled={pera.connecting || pera.signing || step === "signing"}
        className="flex items-center justify-center gap-3 rounded-xl bg-[#00C8FF] px-4 py-3 text-sm font-semibold text-zinc-900 hover:bg-[#00b8ea] disabled:opacity-60"
      >
        <span className="text-lg">◆</span>
        {pera.connecting
          ? "Opening Pera Wallet…"
          : pera.signing || step === "signing"
            ? "Approve signature in Pera…"
            : pera.address
              ? "Verify & continue"
              : "Connect Pera Wallet"}
      </button>

      {pera.address && (
        <p className="text-center font-mono text-xs text-zinc-500">
          Connected: {pera.address.slice(0, 8)}…{pera.address.slice(-6)}
        </p>
      )}

      <div className="relative">
        <div className="absolute inset-0 flex items-center">
          <div className="w-full border-t border-zinc-200" />
        </div>
        <div className="relative flex justify-center text-xs uppercase">
          <span className="bg-zinc-50 px-2 text-zinc-400">or paste address</span>
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <input
          type="text"
          value={manualAddress}
          onChange={(e) => setManualAddress(e.target.value)}
          placeholder="Manual address (no signature)"
          className="rounded-lg border border-zinc-300 px-3 py-2 font-mono text-sm"
        />
        <button
          type="button"
          onClick={handleManualConnect}
          className="rounded-lg border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-100"
        >
          Continue without Pera
        </button>
      </div>

      <Link href="/" className="text-center text-sm text-zinc-500 hover:text-zinc-700">
        ← Home
      </Link>
    </div>
  );
}
