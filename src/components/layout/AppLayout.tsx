import { useState, useEffect, lazy, Suspense } from "react";
import { Outlet, Navigate, useLocation } from "react-router-dom";
import { Sidebar } from "./Sidebar";
import { MAIN_SCROLL_ID } from "@/lib/navigation/scrollMain";
import { MobileAppHeader } from "./MobileAppHeader";
import { MobileTabBar, useMobileTabBarVisible } from "./MobileTabBar";
import { GlobalHeader } from "./GlobalHeader";
import { useAuth } from "@/hooks/useAuth";
import { useSubscriptionStatus } from "@/hooks/useSubscriptionStatus";
import { LoadingScreen } from "@/components/ui/loading-screen";
import { GlobalSearch, useGlobalSearch } from "@/components/ui/global-search";
import { KeyboardShortcutsHelp, useKeyboardShortcuts } from "@/components/ui/keyboard-shortcuts";
import { TrialBanner } from "@/components/subscription/TrialBanner";
import { Button } from "@/components/ui/button";
import { PlanLimitsProvider } from "@/hooks/usePlanLimits";
import { NotificationsProvider } from "@/hooks/useNotifications";
import { ThreeCPlusPanel } from "@/components/threecplus/ThreeCPlusPanel";
import { CallRykaPanel } from "@/components/telephony/CallRykaPanel";
import { useSector } from "@/contexts/SectorContext";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { getSectorByRoute, routeBelongsToSector } from "@/config/sectors";
import { useSectorAccess } from "@/hooks/useSectorAccess";
import { usePermissions } from "@/hooks/usePermissions";
import { isSkippedRoute } from "@/lib/access/routeAccess";
import { isRouteBlockedByProfile } from "@/lib/access/profileGate";
import { useUserPermissions } from "@/hooks/useUserPermissions";
import { NewVersionDialog } from "@/components/system/NewVersionDialog";
import { isTrafficAgencyUser } from "@/lib/agency";
import { useVisualViewportHeight } from "@/hooks/useVisualViewportHeight";
import { useMainScrollRestoration } from "@/hooks/useMainScrollRestoration";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";

const Notifications = lazy(() => import("@/pages/Notifications"));

function MainScrollRestoration() {
  useMainScrollRestoration();
  return null;
}

