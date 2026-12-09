import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { API_URL } from "@/app/constants";
import { TipEvent } from "@/types/creator";
import { broadcastTip, onTipReceived } from "@/features/dashboard/hooks/useTipFeed";

function buildOverlayWsUrl(token: string): string {
  if (API_URL) {
    const wsOrigin = API_URL.replace(/^http(s?):\/\//, (_, s) => (s ? "wss://" : "ws://")).replace(
      /\/$/,
      ""
    );
    return `${wsOrigin}/api/overlay/ws/${token}`;
  }
  const wsProtocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  const host = import.meta.env.DEV
    ? window.location.host.replace("8080", "8000")
    : window.location.host;
  return `${wsProtocol}//${host}/api/overlay/ws/${token}`;
}

export default function OverlayPage() {
  const { token } = useParams<{ token?: string }>();
  const [currentTip, setCurrentTip] = useState<TipEvent | null>(null);
  const hideTimerRef = useRef<number | null>(null);

  const triggerAlert = useCallback((tip: TipEvent) => {
    setCurrentTip(tip);
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
    }
    hideTimerRef.current = window.setTimeout(() => {
      setCurrentTip(null);
      hideTimerRef.current = null;
    }, 6000);
  }, []);

  useEffect(() => {
    // 1. Listen via BroadcastChannel (same-browser local preview)
    const cleanupBc = onTipReceived((tip: TipEvent) => {
      triggerAlert(tip);
    });

    // 2. Listen via WebSocket with ping keepalive and reconnect
    const resolvedToken = token || "demo";
    let ws: WebSocket | null = null;
    let pingInterval: number | null = null;
    let reconnectTimer: number | null = null;
    let unmounted = false;

    const connect = () => {
      if (unmounted) return;
      try {
        ws = new WebSocket(buildOverlayWsUrl(resolvedToken));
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
            const data = JSON.parse(evt.data);
            if (data && data.amount) {
              triggerAlert(data);
              broadcastTip(data);
            }
          } catch (e) {
            console.warn("WebSocket payload parse error:", e);
          }
        };
        ws.onclose = () => {
          if (pingInterval !== null) {
            window.clearInterval(pingInterval);
            pingInterval = null;
          }
          if (!unmounted && resolvedToken !== "demo") {
            reconnectTimer = window.setTimeout(connect, 5000);
          }
        };
      } catch (err) {
        console.warn("WebSocket connection failed, relying on BroadcastChannel:", err);
      }
    };

    connect();

    return () => {
      unmounted = true;
      cleanupBc();
      if (pingInterval !== null) window.clearInterval(pingInterval);
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (hideTimerRef.current !== null) window.clearTimeout(hideTimerRef.current);
      if (ws) ws.close();
    };
  }, [token, triggerAlert]);

  if (!currentTip) {
    return <div className="w-full h-full bg-transparent" />;
  }

  const getTierClass = (amount: number) => {
    if (amount >= 1000) return "from-amber-500 to-yellow-300 text-black border-yellow-300";
    if (amount >= 500) return "from-purple-600 to-pink-500 text-white border-pink-400";
    if (amount >= 100) return "from-blue-600 to-indigo-500 text-white border-blue-400";
    return "from-emerald-600 to-teal-500 text-white border-emerald-400";
  };

  return (
    <div className="w-full h-full flex items-center justify-center bg-transparent p-4">
      <div
        className={`max-w-md w-full p-6 rounded-2xl bg-gradient-to-r shadow-2xl border-4 transform animate-bounce-in transition-all duration-500 ${getTierClass(
          currentTip.amount
        )}`}
      >
        <div className="flex items-center justify-between mb-2">
          <span className="text-2xl font-black uppercase tracking-wider">
            {currentTip.donorName}
          </span>
          <span className="text-3xl font-extrabold bg-black/20 px-4 py-1 rounded-full">
            ₹{currentTip.amount}
          </span>
        </div>
        {currentTip.message && (
          <p className="text-lg font-medium italic mt-2 opacity-95">
            "{currentTip.message}"
          </p>
        )}
      </div>
    </div>
  );
}
