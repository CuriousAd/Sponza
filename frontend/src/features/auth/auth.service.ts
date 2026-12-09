import { apiClient } from "@/lib/api-client";
import { Creator } from "@/types/creator";

export interface AuthStatusResponse {
  authenticated: boolean;
  creator_id?: string;
  email?: string;
  display_name?: string;
}

export async function fetchCurrentCreatorProfile(): Promise<Creator | null> {
  try {
    const authStatus = await apiClient<AuthStatusResponse>("/api/auth/me");
    if (authStatus.authenticated) {
      return await apiClient<Creator>("/api/creators/me");
    }
    return getDemoSession();
  } catch (err) {
    console.warn("Failed to fetch creator profile, using fallback demo session:", err);
    return getDemoSession();
  }
}

/* ─── Local Demo Session Fallback ────────────────────────── */

const DEMO_SESSION_KEY = "sponsa_demo_session";

export const DEMO_CREATOR: Creator = {
  id: "demo_creator_1",
  slug: "demo",
  display_name: "Demo Creator",
  email: "demo@sponsa.tech",
  avatar_url: null,
  youtube_url: "https://youtube.com/@demo",
  upi_id: "demo@upi",
  upi_verified: true,
  wallet_balance: "1250.00",
  obs_token: "demo_obs_token_12345",
};

export function isDemoCreator(creator: Creator | null | undefined): boolean {
  return creator?.id === DEMO_CREATOR.id;
}

export function getDemoSession(): Creator {
  const stored = localStorage.getItem(DEMO_SESSION_KEY);
  if (stored) {
    try {
      return JSON.parse(stored) as Creator;
    } catch {
      localStorage.removeItem(DEMO_SESSION_KEY);
    }
  }
  return DEMO_CREATOR;
}

export function setDemoSession(creator: Creator) {
  localStorage.setItem(DEMO_SESSION_KEY, JSON.stringify(creator));
}

export function clearDemoSession() {
  localStorage.removeItem(DEMO_SESSION_KEY);
}
