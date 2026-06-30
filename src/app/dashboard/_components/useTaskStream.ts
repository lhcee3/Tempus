"use client";

import { useEffect, useState } from "react";

type SSEMessage =
  | { type: "connected"; timestamp: number }
  | { type: "tasks"; tasks: unknown[]; timestamp: number }
  | { type: "error"; message: string };

type Options = {
  workerAddress: string;
  taskTypes?: string[];
};

/**
 * Subscribe to live task queue via Server-Sent Events.
 * Falls back gracefully if the connection drops.
 */
export function useTaskStream<T>(enabled: boolean, options?: Options) {
  const [tasks, setTasks] = useState<T[]>([]);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const workerAddress = options?.workerAddress ?? "";
  const typesKey = options?.taskTypes?.join(",") ?? "";

  useEffect(() => {
    if (!enabled || !workerAddress) return;

    const params = new URLSearchParams({ workerAddress });
    if (options?.taskTypes && options.taskTypes.length > 0) {
      params.set("types", options.taskTypes.join(","));
    }

    const source = new EventSource(`/api/sse/tasks?${params.toString()}`);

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
  }, [enabled, workerAddress, typesKey, options?.taskTypes]);

  return { tasks, connected, error };
}
