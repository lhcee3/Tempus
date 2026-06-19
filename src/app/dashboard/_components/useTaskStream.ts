"use client";

import { useEffect, useState } from "react";

type SSEMessage =
  | { type: "connected"; timestamp: number }
  | { type: "tasks"; tasks: unknown[]; timestamp: number }
  | { type: "error"; message: string };

/**
 * Subscribe to live task queue via Server-Sent Events.
 * Falls back gracefully if the connection drops.
 */
export function useTaskStream<T>(enabled: boolean) {
  const [tasks, setTasks] = useState<T[]>([]);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled) return;

    const source = new EventSource("/api/sse/tasks");

    source.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data as string) as SSEMessage;
        if (data.type === "connected") {
          setConnected(true);
          setError(null);
        }
        if (data.type === "tasks") {
          setTasks(data.tasks as T[]);
        }
        if (data.type === "error") {
          setError(data.message);
        }
      } catch {
        setError("Failed to parse live stream");
      }
    };

    source.onerror = () => {
      setConnected(false);
      setError("Live stream disconnected — retrying via polling");
      source.close();
    };

    return () => source.close();
  }, [enabled]);

  return { tasks, connected, error };
}
