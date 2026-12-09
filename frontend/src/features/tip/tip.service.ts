import { apiClient } from "@/lib/api-client";

export interface PublicCreatorProfile {
  slug: string;
  display_name: string;
  avatar_url: string | null;
  youtube_url: string | null;
}

export interface CreateTipOrderPayload {
  creator_slug: string;
  donor_name: string;
  amount: number;
  message?: string;
}

export interface CreateTipOrderResult {
  order_id: string;
  payment_session_id: string;
  amount: number;
  creator_name: string;
}

export async function fetchPublicCreator(slug: string): Promise<PublicCreatorProfile> {
  return await apiClient<PublicCreatorProfile>(`/api/creators/public/${encodeURIComponent(slug)}`);
}

export async function createTipOrder(payload: CreateTipOrderPayload): Promise<CreateTipOrderResult> {
  return await apiClient<CreateTipOrderResult>("/api/tip/create-order", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}
