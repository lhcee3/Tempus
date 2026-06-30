"use client";

import { PeraWalletConnect } from "@perawallet/connect";
import { useCallback, useEffect, useRef, useState } from "react";
import { buildWorkerAuthMessage, getPeraChainId } from "@/utils/peraWallet";

let peraSingleton: PeraWalletConnect | null = null;

function getPeraWallet(): PeraWalletConnect {
  if (!peraSingleton) {
    peraSingleton = new PeraWalletConnect({ chainId: getPeraChainId() });
  }
  return peraSingleton;
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export function usePeraWallet() {
  const [address, setAddress] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [signing, setSigning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const disconnectHandler = useRef<(() => void) | null>(null);

  useEffect(() => {
    const wallet = getPeraWallet();

    wallet
      .reconnectSession()
      .then((accounts) => {
        if (accounts.length > 0) {
          setAddress(accounts[0]);
        }
      })
      .catch(() => {
        /* no prior session */
      });

    return () => {
      /* session cleanup handled by Pera SDK on unmount */
    };
  }, []);

  const connect = useCallback(async () => {
    setConnecting(true);
    setError(null);
    const wallet = getPeraWallet();

    try {
      const accounts = await wallet.connect();
      const onDisconnect = () => setAddress(null);
      disconnectHandler.current = onDisconnect;
      wallet.connector?.on("disconnect", onDisconnect);

      setAddress(accounts[0] ?? null);
      return accounts[0] ?? null;
    } catch (err: unknown) {
      const e = err as { data?: { type?: string }; message?: string };
      if (e?.data?.type !== "CONNECT_MODAL_CLOSED") {
        setError(e.message ?? "Failed to connect Pera Wallet");
      }
      return null;
    } finally {
      setConnecting(false);
    }
  }, []);

  const disconnect = useCallback(async () => {
    await getPeraWallet().disconnect();
    setAddress(null);
  }, []);

  /** Sign ownership proof — worker approves in Pera app (scan QR on desktop) */
  const signAuthMessage = useCallback(async (workerAddress: string) => {
    setSigning(true);
    setError(null);
    const timestamp = Date.now();
    const message = buildWorkerAuthMessage(workerAddress, timestamp);
    const data = new TextEncoder().encode(message);

    try {
      const signatures = await getPeraWallet().signData(
        [{ data, message: "Verify wallet ownership for Tempus worker dashboard" }],
        workerAddress,
      );
      const signatureBase64 = uint8ToBase64(signatures[0]);
      return { message, timestamp, signatureBase64 };
    } catch (err: unknown) {
      const e = err as { data?: { type?: string }; message?: string };
      if (e?.data?.type !== "SIGN_MODAL_CLOSED") {
        setError(e.message ?? "Signature rejected");
      }
      return null;
    } finally {
      setSigning(false);
    }
  }, []);

  return {
    address,
    connecting,
    signing,
    error,
    connect,
    disconnect,
    signAuthMessage,
    setError,
  };
}
