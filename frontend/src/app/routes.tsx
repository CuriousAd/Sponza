import { createBrowserRouter, Navigate } from "react-router-dom";
import { lazy, Suspense } from "react";
import HomePage from "@/features/landing/HomePage";
import DashboardPage from "@/features/dashboard/DashboardPage";
import TipPage from "@/features/tip/TipPage";
import OverlayPage from "@/features/overlay/OverlayPage";
import NotFound from "@/app/NotFound";

const LegalPage = lazy(() => import("@/features/landing/LegalPage"));

const legalRouteElement = (
  <Suspense
    fallback={
      <div className="min-h-screen bg-sponsa-900 flex items-center justify-center text-sponsa-100">
        Loading...
      </div>
    }
  >
    <LegalPage />
  </Suspense>
);

export const router = createBrowserRouter([
  {
    path: "/",
    element: <HomePage />,
  },
  {
    path: "/landing",
    element: <Navigate to="/" replace />,
  },
  {
    path: "/dashboard",
    element: <DashboardPage />,
  },
  {
    path: "/tip/:slug",
    element: <TipPage />,
  },
  {
    path: "/overlay/:token",
    element: <OverlayPage />,
  },
  { path: "/terms", element: legalRouteElement },
  { path: "/privacy", element: legalRouteElement },
  { path: "/refund", element: legalRouteElement },
  { path: "/shipping", element: legalRouteElement },
  { path: "/contact", element: legalRouteElement },
  { path: "/community-guidelines", element: legalRouteElement },
  { path: "/about", element: legalRouteElement },
  {
    path: "*",
    element: <NotFound />,
  },
]);
