import { useEffect, useState, useMemo, useCallback, useRef } from "react";
import { usePersistedFilter } from "@/hooks/usePersistedFilter";
import { createPortal } from "react-dom";
import { Link, useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useDashboardData } from "@/hooks/useDashboardData";
import { useDashboardContractStats } from "@/hooks/useDashboardContractStats";
import { useDoubleChairCount } from "@/hooks/useDoubleChairCount";
import { useQuery } from "@tanstack/react-query";
import { ContractsDashboard } from "@/components/contracts/ContractsDashboard";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Calendar as CalendarComponent } from "@/components/ui/calendar";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import { BarChart, Bar, XAxis, YAxis, ResponsiveContainer, Legend, CartesianGrid } from "recharts";
import {
  Clock,
  Users,
  AlertTriangle,
  TrendingUp,
  DollarSign,
  Search,
  Plus,
  ArrowRight,
  RefreshCw,
  Target,
  Heart,
  Link2,
  Settings2,
  Cake,
  Baby,
  GraduationCap,
  Trophy,
  Calendar,
  Bell,
  Star,
  Briefcase,
  Plane,
  Sparkles,
  MessageSquare,
  TrendingDown,
  Minus,
  BarChart3,
  Eye,
  EyeOff,
  Filter,
  MapPin,
  Video,
  Maximize2,
  Minimize2,
  X,
  FileText,
  XCircle,
} from "lucide-react";
import { DashboardChartEmptyState } from "@/components/dashboard/DashboardChartEmptyState";
import { toast } from "sonner";
import { format, differenceInDays, addYears, isBefore, isSameDay, startOfMonth, endOfMonth, startOfYear, endOfYear, subMonths, subDays, parseISO } from "date-fns";
import { ptBR } from "date-fns/locale";
import type { DateRange } from "react-day-picker";
import { ZoomControls } from "@/components/ui/zoom-controls";
import { ChurnReportSection } from "@/components/dashboard/ChurnReportSection";
import { AIUsageStats } from "@/components/dashboard/AIUsageStats";
import { GroupEngagementReport } from "@/components/dashboard/GroupEngagementReport";
import { OperationsConsultantWorkloadCard } from "@/components/dashboard/OperationsConsultantWorkloadCard";
import { OverdueClientsCard } from "@/components/dashboard/OverdueClientsCard";
import { ClientsByEducationChart } from "@/components/dashboard/ClientsByEducationChart";
import { ClientsByPracticeAreaChart } from "@/components/dashboard/ClientsByPracticeAreaChart";
import { ClientListDialog } from "@/components/dashboard/ClientListDialog";
import { canViewOpsConsultantWorkload } from "@/lib/featureFlags";
import { CancellationAnalyticsModal, canAccessCancellationAnalytics } from "@/components/dashboard/CancellationAnalyticsModal";
import { LostValueBreakdownDialog } from "@/components/dashboard/LostValueBreakdownDialog";
import { LastEventAttendanceCard } from "@/components/dashboard/LastEventAttendanceCard";
import { WonToOnboardingCard } from "@/components/dashboard/WonToOnboardingCard";
import { StatusMetricCard } from "@/components/dashboard/StatusMetricCard";
import { ClientsRevenueTotalCard } from "@/components/dashboard/ClientsRevenueTotalCard";
import { useClientClinicUsage } from "@/hooks/useClientClinicUsage";
import { ClinicUsageRevenueCard } from "@/components/dashboard/ClinicUsageRevenueCard";
import { CLINIC_USAGE_FILTERS, matchesClinicUsageFilter, type ClinicUsageFilter } from "@/lib/ryka/clinicUsage";
import { EditableGoal } from "@/components/dashboard/EditableGoal";
import { DashboardMapTab } from "@/components/dashboard/DashboardMapTab";
import { canViewZappAnalytics } from "@/lib/royZappAnalyticsAccess";

import { ChurnRenewalBySegmentChart } from "@/components/dashboard/ChurnRenewalBySegmentChart";
import { buildProductGroups, clientInGroup, type ProductGroup } from "@/lib/dashboard/productGroups";
import { useClientEducation } from "@/hooks/useClientEducation";
import { useClientPracticeAreas } from "@/hooks/useClientPracticeAreas";
import { EDUCATION_ALL, educationMatches } from "@/lib/dashboard/clientEducation";





interface ContractData {
  id: string;
  status: string;
  status_changed_at: string | null;
  cancelled_at: string | null;
  start_date: string;
  value: number;
  client_id: string;
}

interface ContractDataDashboard {
  id: string;
  status: string;
  status_changed_at: string | null;
  cancelled_at: string | null;
  start_date: string;
  value: number;
  client_id: string;
}

const EVENT_TYPE_ICONS: Record<string, any> = {
  birthday: Cake,
  child_birth: Baby,
  pregnancy: Baby,
  wedding: Heart,
  anniversary: Heart,
  graduation: GraduationCap,
  new_job: Briefcase,
  promotion: TrendingUp,
  travel: Plane,
  achievement: Trophy,
  celebration: Star,
  other: Calendar,
};

