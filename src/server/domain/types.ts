import { z } from "zod";
import { ALGORAND_ADDRESS_REGEX } from "@/utils/constants";

/** Supported human task formats */
export const TASK_TYPES = [
  "text",
  "image_label",
  "captcha",
  "verify_photo",
] as const;

export type TaskType = (typeof TASK_TYPES)[number];

export const taskTypeSchema = z.enum(TASK_TYPES);

/** Structured payload per task type */
export const taskPayloadSchema = z.object({
  imageUrl: z.string().url().optional(),
  options: z.array(z.string()).optional(),
  context: z.string().optional(),
});

export type TaskPayload = z.infer<typeof taskPayloadSchema>;

/** Agent input when creating a task */
export const createTaskInputSchema = z.object({
  description: z.string().min(1, "Description is required"),
  taskType: taskTypeSchema.default("text"),
  payload: taskPayloadSchema.default({}),
  callbackUrl: z.string().url().optional(),
  payerAddress: z
    .string()
    .regex(ALGORAND_ADDRESS_REGEX, "Invalid Algorand payer address")
    .optional(),
  estimatedMinutes: z.number().int().min(1).max(60).default(1),
  maxMinutes: z.number().int().min(1).max(60).default(5),
  consensusRequired: z.number().int().min(1).max(3).default(1),
  reviewWindowSeconds: z.number().int().min(0).max(3600).default(0),
});

export type CreateTaskInput = z.infer<typeof createTaskInputSchema>;

export const algorandAddressSchema = z
  .string()
  .regex(ALGORAND_ADDRESS_REGEX, "Invalid Algorand address");

/** Task lifecycle states */
export const TASK_STATUSES = [
  "pending_payment",
  "paid",
  "claimed",
  "completing",
  "pending_review",
  "completed",
  "expired",
  "refunded",
  "disputed",
] as const;

export type TaskStatus = (typeof TASK_STATUSES)[number];

export type TaskRow = {
  id: string;
  description: string;
  task_type: TaskType;
  payload: TaskPayload;
  status: TaskStatus;
  payment_tx_id: string | null;
  escrow_amount: number;
  rate_usdc_per_min: number;
  estimated_minutes: number;
  max_minutes: number;
  billed_minutes: number | null;
  final_amount: number | null;
  refund_amount: number | null;
  refund_tx_id: string | null;
  payment_note: string | null;
  payer_address: string | null;
  callback_url: string | null;
  worker_address: string | null;
  worker_answer: string | null;
  is_gold: boolean;
  gold_answer: string | null;
  consensus_required: number;
  claims_count: number;
  submissions_count: number;
  consensus_answer: string | null;
  consensus_reached: boolean | null;
  review_window_seconds: number;
  review_expires_at: string | null;
  dispute_reason: string | null;
  created_at: string;
  claimed_at: string | null;
  started_at: string | null;
  completed_at: string | null;
  expires_at: string;
};

export type TaskClaimRow = {
  id: string;
  task_id: string;
  worker_address: string;
  status: string;
  worker_answer: string | null;
  claimed_at: string;
  started_at: string;
  completed_at: string | null;
  final_amount: number | null;
  billed_seconds: number | null;
};

export type PayoutOutboxRow = {
  id: string;
  task_id: string;
  to_address: string;
  amount: number;
  kind: "payout" | "refund";
  status: "pending" | "sent" | "confirmed" | "failed";
  tx_id: string | null;
  attempts: number;
  last_error: string | null;
  scheduled_at: string | null;
  claim_id: string | null;
  created_at: string;
};
