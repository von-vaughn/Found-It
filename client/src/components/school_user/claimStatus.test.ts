import assert from "node:assert/strict";
import { test } from "node:test";
import {
  CLAIM_STATUS_TABS,
  getItemDetailSubmissionPill,
  submissionStatusLabel,
} from "./claimStatus.ts";

test("shows an approved found report as approved", () => {
  assert.equal(
    submissionStatusLabel({ status: "Approved", kind: "return" }),
    "Approved",
  );
});

test("keeps an approved ownership claim as approved", () => {
  assert.equal(
    submissionStatusLabel({ status: "Approved", kind: "claim" }),
    "Approved",
  );
});

test("shows a pending found report as pending", () => {
  assert.equal(
    submissionStatusLabel({ status: "Pending", kind: "return" }),
    "Pending",
  );
});

test("exposes merged status filter tabs", () => {
  assert.deepEqual(
    CLAIM_STATUS_TABS.map((tab) => tab.id),
    ["Pending", "Approved", "Claimed", "Returned", "Rejected"],
  );
});

test("maps claim statuses to natural item detail header pills", () => {
  assert.deepEqual(
    {
      label: getItemDetailSubmissionPill("claim", "Pending").label,
      interactive: getItemDetailSubmissionPill("claim", "Pending").interactive,
    },
    { label: "Claim pending", interactive: true },
  );
  assert.deepEqual(
    {
      label: getItemDetailSubmissionPill("claim", "Approved").label,
      interactive: getItemDetailSubmissionPill("claim", "Approved").interactive,
    },
    { label: "Ready for pickup", interactive: true },
  );
  assert.deepEqual(
    {
      label: getItemDetailSubmissionPill("claim", "Claimed").label,
      interactive: getItemDetailSubmissionPill("claim", "Claimed").interactive,
    },
    { label: "Claimed by you", interactive: false },
  );
  assert.deepEqual(
    {
      label: getItemDetailSubmissionPill("claim", "Returned").label,
      interactive: getItemDetailSubmissionPill("claim", "Returned").interactive,
    },
    { label: "Item returned", interactive: false },
  );
  assert.deepEqual(
    {
      label: getItemDetailSubmissionPill("claim", "Rejected").label,
      interactive: getItemDetailSubmissionPill("claim", "Rejected").interactive,
    },
    { label: "Claim rejected", interactive: true },
  );
});

test("maps found report statuses to natural item detail header pills", () => {
  assert.deepEqual(
    {
      label: getItemDetailSubmissionPill("return", "Pending").label,
      interactive: getItemDetailSubmissionPill("return", "Pending").interactive,
    },
    { label: "Report pending", interactive: true },
  );
  assert.deepEqual(
    {
      label: getItemDetailSubmissionPill("return", "Approved").label,
      interactive: getItemDetailSubmissionPill("return", "Approved").interactive,
    },
    { label: "Report approved", interactive: true },
  );
  assert.deepEqual(
    {
      label: getItemDetailSubmissionPill("return", "Returned").label,
      interactive: getItemDetailSubmissionPill("return", "Returned").interactive,
    },
    { label: "Item returned", interactive: false },
  );
  assert.deepEqual(
    {
      label: getItemDetailSubmissionPill("return", "Rejected").label,
      interactive: getItemDetailSubmissionPill("return", "Rejected").interactive,
    },
    { label: "Report rejected", interactive: true },
  );
});
