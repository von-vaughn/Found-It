import api from "@/lib/api";

export interface ItemFlag {
  id: string;
  reporterId: string;
  reporterName: string;
  reporterEmail: string;
  reason: string;
  createdAt: string;
}

// ─── Server response shapes ────────────────────────────────────────────────
export interface ServerItem {
  id: string;
  reporterId: string;
  reportType: "lost" | "found";
  isClaimed: boolean;
  isReturned: boolean;
  postedAsStaff?: boolean;
  receivedByOsa?: boolean;
  lastFinderReminderAt?: string | null;
  name: string;
  description: string;
  itemDate: string;
  itemTime: string | null;
  categoryId: string;
  category: string;
  customCategory?: string | null;
  color: string | null;
  building: string | null;
  location: string | null;
  importantDetails?: string;
  image?: string | null;
  images?: string[];
  user: {
    id: string;
    name: string;
    email?: string;
    contact?: string;
    schoolId?: string;
    isWalkIn?: boolean;
  };
  resolvedBy?: { id?: string | null; name: string; email?: string; schoolId?: string; isWalkIn?: boolean } | null;
  releasedBy?: { id: string; name: string; email?: string; role?: "staff" | "admin" } | null;
  releasedAt?: string | null;
  flagCount?: number;
  flags?: ItemFlag[];
  isHiddenByAccountStatus?: boolean;
  hasReported?: boolean;
  returnResponseCount?: number;
  hasApprovedReturn?: boolean;
  hasPendingRequest?: boolean;
  hasApprovedRequest?: boolean;
  createdAt: string;
  updatedAt: string;
}

interface CreateItemResponse {
  message: string;
  item: ServerItem;
}

interface ListItemsResponse {
  items: ServerItem[];
  count: number;
}

interface GetItemResponse {
  item: ServerItem;
}

// ─── Request payloads ──────────────────────────────────────────────────────
export interface CreateItemPayload {
  reportType: "lost" | "found";
  name: string;
  description: string;
  itemDate: string;
  itemTime?: string;
  categoryId: string;
  customCategory?: string;
  color?: string;
  building?: string;
  location?: string;
  importantDetails?: string;
  image?: string;
  images?: string[];
  blurredImage?: string;
  blurredImages?: string[];
  postedAsStaff?: boolean;
  ownerMode?: "account" | "guest";
  ownerUserId?: string;
  walkInOwner?: {
    fullName: string;
    schoolId: string;
    contact: string;
  };
}

export interface ListItemsParams {
  reportType?: "lost" | "found";
  categoryId?: string;
  search?: string;
  mine?: boolean;
  flagged?: boolean;
  limit?: number;
  offset?: number;
}

export interface ListItemsPageResult {
  items: ServerItem[];
  hasMore: boolean;
}

// ─── API functions ─────────────────────────────────────────────────────────

/** POST /api/items — create a new lost/found report. */
export async function createItem(payload: CreateItemPayload): Promise<ServerItem> {
  const { data } = await api.post<CreateItemResponse>("/items", payload);
  return data.item;
}

/** GET /api/items — list a page of items (with optional filters & pagination). */
export async function listItemsPage(params?: ListItemsParams): Promise<ListItemsPageResult> {
  const query: Record<string, string> = {};
  if (params?.reportType) query.reportType = params.reportType;
  if (params?.categoryId) query.categoryId = params.categoryId;
  if (params?.search) query.search = params.search;
  if (params?.mine) query.mine = "true";
  if (params?.flagged) query.flagged = "true";
  if (params?.limit !== undefined) query.limit = String(params.limit);
  if (params?.offset !== undefined) query.offset = String(params.offset);
  const { data } = await api.get<ListItemsResponse & { hasMore?: boolean }>("/items", {
    params: query,
  });
  return {
    items: data.items,
    hasMore: Boolean(data.hasMore),
  };
}

/** GET /api/items — list all items (with optional filters). */
export async function listItems(params?: ListItemsParams): Promise<ServerItem[]> {
  const { items } = await listItemsPage(params);
  return items;
}

/** GET /api/items/:id — fetch a single item by ID. */
export async function getItemById(id: string): Promise<ServerItem> {
  const { data } = await api.get<GetItemResponse>(`/items/${id}`);
  return data.item;
}

