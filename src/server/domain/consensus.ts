import { normalizeAnswer } from "@/server/domain/goldTasks";

export type SubmissionEntry = {
  workerAddress: string;
  answer: string;
};

export type ConsensusResult = {
  reached: boolean;
  majorityAnswer: string | null;
  votes: Record<string, number>;
  submissions: SubmissionEntry[];
};

/**
 * Compute majority answer across worker submissions.
 * Exact match after normalization for text/captcha/image_label.
 * For verify_photo-style yes/no, normalize to yes/no buckets.
 */
export function computeConsensus(
  submissions: SubmissionEntry[],
  taskType: string,
): ConsensusResult {
  if (submissions.length === 0) {
    return { reached: false, majorityAnswer: null, votes: {}, submissions };
  }

  const votes: Record<string, number> = {};

  for (const sub of submissions) {
    let key = normalizeAnswer(sub.answer);
    if (taskType === "verify_photo") {
      if (["yes", "true", "verified", "y"].includes(key)) key = "yes";
      else if (["no", "false", "n"].includes(key)) key = "no";
    }
    votes[key] = (votes[key] ?? 0) + 1;
  }

  const sorted = Object.entries(votes).sort((a, b) => b[1] - a[1]);
  const [topAnswer, topCount] = sorted[0];
  const required = Math.floor(submissions.length / 2) + 1;

  // Tie at top (e.g. 1 vs 1 with 2 workers) → no consensus
  if (sorted.length > 1 && sorted[1][1] === topCount) {
    return { reached: false, majorityAnswer: null, votes, submissions };
  }

  const reached = topCount >= required;
  return {
    reached,
    majorityAnswer: reached ? topAnswer : null,
    votes,
    submissions,
  };
}
