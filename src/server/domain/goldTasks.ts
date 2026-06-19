import type { TaskPayload, TaskType } from "@/server/domain/types";

export type GoldTaskSeed = {
  description: string;
  taskType: TaskType;
  payload: TaskPayload;
  goldAnswer: string;
};

/** ~20 gold tasks across types — known answers for invisible spot checks */
export const GOLD_TASK_SEEDS: GoldTaskSeed[] = [
  // text (5)
  { taskType: "text", description: "What is 2 + 2?", payload: {}, goldAnswer: "4" },
  { taskType: "text", description: "Capital of France?", payload: {}, goldAnswer: "Paris" },
  { taskType: "text", description: "Capital of Japan?", payload: {}, goldAnswer: "Tokyo" },
  { taskType: "text", description: "How many days in a leap year?", payload: {}, goldAnswer: "366" },
  { taskType: "text", description: "Primary color between red and yellow on the spectrum?", payload: {}, goldAnswer: "orange" },
  // image_label (5)
  { taskType: "image_label", description: "What traffic sign is shown?", payload: { options: ["Stop", "Yield", "Speed limit"] }, goldAnswer: "Stop" },
  { taskType: "image_label", description: "Identify the animal", payload: { options: ["Cat", "Dog", "Bird"] }, goldAnswer: "Cat" },
  { taskType: "image_label", description: "What fruit is this?", payload: { options: ["Apple", "Banana", "Orange"] }, goldAnswer: "Banana" },
  { taskType: "image_label", description: "Vehicle type?", payload: { options: ["Car", "Truck", "Bicycle"] }, goldAnswer: "Car" },
  { taskType: "image_label", description: "Weather condition?", payload: { options: ["Sunny", "Rainy", "Snowy"] }, goldAnswer: "Sunny" },
  // captcha (5)
  { taskType: "captcha", description: "Enter the text shown: ABCD", payload: {}, goldAnswer: "ABCD" },
  { taskType: "captcha", description: "Enter the text shown: 1234", payload: {}, goldAnswer: "1234" },
  { taskType: "captcha", description: "Enter the text shown: TEMPUS", payload: {}, goldAnswer: "TEMPUS" },
  { taskType: "captcha", description: "Enter the text shown: X7K9", payload: {}, goldAnswer: "X7K9" },
  { taskType: "captcha", description: "Enter the text shown: HELLO", payload: {}, goldAnswer: "HELLO" },
  // verify_photo (5)
  { taskType: "verify_photo", description: "Is the package at the door?", payload: { context: "Delivery photo" }, goldAnswer: "yes" },
  { taskType: "verify_photo", description: "Is the door closed?", payload: {}, goldAnswer: "no" },
  { taskType: "verify_photo", description: "Is there a person visible?", payload: {}, goldAnswer: "yes" },
  { taskType: "verify_photo", description: "Is the image blurry?", payload: {}, goldAnswer: "no" },
  { taskType: "verify_photo", description: "Does the photo show a vehicle?", payload: {}, goldAnswer: "yes" },
];

export function pickGoldTaskSeed(): GoldTaskSeed {
  const index = Math.floor(Math.random() * GOLD_TASK_SEEDS.length);
  return GOLD_TASK_SEEDS[index];
}

/** Normalize answers for comparison */
export function normalizeAnswer(answer: string): string {
  return answer.trim().toLowerCase().replace(/\s+/g, " ");
}

export function gradeGoldAnswer(submitted: string, expected: string): boolean {
  const a = normalizeAnswer(submitted);
  const e = normalizeAnswer(expected);
  if (a === e) return true;
  // boolean aliases for verify_photo
  if (e === "yes" && (a === "true" || a === "verified" || a === "y")) return true;
  if (e === "no" && (a === "false" || a === "not verified" || a === "n")) return true;
  return false;
}
