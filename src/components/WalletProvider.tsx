"use client";

import { createContext, useContext, useEffect, useRef, type ReactNode } from "react";
import { usePeraWallet } from "@/app/dashboard/_components/usePeraWallet";
import { WORKER_ADDRESS_KEY, WORKER_VERIFIED_KEY } from "@/utils/peraWallet";

interface SignResult {
  message: string;
  timestamp: number;
  signatureBase64: string;
}

interface WalletContextValue {
  address: string | null;
  connecting: boolean;
  connected: boolean;
  signing: boolean;
  error: string | null;
  connect: () => Promise<string | null>;
  disconnect: () => Promise<void>;
  signAuthMessage: () => Promise<SignResult | null>;
}

const WalletContext = createContext<WalletContextValue>({
  address: null,
  connecting: false,
  connected: false,
  signing: false,
  error: null,
  connect: async () => null,
  disconnect: async () => {},
  signAuthMessage: async () => null,
});

export function useWallet() {
  return useContext(WalletContext);
}

export function WalletProvider({ children }: { children: ReactNode }) {
  const wallet = usePeraWallet();

  const prevAddress = useRef(wallet.address);
  useEffect(() => {
    if (wallet.address && wallet.address !== prevAddress.current) {
      localStorage.setItem(WORKER_ADDRESS_KEY, wallet.address);
    }
    if (!wallet.address && prevAddress.current) {
      localStorage.removeItem(WORKER_ADDRESS_KEY);
      localStorage.removeItem(WORKER_VERIFIED_KEY);
    }
    prevAddress.current = wallet.address;
  }, [wallet.address]);

  const signAuthMessage = async () => {
    if (!wallet.address) return null;
    return wallet.signAuthMessage(wallet.address);
  };

  return (
    <WalletContext.Provider
      value={{
        address: wallet.address,
        connecting: wallet.connecting,
        connected: !!wallet.address,
        signing: wallet.signing,
        error: wallet.error,
        connect: wallet.connect,
        disconnect: wallet.disconnect,
        signAuthMessage,
      }}
    >
      {children}
    </WalletContext.Provider>
  );
}
