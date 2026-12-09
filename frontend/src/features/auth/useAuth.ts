import { useCallback, useEffect, useState } from "react";
import { Creator } from "@/types/creator";
import { fetchCurrentCreatorProfile } from "@/features/auth/auth.service";

export function useAuth() {
  const [creator, setCreator] = useState<Creator | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshProfile = useCallback(async () => {
    try {
      const profile = await fetchCurrentCreatorProfile();
      setCreator(profile);
    } catch {
      setCreator(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshProfile();
  }, [refreshProfile]);

  return {
    creator,
    setCreator,
    loading,
    refreshProfile,
  };
}
