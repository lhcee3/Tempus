import type { TaskStatus } from "@/server/domain/types";

/** Valid state transitions — enforced before every status update */
const TRANSITIONS: Record<TaskStatus, TaskStatus[]> = {
  pending_payment: ["paid", "expired"],
  paid: ["claimed", "expired", "refunded", "disputed"],
  claimed: ["completing", "pending_review", "paid", "disputed"],
  completing: ["completed", "pending_review", "paid", "disputed"],
  pending_review: ["completed", "disputed", "refunded"],
  completed: [],
  expired: ["refunded"],
  refunded: [],
  disputed: ["refunded"],
};

export function canTransition(from: TaskStatus, to: TaskStatus): boolean {
  return TRANSITIONS[from]?.includes(to) ?? false;
}

export function assertTransition(from: TaskStatus, to: TaskStatus): void {
  if (!canTransition(from, to)) {
    throw new Error(`Invalid task transition: ${from} → ${to}`);
  }
}

export function isTerminalStatus(status: TaskStatus): boolean {
  return (
    status === "completed" ||
    status === "expired" ||
    status === "refunded" ||
    status === "disputed"
  );
}
