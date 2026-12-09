import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Settings } from "lucide-react";
import { useAuth } from "@/features/auth/useAuth";
import { isDemoCreator, setDemoSession } from "@/features/auth/auth.service";
import { useTipFeed } from "@/features/dashboard/hooks/useTipFeed";
import { SessionControl } from "@/features/dashboard/components/SessionControl";
import { SponsaLinks } from "@/features/dashboard/components/SponsaLinks";
import { LiveTipsFeed } from "@/features/dashboard/components/LiveTipsFeed";
import { WalletCard } from "@/features/dashboard/components/WalletCard";
import { QuickStats } from "@/features/dashboard/components/QuickStats";
import { useToast } from "@/hooks/useToast";
import { apiClient } from "@/lib/api-client";
import { Creator } from "@/types/creator";

export default function DashboardPage() {
  const { creator, setCreator } = useAuth();
  const { toast } = useToast();
  const [isLive, setIsLive] = useState(false);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [displayNameInput, setDisplayNameInput] = useState("");
  const [youtubeUrlInput, setYoutubeUrlInput] = useState("");
  const [upiIdInput, setUpiIdInput] = useState("");
  const [savingSettings, setSavingSettings] = useState(false);

  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [withdrawAmount, setWithdrawAmount] = useState("100");
  const [withdrawing, setWithdrawing] = useState(false);

  const isDemo = isDemoCreator(creator);
  const initialBalance = creator ? Math.round(parseFloat(creator.wallet_balance || "0")) : 0;
  const { tips, walletBalance, setWalletBalance } = useTipFeed(initialBalance, {
    obsToken: creator?.obs_token,
    isDemo,
  });

  useEffect(() => {
    if (creator) {
      setDisplayNameInput(creator.display_name || "");
      setYoutubeUrlInput(creator.youtube_url || "");
      setUpiIdInput(creator.upi_id || "");
    }
  }, [creator]);

  const creatorSlug = creator?.slug ?? "creator";
  const creatorName = creator?.display_name ?? "Creator";
  const obsToken = creator?.obs_token ?? "token";
  const sponsaLink = `https://app.sponsa.tech/tip/${creatorSlug}`;
  const localTipLink = `${window.location.origin}/tip/${creatorSlug}`;
  const overlayLink = `${window.location.origin}/overlay/${obsToken}`;

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!creator) return;
    setSavingSettings(true);

    try {
      if (isDemo) {
        const updated: Creator = {
          ...creator,
          display_name: displayNameInput.trim() || creator.display_name,
          youtube_url: youtubeUrlInput.trim() || null,
          upi_id: upiIdInput.trim() || null,
        };
        setDemoSession(updated);
        setCreator(updated);
      } else {
        const updated = await apiClient<Creator>("/api/creators/me", {
          method: "PATCH",
          body: JSON.stringify({
            display_name: displayNameInput.trim() || undefined,
            youtube_url: youtubeUrlInput.trim() || null,
            upi_id: upiIdInput.trim() || null,
          }),
        });
        setCreator(updated);
      }

      toast({
        title: "Settings Saved",
        description: "Your creator profile and UPI ID have been updated.",
      });
      setSettingsOpen(false);
    } catch (err) {
      toast({
        title: "Failed to Update Settings",
        description: err instanceof Error ? err.message : "Please try again.",
        variant: "destructive",
      });
    } finally {
      setSavingSettings(false);
    }
  };

  const handleWithdraw = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!creator) return;

    const amountNum = Number(withdrawAmount);
    if (!creator.upi_id) {
      toast({
        title: "UPI ID Missing",
        description: "Please add your UPI ID in Settings before withdrawing.",
        variant: "destructive",
      });
      return;
    }
    if (!Number.isFinite(amountNum) || amountNum < 100) {
      toast({
        title: "Minimum ₹100",
        description: "Minimum withdrawal amount is ₹100.",
        variant: "destructive",
      });
      return;
    }
    if (amountNum > walletBalance) {
      toast({
        title: "Insufficient Balance",
        description: "Requested amount exceeds your current wallet balance.",
        variant: "destructive",
      });
      return;
    }

    setWithdrawing(true);
    try {
      if (isDemo) {
        const nextBalance = walletBalance - amountNum;
        const updated: Creator = {
          ...creator,
          wallet_balance: nextBalance.toFixed(2),
        };
        setDemoSession(updated);
        setCreator(updated);
        setWalletBalance(nextBalance);
      } else {
        await apiClient("/api/wallet/withdraw", {
          method: "POST",
          body: JSON.stringify({ amount: amountNum }),
        });
        const nextBalance = walletBalance - amountNum;
        setWalletBalance(nextBalance);
      }

      toast({
        title: "Withdrawal Initiated",
        description: `₹${amountNum.toLocaleString("en-IN")} transfer to ${creator.upi_id} requested.`,
      });
      setWithdrawOpen(false);
    } catch (err) {
      toast({
        title: "Withdrawal Failed",
        description: err instanceof Error ? err.message : "Please try again.",
        variant: "destructive",
      });
    } finally {
      setWithdrawing(false);
    }
  };

  return (
    <div className="min-h-screen bg-background">
      {/* Navigation */}
      <nav className="border-b border-border bg-card/50 backdrop-blur-sm">
        <div className="container mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <div className="w-8 h-8 bg-gradient-primary rounded-lg flex items-center justify-center">
              <span className="text-white font-bold text-lg">S</span>
            </div>
            <span className="text-xl font-bold text-foreground">Sponsa</span>
          </div>
          <div className="flex items-center space-x-4">
            <Button variant="ghost" size="sm" onClick={() => setSettingsOpen(true)}>
              <Settings className="w-4 h-4 mr-2" />
              Settings
            </Button>
            <div className="flex items-center space-x-2">
              <div className="w-8 h-8 bg-brand-purple rounded-full flex items-center justify-center">
                <span className="text-white text-sm font-medium">
                  {creatorName.charAt(0).toUpperCase()}
                </span>
              </div>
              <span className="text-sm font-medium">{creatorSlug}</span>
            </div>
          </div>
        </div>
      </nav>

      <div className="container mx-auto px-4 py-8">
        <div className="grid lg:grid-cols-3 gap-6">
          {/* Left Column */}
          <div className="lg:col-span-2 space-y-6">
            <SessionControl isLive={isLive} setIsLive={setIsLive} />
            <SponsaLinks sponsaLink={sponsaLink} localTipLink={localTipLink} overlayLink={overlayLink} />
            <LiveTipsFeed tips={tips} />
          </div>

          {/* Right Column */}
          <div className="space-y-6">
            <WalletCard
              balance={walletBalance}
              upiId={creator?.upi_id}
              onWithdraw={() => setWithdrawOpen(true)}
            />
            <QuickStats tips={tips} localTipLink={localTipLink} overlayLink={overlayLink} />
          </div>
        </div>
      </div>

      {/* Creator Settings Dialog */}
      <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Creator Settings</DialogTitle>
            <DialogDescription>
              Update your display name, YouTube channel URL, and withdrawal UPI ID.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveSettings} className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Display Name</label>
              <Input
                value={displayNameInput}
                onChange={(e) => setDisplayNameInput(e.target.value)}
                placeholder="Your creator name"
                required
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-medium">YouTube Channel URL</label>
              <Input
                value={youtubeUrlInput}
                onChange={(e) => setYoutubeUrlInput(e.target.value)}
                placeholder="https://youtube.com/@yourchannel"
                type="url"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-medium">UPI ID (VPA)</label>
              <Input
                value={upiIdInput}
                onChange={(e) => setUpiIdInput(e.target.value)}
                placeholder="name@okaxis"
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setSettingsOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={savingSettings}>
                {savingSettings ? "Saving..." : "Save Changes"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Withdraw Dialog */}
      <Dialog open={withdrawOpen} onOpenChange={setWithdrawOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Withdraw to UPI</DialogTitle>
            <DialogDescription>
              Available balance: ₹{walletBalance.toLocaleString("en-IN")} • Minimum ₹100
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleWithdraw} className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Destination UPI ID</label>
              <Input value={creator?.upi_id || "Not configured"} readOnly />
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Amount (₹)</label>
              <Input
                type="number"
                min={100}
                max={Math.max(100, walletBalance)}
                value={withdrawAmount}
                onChange={(e) => setWithdrawAmount(e.target.value)}
                required
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setWithdrawOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="orange" disabled={withdrawing || !creator?.upi_id}>
                {withdrawing ? "Processing..." : "Confirm Withdrawal"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
