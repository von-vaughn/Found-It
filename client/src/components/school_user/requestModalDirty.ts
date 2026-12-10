export interface ClaimModalDirtyInput {
  initialTitle?: string;
  initialColor?: string;
  claimTitle: string;
  color: string;
  building: string;
  dateLost: string;
  timeLost: string;
  locationLost: string;
  additionalInfo: string;
  importantDetails: string;
  evidenceCount: number;
}

export function hasClaimModalInput(input: ClaimModalDirtyInput): boolean {
  return (
    input.evidenceCount > 0 ||
    input.claimTitle.trim() !== (input.initialTitle ?? "").trim() ||
    input.color.trim() !== (input.initialColor ?? "").trim() ||
    Boolean(input.building.trim()) ||
    Boolean(input.dateLost.trim()) ||
    Boolean(input.timeLost.trim()) ||
    Boolean(input.locationLost.trim()) ||
    Boolean(input.additionalInfo.trim()) ||
    Boolean(input.importantDetails.trim())
  );
}

export interface ReturnModalDirtyInput {
  initialTitle?: string;
  initialColor?: string;
  itemTitle: string;
  color: string;
  dateFound: string;
  timeFound: string;
  description: string;
  importantDetails: string;
  location: string;
  building: string;
  photoCount: number;
}

export function hasReturnModalInput(input: ReturnModalDirtyInput): boolean {
  return (
    input.photoCount > 0 ||
    input.itemTitle.trim() !== (input.initialTitle ?? "").trim() ||
    input.color.trim() !== (input.initialColor ?? "").trim() ||
    Boolean(input.dateFound.trim()) ||
    Boolean(input.timeFound.trim()) ||
    Boolean(input.description.trim()) ||
    Boolean(input.importantDetails.trim()) ||
    Boolean(input.location.trim()) ||
    Boolean(input.building.trim())
  );
}
