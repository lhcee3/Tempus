"use client";

import Link from "next/link";
import { useState } from "react";
import { trpc } from "@/trpc/react";
import { ALGORAND_ADDRESS_REGEX } from "@/utils/constants";
import {
  WORKER_ADDRESS_KEY,
  WORKER_VERIFIED_KEY,
} from "@/utils/peraWallet";
import { useWallet } from "@/components/WalletProvider";
import { Button } from "@/components/ui/Button";
import { AddressChip } from "@/components/ui/AddressChip";

type Props = {
  onAuthenticated: (address: string) => void;
};

export function WorkerAuth({ onAuthenticated }: Props) {
  const { address, connecting, signing, error, connect, signAuthMessage } = useWallet();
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
    const addr = address ?? (await connect());
    if (!addr) return;

    setStep("signing");
    const signed = await signAuthMessage();
    setStep("idle");
    if (!signed) return;

    await completeAuth(addr, signed);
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

  const isLoading = connecting || signing || step === "signing";

  return (
    <div className="mx-auto flex min-h-screen max-w-lg flex-col justify-center gap-6 p-8">
      <div>
        <h1 className="text-2xl font-semibold text-[var(--text)]">Worker sign-in</h1>
        <p className="mt-2 text-sm text-[var(--text-muted)]">
          Connect Pera Wallet to receive USDC payouts. Scan the QR code with the
          Pera app on your phone.
        </p>
      </div>

      {(error || manualError || verifyMutation.error) && (
        <p className="rounded-lg border border-[var(--danger)]/30 bg-[var(--danger)]/10 px-3 py-2 text-sm text-[var(--danger)]">
          {error ?? manualError ?? verifyMutation.error?.message}
        </p>
      )}

      <Button
        onClick={() => void handlePeraConnect()}
        disabled={isLoading}
        loading={isLoading}
      >
        {connecting
          ? "Opening Pera Wallet…"
          : signing || step === "signing"
            ? "Approve signature in Pera…"
            : address
              ? "Verify & continue"
              : "Connect Pera Wallet"}
      </Button>

      {address && (
        <p className="text-center text-xs text-[var(--text-muted)]">
          Connected: <AddressChip address={address} />
        </p>
      )}

      <div className="relative">
        <div className="absolute inset-0 flex items-center">
          <div className="w-full border-t border-[var(--border)]" />
        </div>
        <div className="relative flex justify-center text-xs uppercase">
          <span className="bg-[var(--bg)] px-2 text-[var(--text-faint)]">or paste address</span>
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <input
          type="text"
          value={manualAddress}
          onChange={(e) => setManualAddress(e.target.value)}
          placeholder="Manual address (no signature)"
          className="rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2 font-mono text-sm text-[var(--text)] placeholder-[var(--text-faint)]"
        />
        <Button variant="secondary" onClick={handleManualConnect}>
          Continue without Pera
        </Button>
      </div>

      <Link href="/" className="text-center text-sm text-[var(--text-muted)] hover:text-[var(--text)]">
        ← Home
      </Link>
    </div>
  );
}
