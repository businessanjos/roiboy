import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import Notifications from "./Notifications";

const mocks = vi.hoisted(() => ({ markAsRead: vi.fn(), history: vi.fn() }));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: { getUser: async () => ({ data: { user: { id: "auth-qa" } } }) },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { id: "user-qa" } }) }) }) }),
  },
}));
vi.mock("@/hooks/useNotifications", () => ({
  useNotifications: () => ({ unreadCount: 1, loading: false, notificationPermission: "default", pushSubscribed: false, markAsRead: mocks.markAsRead, markAllAsRead: vi.fn(), requestNotificationPermission: vi.fn() }),
}));
vi.mock("@/hooks/useNotificationsHistory", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/hooks/useNotificationsHistory")>(),
  useNotificationTabCounts: () => ({ counts: { all: 1, sales: 1, checkpoints: 0, forms: 0, mentions: 0, other: 0 } }),
  useNotificationsHistoryPage: (...args: unknown[]) => {
    mocks.history(...args);
    return { isLoading: false, data: { total: 1, rows: [{ id: "notification-qa", title: "TESTE QA", is_read: false, created_at: "2026-11-30T12:00:00Z", source_type: "deal", link: "/leads" }] } };
  },
}));
vi.mock("@/components/notifications/PushNotificationPreferences", () => ({ PushNotificationPreferences: () => null }));
vi.mock("@/components/client/CsGoalNotificationSettingsDialog", () => ({ CsGoalNotificationSettingsEntry: () => null }));

function Location() {
  const location = useLocation();
  return <output data-testid="location">{location.pathname}{location.search}</output>;
}

function setup(onNavigate = vi.fn()) {
  render(<MemoryRouter initialEntries={["/clients?status=active"]}><TooltipProvider><Location /><Notifications embedded onNavigate={onNavigate} /></TooltipProvider></MemoryRouter>);
  return onNavigate;
}

describe("Notifications overlay interactions", () => {
  beforeEach(() => vi.clearAllMocks());

  it("preserves the current page and category when opening and returning from preferences", async () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: /Vendas/ }));
    fireEvent.click(screen.getByRole("button", { name: "Configurações de notificações" }));
    fireEvent.click(screen.getByRole("button", { name: "Voltar às notificações" }));
    expect(screen.getByTestId("location").textContent).toBe("/clients?status=active");
    await waitFor(() => expect(mocks.history).toHaveBeenLastCalledWith("user-qa", "sales", 1, 20));
  });

  it("marks the selected notification as read and dismisses the overlay before following its original link", async () => {
    const onNavigate = setup();
    fireEvent.click(screen.getByRole("button", { name: /TESTE QA/ }));
    await waitFor(() => expect(screen.getByTestId("location").textContent).toBe("/leads"));
    expect(mocks.markAsRead).toHaveBeenCalledWith("notification-qa");
    expect(onNavigate).toHaveBeenCalledTimes(1);
  });
});