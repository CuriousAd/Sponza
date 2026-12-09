import { useEffect, useState } from "react";
import { API_URL } from "@/app/constants";
import { useToast } from "@/hooks/useToast";
import { apiClient } from "@/lib/api-client";
import { TipEvent } from "@/types/creator";

const CHANNEL_NAME = "sponsa_tip_events";

interface ApiTipFeedItem {
  id: string;
  donor_name: string;
  amount: number;
  message?: string | null;
  timestamp: number;
}

const DEMO_SEED_TIPS: TipEvent[] = [
  {
    id: "seed_1",
    donorName: "Raj Kumar",
    amount: 100,
    message: "Great stream! Keep it up!",
    timestamp: Date.now() - 1000 * 60 * 2,
  },
  {
    id: "seed_2",
    donorName: "Priya Sharma",
    amount: 250,
    message: "Love your content ❤️",
    timestamp: Date.now() - 1000 * 60 * 15,
  },
  {
    id: "seed_3",
    donorName: "Anonymous",
    amount: 50,
    message: "",
    timestamp: Date.now() - 1000 * 60 * 45,
  },
];

function buildFeedWsUrl(obsToken: string): string {
  if (API_URL) {
    const wsOrigin = API_URL.replace(/^http(s?):\/\//, (_, s) => (s ? "wss://" : "ws://")).replace(
      /\/$/,
      ""
    );
    return `${wsOrigin}/api/overlay/ws/${obsToken}`;
  }
  const wsProtocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  const host = import.meta.env.DEV
    ? window.location.host.replace("8080", "8000")
    : window.location.host;
  return `${wsProtocol}//${host}/api/overlay/ws/${obsToken}`;
}

export function broadcastTip(tip: TipEvent) {
  try {
    const bc = new BroadcastChannel(CHANNEL_NAME);
    bc.postMessage(tip);
    bc.close();
  } catch (e) {
    console.warn("BroadcastChannel not supported", e);
  }
}

export function onTipReceived(callback: (tip: TipEvent) => void) {
  try {
    const bc = new BroadcastChannel(CHANNEL_NAME);
    bc.onmessage = (event) => {
      if (event.data && event.data.amount) {
        callback(event.data as TipEvent);
      }
    };
    return () => bc.close();
  } catch {
    return () => {};
  }
}

interface UseTipFeedOptions {
  obsToken?: string;
  isDemo?: boolean;
}

export function useTipFeed(initialBalance: number, options: UseTipFeedOptions = {}) {
  const { obsToken, isDemo = true } = options;
  const { toast } = useToast();
  const [walletBalance, setWalletBalance] = useState(initialBalance);
  const [tips, setTips] = useState<TipEvent[]>(() => (isDemo ? DEMO_SEED_TIPS : []));

  useEffect(() => {
    setWalletBalance(initialBalance);
  }, [initialBalance]);

  useEffect(() => {
    if (isDemo) {
      setTips(DEMO_SEED_TIPS);
      return;
    }

    let cancelled = false;
    apiClient<ApiTipFeedItem[]>("/api/wallet/tips")
      .then((items) => {
        if (cancelled) return;
        setTips(
          items.map((item) => ({
            id: item.id,
            donorName: item.donor_name,
            amount: item.amount,
            message: item.message || "",
            timestamp: item.timestamp,
          }))
        );
      })
      .catch((err) => {
        console.warn("Failed to load wallet tips feed:", err);
      });

    return () => {
      cancelled = true;
    };
  }, [isDemo]);

  useEffect(() => {
    const handleIncomingTip = (tipEvent: TipEvent) => {
      let isNew = false;
      setTips((prev) => {
        if (prev.some((t) => t.id === tipEvent.id)) {
          return prev;
        }
        isNew = true;
        return [tipEvent, ...prev];
      });

      if (isNew) {
        setWalletBalance((prev) => prev + Math.round(tipEvent.amount * 0.9));
        toast({
          title: "New Tip Received!",
          description: `${tipEvent.donorName} sent ₹${tipEvent.amount.toLocaleString("en-IN")}`,
          duration: 4000,
        });
      }
    };

    const cleanupBc = onTipReceived(handleIncomingTip);

    let ws: WebSocket | null = null;
    let pingInterval: number | null = null;
    if (!isDemo && obsToken) {
      try {
        ws = new WebSocket(buildFeedWsUrl(obsToken));
        ws.onopen = () => {
          pingInterval = window.setInterval(() => {
            if (ws?.readyState === WebSocket.OPEN) {
              ws.send("ping");
            }
          }, 30000);
        };
        ws.onmessage = (evt) => {
          if (evt.data === "pong") return;
          try {
            const parsed = JSON.parse(evt.data) as TipEvent;
            if (parsed && parsed.amount) {
              handleIncomingTip(parsed);
            }
          } catch (e) {
            console.warn("Feed WebSocket parse error:", e);
          }
        };
      } catch (err) {
        console.warn("Feed WebSocket connection failed:", err);
      }
    }

    return () => {
      cleanupBc();
      if (pingInterval !== null) window.clearInterval(pingInterval);
      if (ws) ws.close();
    };
  }, [isDemo, obsToken, toast]);

  return {
    tips,
    walletBalance,
    setWalletBalance,
  };
}