export function AppLayout() {
  const { user, loading: authLoading } = useAuth();
  const { isLoading: subLoading, hasAccess, isTrialExpired } = useSubscriptionStatus();
  const { open: searchOpen, setOpen: setSearchOpen } = useGlobalSearch();
  const { helpOpen, setHelpOpen } = useKeyboardShortcuts();
  const [loadingTimeout, setLoadingTimeout] = useState(false);
  const [forceRender, setForceRender] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const { currentSector } = useSector();
  const location = useLocation();
  const { currentUser } = useCurrentUser();
  const { hasSectorAccess, isLoading: sectorAccessLoading } = useSectorAccess();
  const { hasPermission, loading: permissionsLoading } = usePermissions();
  const { perms: profilePerms, isAdmin: profileIsAdmin, loading: profileLoading } = useUserPermissions();
  const tabBarVisible = useMobileTabBarVisible();
  const isRoyZapp = location.pathname.startsWith("/roy-zapp");
  useVisualViewportHeight();

  // Diálogo de nova versão (poll do /version.json) é renderizado no final do layout.

  // Check if user is external (viewer role with external dashboard access)
  const { data: externalAccess } = useQuery({
    queryKey: ["external-access-check", user?.id],
    queryFn: async () => {
      const timeoutFallback = new Promise<never[]>((resolve) => {
        setTimeout(() => resolve([]), 2500);
      });

      const fetchExternalAccess = supabase
        .from("external_dashboard_access")
        .select("id")
        .eq("user_id", user!.id)
        .eq("is_active", true)
        .limit(1)
        .then(({ data, error }) => {
          if (error) {
            console.error("Error checking external dashboard access:", error);
            return [];
          }

          return data || [];
        });

      return Promise.race([fetchExternalAccess, timeoutFallback]);
    },
    enabled: !!user?.id && currentUser?.role === "viewer",
    staleTime: Infinity,
    retry: false,
  });

  const isLoading = (authLoading || subLoading) && !forceRender;

  // Show retry button after 6s of loading
  useEffect(() => {
    if (!isLoading) {
      setLoadingTimeout(false);
      return;
    }
    const timer = setTimeout(() => setLoadingTimeout(true), 6000);
    return () => clearTimeout(timer);
  }, [isLoading]);

  // Hard fail-safe: never block the platform behind the loading screen for
  // more than 3.5s. If anything is still pending, force render the app —
  // sub-components will fall back to their own loading states locally.
  useEffect(() => {
    const t = setTimeout(() => setForceRender(true), 3500);
    return () => clearTimeout(t);
  }, []);

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center h-[100dvh] gap-4">
        <LoadingScreen message="Carregando..." />
        {loadingTimeout && (
          <Button variant="outline" onClick={() => window.location.reload()}>
            Tentar novamente
          </Button>
        )}
      </div>
    );
  }

  // TV key (?tv_token): read-only TV-account session; never send it to the login screen.
  if (!user && (window as any).__ROY_TV_MODE__) return <div id="tv-block-wait" className="h-[100dvh] bg-background" />;

  if (!user) {
    const next = `${location.pathname}${location.search}${location.hash}`;
    return <Navigate to={next && next !== "/" ? `/auth?next=${encodeURIComponent(next)}` : "/auth"} replace />;
  }

  // Hard block: if a super admin has deactivated this user (users.is_active=false),
  // sign them out immediately. This complements the auth ban_duration set by the
  // admin-manage-user edge function, which only kicks in on token refresh.
  if (currentUser && currentUser.is_active === false) {
    void supabase.auth.signOut();
    return <Navigate to="/auth?reason=inactive" replace />;
  }

  // If user has external dashboard access and role is viewer, redirect
  if (currentUser?.role === "viewer" && externalAccess && externalAccess.length > 0) {
    return <Navigate to="/external/insights" replace />;
  }

  // Traffic-agency users are locked into their portal experience.
  // They can navigate within /marketing/portal-agencia/* but nothing else.
  if (
    isTrafficAgencyUser(currentUser) &&
    !location.pathname.startsWith("/marketing/portal-agencia")
  ) {
    return <Navigate to="/marketing/portal-agencia" replace />;
  }

  // Redirect to choose plan if trial expired and no active subscription
  if (isTrialExpired && !hasAccess) {
    return <Navigate to="/choose-plan" replace />;
  }

  const routeSector = location.pathname !== "/setores"
    ? currentSector && routeBelongsToSector(location.pathname, currentSector.id)
      ? currentSector
      : getSectorByRoute(location.pathname)
    : null;
  const showThreeCPlus = routeSector?.id === "vendas" || location.pathname.startsWith("/roy-zapp");
  const skipSectorGuard = isSkippedRoute(location.pathname);
  if (!sectorAccessLoading && routeSector && !skipSectorGuard && !hasSectorAccess(routeSector.id)) {
    return <Navigate to="/setores" replace />;
  }

  const routeItem = routeSector?.navItems
    .filter((item) => location.pathname === item.to || location.pathname.startsWith(item.to + "/") || location.pathname.startsWith(item.to))
    .sort((a, b) => b.to.length - a.to.length)[0];
  if (!permissionsLoading && routeSector && !skipSectorGuard && routeItem?.permission && !hasPermission(routeItem.permission)) {
    return <Navigate to="/setores" replace />;
  }
  if (!profileLoading && !skipSectorGuard && isRouteBlockedByProfile(location.pathname, profilePerms, profileIsAdmin)) {
    return <Navigate to="/setores" replace />;
  }

  return (
    <PlanLimitsProvider>
      <NotificationsProvider>
        <div className="flex flex-col h-[var(--app-vh,100dvh)] lg:h-[100dvh] w-full bg-background overflow-hidden">
          <div className="hidden lg:block">
            <GlobalHeader onOpenNotifications={() => setNotificationsOpen(true)} />
          </div>
          <TrialBanner />
          {/* O ROY zAPP tem cabeçalho e navegação próprios no mobile. */}
          {!isRoyZapp && <MobileAppHeader onOpenNotifications={() => setNotificationsOpen(true)} />}

          <div className="flex flex-row flex-1 w-full min-h-0 overflow-hidden gap-4">
            <Sidebar />
            {/* O main é o container de rolagem; o espaço inferior só existe quando há tab bar.
                No celular ele só rola na vertical: a tela nunca desliza para os lados;
                conteúdo largo (tabelas, kanban) rola dentro da própria região. */}
            <main
              id={MAIN_SCROLL_ID}
              className={
                "flex-1 min-w-0 min-h-0 flex flex-col overscroll-contain lg:pb-0 " +
                (isRoyZapp
                  ? "overflow-hidden pb-0 pt-[env(safe-area-inset-top)] lg:pt-0"
                  : tabBarVisible
                    ? "overflow-y-auto overflow-x-hidden lg:overflow-x-auto pb-[calc(3.75rem+env(safe-area-inset-bottom))]"
                    : "overflow-y-auto overflow-x-hidden lg:overflow-x-auto pb-[env(safe-area-inset-bottom)]")
              }
            >
              <MainScrollRestoration />
              <Outlet />
            </main>
          </div>
          
          <MobileTabBar />

          <Sheet open={notificationsOpen} onOpenChange={setNotificationsOpen}>
            <SheetContent side="right" className="flex h-[var(--app-vh,100dvh)] w-full flex-col gap-0 p-0 sm:max-w-xl" aria-describedby={undefined}>
              <SheetTitle className="sr-only">Notificações</SheetTitle>
              <Suspense fallback={<LoadingScreen message="Carregando notificações..." fullScreen={false} />}>
                <Notifications embedded onNavigate={() => setNotificationsOpen(false)} />
              </Suspense>
            </SheetContent>
          </Sheet>

          {/* Global Search Dialog */}
          <GlobalSearch open={searchOpen} onOpenChange={setSearchOpen} />
          
          {/* Keyboard Shortcuts Help */}
          <KeyboardShortcutsHelp open={helpOpen} onOpenChange={setHelpOpen} />

          {/* Aviso de nova versão é renderizado globalmente em App.tsx */}

          <ThreeCPlusPanel visible={showThreeCPlus} />
          <CallRykaPanel />
        </div>
      </NotificationsProvider>
    </PlanLimitsProvider>
  );
}