/** GET /api/items?mine=true — convenience wrapper for the current user's own reports. */
export async function listMyItems(): Promise<ServerItem[]> {
  return listItems({ mine: true });
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface UpdateItemPayload {
  name?: string;
  description?: string;
  itemDate?: string;
  itemTime?: string;
  categoryId?: string;
  customCategory?: string | null;
  color?: string | null;
  building?: string | null;
  location?: string;
  importantDetails?: string;
  image?: string;
  images?: string[];
  blurredImage?: string;
  blurredImages?: string[];
  postedAsStaff?: boolean;
}

export interface UploadImageResponse {
  message: string;
  url: string;
  urls: string[];
  blurredUrl?: string;
  blurredUrls?: string[];
  files: Array<{
    id: string;
    name: string;
    url: string;
    blurredUrl?: string;
    thumbnailUrl?: string;
  }>;
}

export interface UploadImageOptions {
  filename?: string;
  isFound?: boolean;
}

export interface UploadResult {
  url: string;
  blurredUrl?: string;
}

/**
 * Uploads a single image File or Blob to Google Drive via the server.
 * Returns the public direct CDN image URL.
 */
export async function uploadImage(
  file: File | Blob,
  filenameOrOptions?: string | UploadImageOptions,
): Promise<string> {
  const options: UploadImageOptions =
    typeof filenameOrOptions === "string"
      ? { filename: filenameOrOptions }
      : filenameOrOptions ?? {};

  const formData = new FormData();
  if (file instanceof File) {
    formData.append("file", file);
  } else {
    formData.append("file", file, options.filename || "capture.jpg");
  }
  if (options.isFound) {
    formData.append("isFound", "true");
  }
  try {
    const { data } = await api.post<UploadImageResponse>("/upload", formData, {
      headers: { "Content-Type": "multipart/form-data" },
    });
    return data.url;
  } catch (error: unknown) {
    throw new Error("The image couldn't be uploaded. Please try again.", {
      cause: error,
    });
  }
}

/**
 * Uploads a found item image and returns both the original URL and the server-blurred URL.
 */
export async function uploadFoundImage(
  file: File | Blob,
  filename?: string,
): Promise<UploadResult> {
  const formData = new FormData();
  if (file instanceof File) {
    formData.append("file", file);
  } else {
    formData.append("file", file, filename || "found-capture.jpg");
  }
  formData.append("isFound", "true");
  try {
    const { data } = await api.post<UploadImageResponse>("/upload", formData, {
      headers: { "Content-Type": "multipart/form-data" },
    });
    return {
      url: data.url,
      blurredUrl: data.blurredUrl,
    };
  } catch (error: unknown) {
    throw new Error("The image couldn't be uploaded. Please try again.", {
      cause: error,
    });
  }
}

/**
 * Uploads multiple image Files or Blobs to Google Drive via the server.
 * Returns an array of public direct CDN image URLs.
 */
export async function uploadImages(files: (File | Blob)[]): Promise<string[]> {
  const formData = new FormData();
  files.forEach((f, index) => {
    if (f instanceof File) {
      formData.append("files", f);
    } else {
      formData.append("files", f, `image-${index + 1}.jpg`);
    }
  });
  try {
    const { data } = await api.post<UploadImageResponse>("/upload", formData, {
      headers: { "Content-Type": "multipart/form-data" },
    });
    return data.urls;
  } catch (error: unknown) {
    throw new Error("The image couldn't be uploaded. Please try again.", {
      cause: error,
    });
  }
}

/** PATCH /api/items/:id — update an existing item report. */
export async function updateItem(
  id: string,
  payload: UpdateItemPayload,
): Promise<ServerItem> {
  const { data } = await api.patch<{ message: string; item: ServerItem }>(
    `/items/${id}`,
    payload,
  );
  return data.item;
}

/** PATCH /api/items/:id/osa-receipt — admin-only found-item custody update. */
export async function updateOsaReceipt(
  id: string,
  receivedByOsa: boolean,
): Promise<ServerItem> {
  const { data } = await api.patch<{ message: string; item: ServerItem }>(
    `/items/${id}/osa-receipt`,
    { receivedByOsa },
  );
  return data.item;
}

/** POST /api/items/:id/remind-finder — send a surrender reminder to the student finder (3h cooldown). */
export async function remindFinder(
  id: string,
): Promise<{ message: string; lastFinderReminderAt: string }> {
  const { data } = await api.post<{
    message: string;
    lastFinderReminderAt: string;
  }>(`/items/${id}/remind-finder`);
  return data;
}

/** POST /api/items/:id/flag — report a post to admins with a reason. */
export async function flagItem(id: string, reason: string): Promise<{ message: string }> {
  const { data } = await api.post<{ message: string }>(`/items/${id}/flag`, {
    reason,
  });
  return data;
}

/** PATCH /api/items/:id/flags/dismiss — dismiss all open flags on an item (admin+). */
export async function dismissItemFlags(id: string): Promise<ServerItem> {
  const { data } = await api.patch<{ message: string; item: ServerItem }>(
    `/items/${id}/flags/dismiss`,
  );
  return data.item;
}

/** DELETE /api/items/:id — delete an item report (with optional/admin deletion reason). */
export async function deleteItem(
  input: string | { id: string; reason?: string },
): Promise<void> {
  const id = typeof input === "string" ? input : input.id;
  const reason = typeof input === "string" ? undefined : input.reason;
  await api.delete<{ message: string }>(`/items/${id}`, {
    ...(reason ? { data: { reason } } : {}),
  });
}

export default {
  createItem,
  listItems,
  getItemById,
  listMyItems,
  updateItem,
  updateOsaReceipt,
  remindFinder,
  flagItem,
  dismissItemFlags,
  deleteItem,
  uploadImage,
  uploadFoundImage,
  uploadImages,
};