export default function Dashboard() {
  const navigate = useNavigate();
  const { currentUser } = useCurrentUser();
  
  // Use optimized hook for all dashboard data
  const { 
    products, 
    clients, 
    upcomingEvents, 
    contractData, 
    isLoading: loading, 
    refetchAll 
  } = useDashboardData();

  // Hide renewal-only / deprecated products from "Clientes por Produto" cards
  const HIDDEN_PRODUCT_NAMES = ["Consultoria Premium"];
  const visibleProducts = useMemo(
    () => products.filter((p: any) => !HIDDEN_PRODUCT_NAMES.includes((p.name ?? "").trim())),
    [products],
  );

  // Agrupa produtos equivalentes (renovações + nomes legados Rykas -> Eternum)
  // Produtos inativos (ex.: nomes legados Rykas) entram só para somar clientes ao grupo;
  // grupos sem nenhum produto ativo e sem clientes ficam de fora.
  const productGroups = useMemo(() => {
    const activeIds = new Set(visibleProducts.filter((p: any) => p.is_active !== false).map((p: any) => p.id));
    return buildProductGroups(visibleProducts as any[]).filter(
      (g) => g.memberIds.some((id) => activeIds.has(id)) || clients.some((c: any) => clientInGroup(c.product_ids, g.memberIds)),
    );
  }, [visibleProducts, clients]);

  // Só exibe grupos que possuem clientes ativos (oculta zerados)
  const productsWithClients = useMemo(
    () =>
      productGroups.filter((g) =>
        clients.some((c: any) => clientInGroup(c.product_ids, g.memberIds)),
      ),
    [productGroups, clients],
  );

  // Nome do produto (grupo) de cada cliente — rótulo útil na lista de clientes por formação.
  const productNameById = useMemo(() => {
    const map = new Map<string, string | null>();
    for (const c of clients) {
      map.set(
        c.id,
        productGroups.find((g) => clientInGroup(c.product_ids, g.memberIds))?.name ?? null,
      );
    }
    return map;
  }, [clients, productGroups]);




  // Contract stats from RPC for accurate Gestão metrics
  const { data: contractStats, refetch: refetchContractStats } = useDashboardContractStats(currentUser?.account_id);

  // Formação informada na ficha de cada cliente — filtro opcional da Gestão/CX.
  const [gestaoEducationFilter, setGestaoEducationFilter] = useState<string>(EDUCATION_ALL);
  const { educationById, options: educationOptions } = useClientEducation();
  // Áreas de atuação informadas na ficha de cada cliente — gráfico abaixo de "por formação".
  const { nicheById } = useClientPracticeAreas();

  // Uso do Clínica Ryka — filtro opcional que segue o mesmo caminho da formação.
  const [gestaoUsageFilter, setGestaoUsageFilter] = useState<ClinicUsageFilter>("all");
  const { usageById } = useClientClinicUsage();

  const educationClientIds = useMemo(() => {
    if (gestaoEducationFilter === EDUCATION_ALL && gestaoUsageFilter === "all") return null;
    const ids: string[] = [];
    educationById.forEach((education, clientId) => {
      if (gestaoEducationFilter !== EDUCATION_ALL && !educationMatches(education, gestaoEducationFilter)) return;
      if (!matchesClinicUsageFilter(usageById.get(clientId), gestaoUsageFilter)) return;
      ids.push(clientId);
    });
    return ids;
  }, [educationById, gestaoEducationFilter, usageById, gestaoUsageFilter]);

  const educationSet = useMemo(
    () => (educationClientIds ? new Set(educationClientIds) : null),
    [educationClientIds],
  );

  const inEducation = useCallback(
    (clientId?: string | null) => !educationSet || (!!clientId && educationSet.has(clientId)),
    [educationSet],
  );

  // Contagem local de contratos por cliente: quando a formação reduz a conta a um
  // recorte, a contagem geral (que não conhece o filtro) é substituída por esta.
  const { data: clientContractRows } = useQuery({
    queryKey: ["dashboard-contract-client-status", currentUser?.account_id],
    enabled: !!currentUser?.account_id,
    staleTime: 1000 * 60 * 5,
    gcTime: 1000 * 60 * 15,
    queryFn: async () => {
      const { data, error } = await fetchAllRows<{
        client_id: string;
        status: string;
        start_date: string | null;
        end_date: string | null;
        cancelled_at: string | null;
      }>(
        (from, to) =>
          supabase
            .from("client_contracts")
            .select("client_id, status, start_date, end_date, cancelled_at")
            .eq("account_id", currentUser!.account_id!)
            .order("id", { ascending: true })
            .range(from, to),
      );
      if (error) throw error;
      return data;
    },
  });

  const scopedContractStats = useMemo(() => {
    if (!educationSet) return null;
    const rows = (clientContractRows ?? []).filter((row) => educationSet.has(row.client_id));
    const distinct = (predicate: (row: any) => boolean) =>
      new Set(rows.filter(predicate).map((row) => row.client_id)).size;
    const today = new Date().toISOString().slice(0, 10);
    return {
      total_clients: new Set(rows.map((row) => row.client_id)).size,
      active: distinct((row) => row.status === "active"),
      expired: distinct((row) => row.status === "active" && !!row.end_date && row.end_date < today),
    };
  }, [clientContractRows, educationSet]);

  // Editable dashboard goals (per account)
  const { data: dashboardGoals } = useQuery({
    queryKey: ["dashboard-goals", currentUser?.account_id],
    enabled: !!currentUser?.account_id,
    staleTime: 1000 * 60,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("account_settings")
        .select("dashboard_churn_goal, dashboard_renewal_goal, dashboard_nps_goal")
        .eq("account_id", currentUser!.account_id!)
        .maybeSingle();
      if (error) throw error;
      return {
        churn: Number(data?.dashboard_churn_goal ?? 18),
        renewal: Number(data?.dashboard_renewal_goal ?? 40),
        nps: Number(data?.dashboard_nps_goal ?? 80),
      };
    },
  });
  const { data: doubleChairCount } = useDoubleChairCount(currentUser?.account_id, educationClientIds);

  // Contracts data for the Contratos tab (exclude renewals to avoid duplicates)
  // Optimized: limit to 500 most recent + paginated fetch for full data
  const { data: dashboardContracts = [] } = useQuery({
    queryKey: ["dashboard-contracts-full"],
    queryFn: async () => {
      const PAGE_SIZE = 1000;
      const all: any[] = [];
      let from = 0;
      let hasMore = true;
      
      while (hasMore) {
        const { data, error } = await supabase
          .from("client_contracts")
          .select(`
            id, client_id, start_date, end_date, cancelled_at, value, status, contract_type, created_at,
            product:products(id, name, color)
          `)
          .is("parent_contract_id", null)
          .order("created_at", { ascending: false })
          .range(from, from + PAGE_SIZE - 1);

        if (error) throw error;
        if (!data || data.length === 0) break;
        all.push(...data);
        hasMore = data.length === PAGE_SIZE;
        from += PAGE_SIZE;
      }
      
      return all;
    },
    staleTime: 1000 * 60 * 5,
  });
  
  const [searchQuery, setSearchQuery] = useState("");
  const [dashboardTab, setDashboardTab] = useState("gestao");
  const [cancellationModalOpen, setCancellationModalOpen] = useState(false);
  const [lostValueModalOpen, setLostValueModalOpen] = useState(false);
  const showCancellationAnalytics = canAccessCancellationAnalytics(currentUser?.id);
  
  const [gestaoProductFilter, setGestaoProductFilter] = useState<string>("all");
  // Ids equivalentes do produto selecionado (base + renovações + nomes legados)
  const selectedProductMemberIds = useMemo(
    () =>
      gestaoProductFilter === "all"
        ? []
        : productGroups.find((g) => g.id === gestaoProductFilter)?.memberIds ?? [gestaoProductFilter],
    [productGroups, gestaoProductFilter],
  );
  const [gestaoPeriodFilter, setGestaoPeriodFilter] = useState<string>("year");
  const [gestaoCustomDateRange, setGestaoCustomDateRange] = useState<DateRange | undefined>(undefined);
  const [gestaoDatePickerOpen, setGestaoDatePickerOpen] = useState(false);
  const [gestaoViewMode, setGestaoViewMode] = useState<"operacoes" | "comercial">("operacoes");
  const [gestaoExitTypeFilter, setGestaoExitTypeFilter] = useState<"all" | "cancelled" | "ended">("all");
  const showCancelamentos = gestaoViewMode === "operacoes" && gestaoExitTypeFilter !== "ended";
  const showEncerramentos = gestaoViewMode === "operacoes" && gestaoExitTypeFilter !== "cancelled";

  // Focus mode states
  const [isFocusMode, setIsFocusMode] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [focusZoom, setFocusZoom] = useState(100);
  const focusModeRef = useRef<HTMLDivElement>(null);

  // ESC key listener for focus mode
  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isFocusMode) {
        setIsFocusMode(false);
      }
    };
    document.addEventListener('keydown', handleEsc);
    return () => document.removeEventListener('keydown', handleEsc);
  }, [isFocusMode]);

  // Fullscreen change listener
  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, []);

  const toggleFullscreen = async () => {
    if (!document.fullscreenElement && focusModeRef.current) {
      await focusModeRef.current.requestFullscreen();
    } else if (document.exitFullscreen) {
      await document.exitFullscreen();
    }
  };

  // Check onboarding status (skip for external/viewer users)
  useEffect(() => {
    const checkOnboarding = async () => {
      if (!currentUser?.account_id) return;
      if (currentUser?.role === "viewer") return;
      
      const { data } = await supabase
        .from("account_settings")
        .select("onboarding_completed")
        .eq("account_id", currentUser.account_id)
        .maybeSingle();
      
      if (data && !data.onboarding_completed) {
        navigate("/onboarding");
      }
    };
    
    checkOnboarding();
  }, [currentUser?.account_id, currentUser?.role, navigate]);


  // Get client to products mapping
  const clientProductsMap = useMemo(() => {
    const map: Record<string, string[]> = {};
    clients.forEach(client => {
      map[client.id] = client.product_ids || [];
    });
    return map;
  }, [clients]);

  // Calculate period start/end based on filter type
  const gestaoPeriodRange = useMemo(() => {
    const now = new Date();
    let periodStart: Date;
    let periodEnd: Date = now;
    
    switch (gestaoPeriodFilter) {
      case "all":
        // "Todo o período" começa antes do primeiro contrato da conta.
        periodStart = new Date(2000, 0, 1);
        break;
      case "month":
        periodStart = startOfMonth(now);
        periodEnd = endOfMonth(now);
        break;
      case "year":
        periodStart = startOfYear(now);
        periodEnd = endOfYear(now);
        break;
      case "7":
        periodStart = subDays(now, 7);
        break;
      case "custom":
        if (gestaoCustomDateRange?.from) {
          periodStart = gestaoCustomDateRange.from;
          periodEnd = gestaoCustomDateRange.to || gestaoCustomDateRange.from;
        } else {
          periodStart = startOfYear(now);
        }
        break;
      default:
        const months = parseInt(gestaoPeriodFilter);
        periodStart = subMonths(now, months);
    }
    
    return { periodStart, periodEnd };
  }, [gestaoPeriodFilter, gestaoCustomDateRange]);

  // Clientes de fato sob contrato na data de início do período filtrado.
  // É a base real do churn e da retenção, já respeitando produto e formação.
  const periodStartActiveClients = useMemo(() => {
    const startStr = gestaoPeriodRange.periodStart.toISOString().slice(0, 10);
    const underContract = new Set<string>();
    for (const row of clientContractRows ?? []) {
      if (!row.client_id || !row.start_date) continue;
      if (row.status === "draft") continue;
      if (!inEducation(row.client_id)) continue;
      if (
        gestaoProductFilter !== "all" &&
        !clientInGroup(clientProductsMap[row.client_id] || [], selectedProductMemberIds)
      )
        continue;
      if (gestaoPeriodFilter === "all") {
        // Sem recorte de data, a base é todo cliente que já passou pela carteira.
        underContract.add(row.client_id);
        continue;
      }
      if (row.start_date > startStr) continue;
      if (row.end_date && row.end_date < startStr) continue;
      if (row.cancelled_at && row.cancelled_at.slice(0, 10) < startStr) continue;
      underContract.add(row.client_id);
    }
    return underContract.size;
  }, [
    clientContractRows,
    gestaoPeriodRange.periodStart,
    gestaoPeriodFilter,
    inEducation,
    gestaoProductFilter,
    selectedProductMemberIds,
    clientProductsMap,
  ]);

  // Clientes com contrato vigente em algum momento DENTRO do período, SEM o filtro
  // de formação: alimenta o gráfico "Clientes por Formação" (todas as formações
  // continuam visíveis; a selecionada no topo recebe destaque).
  const periodActiveClientIdsForEducation = useMemo(() => {
    const startStr = gestaoPeriodRange.periodStart.toISOString().slice(0, 10);
    const endStr = gestaoPeriodRange.periodEnd.toISOString().slice(0, 10);
    const set = new Set<string>();
    for (const row of clientContractRows ?? []) {
      if (!row.client_id || !row.start_date) continue;
      if (row.status === "draft") continue;
      if (
        gestaoProductFilter !== "all" &&
        !clientInGroup(clientProductsMap[row.client_id] || [], selectedProductMemberIds)
      )
        continue;
      if (row.start_date > endStr) continue;
      if (row.end_date && row.end_date < startStr) continue;
      if (row.cancelled_at && row.cancelled_at.slice(0, 10) < startStr) continue;
      set.add(row.client_id);
    }
    return set;
  }, [
    clientContractRows,
    gestaoPeriodRange.periodStart,
    gestaoPeriodRange.periodEnd,
    gestaoProductFilter,
    selectedProductMemberIds,
    clientProductsMap,
  ]);

  // Clientes filtrados só por produto (sem formação), para o gráfico de formações.
  const productScopedClients = useMemo(() => {
    if (gestaoProductFilter === "all") return clients;
    return clients.filter((c: any) => clientInGroup(c.product_ids, selectedProductMemberIds));
  }, [clients, gestaoProductFilter, selectedProductMemberIds]);

  // Filter contract data by product and period
  const filteredContractData = useMemo(() => {
    const { periodStart, periodEnd } = gestaoPeriodRange;
    
    return contractData.filter(contract => {
      // Include contract if ANY relevant date falls within the period
      const startDate = contract.start_date ? parseISO(contract.start_date) : null;
      const exitDate = contract.cancelled_at 
        ? parseISO(contract.cancelled_at)
        : contract.status_changed_at
          ? parseISO(contract.status_changed_at)
          : null;

      const startInPeriod = startDate && startDate >= periodStart && startDate <= periodEnd;
      const exitInPeriod = exitDate && exitDate >= periodStart && exitDate <= periodEnd;

      if (!startInPeriod && !exitInPeriod) return false;

      // Filter by product (grupo: inclui renovações e nomes legados)
      if (gestaoProductFilter !== "all") {
        const clientProducts = clientProductsMap[contract.client_id] || [];
        if (!clientInGroup(clientProducts, selectedProductMemberIds)) return false;
      }

      // Formação escolhida reduz a conta ao recorte de clientes correspondente
      if (!inEducation(contract.client_id)) return false;

      return true;
    });
  }, [contractData, gestaoProductFilter, selectedProductMemberIds, gestaoPeriodRange, clientProductsMap, inEducation]);

  // Calculate monthly chart data including new clients
  const monthlyChartData = useMemo(() => {
    const { periodStart, periodEnd } = gestaoPeriodRange;
    const months: { [key: string]: { month: string; novos: number; cancelamentos: number; encerramentos: number; suspensos: number; pausados: number } } = {};
    
    // Com "Todo o período" não há data-limite: partimos do mês do contrato mais
    // antigo da conta, senão a série nasceria com séculos de meses vazios.
    let rangeStart = periodStart;
    if (gestaoPeriodFilter === "all") {
      let earliest: Date | null = null;
      for (const contract of filteredContractData) {
        for (const raw of [contract.start_date, contract.cancelled_at, contract.status_changed_at, contract.end_date]) {
          if (!raw) continue;
          const parsed = parseISO(String(raw).slice(0, 10));
          if (isNaN(parsed.getTime())) continue;
          if (!earliest || parsed < earliest) earliest = parsed;
        }
      }
      if (earliest) rangeStart = earliest;
    }

    // Calculate the number of months to show
    const monthsDiff = Math.max(1, Math.ceil((periodEnd.getTime() - rangeStart.getTime()) / (1000 * 60 * 60 * 24 * 30)));
    
    // Initialize months based on period
    for (let i = monthsDiff - 1; i >= 0; i--) {
      const date = subMonths(periodEnd, i);
      const key = format(date, "yyyy-MM");
      const label = format(date, "MMM/yy", { locale: ptBR });
      if (!months[key]) {
        months[key] = { month: label, novos: 0, cancelamentos: 0, encerramentos: 0, suspensos: 0, pausados: 0 };
      }
    }
    
    filteredContractData.forEach((contract) => {
      // Count new contracts by start_date - ALL contracts, regardless of current status
      if (contract.start_date) {
        const startDate = parseISO(contract.start_date);
        const startKey = format(startDate, "yyyy-MM");
        if (months[startKey]) {
          months[startKey].novos++;
        }
      }
      
      // Count exits using cancelled_at (fallback to status_changed_at)
      const exitDate = contract.cancelled_at || contract.status_changed_at;
      if (exitDate && contract.status !== "active" && contract.status !== "pending") {
        const date = parseISO(exitDate);
        const key = format(date, "yyyy-MM");
        
        if (months[key]) {
          if (["cancelled", "dismissed", "dropout_7d"].includes(contract.status)) {
            months[key].cancelamentos++;
          } else if (contract.status === "ended") {
            months[key].encerramentos++;
          } else if (contract.status === "suspended") {
            months[key].suspensos++;
          } else if (contract.status === "paused") {
            months[key].pausados++;
          }
        }
      }
    });
    
    return Object.values(months);
  }, [filteredContractData, gestaoPeriodRange, gestaoPeriodFilter]);


  // Clientes do recorte atual: formação (quando escolhida) e, então, produto.
  const educationScopedClients = useMemo(
    () => (educationSet ? clients.filter((c: any) => inEducation(c.id)) : clients),
    [clients, inEducation],
  );

  // Produto clicado nos cartões "Clientes por Produto" para listar quem são.
  const [productClientsOpen, setProductClientsOpen] = useState<ProductGroup | null>(null);

  const productClientRows = useMemo(() => {
    if (!productClientsOpen) return [];
    return educationScopedClients.filter((c: any) =>
      clientInGroup(c.product_ids, productClientsOpen.memberIds),
    );
  }, [productClientsOpen, educationScopedClients]);

  // Distribuição por produto exibida na dica do cartão "Ativos".
  // Usa exatamente a mesma conta dos cartões "Clientes por Produto" acima.
  const activeProductRows = useMemo(
    () =>
      productsWithClients
        .map((g) => ({
          label: g.name,
          value: educationScopedClients.filter((c: any) =>
            clientInGroup(c.product_ids, g.memberIds),
          ).length,
        }))
        .filter((row) => row.value > 0)
        .sort((a, b) => b.value - a.value),
    [productsWithClients, educationScopedClients],
  );

  const gestaoFilteredClients = useMemo(() => {
    if (gestaoProductFilter === "all") return educationScopedClients;
    return educationScopedClients.filter((c: any) => clientInGroup(c.product_ids, selectedProductMemberIds));
  }, [educationScopedClients, gestaoProductFilter, selectedProductMemberIds]);

  // Filter CX upcoming events by product filter (shares same filter as Gestão)
  // Only clients with an active contract appear (cancelled/ended stay out).
  const activeClientIds = useMemo(
    () => new Set(clients.filter((c: any) => c.hasActiveContract === true).map((c: any) => c.id)),
    [clients],
  );
  const filteredUpcomingEvents = useMemo(() => {
    return (upcomingEvents || []).filter((e: any) => {
      if (!activeClientIds.has(e.client_id)) return false;
      if (!inEducation(e.client_id)) return false;
      if (gestaoProductFilter === "all") return true;
      const clientProducts = clientProductsMap[e.client_id] || [];
      return clientInGroup(clientProducts, selectedProductMemberIds);
    });
  }, [upcomingEvents, activeClientIds, gestaoProductFilter, selectedProductMemberIds, clientProductsMap, inEducation]);

  const gestaoClientStats = useMemo(() => ({
    total: gestaoFilteredClients.length,
    active: gestaoFilteredClients.filter(c => c.hasActiveContract === true).length,
    churned: gestaoFilteredClients.filter(c => c.status === "churned").length,
    churnRisk: gestaoFilteredClients.filter(c => c.status === "churn_risk").length,
    paused: gestaoFilteredClients.filter(c => c.status === "paused").length,
  }), [gestaoFilteredClients]);

  // Números exibidos nos cartões: a contagem local assume quando a formação filtra a conta.
  const shownTotalClients = scopedContractStats?.total_clients ?? contractStats?.total_clients ?? gestaoClientStats.total;
  const shownActiveClients = scopedContractStats?.active ?? contractStats?.active ?? gestaoClientStats.active;
  const shownExpiredClients = scopedContractStats?.expired ?? contractStats?.expired ?? 0;

  // Helper to sum exit counts based on the active filter (cancel only / ended only / both)
  const sumExits = (m: { cancelamentos: number; encerramentos: number }) => {
    if (gestaoExitTypeFilter === "cancelled") return m.cancelamentos;
    if (gestaoExitTypeFilter === "ended") return m.encerramentos;
    return m.cancelamentos + m.encerramentos;
  };

  // Retention metrics (cohort-style, mesma janela em numerador e denominador)
  // Base início do período ≈ ativos atuais + saídas no período − novos no período
  // Retenção = (base − saídas) / base
  const retentionMetrics = useMemo(() => {
    const novos = monthlyChartData.reduce((sum, m) => sum + (m.novos || 0), 0);
    const cancelamentos = monthlyChartData.reduce((sum, m) => sum + sumExits(m), 0);
    const baseInicio = periodStartActiveClients;
    const retidos = Math.max(0, baseInicio - cancelamentos);
    const rate = baseInicio > 0 ? Math.round((retidos / baseInicio) * 100) : 100;
    return { rate, novos, cancelamentos };
  }, [monthlyChartData, periodStartActiveClients, gestaoExitTypeFilter]);

  // Period-scoped totals derived from the monthly chart data
  const periodExitTotals = useMemo(() => {
    return monthlyChartData.reduce(
      (acc, m) => ({
        cancelamentos: acc.cancelamentos + (m.cancelamentos || 0),
        encerramentos: acc.encerramentos + (m.encerramentos || 0),
        suspensos: acc.suspensos + (m.suspensos || 0),
        pausados: acc.pausados + (m.pausados || 0),
      }),
      { cancelamentos: 0, encerramentos: 0, suspensos: 0, pausados: 0 },
    );
  }, [monthlyChartData]);

  // Empty-state control for the monthly evolution charts
  const hasMonthlyData = useMemo(
    () =>
      monthlyChartData.some(
        (m: any) =>
          (m.novos || 0) + (m.cancelamentos || 0) + (m.encerramentos || 0) + (m.suspensos || 0) + (m.pausados || 0) > 0,
      ),
    [monthlyChartData],
  );

  const monthlyChartSources = [
    {
      metric: "Novos contratos",
      requirement: "Precisa de contratos com data de início no período (Clientes › Contratos).",
      icon: FileText,
    },
    {
      metric: "Cancelamentos e encerramentos",
      requirement: "Precisa de contratos com status cancelado/encerrado e data de saída preenchida.",
      icon: XCircle,
    },
    {
      metric: "Suspensos e pausados",
      requirement: "Precisa de contratos marcados como suspensos ou pausados com data da alteração.",
      icon: Clock,
    },
  ];



  // Lost financial value (within filtered period)
  const lostContracts = useMemo(() => {
    const periodStart = gestaoPeriodRange.periodStart;
    const periodEnd = gestaoPeriodRange.periodEnd;
    const cancelStatuses = ["cancelled", "dismissed", "dropout_7d"];
    const allowed =
      gestaoExitTypeFilter === "cancelled"
        ? cancelStatuses
        : gestaoExitTypeFilter === "ended"
        ? ["ended"]
        : [...cancelStatuses, "ended"];
    return contractData.filter(contract => {
      if (!allowed.includes(contract.status)) return false;
      if (!inEducation(contract.client_id)) return false;
      const exitDate = contract.cancelled_at || contract.status_changed_at || contract.end_date;
      if (!exitDate) return false;
      const date = parseISO(exitDate);
      return date >= periodStart && date <= periodEnd;
    });
  }, [contractData, gestaoPeriodRange, gestaoExitTypeFilter, inEducation]);

  const lostFinancialValue = useMemo(() => {
    const totalLost = lostContracts.reduce((sum, c) => sum + (c.value || 0), 0);
    const cancelledValue = lostContracts
      .filter(c => ["cancelled", "dismissed", "dropout_7d"].includes(c.status))
      .reduce((sum, c) => sum + (c.value || 0), 0);
    const endedValue = lostContracts
      .filter(c => c.status === "ended")
      .reduce((sum, c) => sum + (c.value || 0), 0);
    return { totalLost, cancelledValue, endedValue, count: lostContracts.length };
  }, [lostContracts]);

  // Maps for the Lost Value breakdown dialog
  const lostClientIds = useMemo(
    () => Array.from(new Set(lostContracts.map((c) => c.client_id).filter(Boolean))),
    [lostContracts],
  );

  const { data: lostClientsData } = useQuery({
    queryKey: ["dashboard-lost-clients", lostClientIds.sort().join(",")],
    enabled: lostClientIds.length > 0,
    staleTime: 1000 * 60 * 5,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("clients")
        .select("id, full_name")
        .in("id", lostClientIds);
      if (error) throw error;
      return data || [];
    },
  });

  const clientNamesMap = useMemo(() => {
    const m: Record<string, string> = {};
    for (const c of clients) m[c.id] = c.full_name;
    for (const c of (lostClientsData || []) as any[]) m[c.id] = c.full_name;
    return m;
  }, [clients, lostClientsData]);

  const productsColorMap = useMemo(() => {
    const m: Record<string, { name: string; color: string | null }> = {};
    for (const p of products as any[]) m[p.id] = { name: p.name, color: p.color ?? null };
    return m;
  }, [products]);

  const periodLabel = useMemo(() => {
    const labels: Record<string, string> = {
      "7": "Últimos 7 dias",
      month: "Este mês",
      "3": "Últimos 3 meses",
      "6": "Últimos 6 meses",
      "12": "Últimos 12 meses",
      year: "Este ano",
      all: "Todo o período",
      custom: "Período personalizado",
    };
    return labels[gestaoPeriodFilter] || "Período";
  }, [gestaoPeriodFilter]);

  // Períodos de até ~1 mês partem praticamente da carteira atual, então o gráfico
  // "Clientes por Formação" quase não muda. O aviso informa isso na própria tela.
  const educationPeriodShort = useMemo(() => {
    const days = Math.round(
      (gestaoPeriodRange.periodEnd.getTime() - gestaoPeriodRange.periodStart.getTime()) / 86_400_000
    );
    return days <= 45;
  }, [gestaoPeriodRange]);

  // Churn do período: cancelamentos / base de ativos no INÍCIO do período
  // Base início ≈ ativos atuais + todas as saídas no período − novos no período
  const churnMetrics = useMemo(() => {
    // Churn = somente cancelamentos antecipados (não inclui encerramentos/não renovações)
    const cancelamentos = monthlyChartData.reduce((sum, m) => sum + (m.cancelamentos || 0), 0);
    const novos = monthlyChartData.reduce((sum, m) => sum + (m.novos || 0), 0);
    const activeBase = periodStartActiveClients;
    const rate = activeBase > 0 ? (cancelamentos / activeBase) * 100 : 0;
    return { rate, cancelamentos, novos, activeBase };
  }, [monthlyChartData, periodStartActiveClients]);


  // Taxa de renovação por COORTE DE VENCIMENTO: considera os contratos cujo
  // vencimento (end_date) cai no período filtrado — e não a data em que alguém
  // registrou o desfecho (resolved_at), que distorcia as taxas por período.
  const { data: renewalData } = useQuery({
    queryKey: [
      "dashboard-renewal-rate-by-due-date",
      currentUser?.account_id,
      gestaoPeriodRange.periodStart.toISOString(),
      gestaoPeriodRange.periodEnd.toISOString(),
      gestaoEducationFilter,
      gestaoUsageFilter,
    ],
    enabled: !!currentUser?.account_id,
    staleTime: 1000 * 60 * 5,
    queryFn: async () => {
      const toLocalISO = (d: Date) =>
        `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      const startStr = toLocalISO(gestaoPeriodRange.periodStart);
      // Nunca considerar contratos que ainda nao venceram: a coorte para no dia de hoje
      const rawEnd = gestaoPeriodRange.periodEnd;
      const today = new Date();
      const endStr = toLocalISO(rawEnd < today ? rawEnd : today);

      // 1) Coorte: contratos que vencem dentro do período
      const { data: expired, error: expErr } = await supabase
        .from("client_contracts")
        .select("id, client_id, product_id, end_date, status")
        .eq("account_id", currentUser!.account_id!)
        .not("end_date", "is", null)
        .gte("end_date", startStr)
        .lte("end_date", endStr);
      if (expErr) throw expErr;

      const cohort = (expired ?? []).filter(
        (c: any) =>
          !["draft", "cancelled"].includes(String(c.status ?? "").toLowerCase()) &&
          inEducation(c.client_id)
      );

      if (cohort.length === 0) {
        return { rate: 0, renewed: 0, lost: 0, pending: 0, total: 0, fallback: false };
      }

      const contractIds = cohort.map((c: any) => c.id);
      const clientIds = Array.from(new Set(cohort.map((c: any) => c.client_id).filter(Boolean)));

      // 2) Desfechos registrados manualmente para os contratos da coorte
      const { data: outcomes, error: outErr } = await supabase
        .from("renewal_outcomes")
        .select("contract_id, outcome")
        .eq("account_id", currentUser!.account_id!)
        .in("contract_id", contractIds as string[]);
      if (outErr) throw outErr;

      const outcomeByContract = new Map<string, string>();
      for (const row of (outcomes ?? []) as any[]) outcomeByContract.set(row.contract_id, row.outcome);

      // 3) Detecção de sucessor para os contratos sem desfecho registrado
      const { data: allContracts, error: allErr } = await supabase
        .from("client_contracts")
        .select("id, client_id, product_id, start_date, end_date, status, parent_contract_id")
        .eq("account_id", currentUser!.account_id!)
        .in("client_id", clientIds as string[]);
      if (allErr) throw allErr;

      let renewed = 0, lost = 0, pending = 0, inferred = 0;

      for (const c of cohort as any[]) {
        const outcome = outcomeByContract.get(c.id);
        if (outcome === "renewed") { renewed++; continue; }
        if (outcome === "lost") { lost++; continue; }
        if (outcome === "pending" || outcome === "negotiating") { pending++; continue; }

        const hasSuccessor = (allContracts ?? []).some((s: any) => {
          if (s.id === c.id) return false;
          if (["draft", "cancelled"].includes(String(s.status ?? "").toLowerCase())) return false;
          if (s.parent_contract_id === c.id) return true;
          if (s.client_id !== c.client_id) return false;
          if (c.product_id && s.product_id && s.product_id !== c.product_id) return false;
          return !!s.start_date && s.start_date >= c.end_date;
        });
        inferred++;
        if (hasSuccessor) renewed++;
        else lost++;
      }

      const total = renewed + lost;
      const rate = total > 0 ? (renewed / total) * 100 : 0;
      return { rate, renewed, lost, pending, total, fallback: inferred > 0 };
    },

  });


  // NPS from latest vNPS snapshot per client (within current account)
  const { data: npsData } = useQuery({
    queryKey: ["dashboard-nps-snapshots", currentUser?.account_id],
    enabled: !!currentUser?.account_id,
    staleTime: 1000 * 60 * 5,
    queryFn: async () => {
      // Última vNPS por cliente precisa do conjunto completo — sem .limit(5000) silencioso.
      const { data, error } = await fetchAllRows<any>((from, to) =>
        supabase
          .from("vnps_snapshots")
          .select("client_id, vnps_class, vnps_score, computed_at")
          .eq("account_id", currentUser!.account_id!)
          .order("computed_at", { ascending: false })
          .order("client_id", { ascending: false })
          .order("id", { ascending: false })
          .range(from, to),
      );
      if (error) throw error;
      const latestByClient = new Map<string, { vnps_class: string; vnps_score: number }>();
      for (const row of (data ?? []) as any[]) {
        if (!latestByClient.has(row.client_id)) {
          latestByClient.set(row.client_id, { vnps_class: row.vnps_class, vnps_score: row.vnps_score });
        }
      }
      let promoters = 0, detractors = 0, neutrals = 0;
      let scoreSum = 0;
      latestByClient.forEach((v) => {
        if (v.vnps_class === "promoter") promoters++;
        else if (v.vnps_class === "detractor") detractors++;
        else neutrals++;
        scoreSum += Number(v.vnps_score || 0);
      });
      const total = latestByClient.size;
      const nps = total > 0 ? Math.round(((promoters - detractors) / total) * 100) : 0;
      const avgScore = total > 0 ? scoreSum / total : 0;
      return { nps, total, promoters, detractors, neutrals, avgScore };
    },
  });

  const chartConfig = {
    novos: {
      label: "Novos",
      color: "hsl(var(--success))",
    },
    cancelamentos: {
      label: "Cancelamentos",
      color: "hsl(var(--danger))",
    },
    encerramentos: {
      label: "Encerramentos",
      color: "hsl(25 95% 53%)",
    },
    suspensos: {
      label: "Suspensos",
      color: "hsl(38 92% 50%)",
    },
    pausados: {
      label: "Pausados",
      color: "hsl(200 80% 50%)",
    },
  };

  // Debounced real-time subscription for client changes (filtered by account_id)
  useEffect(() => {
    if (!currentUser?.account_id) return;
    
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    const debouncedRefetch = () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => refetchAll(), 2000);
    };
    
    const accountFilter = `account_id=eq.${currentUser.account_id}`;
    const channel = supabase
      .channel("dashboard-realtime")
      .on("postgres_changes", { event: "*", schema: "public", table: "clients", filter: accountFilter }, debouncedRefetch)
      .on("postgres_changes", { event: "*", schema: "public", table: "client_contracts", filter: accountFilter }, debouncedRefetch)
      .subscribe();

    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      supabase.removeChannel(channel);
    };
  }, [refetchAll, currentUser?.account_id]);


  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-4 sm:space-y-6 animate-fade-in">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-foreground">Dashboard</h1>
          <p className="text-sm sm:text-base text-muted-foreground">Visão geral do seu negócio</p>
        </div>
        <div className="flex items-center gap-2">
          {canViewZappAnalytics(currentUser) && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("/roy-zapp?view=analytics")}
              title="Dashboard de Produtividade do ROY zAPP"
            >
              <BarChart3 className="h-4 w-4" />
              <span className="hidden sm:inline ml-2">Produtividade zAPP</span>
            </Button>
          )}
          <Button
            variant="outline"

            size="sm"
            onClick={() => setGestaoViewMode(prev => prev === "operacoes" ? "comercial" : "operacoes")}
            title={gestaoViewMode === "operacoes" ? "Mudar para visual Comercial" : "Mudar para visual Operações"}
          >
            {gestaoViewMode === "operacoes" ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
            <span className="hidden sm:inline ml-2">{gestaoViewMode === "operacoes" ? "Operações" : "Comercial"}</span>
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setIsFocusMode(true)}
            title="Modo Foco (ideal para TV)"
          >
            <Maximize2 className="h-4 w-4" />
            <span className="hidden sm:inline ml-2">Modo Foco</span>
          </Button>
          <Button variant="outline" size="sm" onClick={refetchAll} disabled={loading}>
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            <span className="hidden sm:inline ml-2">Atualizar</span>
          </Button>
          <Button asChild size="sm">
            <Link to="/clients/new">
              <Plus className="h-4 w-4" />
              <span className="hidden xs:inline ml-2">Novo Cliente</span>
            </Link>
          </Button>
        </div>
      </div>

      {/* Tabs */}
      <Tabs value={dashboardTab} onValueChange={setDashboardTab} className="space-y-4 sm:space-y-6">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between lg:gap-4">
          <TabsList className="grid w-full grid-cols-3 max-w-md sm:max-w-lg h-9 sm:h-10">
            <TabsTrigger value="gestao" className="gap-1.5 text-xs sm:text-sm">
              <Settings2 className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              <span>Gestão</span>
            </TabsTrigger>
            <TabsTrigger value="cx" className="gap-1.5 text-xs sm:text-sm">
              <Heart className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              <span>CX</span>
            </TabsTrigger>
            <TabsTrigger value="mapa" className="gap-1.5 text-xs sm:text-sm">
              <MapPin className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              <span>Mapa</span>
            </TabsTrigger>
          </TabsList>

          {/* Filters - aligned with tabs (hidden on Mapa which has its own filters) */}
          {dashboardTab !== "mapa" && (
          <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto lg:min-w-0 lg:flex-1 lg:justify-end overflow-x-auto pb-1 scrollbar-thin">
            <div className="flex items-center gap-1.5 text-muted-foreground flex-shrink-0">
              <Filter className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              <span className="text-xs sm:text-sm font-medium hidden xs:inline">Filtros:</span>
            </div>
            <Select value={gestaoProductFilter} onValueChange={setGestaoProductFilter}>
              <SelectTrigger className="w-[150px] sm:w-[190px] h-8 sm:h-9 text-xs sm:text-sm flex-shrink-0">
                <SelectValue placeholder="Produtos" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos os produtos</SelectItem>
                {productGroups.map((product) => (
                  <SelectItem key={product.id} value={product.id}>
                    {product.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={gestaoEducationFilter} onValueChange={setGestaoEducationFilter}>
              <SelectTrigger className="w-[150px] sm:w-[190px] h-8 sm:h-9 text-xs sm:text-sm flex-shrink-0">
                <SelectValue placeholder="Formação" />
              </SelectTrigger>
              <SelectContent className="max-h-[320px]">
                <SelectItem value="all">Todas as formações</SelectItem>
                {educationOptions.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {`${option.label} (${option.count})`}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={gestaoUsageFilter} onValueChange={(v) => setGestaoUsageFilter(v as ClinicUsageFilter)}>
              <SelectTrigger className="w-[150px] sm:w-[210px] h-8 sm:h-9 text-xs sm:text-sm flex-shrink-0" aria-label="Uso do Clínica Ryka">
                <SelectValue placeholder="Uso do Clínica Ryka" />
              </SelectTrigger>
              <SelectContent>
                {CLINIC_USAGE_FILTERS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.value === "all" ? "Uso do Clínica Ryka: todas" : option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select 
              value={gestaoPeriodFilter} 
              onValueChange={(value) => {
                setGestaoPeriodFilter(value);
                if (value === "custom") {
                  setGestaoDatePickerOpen(true);
                }
              }}
            >
              <SelectTrigger className="w-[120px] sm:w-[150px] h-8 sm:h-9 text-xs sm:text-sm flex-shrink-0">
                <SelectValue placeholder="Período" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="7">Últimos 7 dias</SelectItem>
                <SelectItem value="month">Este mês</SelectItem>
                <SelectItem value="3">Últimos 3 meses</SelectItem>
                <SelectItem value="6">Últimos 6 meses</SelectItem>
                <SelectItem value="12">Últimos 12 meses</SelectItem>
                <SelectItem value="year">Este ano</SelectItem>
                <SelectItem value="all">Todo o período</SelectItem>
                <SelectItem value="custom">Personalizado</SelectItem>
              </SelectContent>
            </Select>
            {gestaoViewMode === "operacoes" && (
              <Select value={gestaoExitTypeFilter} onValueChange={(v) => setGestaoExitTypeFilter(v as any)}>
                <SelectTrigger className="w-[140px] sm:w-[170px] h-8 sm:h-9 text-xs sm:text-sm flex-shrink-0">
                  <SelectValue placeholder="Tipo de saída" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Cancel. + Encerr.</SelectItem>
                  <SelectItem value="cancelled">Só cancelamentos</SelectItem>
                  <SelectItem value="ended">Só encerramentos</SelectItem>
                </SelectContent>
              </Select>
            )}
            {gestaoViewMode === "operacoes" && (
              <Button
                variant="outline"
                size="sm"
                className="h-8 sm:h-9 text-xs sm:text-sm flex-shrink-0"
                onClick={() => navigate("/contracts?status=active")}
              >
                Contratos ativos
                {typeof shownActiveClients === "number" && (
                  <Badge variant="secondary" className="ml-2">{shownActiveClients}</Badge>
                )}
              </Button>
            )}
            {gestaoPeriodFilter === "custom" && (
              <Popover open={gestaoDatePickerOpen} onOpenChange={setGestaoDatePickerOpen}>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-9 justify-start text-left font-normal"
                  >
                    <Calendar className="mr-2 h-4 w-4" />
                    {gestaoCustomDateRange?.from ? (
                      gestaoCustomDateRange.to ? (
                        <>
                          {format(gestaoCustomDateRange.from, "dd/MM", { locale: ptBR })} -{" "}
                          {format(gestaoCustomDateRange.to, "dd/MM", { locale: ptBR })}
                        </>
                      ) : (
                        format(gestaoCustomDateRange.from, "dd/MM/yy", { locale: ptBR })
                      )
                    ) : (
                      <span className="text-muted-foreground">Período</span>
                    )}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="end">
                  <CalendarComponent
                    initialFocus
                    mode="range"
                    defaultMonth={gestaoCustomDateRange?.from}
                    selected={gestaoCustomDateRange}
                    onSelect={setGestaoCustomDateRange}
                    numberOfMonths={2}
                    locale={ptBR}
                    className="pointer-events-auto"
                  />
                </PopoverContent>
              </Popover>
            )}
            {(gestaoProductFilter !== "all" || gestaoPeriodFilter !== "year" || gestaoCustomDateRange || gestaoEducationFilter !== EDUCATION_ALL || gestaoUsageFilter !== "all") && (
              <Button 
                variant="ghost" 
                size="sm"
                onClick={() => {
                  setGestaoProductFilter("all");
                  setGestaoPeriodFilter("year");
                  setGestaoCustomDateRange(undefined);
                  setGestaoEducationFilter(EDUCATION_ALL);
                  setGestaoUsageFilter("all");
                }}
                className="h-9 text-muted-foreground hover:text-foreground"
              >
                Limpar
              </Button>
            )}
          </div>
          )}
        </div>


        <TabsContent value="cx" className="space-y-6">
          {/* CX Stats Card */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <Card className="shadow-card">
              <CardContent className="p-5">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-muted-foreground">Momentos CX Próximos</p>
                    <p className="text-3xl font-bold text-primary">{filteredUpcomingEvents.length}</p>
                  </div>
                  <div className="h-12 w-12 rounded-full bg-primary/10 flex items-center justify-center">
                    <Bell className="h-6 w-6 text-primary" />
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card className="shadow-card">
              <CardContent className="p-5">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-muted-foreground">Aniversários</p>
                    <p className="text-3xl font-bold text-foreground">
                      {filteredUpcomingEvents.filter(e => e.event_type === "birthday").length}
                    </p>
                  </div>
                  <div className="h-12 w-12 rounded-full bg-pink-500/10 flex items-center justify-center">
                    <Cake className="h-6 w-6 text-pink-500" />
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card className="shadow-card">
              <CardContent className="p-5">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-muted-foreground">Detectados por IA</p>
                    <p className="text-3xl font-bold text-foreground">
                      {filteredUpcomingEvents.filter(e => e.source === "ai_detected").length}
                    </p>
                  </div>
                  <div className="h-12 w-12 rounded-full bg-violet-500/10 flex items-center justify-center">
                    <Sparkles className="h-6 w-6 text-violet-500" />
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>


          {/* Upcoming Life Events */}
          <Card className="shadow-card">
              <CardHeader>
                <div className="flex items-center gap-2">
                  <Bell className="h-5 w-5 text-primary" />
                  <CardTitle className="text-base">Próximos Momentos CX</CardTitle>
                </div>
                <CardDescription>Eventos importantes dos próximos 30 dias</CardDescription>
              </CardHeader>
              <CardContent>
                {filteredUpcomingEvents.length === 0 ? (
                  <p className="text-sm text-muted-foreground text-center py-4">
                    Nenhum momento CX próximo. Cadastre aniversários e datas importantes dos seus clientes!
                  </p>
                ) : (
                  <div className="space-y-3 max-h-[400px] overflow-y-auto pr-2">
                    {filteredUpcomingEvents.map((event: any) => {
                      const Icon = EVENT_TYPE_ICONS[event.event_type] || Calendar;
                      return (
                        <Link
                          key={event.id}
                          to={`/clients/${event.client_id}`}
                          className="flex items-center gap-3 p-3 rounded-lg hover:bg-muted transition-colors"
                        >
                          <div className="p-2 rounded-lg bg-primary/10">
                            <Icon className="h-4 w-4 text-primary" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="font-medium text-sm truncate">{event.title}</p>
                            <p className="text-xs text-muted-foreground">{event.client_name}</p>
                            {event.nextDate && (
                              <p className="text-xs text-muted-foreground">
                                {format(event.nextDate, "dd 'de' MMMM", { locale: ptBR })}
                              </p>
                            )}
                          </div>
                          <div className="flex items-center gap-2 flex-shrink-0">
                            {event.source === "ai_detected" && (
                              <Badge variant="outline" className="gap-1 text-xs border-primary/50 text-primary">
                                <Sparkles className="h-3 w-3" />
                                IA
                              </Badge>
                            )}
                            <Badge variant={event.daysUntil === 0 ? "default" : event.daysUntil <= 7 ? "secondary" : "outline"}>
                              {event.daysUntil === 0 ? "Hoje!" : event.daysUntil === 1 ? "Amanhã" : `${event.daysUntil} dias`}
                            </Badge>
                          </div>
                        </Link>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>

          {/* Live Participation Report */}

          {/* Group Engagement Report */}
          <div className="mt-6">
            <h3 className="text-lg font-semibold mb-4 flex items-center gap-2">
              <MessageSquare className="h-5 w-5 text-primary" />
              Engajamento em Grupos
            </h3>
            <GroupEngagementReport />
          </div>

          <OverdueClientsCard clientIds={educationClientIds} />

          {canViewOpsConsultantWorkload(currentUser?.email) && (
            <OperationsConsultantWorkloadCard />
          )}
        </TabsContent>


        {/* Gestão Tab */}
        <TabsContent value="gestao" className="space-y-6">
          {/* Faturamento combinado dos clientes */}
          <ClientsRevenueTotalCard
            accountId={currentUser?.account_id}
            clientIds={gestaoFilteredClients.map((c: any) => c.id)}
            totalClients={gestaoFilteredClients.length}
            productLabel={
              gestaoProductFilter === "all"
                ? undefined
                : productGroups.find((p) => p.id === gestaoProductFilter)?.name
            }
            periodFilter={gestaoPeriodFilter}
            customRange={gestaoCustomDateRange}
          />

          {/* Uso do Clínica Ryka × faturamento */}
          <ClinicUsageRevenueCard
            accountId={currentUser?.account_id}
            clients={gestaoFilteredClients as any}
            usageById={usageById}
            periodFilter={gestaoPeriodFilter}
            customRange={gestaoCustomDateRange}
          />

          {/* Clients per Product */}
          <Card className="shadow-card">
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Users className="h-5 w-5 text-primary" />
                Clientes por Produto
              </CardTitle>
              <CardDescription>Distribuição em tempo real · clique num produto para ver quem são</CardDescription>
            </CardHeader>
            <CardContent>
              {productsWithClients.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-4">
                  Nenhum produto com clientes ativos.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                  {productsWithClients.map((product) => {
                    const clientCount = educationScopedClients.filter((c: any) => clientInGroup(c.product_ids, product.memberIds)).length;
                    return (
                      <button
                        key={product.id}
                        type="button"
                        onClick={() => setProductClientsOpen(product)}
                        className="flex w-full items-center justify-between gap-3 p-4 rounded-lg border bg-card text-left transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <div className="flex items-center gap-3">
                          <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center">
                            <Target className="h-5 w-5 text-primary" />
                          </div>
                          <div>
                            <p className="font-medium text-sm">{product.name}</p>
                            <p className="text-xs text-muted-foreground">Clientes ativos</p>
                          </div>
                        </div>
                        <span className="text-2xl font-bold text-primary">{clientCount}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          <div className={`grid grid-cols-2 gap-2 sm:gap-3 sm:grid-cols-3 items-stretch ${gestaoViewMode === "operacoes" ? "md:grid-cols-4 xl:grid-cols-8" : "md:grid-cols-3"}`}>
            {/* Total de Clientes (oculto no modo operações) */}
            {gestaoViewMode !== "operacoes" && (
              <StatusMetricCard
                label="Total Clientes"
                value={shownTotalClients}
                icon={Users}
                accentClass="border-l-primary"
                valueClass="text-foreground"
                iconClass="text-primary"
                details={{
                  title: "Todos os clientes que já passaram pela carteira",
                  rows: [
                    { label: "Com contrato em vigor", value: shownActiveClients },
                    { label: "Com contrato vencido", value: shownExpiredClients },
                    { label: "Saíram no período", value: periodExitTotals.cancelamentos + periodExitTotals.encerramentos },
                  ],
                  footer: "Muda com a formação escolhida. O período e o produto não alteram este número.",
                }}
              />
            )}

            {/* Cadeira Dupla — vínculos com sync_data ativos (cada par conta como 1) */}
            <StatusMetricCard
              label="Cadeira Dupla"
              value={doubleChairCount ?? 0}
              icon={Link2}
              accentClass="border-l-pink-500"
              valueClass="text-pink-600"
              iconClass="text-pink-500"
              href="/dashboard/cadeira-dupla"
              details={{
                title: "Clientes que dividem o atendimento",
                lines: [
                  "Cada par de clientes ligados entre si conta como 1.",
                  "Serve para quem estuda junto, foi indicado ou é da mesma empresa.",
                ],
                footer: "Clique para abrir a lista completa.",
              }}
            />

            {/* Ativos */}
            <StatusMetricCard
              label="Ativos"
              value={shownActiveClients}
              icon={TrendingUp}
              accentClass="border-l-success"
              valueClass="text-success"
              iconClass="text-success"
              details={{
                title: "Clientes com contrato em vigor hoje",
                rows: activeProductRows,
                lines: ["Um cliente com dois produtos aparece nos dois."],
                footer: "Vencidos continuam aqui enquanto a renovação não é concluída. O período não muda este número.",
              }}
            />

            {/* Cancelamentos */}
            {showCancelamentos && (
              <StatusMetricCard
                label="Cancelamentos"
                value={periodExitTotals.cancelamentos}
                icon={AlertTriangle}
                accentClass="border-l-danger"
                valueClass="text-danger"
                iconClass="text-danger"
                onClick={showCancellationAnalytics ? () => setCancellationModalOpen(true) : undefined}
                details={{
                  title: "Contratos cancelados no período",
                  lines: [
                    "Contamos pelo mês em que o contrato foi cancelado.",
                    `Período: ${periodLabel.toLowerCase()}.`,
                    "Vale o recorte de formação e produto escolhido acima.",
                  ],
                  footer: showCancellationAnalytics
                    ? "Clique para abrir o relatório de cancelamentos."
                    : undefined,
                }}
              />
            )}

            {/* Encerramentos */}
            {showEncerramentos && (
              <StatusMetricCard
                label="Encerramentos"
                value={periodExitTotals.encerramentos}
                icon={TrendingDown}
                accentClass="border-l-warning"
                valueClass="text-warning"
                iconClass="text-warning"
                details={{
                  title: "Contratos encerrados no período",
                  lines: [
                    "Encerramento é o fim do contrato por distrato ou acordo.",
                    `Período: ${periodLabel.toLowerCase()}.`,
                    "Vale o recorte de formação e produto escolhido acima.",
                  ],
                }}
              />
            )}

            {/* Suspensos */}
            {gestaoViewMode === "operacoes" && (
              <StatusMetricCard
                label="Suspensos"
                value={periodExitTotals.suspensos}
                icon={Minus}
                accentClass="border-l-amber-500"
                valueClass="text-warning"
                iconClass="text-warning"
                details={{
                  title: "Contratos suspensos temporariamente",
                  lines: [
                    "O cliente pausa o atendimento e volta sem fazer um novo contrato.",
                    `Período: ${periodLabel.toLowerCase()}.`,
                  ],
                }}
              />
            )}

            {/* Pausados */}
            {gestaoViewMode === "operacoes" && (
              <StatusMetricCard
                label="Pausados"
                value={periodExitTotals.pausados}
                icon={Minus}
                accentClass="border-l-sky-500"
                valueClass="text-info"
                iconClass="text-info"
                details={{
                  title: "Contratos pausados",
                  lines: [
                    "O atendimento está parado por pedido do cliente, mas o contrato continua valendo.",
                    `Período: ${periodLabel.toLowerCase()}.`,
                  ],
                }}
              />
            )}

            {/* Vencidos (active + end_date < today) */}
            <StatusMetricCard
              label="Vencidos"
              value={shownExpiredClients}
              icon={Clock}
              accentClass="border-l-orange-500"
              valueClass="text-warning"
              iconClass="text-warning"
              details={{
                title: "Contratos ativos com a data de término já passada",
                lines: [
                  "Eles continuam contando em Ativos enquanto a renovação não é resolvida.",
                ],
                footer: "Contado na data de hoje; o filtro de período não muda este número.",
              }}
            />

            {/* Tempo Ganho → Onboarding */}
            {gestaoViewMode === "operacoes" && (
              <WonToOnboardingCard accountId={currentUser?.account_id} monthsBack={6} clientIds={educationClientIds} />
            )}
           </div>

          <ClientListDialog
            open={!!productClientsOpen}
            onOpenChange={(o) => !o && setProductClientsOpen(null)}
            title={productClientsOpen?.name ?? ""}
            description={`${productClientRows.length} cliente(s) com contrato ativo neste produto`}
            clients={productClientRows}
            metaById={educationById}
            metaFallback="Sem formação"
            icon={Target}
          />

          <ClientsByEducationChart
            clients={productScopedClients as any}
            educationById={educationById}
            metaById={productNameById}
            activeClientIds={periodActiveClientIdsForEducation}
            highlightValue={gestaoEducationFilter === EDUCATION_ALL ? undefined : gestaoEducationFilter}
            shortPeriod={educationPeriodShort}
            periodLabel={gestaoPeriodFilter === "custom" ? undefined : periodLabel}
          />

          <ClientsByPracticeAreaChart
            clients={productScopedClients as any}
            nicheById={nicheById}
            metaById={productNameById}
            activeClientIds={periodActiveClientIdsForEducation}
            shortPeriod={educationPeriodShort}
            periodLabel={gestaoPeriodFilter === "custom" ? undefined : periodLabel}
          />



          {/* ⭐ Métricas Estrela de Operações: Churn & NPS */}
          {gestaoViewMode === "operacoes" && (() => {
            const CHURN_GOAL = dashboardGoals?.churn ?? 18;
            const RENEWAL_GOAL = dashboardGoals?.renewal ?? 40;
            const NPS_GOAL = dashboardGoals?.nps ?? 80;
            const churnRate = churnMetrics.rate;
            const churnTone = churnRate <= CHURN_GOAL ? "success" : churnRate <= CHURN_GOAL * 1.25 ? "warning" : "danger";
            const churnColor = churnTone === "success" ? "text-success" : churnTone === "warning" ? "text-warning" : "text-danger";
            const churnBorder = churnTone === "success" ? "border-l-success" : churnTone === "warning" ? "border-l-warning" : "border-l-danger";
            const churnBg = churnTone === "success" ? "bg-success/10" : churnTone === "warning" ? "bg-warning/10" : "bg-danger/10";

            const nps = npsData?.nps ?? 0;
            const npsTone = nps >= 50 ? "success" : nps >= 0 ? "warning" : "danger";
            const npsColor = npsTone === "success" ? "text-success" : npsTone === "warning" ? "text-warning" : "text-danger";
            const npsBorder = npsTone === "success" ? "border-l-success" : npsTone === "warning" ? "border-l-warning" : "border-l-danger";
            const npsBg = npsTone === "success" ? "bg-success/10" : npsTone === "warning" ? "bg-warning/10" : "bg-danger/10";

            const renewalRate = renewalData?.rate ?? 0;
            const hasRenewalData = (renewalData?.total ?? 0) > 0;
            const renewalTone = !hasRenewalData
              ? "neutral"
              : renewalRate >= RENEWAL_GOAL ? "success" : renewalRate >= RENEWAL_GOAL * 0.75 ? "warning" : "danger";
            const renewalColor = renewalTone === "success" ? "text-success" : renewalTone === "warning" ? "text-warning" : renewalTone === "danger" ? "text-danger" : "text-muted-foreground";
            const renewalBorder = renewalTone === "success" ? "border-l-success" : renewalTone === "warning" ? "border-l-warning" : renewalTone === "danger" ? "border-l-danger" : "border-l-muted";
            const renewalBg = renewalTone === "success" ? "bg-success/10" : renewalTone === "warning" ? "bg-warning/10" : renewalTone === "danger" ? "bg-danger/10" : "bg-muted";


            return (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <Card className={`shadow-card border-l-4 ${churnBorder} relative overflow-hidden`}>
                  <CardContent className="p-5">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Star className="h-4 w-4 text-warning fill-amber-500" />
                        <p className="text-sm font-medium text-muted-foreground">Churn (período)</p>
                      </div>
                      <div className={`h-12 w-12 rounded-full ${churnBg} flex items-center justify-center`}>
                        <TrendingDown className={`h-6 w-6 ${churnColor}`} />
                      </div>
                    </div>
                    <div className="flex items-end justify-between gap-2 mt-2">
                      <p className={`text-5xl font-bold leading-none ${churnColor}`}>{churnRate.toFixed(1)}%</p>
                      <div className={`text-right rounded-md px-2.5 py-1.5 ${churnBg}`}>
                        <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">Meta</p>
                        <EditableGoal
                          accountId={currentUser?.account_id}
                          field="dashboard_churn_goal"
                          value={CHURN_GOAL}
                          prefix="≤"
                          suffix="%"
                          textClassName={`text-lg font-bold leading-none ${churnColor}`}
                        />
                      </div>
                    </div>
                    <div className="flex items-center justify-between mt-3 text-xs">
                      <span className="text-muted-foreground">
                        {churnMetrics.cancelamentos} cancel. / {churnMetrics.activeBase} ativos no início do período
                      </span>
                      <span className={`font-semibold ${churnColor}`}>
                        {churnRate <= CHURN_GOAL
                          ? `${(CHURN_GOAL - churnRate).toFixed(1)}pp abaixo da meta`
                          : `${(churnRate - CHURN_GOAL).toFixed(1)}pp acima da meta`}
                      </span>
                    </div>
                    <div className="mt-2 w-full bg-muted rounded-full h-2 overflow-hidden relative">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          churnTone === "success" ? "bg-success" : churnTone === "warning" ? "bg-warning" : "bg-danger"
                        }`}
                        style={{ width: `${Math.min(100, (churnRate / (CHURN_GOAL * 1.5)) * 100)}%` }}
                      />
                      <div
                        className="absolute top-0 h-full w-0.5 bg-foreground/60"
                        style={{ left: `${(CHURN_GOAL / (CHURN_GOAL * 1.5)) * 100}%` }}
                        title={`Meta: ${CHURN_GOAL}%`}
                      />
                    </div>
                  </CardContent>
                </Card>

                <Card className={`shadow-card border-l-4 ${renewalBorder} relative overflow-hidden`}>
                  <CardContent className="p-5">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Star className="h-4 w-4 text-warning fill-amber-500" />
                        <p className="text-sm font-medium text-muted-foreground">Taxa de Renovação</p>
                      </div>
                      <div className={`h-12 w-12 rounded-full ${renewalBg} flex items-center justify-center`}>
                        <RefreshCw className={`h-6 w-6 ${renewalColor}`} />
                      </div>
                    </div>
                    <div className="flex items-end justify-between gap-2 mt-2">
                      {hasRenewalData ? (
                        <p className={`text-5xl font-bold leading-none ${renewalColor}`}>{renewalRate.toFixed(1)}%</p>
                      ) : (
                        <p className="text-2xl font-semibold leading-tight text-muted-foreground">Sem dados no período</p>
                      )}
                      <div className={`text-right rounded-md px-2.5 py-1.5 ${renewalBg}`}>
                        <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">Meta</p>
                        <EditableGoal
                          accountId={currentUser?.account_id}
                          field="dashboard_renewal_goal"
                          value={RENEWAL_GOAL}
                          prefix="≥"
                          suffix="%"
                          textClassName={`text-lg font-bold leading-none ${renewalColor}`}
                        />
                      </div>
                    </div>
                    <div className="flex items-center justify-between mt-3 text-xs">
                      <span className="text-muted-foreground">
                        {hasRenewalData
                          ? `${renewalData?.renewed ?? 0} renov. / ${renewalData?.total ?? 0} contratos vencendo no período${renewalData?.lost ? ` · ${renewalData.lost} perd.` : ""}${renewalData?.pending ? ` · ${renewalData.pending} em aberto` : ""}${renewalData?.fallback ? " (parte inferida por contrato sucessor)" : ""}`
                          : "Nenhum contrato com vencimento no período selecionado"}

                      </span>
                      {hasRenewalData && (
                        <span className={`font-semibold ${renewalColor}`}>
                          {renewalRate >= RENEWAL_GOAL
                            ? `${(renewalRate - RENEWAL_GOAL).toFixed(1)}pp acima da meta`
                            : `${(RENEWAL_GOAL - renewalRate).toFixed(1)}pp abaixo da meta`}
                        </span>
                      )}
                    </div>
                    <div className="mt-2 w-full bg-muted rounded-full h-2 overflow-hidden relative">
                      {hasRenewalData && (
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${
                            renewalTone === "success" ? "bg-success" : renewalTone === "warning" ? "bg-warning" : "bg-danger"
                          }`}
                          style={{ width: `${Math.min(100, renewalRate)}%` }}
                        />
                      )}
                      <div
                        className="absolute top-0 h-full w-0.5 bg-foreground/60"
                        style={{ left: `${RENEWAL_GOAL}%` }}
                        title={`Meta: ${RENEWAL_GOAL}%`}
                      />
                    </div>

                  </CardContent>
                </Card>

                <Card className="shadow-card border-l-4 border-l-muted relative overflow-hidden">
                  <CardContent className="p-5">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Star className="h-4 w-4 text-warning fill-amber-500" />
                        <p className="text-sm font-medium text-muted-foreground">NPS</p>
                      </div>
                      <div className="h-12 w-12 rounded-full bg-muted flex items-center justify-center">
                        <Heart className="h-6 w-6 text-muted-foreground" />
                      </div>
                    </div>
                    <div className="flex items-end justify-between gap-2 mt-2">
                      <p className="text-5xl font-bold leading-none text-muted-foreground">0</p>
                      <div className="text-right rounded-md px-2.5 py-1.5 bg-muted">
                        <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">Meta</p>
                        <EditableGoal
                          accountId={currentUser?.account_id}
                          field="dashboard_nps_goal"
                          value={NPS_GOAL}
                          prefix="≥"
                          textClassName="text-lg font-bold leading-none text-foreground"
                        />
                      </div>
                    </div>
                    <div className="flex items-center justify-between mt-3 text-xs">
                      <span className="text-muted-foreground">Ainda não medido</span>
                      <span className="font-semibold text-muted-foreground">—</span>
                    </div>
                    <div className="mt-2 w-full bg-muted rounded-full h-2 overflow-hidden relative">
                      <div className="h-full rounded-full bg-muted-foreground/30" style={{ width: `0%` }} />
                      <div
                        className="absolute top-0 h-full w-0.5 bg-foreground/60"
                        style={{ left: `${((NPS_GOAL + 100) / 2)}%` }}
                        title={`Meta: ${NPS_GOAL}`}
                      />
                    </div>
                  </CardContent>
                </Card>
              </div>
            );
          })()}

          <ChurnRenewalBySegmentChart
            accountId={currentUser?.account_id}
            periodStart={gestaoPeriodRange.periodStart}
            periodEnd={gestaoPeriodRange.periodEnd}
            clientIds={educationClientIds}
          />



          {/* Comparecimento no último evento presencial (largura total) */}
          {gestaoViewMode === "operacoes" && <LastEventAttendanceCard clientIds={educationClientIds} />}

          {/* Historical Chart */}
          <Card className="shadow-card overflow-hidden">
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="text-lg flex items-center gap-2">
                    <div className="h-8 w-8 rounded-lg bg-primary/10 flex items-center justify-center">
                      <BarChart3 className="h-4 w-4 text-primary" />
                    </div>
                    Evolução Mensal
                  </CardTitle>
                  <CardDescription className="mt-1">{gestaoViewMode === "operacoes" ? `Novos, cancelamentos, encerramentos, suspensos e pausados — ${periodLabel.toLowerCase()}` : `Novos contratos — ${periodLabel.toLowerCase()}`}</CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent className="pt-0">
              {!hasMonthlyData ? (
                <DashboardChartEmptyState
                  icon={BarChart3}
                  description="Nenhuma movimentação de contratos foi registrada nos meses do período selecionado."
                  periodStart={gestaoPeriodRange.periodStart}
                  periodEnd={gestaoPeriodRange.periodEnd}
                  sources={monthlyChartSources}
                  className="min-h-[250px] sm:min-h-[320px]"
                />
              ) : (
              <ChartContainer config={chartConfig} className="h-[250px] sm:h-[320px] w-full">
                <BarChart 
                  data={monthlyChartData} 
                  margin={{ top: 20, right: 20, left: 0, bottom: 5 }}
                  barCategoryGap="20%"
                >
                  <defs>
                    <linearGradient id="novosGradient" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="hsl(142 76% 46%)" stopOpacity={1} />
                      <stop offset="100%" stopColor="hsl(142 76% 36%)" stopOpacity={0.8} />
                    </linearGradient>
                    <linearGradient id="cancelamentosGradient" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="hsl(0 84% 60%)" stopOpacity={1} />
                      <stop offset="100%" stopColor="hsl(0 84% 50%)" stopOpacity={0.8} />
                    </linearGradient>
                    <linearGradient id="encerramentosGradient" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="hsl(25 95% 53%)" stopOpacity={1} />
                      <stop offset="100%" stopColor="hsl(25 95% 43%)" stopOpacity={0.8} />
                    </linearGradient>
                    <linearGradient id="suspensosGradient" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="hsl(38 92% 50%)" stopOpacity={1} />
                      <stop offset="100%" stopColor="hsl(38 92% 40%)" stopOpacity={0.8} />
                    </linearGradient>
                    <linearGradient id="pausadosGradient" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="hsl(200 80% 50%)" stopOpacity={1} />
                      <stop offset="100%" stopColor="hsl(200 80% 40%)" stopOpacity={0.8} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid 
                    vertical={false} 
                    stroke="hsl(var(--border))" 
                    strokeOpacity={0.5}
                  />
                  <XAxis 
                    dataKey="month" 
                    tickLine={false} 
                    axisLine={false} 
                    tick={{ fontSize: 12, fill: 'hsl(var(--muted-foreground))' }}
                    dy={10}
                  />
                  <YAxis 
                    tickLine={false} 
                    axisLine={false} 
                    tick={{ fontSize: 12, fill: 'hsl(var(--muted-foreground))' }}
                    allowDecimals={false}
                    dx={-5}
                  />
                  <ChartTooltip 
                    content={<ChartTooltipContent />} 
                    cursor={{ fill: 'hsl(var(--muted))', opacity: 0.3 }}
                  />
                  <Bar 
                    dataKey="novos" 
                    fill="url(#novosGradient)" 
                    radius={[6, 6, 0, 0]} 
                    name="Novos"
                    animationDuration={800}
                    animationEasing="ease-out"
                  />
                  {gestaoViewMode === "operacoes" && (
                    <>
                      {showCancelamentos && (
                      <Bar 
                        dataKey="cancelamentos" 
                        fill="url(#cancelamentosGradient)" 
                        radius={[6, 6, 0, 0]} 
                        name="Cancelamentos"
                        animationDuration={800}
                        animationEasing="ease-out"
                      />
                      )}
                      {showEncerramentos && (
                      <Bar 
                        dataKey="encerramentos" 
                        fill="url(#encerramentosGradient)" 
                        radius={[6, 6, 0, 0]} 
                        name="Encerramentos"
                        animationDuration={800}
                        animationEasing="ease-out"
                      />
                      )}
                      <Bar 
                        dataKey="suspensos" 
                        fill="url(#suspensosGradient)" 
                        radius={[6, 6, 0, 0]} 
                        name="Suspensos"
                        animationDuration={800}
                        animationEasing="ease-out"
                      />
                      <Bar 
                        dataKey="pausados" 
                        fill="url(#pausadosGradient)" 
                        radius={[6, 6, 0, 0]} 
                        name="Pausados"
                        animationDuration={800}
                        animationEasing="ease-out"
                      />
                    </>
                  )}
                  <Legend 
                    wrapperStyle={{ paddingTop: 20 }}
                    iconType="circle"
                    iconSize={8}
                    formatter={(value) => <span className="text-sm text-muted-foreground ml-1">{value}</span>}
                  />
                </BarChart>
              </ChartContainer>
              )}

            </CardContent>
          </Card>

          {/* Retention & Financial Loss Row */}
          {gestaoViewMode === "operacoes" && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Taxa de Retenção */}
              <Card className="shadow-card">
                <CardContent className="p-5">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-medium text-muted-foreground">Taxa de Retenção</p>
                      <p className="text-3xl font-bold text-foreground">{retentionMetrics.rate}%</p>
                      <p className="text-xs text-muted-foreground mt-1">
                        {retentionMetrics.novos} novos · {retentionMetrics.cancelamentos} cancelamentos (período)
                      </p>
                    </div>
                    <div className="h-12 w-12 rounded-full bg-primary/10 flex items-center justify-center">
                      <TrendingUp className="h-6 w-6 text-primary" />
                    </div>
                  </div>
                  {/* Visual indicator */}
                  <div className="mt-3 w-full bg-muted rounded-full h-2 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${
                        retentionMetrics.rate >= 90 ? "bg-success" : retentionMetrics.rate >= 70 ? "bg-warning" : "bg-danger"
                      }`}
                      style={{ width: `${retentionMetrics.rate}%` }}
                    />
                  </div>
                </CardContent>
              </Card>

              {/* Valor Perdido */}
              <Card
                className="shadow-card cursor-pointer hover:shadow-lg hover:border-danger/40 transition-all group"
                onClick={() => setLostValueModalOpen(true)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setLostValueModalOpen(true); } }}
              >
                <CardContent className="p-5">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-medium text-muted-foreground flex items-center gap-1.5">
                        Valor Perdido (período)
                        <span className="text-[10px] text-danger/70 group-hover:text-danger uppercase tracking-wider font-semibold">Ver detalhes →</span>
                      </p>
                      <p className="text-3xl font-bold text-danger">
                        {new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(lostFinancialValue.totalLost)}
                      </p>
                      <p className="text-xs text-muted-foreground mt-1">
                        {lostFinancialValue.count} contratos · Cancel.: {new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(lostFinancialValue.cancelledValue)} · Encerr.: {new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(lostFinancialValue.endedValue)}
                      </p>
                    </div>
                    <div className="h-12 w-12 rounded-full bg-danger/10 flex items-center justify-center group-hover:bg-danger/20 transition-colors">
                      <DollarSign className="h-6 w-6 text-danger" />
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>
          )}

        </TabsContent>

        {/* Contratos Tab */}
        <TabsContent value="contratos" className="space-y-6">
          <ContractsDashboard contracts={dashboardContracts} />
        </TabsContent>
        <TabsContent value="mapa" className="space-y-6">
          <DashboardMapTab />
        </TabsContent>
      </Tabs>

      {/* Focus Mode Overlay */}
      {isFocusMode && createPortal(
        <div ref={focusModeRef} className="fixed inset-0 z-[9999] bg-background overflow-auto">
          <div className="px-8 py-6 mx-auto max-w-[95vw]">
            {/* Header */}
            <div className="flex items-center justify-between mb-8">
              <h2 className="text-3xl font-bold">Dashboard Operacional</h2>
              <div className="flex items-center gap-3">
                <ZoomControls zoom={focusZoom} onZoomChange={setFocusZoom} />
                <Button
                  variant="outline"
                  size="icon"
                  onClick={toggleFullscreen}
                  title={isFullscreen ? "Sair da Tela Cheia" : "Tela Cheia"}
                >
                  {isFullscreen ? (
                    <Minimize2 className="h-5 w-5" />
                  ) : (
                    <Maximize2 className="h-5 w-5" />
                  )}
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => setIsFocusMode(false)}
                  className="hover:bg-muted"
                >
                  <X className="h-5 w-5" />
                </Button>
              </div>
            </div>

            <div style={{ zoom: focusZoom / 100 }}>
            {/* Clientes por Produto */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
              {productsWithClients.map((product) => {
                const clientCount = educationScopedClients.filter((c: any) => clientInGroup(c.product_ids, product.memberIds)).length;
                return (
                  <button
                    key={product.id}
                    type="button"
                    onClick={() => setProductClientsOpen(product)}
                    className="block w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                  <Card>
                    <CardContent className="p-8">
                      <div className="flex items-center gap-5">
                        <div className="p-4 rounded-xl bg-primary/10">
                          <Target className="h-8 w-8 text-primary" />
                        </div>
                        <div>
                          <p className="text-base text-muted-foreground">{product.name}</p>
                          <p className="text-4xl font-bold">{clientCount}</p>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                  </button>
                );
              })}
            </div>

            {/* Status Cards */}
            <div className={`grid grid-cols-2 sm:grid-cols-3 ${gestaoViewMode === "operacoes" ? "md:grid-cols-7" : "md:grid-cols-3"} gap-6 mb-8`}>
              {gestaoViewMode !== "operacoes" && (
              <Card className="border-l-4 border-l-primary">
                <CardContent className="p-6">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-medium text-muted-foreground">Total Clientes</p>
                      <p className="text-4xl font-bold">{shownTotalClients}</p>
                    </div>
                    <Users className="h-8 w-8 text-primary" />
                  </div>
                </CardContent>
              </Card>
              )}

              <Link to="/dashboard/cadeira-dupla" className="block">
                <Card className="border-l-4 border-l-pink-500 cursor-pointer hover:shadow-lg transition-shadow">
                  <CardContent className="p-6">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-sm font-medium text-muted-foreground">Cadeira Dupla</p>
                        <p className="text-4xl font-bold text-pink-600">{doubleChairCount ?? 0}</p>
                      </div>
                      <Link2 className="h-8 w-8 text-pink-500" />
                    </div>
                  </CardContent>
                </Card>
              </Link>


              <Card className="border-l-4 border-l-success">
                <CardContent className="p-6">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-medium text-muted-foreground">Ativos</p>
                      <p className="text-4xl font-bold text-success">{shownActiveClients}</p>
                    </div>
                    <TrendingUp className="h-8 w-8 text-success" />
                  </div>
                </CardContent>
              </Card>

              {showCancelamentos && (
              <Card className="border-l-4 border-l-destructive">
                <CardContent className="p-6">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-medium text-muted-foreground">Cancelamentos</p>
                      <p className="text-4xl font-bold text-destructive">{periodExitTotals.cancelamentos}</p>
                    </div>
                    <AlertTriangle className="h-8 w-8 text-destructive" />
                  </div>
                </CardContent>
              </Card>
              )}

              {showEncerramentos && (
              <Card className="border-l-4 border-l-warning">
                <CardContent className="p-6">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-medium text-muted-foreground">Encerramentos</p>
                      <p className="text-4xl font-bold text-warning">{periodExitTotals.encerramentos}</p>
                    </div>
                    <TrendingDown className="h-8 w-8 text-warning" />
                  </div>
                </CardContent>
              </Card>
              )}

              {gestaoViewMode === "operacoes" && (
              <Card className="border-l-4 border-l-amber-500">
                <CardContent className="p-6">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-medium text-muted-foreground">Suspensos</p>
                      <p className="text-4xl font-bold text-warning">{periodExitTotals.suspensos}</p>
                    </div>
                    <Minus className="h-8 w-8 text-warning" />
                  </div>
                </CardContent>
              </Card>
              )}

              {gestaoViewMode === "operacoes" && (
              <Card className="border-l-4 border-l-sky-500">
                <CardContent className="p-6">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-medium text-muted-foreground">Pausados</p>
                      <p className="text-4xl font-bold text-info">{periodExitTotals.pausados}</p>
                    </div>
                    <Minus className="h-8 w-8 text-info" />
                  </div>
                </CardContent>
              </Card>
              )}

              <Card className="border-l-4 border-l-orange-500">
                <CardContent className="p-6">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-medium text-muted-foreground">Vencidos</p>
                      <p className="text-4xl font-bold text-warning">{shownExpiredClients}</p>
                    </div>
                    <Clock className="h-8 w-8 text-warning" />
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Evolução Mensal Chart */}
            <Card className="mb-8">
              <CardHeader>
                <CardTitle className="text-xl flex items-center gap-2">
                  <BarChart3 className="h-6 w-6 text-primary" />
                  Evolução Mensal
                </CardTitle>
              </CardHeader>
              <CardContent>
                {!hasMonthlyData ? (
                  <DashboardChartEmptyState
                    icon={BarChart3}
                    description="Nenhuma movimentação de contratos foi registrada nos meses do período selecionado."
                    periodStart={gestaoPeriodRange.periodStart}
                    periodEnd={gestaoPeriodRange.periodEnd}
                    sources={monthlyChartSources}
                    className="min-h-[350px]"
                  />
                ) : (
                <ChartContainer config={chartConfig} className="h-[350px] w-full">
                  <BarChart data={monthlyChartData} margin={{ top: 20, right: 20, left: 0, bottom: 5 }} barCategoryGap="20%">
                    <defs>
                      <linearGradient id="focusNovosGradient" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="hsl(142 76% 46%)" stopOpacity={1} />
                        <stop offset="100%" stopColor="hsl(142 76% 36%)" stopOpacity={0.8} />
                      </linearGradient>
                      <linearGradient id="focusCancelamentosGradient" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="hsl(0 84% 60%)" stopOpacity={1} />
                        <stop offset="100%" stopColor="hsl(0 84% 50%)" stopOpacity={0.8} />
                      </linearGradient>
                      <linearGradient id="focusEncerramentosGradient" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="hsl(25 95% 53%)" stopOpacity={1} />
                        <stop offset="100%" stopColor="hsl(25 95% 43%)" stopOpacity={0.8} />
                      </linearGradient>
                      <linearGradient id="focusSuspensosGradient" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="hsl(38 92% 50%)" stopOpacity={1} />
                        <stop offset="100%" stopColor="hsl(38 92% 40%)" stopOpacity={0.8} />
                      </linearGradient>
                      <linearGradient id="focusPausadosGradient" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="hsl(200 80% 50%)" stopOpacity={1} />
                        <stop offset="100%" stopColor="hsl(200 80% 40%)" stopOpacity={0.8} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid vertical={false} stroke="hsl(var(--border))" strokeOpacity={0.5} />
                    <XAxis dataKey="month" tickLine={false} axisLine={false} tick={{ fontSize: 14, fill: 'hsl(var(--muted-foreground))' }} dy={10} />
                    <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 14, fill: 'hsl(var(--muted-foreground))' }} allowDecimals={false} />
                    <ChartTooltip content={<ChartTooltipContent />} cursor={{ fill: 'hsl(var(--muted))', opacity: 0.3 }} />
                    <Bar dataKey="novos" fill="url(#focusNovosGradient)" radius={[6, 6, 0, 0]} name="Novos" />
                    {gestaoViewMode === "operacoes" && (
                      <>
                        {showCancelamentos && <Bar dataKey="cancelamentos" fill="url(#focusCancelamentosGradient)" radius={[6, 6, 0, 0]} name="Cancelamentos" />}
                        {showEncerramentos && <Bar dataKey="encerramentos" fill="url(#focusEncerramentosGradient)" radius={[6, 6, 0, 0]} name="Encerramentos" />}
                        <Bar dataKey="suspensos" fill="url(#focusSuspensosGradient)" radius={[6, 6, 0, 0]} name="Suspensos" />
                        <Bar dataKey="pausados" fill="url(#focusPausadosGradient)" radius={[6, 6, 0, 0]} name="Pausados" />
                      </>
                    )}
                    <Legend wrapperStyle={{ paddingTop: 20 }} iconType="circle" iconSize={10} formatter={(value) => <span className="text-base text-muted-foreground ml-1">{value}</span>} />
                  </BarChart>
                </ChartContainer>
                )}

              </CardContent>
            </Card>

            {/* Focus Mode: Retention & Financial Loss */}
            {gestaoViewMode === "operacoes" && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
                <Card>
                  <CardContent className="p-6">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-sm font-medium text-muted-foreground">Taxa de Retenção</p>
                        <p className="text-4xl font-bold">{retentionMetrics.rate}%</p>
                        <p className="text-xs text-muted-foreground mt-1">
                          {retentionMetrics.novos} novos · {retentionMetrics.cancelamentos} cancel. (período)
                        </p>
                      </div>
                      <TrendingUp className="h-8 w-8 text-primary" />
                    </div>
                    <div className="mt-3 w-full bg-muted rounded-full h-2.5 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          retentionMetrics.rate >= 90 ? "bg-success" : retentionMetrics.rate >= 70 ? "bg-warning" : "bg-danger"
                        }`}
                        style={{ width: `${retentionMetrics.rate}%` }}
                      />
                    </div>
                  </CardContent>
                </Card>
                <Card
                  className="cursor-pointer hover:shadow-lg hover:border-danger/40 transition-all group"
                  onClick={() => setLostValueModalOpen(true)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setLostValueModalOpen(true); } }}
                >
                  <CardContent className="p-6">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-sm font-medium text-muted-foreground flex items-center gap-1.5">
                          Valor Perdido (período)
                          <span className="text-[10px] text-danger/70 group-hover:text-danger uppercase tracking-wider font-semibold">Ver detalhes →</span>
                        </p>
                        <p className="text-4xl font-bold text-danger">
                          {new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(lostFinancialValue.totalLost)}
                        </p>
                        <p className="text-xs text-muted-foreground mt-1">
                          {lostFinancialValue.count} contratos
                        </p>
                      </div>
                      <DollarSign className="h-8 w-8 text-danger" />
                    </div>
                  </CardContent>
                </Card>
              </div>
            )}

            </div>
          </div>
        </div>,
        document.body
      )}

      <LostValueBreakdownDialog
        open={lostValueModalOpen}
        onOpenChange={setLostValueModalOpen}
        contracts={lostContracts as any}
        clientsMap={clientNamesMap}
        productsMap={productsColorMap}
        totalLost={lostFinancialValue.totalLost}
        cancelledValue={lostFinancialValue.cancelledValue}
        endedValue={lostFinancialValue.endedValue}
        periodLabel={periodLabel}
      />

      {showCancellationAnalytics && (
        <CancellationAnalyticsModal 
          open={cancellationModalOpen} 
          onOpenChange={setCancellationModalOpen} 
        />
      )}
    </div>
  );
}
