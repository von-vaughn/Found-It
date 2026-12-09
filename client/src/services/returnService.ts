import api from "@/lib/api";
import type { ServerClaim, ServerClaimStatus } from "./claimService";

export interface CreateReturnPayload {
  itemId: string;
  claimantTitle: string;
  color?: string;
  building?: string;
  dateLost: string;
  timeLost: string;
  location: string;
  details: string;
  importantDetails: string;
  evidence?: string[];
}

export interface PublishReturnResponse {
  message: string;
  itemId: string;
  alreadyPublished: boolean;
}

export type UpdateReturnPayload = Omit<CreateReturnPayload, "itemId">;

type WalkInReturnCommonPayload = {
  itemId: string;
  claimantTitle: string;
  color?: string;
  building?: string;
  dateLost: string;
  timeLost: string;
  location: string;
  details: string;
  importantDetails: string;
  evidence?: string[];
  approvalInstructions: string;
};

export type CreateWalkInReturnPayload =
  | (WalkInReturnCommonPayload & {
      mode: "account";
      userId: string;
    })
  | (WalkInReturnCommonPayload & {
      mode: "guest";
      fullName: string;
      schoolId: string;
      email?: string;
    });

interface CreateReturnResponse {
  message: string;
  returnRequest: ServerClaim;
}

interface ListReturnsResponse {
  returns: ServerClaim[];
  count: number;
}

interface UpdateReturnResponse {
  message: string;
  returnRequest: ServerClaim;
}

/** POST /api/returns — report a found item on someone else's lost post. */
export async function createReturnRequest(
  payload: CreateReturnPayload,
): Promise<ServerClaim> {
  const { data } = await api.post<CreateReturnResponse>("/returns", payload);
  return data.returnRequest;
}

/** POST /api/returns/admin/walk-in — record a walk-in return at the OSA desk (staff+). */
export async function createWalkInReturn(
  payload: CreateWalkInReturnPayload,
): Promise<ServerClaim> {
  const { data } = await api.post<CreateReturnResponse>(
    "/returns/admin/walk-in",
    payload,
  );
  return data.returnRequest;
}

/** GET /api/returns — the signed-in user's own found reports. */
export async function listMyReturns(): Promise<ServerClaim[]> {
  const { data } = await api.get<ListReturnsResponse>("/returns");
  return data.returns;
}

/** GET /api/returns/item/:itemId — return reports filed on an item (owner or admin+). */
export async function listItemReturns(itemId: string): Promise<ServerClaim[]> {
  const { data } = await api.get<ListReturnsResponse>(`/returns/item/${itemId}`);
  return data.returns;
}

/** GET /api/returns/admin — paginated return requests (admin+). */
export async function listAllReturnsPage(params?: {
  limit?: number;
  offset?: number;
}): Promise<{ returns: ServerClaim[]; hasMore: boolean }> {
  const query: Record<string, string> = {};
  if (params?.limit !== undefined) query.limit = String(params.limit);
  if (params?.offset !== undefined) query.offset = String(params.offset);
  const { data } = await api.get<ListReturnsResponse & { hasMore?: boolean }>(
    "/returns/admin",
    { params: query },
  );
  return {
    returns: data.returns,
    hasMore: Boolean(data.hasMore),
  };
}

/** GET /api/returns/admin — every return request (admin+). */
export async function listAllReturns(): Promise<ServerClaim[]> {
  const { returns } = await listAllReturnsPage();
  return returns;
}

/** GET /api/returns/admin/:id — single return request detail (staff+). */
export async function getAdminReturnById(id: string): Promise<ServerClaim> {
  const { data } = await api.get<{ returnRequest: ServerClaim }>(
    `/returns/admin/${id}`,
  );
  return data.returnRequest;
}

/** POST /api/returns/admin/:id/publish — publish rejected found evidence. */
export async function publishRejectedReturn(
  id: string,
): Promise<PublishReturnResponse> {
  const { data } = await api.post<PublishReturnResponse>(
    `/returns/admin/${id}/publish`,
  );
  return data;
}

/** POST /api/returns/admin/:id/remind-finder — send a surrender reminder to the finder. */
export async function remindReturnFinder(
  id: string,
): Promise<{ message: string; lastFinderReminderAt: string }> {
  const { data } = await api.post<{
    message: string;
    lastFinderReminderAt: string;
  }>(`/returns/admin/${id}/remind-finder`);
  return data;
}

/** PATCH /api/returns/admin/:id/status — record an admin decision. */
export async function updateReturnStatus(
  id: string,
  status: Exclude<ServerClaimStatus, "pending" | "claimed">,
  instructions?: string,
  reason?: string,
): Promise<ServerClaim> {
  const payload: {
    status: Exclude<ServerClaimStatus, "pending" | "claimed">;
    instructions?: string;
    reason?: string;
  } = { status };
  if (instructions) payload.instructions = instructions;
  if (reason) payload.reason = reason;
  const { data } = await api.patch<UpdateReturnResponse>(
    `/returns/admin/${id}/status`,
    payload,
  );
  return data.returnRequest;
}

/** PATCH /api/returns/admin/:id/osa-receipt — record found-item custody. */
export async function updateReturnOsaReceipt(
  id: string,
  receivedByOsa: boolean,
): Promise<ServerClaim> {
  const { data } = await api.patch<UpdateReturnResponse>(
    `/returns/admin/${id}/osa-receipt`,
    { receivedByOsa },
  );
  return data.returnRequest;
}

/** PATCH /api/returns/:id — update a pending found report. */
export async function updateReturnRequest(
  id: string,
  payload: UpdateReturnPayload,
): Promise<ServerClaim> {
  const { data } = await api.patch<UpdateReturnResponse>(
    `/returns/${id}`,
    payload,
  );
  return data.returnRequest;
}

/** DELETE /api/returns/:id — delete a pending found report. */
export async function deleteReturnRequest(id: string): Promise<void> {
  await api.delete<{ message: string }>(`/returns/${id}`);
}
