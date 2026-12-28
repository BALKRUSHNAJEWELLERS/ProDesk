import { Badge } from "@/components/ui/Badge";

// Human labels and tones for every status enum shown in dashboards.
const MAP = {
  // verification
  NOT_SUBMITTED: ["Not submitted", "neutral"],
  PENDING: ["Pending", "warning"],
  UNDER_REVIEW: ["Under review", "info"],
  MORE_INFO_REQUESTED: ["More info needed", "warning"],
  APPROVED: ["Verified", "success"],
  REJECTED: ["Rejected", "danger"],
  // consultations
  ACCEPTED: ["Accepted", "success"],
  DECLINED: ["Declined", "danger"],
  CANCELLED: ["Cancelled", "neutral"],
  // service requests and responses
  RESPONDED: ["You responded", "info"],
  WAITING_FOR_CLIENT: ["Waiting for client", "warning"],
  CHOSEN: ["Chosen", "success"],
  NOT_CHOSEN: ["Not chosen", "neutral"],
  WITHDRAWN: ["Withdrawn", "neutral"],
  // document requests
  OPEN: ["Open", "warning"],
  FULFILLED: ["Received", "success"],
  SUBMITTED: ["Under review", "info"],
  DOC_APPROVED: ["Approved", "success"],
  // tasks
  TODO: ["To do", "neutral"],
  IN_PROGRESS: ["In progress", "info"],
  WAITING_ON_CLIENT: ["Waiting on client", "warning"],
  DONE: ["Done", "success"],
  // services given to a client
  NOT_STARTED: ["Not started", "neutral"],
  ON_HOLD: ["On hold", "warning"],
  // services a practice offers
  PAUSED: ["Paused", "warning"],
  // appointments
  SCHEDULED: ["Scheduled", "info"],
  COMPLETED: ["Completed", "success"],
  NO_SHOW: ["No show", "danger"],
  TIME_SUGGESTED: ["New time asked", "warning"],
  // users
  ACTIVE: ["Active", "success"],
  PENDING_VERIFICATION: ["Email unverified", "warning"],
  SUSPENDED: ["Suspended", "danger"],
  // ITR enquiries
  NEW: ["New", "warning"],
  ASSIGNED: ["With a professional", "info"],
  CONTACTED: ["Contacted", "success"],
  CLOSED: ["Closed", "neutral"],
  // plans
  PAST_DUE: ["Payment due", "danger"],
  EXPIRED: ["Ended", "neutral"],
  // priority
  LOW: ["Low", "neutral"],
  MEDIUM: ["Medium", "info"],
  HIGH: ["High", "warning"],
  URGENT: ["Urgent", "danger"],
  // clients
  ARCHIVED: ["Archived", "neutral"],
};

// The practice's decision on a document
const REVIEW = {
  PENDING: ["To review", "warning"],
  APPROVED: ["Approved", "success"],
  REJECTED: ["Rejected", "danger"],
};
/** `client`: wording for the client, who is waiting for the review rather than doing it. */
export function ReviewBadge({ status, client }) {
  if (!REVIEW[status]) return null;
  if (client && status === "PENDING") return <Badge tone="info">Under review</Badge>;
  const [label, tone] = REVIEW[status];
  return <Badge tone={tone}>{label}</Badge>;
}

export function StatusBadge({ status }) {
  const [label, tone] = MAP[status] ?? [
    String(status ?? "")
      .replaceAll("_", " ")
      .toLowerCase(),
    "neutral",
  ];
  return <Badge tone={tone}>{label}</Badge>;
}
