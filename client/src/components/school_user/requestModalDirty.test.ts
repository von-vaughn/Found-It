import assert from "node:assert/strict";
import { test } from "node:test";
import {
  hasClaimModalInput,
  hasReturnModalInput,
  type ClaimModalDirtyInput,
  type ReturnModalDirtyInput,
} from "./requestModalDirty.ts";

function baseClaimInput(
  overrides: Partial<ClaimModalDirtyInput> = {},
): ClaimModalDirtyInput {
  return {
    initialTitle: "Black Backpack",
    initialColor: "Black",
    claimTitle: "Black Backpack",
    color: "Black",
    building: "",
    dateLost: "",
    timeLost: "",
    locationLost: "",
    additionalInfo: "",
    importantDetails: "",
    evidenceCount: 0,
    ...overrides,
  };
}

function baseReturnInput(
  overrides: Partial<ReturnModalDirtyInput> = {},
): ReturnModalDirtyInput {
  return {
    initialTitle: "Blue Umbrella",
    initialColor: "Blue",
    itemTitle: "Blue Umbrella",
    color: "Blue",
    dateFound: "",
    timeFound: "",
    description: "",
    importantDetails: "",
    location: "",
    building: "",
    photoCount: 0,
    ...overrides,
  };
}

test("claim modal is clean when untouched with pre-filled defaults", () => {
  assert.equal(hasClaimModalInput(baseClaimInput()), false);
});

test("claim modal ignores surrounding whitespace on defaults and whitespace-only text inputs", () => {
  assert.equal(
    hasClaimModalInput(
      baseClaimInput({
        claimTitle: "  Black Backpack  ",
        color: " Black ",
        building: "   ",
        locationLost: "   ",
        additionalInfo: "\n  ",
        importantDetails: "\t ",
      }),
    ),
    false,
  );
});

test("claim modal is dirty when an evidence photo is added and clean again when removed", () => {
  assert.equal(hasClaimModalInput(baseClaimInput({ evidenceCount: 1 })), true);
  assert.equal(hasClaimModalInput(baseClaimInput({ evidenceCount: 0 })), false);
});

test("claim modal is dirty when pre-filled title or color is modified or cleared", () => {
  assert.equal(
    hasClaimModalInput(baseClaimInput({ claimTitle: "Black Backpack v2" })),
    true,
  );
  assert.equal(hasClaimModalInput(baseClaimInput({ claimTitle: "" })), true);
  assert.equal(hasClaimModalInput(baseClaimInput({ color: "Navy" })), true);
  assert.equal(hasClaimModalInput(baseClaimInput({ color: "" })), true);
});

test("claim modal is dirty when any user-entered field has a value", () => {
  assert.equal(
    hasClaimModalInput(baseClaimInput({ building: "Engineering Building" })),
    true,
  );
  assert.equal(
    hasClaimModalInput(baseClaimInput({ dateLost: "2026-12-09" })),
    true,
  );
  assert.equal(
    hasClaimModalInput(baseClaimInput({ timeLost: "14:30" })),
    true,
  );
  assert.equal(
    hasClaimModalInput(baseClaimInput({ locationLost: "Library 2nd floor" })),
    true,
  );
  assert.equal(
    hasClaimModalInput(baseClaimInput({ additionalInfo: "Has a keychain" })),
    true,
  );
  assert.equal(
    hasClaimModalInput(baseClaimInput({ importantDetails: "Name tag inside" })),
    true,
  );
});

test("return modal is clean when untouched with pre-filled defaults", () => {
  assert.equal(hasReturnModalInput(baseReturnInput()), false);
});

test("return modal ignores whitespace-only entries and surrounding whitespace on defaults", () => {
  assert.equal(
    hasReturnModalInput(
      baseReturnInput({
        itemTitle: " Blue Umbrella ",
        color: "  Blue  ",
        description: "  ",
        importantDetails: "\n",
        location: "\t",
        building: " ",
      }),
    ),
    false,
  );
});

test("return modal is dirty when a photo is captured and clean again when removed", () => {
  assert.equal(hasReturnModalInput(baseReturnInput({ photoCount: 1 })), true);
  assert.equal(hasReturnModalInput(baseReturnInput({ photoCount: 0 })), false);
});

test("return modal is dirty when pre-filled title or color is modified or cleared", () => {
  assert.equal(
    hasReturnModalInput(baseReturnInput({ itemTitle: "Folding Umbrella" })),
    true,
  );
  assert.equal(hasReturnModalInput(baseReturnInput({ itemTitle: "" })), true);
  assert.equal(hasReturnModalInput(baseReturnInput({ color: "Red" })), true);
  assert.equal(hasReturnModalInput(baseReturnInput({ color: "" })), true);
});

test("return modal is dirty when any user-entered detail field has a value", () => {
  assert.equal(
    hasReturnModalInput(baseReturnInput({ dateFound: "2026-12-09" })),
    true,
  );
  assert.equal(
    hasReturnModalInput(baseReturnInput({ timeFound: "09:15" })),
    true,
  );
  assert.equal(
    hasReturnModalInput(baseReturnInput({ description: "Slightly worn handle" })),
    true,
  );
  assert.equal(
    hasReturnModalInput(baseReturnInput({ importantDetails: "Initials JM" })),
    true,
  );
  assert.equal(
    hasReturnModalInput(baseReturnInput({ location: "Near Main Gate" })),
    true,
  );
  assert.equal(
    hasReturnModalInput(baseReturnInput({ building: "Main Library" })),
    true,
  );
});
