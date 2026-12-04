import { visiblePeopleQuery } from "@/lib/peopleVisibility";
import { useState, useMemo, useCallback, useEffect, useRef } from "react";
import { usePersistedFilter } from "@/hooks/usePersistedFilter";
import { isManagementUser } from "@/lib/access/managementRoles";
import { parseLocalDate } from "@/lib/dateUtils";
import { Link, useNavigate } from "react-router-dom";
import { useQuery, useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getContactChannelLabel } from "@/lib/tasks/contactChannels";
import { ScrollArea } from "@/components/ui/scroll-area";
import { LoadingScreen } from "@/components/ui/loading-screen";
import { Skeleton } from "@/components/ui/skeleton";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Briefcase, ChevronDown } from "lucide-react";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { usePipelines } from "@/hooks/usePipelines";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Drawer, DrawerClose, DrawerContent, DrawerFooter, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MobileListGroup, MobileListRow, MobileIconButtonClass } from "@/components/mobile/MobileListGroup";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { 
  Plus, 
  Search, 
  ClipboardList,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  ListTodo,
  Filter,
  TrendingUp,
  ArrowUpDown,
  MoreVertical,
  Pencil,
  Trash2,
  Calendar,
  ArrowRight,
  XCircle,
  User2,
  List,
  LayoutGrid,
  Settings,
  MessageCircle,
  ChevronLeft,
  ChevronRight,
  Download,
  CalendarClock,
  MoreHorizontal,
  ListChecks,
  SlidersHorizontal,
  Check,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { TaskDialog } from "@/components/tasks/TaskDialog";
import { TaskKanban } from "@/components/tasks/TaskKanban";
import { TaskStatusManager } from "@/components/tasks/TaskStatusManager";
import { RulerQuickLaunchDialog } from "@/components/royzapp/ruler/RulerQuickLaunchDialog";
import { DealDetailSheet } from "@/components/sales/DealDetailSheet";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useTaskStatuses } from "@/hooks/useTaskStatuses";
import { useActivityTypes } from "@/hooks/useActivityTypes";
import { useDeals, Deal as FullDeal, DealStage } from "@/hooks/useDeals";
import { useZappNavigation } from "@/hooks/useZappNavigation";
import { useSector } from "@/contexts/SectorContext";
import { cn } from "@/lib/utils";
import { FilterBar, FilterItem } from "@/components/ui/filter-bar";
import { format, differenceInDays } from "date-fns";
import {
  buildSearchTasksRpcParams,
  buildSearchTasksCountsParams,
  fetchSearchTasksPage,
  fetchAllSearchTaskIds,
  exportTaskIds,
  fetchSearchTasksCounts,
  type TaskFilterInput,
} from "@/lib/tasks/searchTasksRpcParams";
import { fetchInBatches } from "@/lib/tasks/fetchInBatches";
import { withTaskRelations } from "@/lib/tasks/fetchTaskRelations";
import { mergeTaskPages, nextAutoLoadStep } from "@/lib/tasks/taskRelations";
import { useAutoLoadMore } from "@/hooks/useAutoLoadMore";
import { VirtualRows } from "@/components/tasks/VirtualRows";
import { TaskBulkBar } from "@/components/tasks/TaskBulkBar";
import { planTaskBulkAction, pruneTaskSelection, runTaskBulkSteps, type TaskBulkAction } from "@/lib/tasks/bulkTasks";
import { ptBR } from "date-fns/locale";

interface User {
  id: string;
  name: string;
  avatar_url: string | null;
  is_active?: boolean | null;
}

interface Client {
  id: string;
  full_name: string;
}

interface Deal {
  id: string;
  title: string;
  client_id: string | null;
  lead_id: string | null;
  contact_name: string | null;
  contact_phone: string | null;
  stage_id?: string | null;
  stage?: { id: string; name: string; color: string } | null;
  client?: { id: string; full_name: string; phone_e164: string } | null;
  lead?: { id: string; full_name: string; phone: string | null } | null;
}

interface Lead {
  id: string;
  full_name: string;
}

interface Task {
  id: string;
  title: string;
  description: string | null;
  status: "pending" | "in_progress" | "done" | "overdue" | "cancelled";
  priority: "low" | "medium" | "high" | "urgent";
  due_date: string | null;
  due_time: string | null;
  client_id: string | null;
  deal_id: string | null;
  lead_id: string | null;
  assigned_to: string | null;
  created_by: string | null;
  created_at: string;
  completed_at: string | null;
  meeting_url: string | null;
  meeting_platform: string | null;
  clients: Client | null;
  deals: Deal | null;
  leads: Lead | null;
  assigned_user: User | null;
  custom_status_id: string | null;
  contact_channel: string | null;
  activity_type?: {
    id: string;
    name: string;
    color: string | null;
    sector_id: string | null;
  } | null;
}

type SortOption = "priority" | "due_date" | "created_at" | "responsible" | "stage";
type SortDirection = "asc" | "desc";


/** Um bloco de tarefas já carregado. */
interface TasksPage {
  rows: Task[];
  /** Linhas lidas do servidor neste bloco (base do próximo deslocamento). */
  fetched: number;
  hasMore: boolean;
  totalFromSearch?: number;
}

// Sem busca: bloco do histórico lido por vez e quantos cartões o quadro revela
// a cada chegada ao fim. Com busca: resultados pedidos por bloco — a consulta
// de busca custa o mesmo para 50 ou 500 linhas, então cada chamada já traz um
// bloco grande e a rolagem dentro dele não volta ao servidor.
const LIST_CHUNK = 1000;
const REVEAL_STEP = 50;
const SEARCH_PAGE = 500;

/** Hidrata linhas completas na ordem dos ids, em lotes de 150, propagando erros. */
async function hydrateTasks(ids: string[]): Promise<Task[]> {
  if (ids.length === 0) return [];
  const base = await fetchInBatches<any>(ids, 150, async (batchIds) => {
    const { data, error } = await supabase.from("internal_tasks").select("*").in("id", batchIds);
    return { data: data as any[] | null, error };
  });
  const rows = (await withTaskRelations(base)) as unknown as Task[];
  const byId = new Map(rows.map((t) => [t.id, t]));
  return ids.map((id) => byId.get(id)).filter(Boolean) as Task[];
}

const PRIORITY_ORDER: Record<string, number> = {
  urgent: 0,
  high: 1,
  medium: 2,
  low: 3,
};

const PRIORITY_CONFIG = {
  urgent: { label: "Urgente", className: "bg-danger-soft text-danger-strong dark:bg-danger/30 dark:text-danger" },
  high: { label: "Alta", className: "bg-warning-soft text-warning-strong dark:bg-warning/30 dark:text-warning" },
  medium: { label: "Média", className: "bg-info-soft text-info-strong dark:bg-info/30 dark:text-info" },
  low: { label: "Baixa", className: "bg-muted text-muted-foreground" },
};

const STATUS_CONFIG = {
  pending: { label: "Pendente", icon: Clock, className: "bg-muted text-muted-foreground" },
  in_progress: { label: "Em andamento", icon: ArrowRight, className: "bg-info-soft text-info-strong dark:bg-info/30 dark:text-info" },
  done: { label: "Concluído", icon: CheckCircle2, className: "bg-success-soft text-success-strong dark:bg-success/30 dark:text-success" },
  overdue: { label: "Atrasado", icon: AlertTriangle, className: "bg-destructive/10 text-destructive" },
  cancelled: { label: "Cancelado", icon: XCircle, className: "bg-muted text-muted-foreground" },
};

type ViewMode = "list" | "kanban";

// Exportação de tarefas restrita a Jonathan, Maikol e Everton.
const TASKS_EXPORT_EMAILS = [
  "jonathanmarcato@anjosbusiness.com",
  "m.quintana@me.com",
  "coachevertonsantos@gmail.com",
  "anjosgroup.dados@anjosbusiness.com",
];


export default function Tasks() {
  const navigate = useNavigate();
  const { currentUser } = useCurrentUser();
  const { currentSector } = useSector();
  const isInVendasSector = currentSector?.id === "vendas";
  const { openZappConversation, loading: zappLoading, PinDialog, InstanceSelectorDialog } = useZappNavigation();
  const queryClient = useQueryClient();
  const [searchTerm, setSearchTerm] = useState("");
  const [filterUser, setFilterUser] = usePersistedFilter<string>("tasks", "filterUser", "all");
  // Quem não é gestor abre a tela em "Minhas tarefas" (pode trocar depois).
  const defaultedMineRef = useRef(false);
  useEffect(() => {
    if (defaultedMineRef.current || !currentUser) return;
    defaultedMineRef.current = true;
    if (!isManagementUser(currentUser as any) && filterUser === "all") setFilterUser("mine");
  }, [currentUser, filterUser, setFilterUser]);
  const [filterActivityType, setFilterActivityType] = usePersistedFilter<string>("tasks", "filterActivityType", "all");
  const [sortBy, setSortBy] = usePersistedFilter<SortOption>("tasks", "sortBy", "priority");
  const [sortDirection, setSortDirection] = usePersistedFilter<SortDirection>("tasks", "sortDirection", "asc");
  const [activeTab, setActiveTab] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>("list");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [initialStatus, setInitialStatus] = useState<Task["status"] | undefined>(undefined);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [taskToDelete, setTaskToDelete] = useState<Task | null>(null);
  const [statusManagerOpen, setStatusManagerOpen] = useState(false);
  const [rulerLaunchOpen, setRulerLaunchOpen] = useState(false);
  // Seleção de várias tarefas (lista): ações em grupo.
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedTaskIds, setSelectedTaskIds] = useState<Set<string>>(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const [filterDateStart, setFilterDateStart] = usePersistedFilter<string>("tasks", "filterDateStart", "");
  const [filterDateEnd, setFilterDateEnd] = usePersistedFilter<string>("tasks", "filterDateEnd", "");
  const [filterStage, setFilterStage] = usePersistedFilter<string>("tasks", "filterStage", "all");
  // Filtro por negociação (deal ou lead) para comparar tarefas com o pipeline
  const [filterLead, setFilterLead] = usePersistedFilter<string>("tasks", "filterLead", "all");
  const [leadFilterOpen, setLeadFilterOpen] = useState(false);
  // Apenas uma composição de filtros montada por vez (drawer <1024, FilterBar >=1024),
  // evitando dois Popovers de Negociação disputando foco com o mesmo estado.
  const [isLgViewport, setIsLgViewport] = useState(() => typeof window !== "undefined" && window.matchMedia("(min-width: 1024px)").matches);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const on = () => { setIsLgViewport(mq.matches); setLeadFilterOpen(false); };
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  const [followUpDealId, setFollowUpDealId] = useState<string | null>(null);
  const [selectedDealForDetail, setSelectedDealForDetail] = useState<FullDeal | null>(null);
  const [isDealDetailOpen, setIsDealDetailOpen] = useState(false);
  // Rolagem contínua: quantos cartões cada coluna do quadro mostra (cresce
  // sozinho ao chegar ao fim).
  const [kanbanLimit, setKanbanLimit] = useState(REVEAL_STEP);
  const [longestColumn, setLongestColumn] = useState(0);
  // Buscas automáticas seguidas sem a pessoa rolar (filtro com poucos resultados).
  const autoFetchesRef = useRef(0);
  const [autoPaused, setAutoPaused] = useState(false);
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [showSlowLoadMessage, setShowSlowLoadMessage] = useState(false);
  const [tasksFiltersOpen, setTasksFiltersOpen] = useState(false);
  const [showTaskIndicators, setShowTaskIndicators] = useState(false);
  const tasksFiltersBtnRef = useRef<HTMLButtonElement>(null);

  // Busca incremental: só consulta o servidor após o usuário parar de digitar.
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchTerm.trim()), 350);
    return () => clearTimeout(t);
  }, [searchTerm]);



  // Busca incremental: só consulta o servidor após o usuário parar de digitar.
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchTerm.trim()), 350);
    return () => clearTimeout(t);
  }, [searchTerm]);

  const serverSearch = debouncedSearch.length >= 2 ? debouncedSearch : "";



  const isHistoricalUserFilter = filterUser !== "all" && filterUser !== "mine";


  const handleUserFilterChange = useCallback((value: string) => {
    setFilterUser(value);

    // Ao consultar uma pessoa específica, a intenção é auditar todo o histórico
    // ligado a ela, independentemente dos demais filtros que ficaram persistidos.
    if (value !== "all" && value !== "mine") {
      setActiveTab(null);
      setFilterActivityType("all");
      setFilterDateStart("");
      setFilterDateEnd("");
      setFilterStage("all");
      setFilterLead("all");
      setSearchTerm("");
    }
  }, [setFilterUser, setFilterActivityType, setFilterDateStart, setFilterDateEnd, setFilterStage]);

  // Custom task statuses
  const { statuses: customStatuses, isLoading: statusesLoading } = useTaskStatuses();
  const statusesKey = customStatuses.map((s: any) => `${s.id}:${s.is_default ? 1 : 0}${s.is_completed_status ? 1 : 0}`).join(",");

  // RPC ligada ao cliente: passar `supabase.rpc` solto perde o `this` e a
  // chamada falha antes de sair para a rede (busca virava lista vazia).
  const tasksRpc = (fn: string, params: Record<string, unknown>) => (supabase.rpc as any)(fn, params);

  // Filtros da tela mapeados para o predicado do servidor (busca ativa).
  const buildFilterInput = (sectorActivityTypeIds: string[] | null, search: string): TaskFilterInput => ({
    accountId: currentUser?.account_id ?? "",
    search,
    sectorId: currentSector?.id ?? null,
    sectorActivityTypeIds,
    isHistoricalUserFilter,
    filterUser,
    currentUserId: currentUser?.id ?? null,
    activityType: filterActivityType,
    stage: filterStage,
    negotiation: filterLead,
    dateStart: filterDateStart,
    dateEnd: filterDateEnd,
    today: format(new Date(), "yyyy-MM-dd"),
    statuses: customStatuses as any,
  });
  const loadSectorActivityTypeIds = async (): Promise<string[] | null> => {
    if (!currentSector?.id) return null;
    const { data, error } = await supabase
      .from("activity_types")
      .select("id")
      .eq("sector_id", currentSector.id)
      .eq("is_active", true);
    if (error) throw error;
    return (data || []).map((t: any) => t.id);
  };
  
  // Deal stages and deal handlers for DealDetailSheet
  const { deals: allDeals, stages: dealStages, moveDeal, markAsWon, markAsLost, reopenDeal } = useDeals();
  const { pipelines: stagePipelines } = usePipelines();
  // Etapas agrupadas por funil, na ordem dos funis (Closer, SDR, ...) e das etapas.
  const stageGroups = useMemo(() => {
    const groups = stagePipelines.map((p) => ({
      id: p.id,
      name: p.name,
      stages: dealStages
        .filter((s: any) => s.pipeline_id === p.id)
        .sort((a, b) => a.display_order - b.display_order),
    }));
    const known = new Set(stagePipelines.map((p) => p.id));
    const others = dealStages.filter((s: any) => !known.has(s.pipeline_id));
    if (others.length) groups.push({ id: "__other", name: "Outros", stages: others });
    return groups.filter((g) => g.stages.length > 0);
  }, [stagePipelines, dealStages]);

  // Activity types for filtering - filtered by current sector
  const { activityTypes } = useActivityTypes(currentSector?.id);

  // No need to set default tab - "all" is the default

  // Fetch tasks with React Query
  // Carregamento em blocos: cada bloco novo é somado aos anteriores (nunca
  // baixa de novo o que já está na tela) e é pedido sozinho ao rolar até o fim.
  const {
    data: tasksPages,
    isLoading: loading,
    isFetching: fetchingAnyTasks,
    isFetchingNextPage: fetchingMoreTasks,
    hasNextPage: hasNextTasksPage,
    fetchNextPage: fetchMoreTasks,
    isPlaceholderData: showingPreviousTasks,
    error: tasksError,
    refetch: refetchTasks,
  } = useInfiniteQuery({
    queryKey: [
      "internal-tasks", filterUser, currentUser?.id, currentSector?.id, serverSearch,
      // Com busca, filtros/aba/ordem/modo são aplicados no servidor e entram na chave.
      serverSearch
        ? [viewMode, viewMode === "kanban" ? null : activeTab, filterActivityType, filterStage, filterLead,
           filterDateStart, filterDateEnd, sortBy, sortDirection, statusesKey]
        : null,
    ],
    initialPageParam: 0,
    getNextPageParam: (last: TasksPage, all: TasksPage[]) =>
      last.hasMore ? all.reduce((n, pg) => n + pg.fetched, 0) : undefined,
    queryFn: async ({ pageParam }): Promise<TasksPage> => {
      const offset = Number(pageParam) || 0;
      // First, get activity type IDs for the current sector to filter server-side
      let sectorActivityTypeIds: string[] | null = null;
      if (currentSector?.id) {
        const { data: sectorTypes } = await supabase
          .from("activity_types")
          .select("id")
          .eq("sector_id", currentSector.id)
          .eq("is_active", true);
        sectorActivityTypeIds = (sectorTypes || []).map(t => t.id);
      }

      // Texto de busca sanitizado (mantido apenas para log/depuração; a
      // sanitização de caracteres especiais do PostgREST não é mais
      // necessária na busca porque ela agora roda via RPC parametrizada).
      const safeSearch = serverSearch ? serverSearch.trim() : "";


      // Busca em lotes de IDs já filtrada no banco (RPC `search_tasks_page`),
      // trocando a antiga concatenação de até 50000 IDs de clients/leads/deals
      // num .or(...in...) por um predicado EXISTS feito dentro da função
      // (ver /tmp/mig_tasks.sql). Só usamos a RPC quando há termo de busca:
      // sem busca, o caminho atual (sector/user .or direto na tabela) já é
      // seguro e eficiente.
      if (safeSearch) {
        // Paginação 100% no servidor: cada bloco pede só as próximas linhas
        // (p_limit/p_offset); o total exato vem da mesma RPC (total_count).
        const isKanban = viewMode === "kanban";
        const rpcParams = buildSearchTasksRpcParams({
          ...buildFilterInput(sectorActivityTypeIds, safeSearch),
          // O Kanban mostra todas as colunas: não herda a aba da lista.
          tab: isKanban ? null : activeTab,
          sortBy,
          sortDirection,
          limit: SEARCH_PAGE,
          offset,
        });
        const { ids: pageIds, total } = await fetchSearchTasksPage(tasksRpc, rpcParams);

        const orderedRows = await hydrateTasks(pageIds);
        return {
          rows: orderedRows,
          fetched: pageIds.length,
          hasMore: pageIds.length > 0 && offset + pageIds.length < total,
          totalFromSearch: total,
        };
      }

      const buildQuery = () => {

        let q = supabase
          .from("internal_tasks")
          .select("*");

        // Sector filter (server-side). Inclui NULL para não perder tarefas
        // de leads criados via automação sem tipo de atividade definido.
        if (!isHistoricalUserFilter && sectorActivityTypeIds && sectorActivityTypeIds.length > 0) {
          q = q.or(
            `activity_type_id.in.(${sectorActivityTypeIds.join(",")}),activity_type_id.is.null`
          );
        }

        // User filter (server-side) para não estourar limites em contas grandes.
        if (filterUser === "mine" && currentUser?.id) {
          q = q.eq("assigned_to", currentUser.id);
        } else if (filterUser !== "all" && filterUser) {
          q = q.eq("assigned_to", filterUser);
        }

        return q;
      };

      // Um bloco por vez, na ordem de criação. Os vínculos (negócio, lead,
      // cliente, responsável, tipo) são lidos à parte, por id — embutidos na
      // consulta eles eram a parte lenta da tela.
      const { data, error } = await buildQuery()
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(offset, offset + LIST_CHUNK - 1);
      if (error) throw error;
      const chunk = (data || []) as any[];
      const rows = (await withTaskRelations(chunk)) as unknown as Task[];
      return { rows, fetched: chunk.length, hasMore: chunk.length === LIST_CHUNK };
    },
    staleTime: 30000,
    placeholderData: (prev) => prev,
  });

  const fetchingTasks = fetchingAnyTasks && !fetchingMoreTasks;
  const tasks = useMemo(() => mergeTaskPages(tasksPages?.pages ?? []), [tasksPages]);
  const hasMoreTasks = !!hasNextTasksPage;
  const totalFromSearch = tasksPages?.pages?.[tasksPages.pages.length - 1]?.totalFromSearch;

  // Total real de tarefas no histórico (mesmos filtros de servidor), só contagem.
  const { data: totalHistoryCountRaw } = useQuery({
    queryKey: ["internal-tasks-total", filterUser, currentUser?.id, currentSector?.id, serverSearch],
    enabled: !serverSearch,
    queryFn: async () => {
      let sectorActivityTypeIds: string[] = [];
      if (currentSector?.id) {
        const { data: sectorTypes } = await supabase
          .from("activity_types")
          .select("id")
          .eq("sector_id", currentSector.id)
          .eq("is_active", true);
        sectorActivityTypeIds = (sectorTypes || []).map((t: any) => t.id);
      }

      const safe = serverSearch ? serverSearch.trim() : "";

      let q = supabase.from("internal_tasks").select("id", { count: "exact", head: true });

      if (!isHistoricalUserFilter && sectorActivityTypeIds.length > 0) {
        q = q.or(`activity_type_id.in.(${sectorActivityTypeIds.join(",")}),activity_type_id.is.null`);
      }
      if (filterUser === "mine" && currentUser?.id) {
        q = q.eq("assigned_to", currentUser.id);
      } else if (filterUser !== "all" && filterUser) {
        q = q.eq("assigned_to", filterUser);
      }

      const { count, error } = await q;
      if (error) throw error;
      return count ?? 0;
    },
    staleTime: 60000,
  });

  // Com busca, o total vem da própria página (mesmo predicado, aba e filtros).
  const totalHistoryCount = serverSearch ? totalFromSearch : totalHistoryCountRaw;

  // Contagens por aba e indicadores com busca: mesmo predicado no servidor,
  // sobre todas as correspondências (não só a página carregada).
  const { data: searchCounts, error: searchCountsError, refetch: refetchSearchCounts } = useQuery({
    queryKey: ["internal-tasks-search-counts", currentUser?.account_id, currentSector?.id, serverSearch, filterUser,
      filterActivityType, filterStage, filterLead, filterDateStart, filterDateEnd, statusesKey],
    enabled: !!serverSearch && !!currentUser?.account_id && !statusesLoading,
    queryFn: async () => {
      const ids = await loadSectorActivityTypeIds();
      return fetchSearchTasksCounts(tasksRpc, buildSearchTasksCountsParams(buildFilterInput(ids, serverSearch)));
    },
    staleTime: 30000,
  });

  // IDs usados tanto nas abas quanto nas contagens exatas do histórico.
  const completedStatusIdsServer = useMemo(
    () => customStatuses.filter((s: any) => s.is_completed_status).map((s: any) => s.id),
    [customStatuses]
  );

  // Sem filtros, os cards devem representar a conta inteira e nunca o lote
  // paginado de 1.000 linhas. A consulta só inicia depois que conta e status
  // estiverem hidratados, evitando números intermediários durante o reload.
  const { data: accountTaskTotals } = useQuery({
    queryKey: [
      "internal-tasks-account-kpis",
      currentUser?.account_id,
      completedStatusIdsServer.join(","),
    ],
    queryFn: async () => {
      if (!currentUser?.account_id) return null;

      const completedFilter = completedStatusIdsServer.length > 0
        ? `completed_at.not.is.null,custom_status_id.in.(${completedStatusIdsServer.join(",")})`
        : "completed_at.not.is.null";
      const incompleteStatusFilter = completedStatusIdsServer.length > 0
        ? `custom_status_id.is.null,custom_status_id.not.in.(${completedStatusIdsServer.join(",")})`
        : "custom_status_id.is.null,custom_status_id.not.is.null";
      const pendingStatus = customStatuses.find((s) => s.name.toLowerCase().includes("pendente"));
      const inProgressStatus = customStatuses.find((s) => s.name.toLowerCase().includes("andamento"));
      const today = format(new Date(), "yyyy-MM-dd");
      const baseCount = () => supabase
        .from("internal_tasks")
        .select("id", { count: "exact", head: true })
        .eq("account_id", currentUser.account_id);

      let pendingQuery = baseCount()
        .is("completed_at", null)
        .or(incompleteStatusFilter);
      if (pendingStatus) {
        pendingQuery = pendingQuery.or(
          pendingStatus.is_default
            ? `custom_status_id.eq.${pendingStatus.id},custom_status_id.is.null`
            : `custom_status_id.eq.${pendingStatus.id}`
        );
      }

      let inProgressQuery = baseCount().is("completed_at", null);
      if (inProgressStatus) inProgressQuery = inProgressQuery.eq("custom_status_id", inProgressStatus.id);
      else inProgressQuery = inProgressQuery.eq("custom_status_id", "00000000-0000-0000-0000-000000000000");

      const [pending, inProgress, overdue, done] = await Promise.all([
        pendingQuery,
        inProgressQuery,
        baseCount().is("completed_at", null).or(incompleteStatusFilter).lt("due_date", today),
        baseCount().or(completedFilter),
      ]);
      const firstError = [pending.error, inProgress.error, overdue.error, done.error].find(Boolean);
      if (firstError) throw firstError;

      return {
        pending: pending.count ?? 0,
        inProgress: inProgress.count ?? 0,
        overdue: overdue.count ?? 0,
        done: done.count ?? 0,
      };
    },
    enabled: !!currentUser?.account_id && !statusesLoading,
    staleTime: 60000,
  });




  // Feedback visual para carregamentos longos: após 2.5s buscando,
  // exibe uma mensagem de fallback para que o usuário não ache que travou.
  useEffect(() => {
    if (!fetchingTasks) {
      setShowSlowLoadMessage(false);
      return;
    }
    const t = setTimeout(() => setShowSlowLoadMessage(true), 2500);
    return () => clearTimeout(t);
  }, [fetchingTasks]);



  // Fetch users with React Query.
  // No setor Comercial, restringe a pessoas do comercial (atuais e antigas):
  // quem tem cargo da área "Comercial" ou quem já foi responsável/SDR de negócios.
  const { data: users = [] } = useQuery({
    queryKey: ["team-users-tasks", currentSector?.id],
    queryFn: async () => {
      const { data } = await visiblePeopleQuery(supabase
        .from("users")
        .select("id, name, avatar_url"))
        .eq("is_active", true)
        .order("name");
      const allUsers = (data || []) as User[];

      if (currentSector?.id !== "vendas") return allUsers;

      const commercial = new Set<string>();

      const { data: roles } = await supabase
        .from("team_roles")
        .select("id")
        .eq("area", "Comercial");
      const roleIds = (roles || []).map((r: any) => r.id);
      if (roleIds.length > 0) {
        const { data: userRoles } = await supabase
          .from("user_team_roles")
          .select("user_id")
          .in("team_role_id", roleIds);
        (userRoles || []).forEach((r: any) => commercial.add(r.user_id));
      }

      const filtered = allUsers.filter((u) => commercial.has(u.id));
      return filtered.length > 0 ? filtered : allUsers;
    },
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
  });


  // Realtime subscription
  useEffect(() => {
    if (!currentUser?.account_id) return;
    const channel = supabase
      .channel("tasks-changes")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "internal_tasks", filter: `account_id=eq.${currentUser.account_id}` },
        () => {
          queryClient.invalidateQueries({ queryKey: ["internal-tasks"] });
          queryClient.invalidateQueries({ queryKey: ["internal-tasks-account-kpis"] });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [queryClient, currentUser?.account_id]);

  const invalidateTasks = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ["internal-tasks"] });
    queryClient.invalidateQueries({ queryKey: ["internal-tasks-account-kpis"] });
  }, [queryClient]);

  const handleToggleComplete = useCallback(async (task: Task) => {
    const newStatus = task.status === "done" ? "pending" : "done";
    const { error } = await supabase
      .from("internal_tasks")
      .update({
        status: newStatus,
        completed_at: newStatus === "done" ? new Date().toISOString() : null,
      })
      .eq("id", task.id);

    if (error) {
      toast.error("Erro ao atualizar tarefa");
    } else {
      toast.success(newStatus === "done" ? "Tarefa concluída!" : "Tarefa reaberta");
      invalidateTasks();
      
      // Auto-open follow-up task dialog when completing a task with deal_id
      if (newStatus === "done" && task.deal_id) {
        setFollowUpDealId(task.deal_id);
        setEditingTask(null);
        setInitialStatus(undefined);
        setDialogOpen(true);
      }
    }
  }, [invalidateTasks]);

  const handleDeleteTask = useCallback(async () => {
    if (!taskToDelete) return;

    const { error } = await supabase
      .from("internal_tasks")
      .delete()
      .eq("id", taskToDelete.id);

    if (error) {
      toast.error("Erro ao excluir tarefa");
    } else {
      toast.success("Tarefa excluída!");
      setDeleteDialogOpen(false);
      setTaskToDelete(null);
      invalidateTasks();
    }
  }, [taskToDelete, invalidateTasks]);

  const handleStatusChange = useCallback(async (taskId: string, newStatusId: string) => {
    // Find the status to check if it's a completed status
    const newStatus = customStatuses.find(s => s.id === newStatusId);
    const isCompleted = newStatus?.is_completed_status || false;
    
    // Find the task to get deal_id for follow-up
    const task = tasks.find(t => t.id === taskId);
    
    const { error } = await supabase
      .from("internal_tasks")
      .update({
        custom_status_id: newStatusId,
        completed_at: isCompleted ? new Date().toISOString() : null,
      })
      .eq("id", taskId);

    if (error) {
      toast.error("Erro ao mover tarefa");
    } else {
      toast.success("Tarefa movida!");
      invalidateTasks();
      
      // Auto-open follow-up task dialog when completing a task with deal_id (via checkbox)
      if (isCompleted && task?.deal_id) {
        setFollowUpDealId(task.deal_id);
        setEditingTask(null);
        setInitialStatus(undefined);
        setDialogOpen(true);
      }
    }
  }, [invalidateTasks, customStatuses, tasks]);

  const handlePriorityChange = useCallback(async (taskId: string, newPriority: Task["priority"]) => {
    const { error } = await supabase
      .from("internal_tasks")
      .update({ priority: newPriority })
      .eq("id", taskId);

    if (error) {
      toast.error("Erro ao alterar prioridade");
    } else {
      toast.success("Prioridade atualizada!");
      invalidateTasks();
    }
  }, [invalidateTasks]);

  const handleDueDateChange = useCallback(async (taskId: string, newDate: string | null) => {
    const { error } = await supabase
      .from("internal_tasks")
      .update({ due_date: newDate })
      .eq("id", taskId);

    if (error) {
      toast.error("Erro ao alterar prazo");
    } else {
      toast.success("Prazo atualizado!");
      invalidateTasks();
    }
  }, [invalidateTasks]);

  const toggleTaskSelected = useCallback((id: string) => {
    setSelectedTaskIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }, []);
  const cancelSelection = useCallback(() => { setSelectionMode(false); setSelectedTaskIds(new Set()); }, []);

  const openEditDialog = useCallback((task: Task) => {
    setEditingTask(task);
    setInitialStatus(undefined);
    setDialogOpen(true);
  }, []);

  const openNewTaskDialog = useCallback((status?: Task["status"]) => {
    setEditingTask(null);
    setFollowUpDealId(null);
    setInitialStatus(status);
    setDialogOpen(true);
  }, []);

  const openDeleteDialog = useCallback((task: Task) => {
    setTaskToDelete(task);
    setDeleteDialogOpen(true);
  }, []);

  // Open deal detail sheet when clicking a task row
  const handleTaskRowClick = useCallback((task: Task) => {
    const fullDeal = task.deal_id && task.deals ? allDeals.find(d => d.id === task.deal_id) : null;
    if (fullDeal) {
      setSelectedDealForDetail(fullDeal);
      setIsDealDetailOpen(true);
      return;
    }
    // Lista mobile: sem negócio carregado, abre a edição da tarefa (somente leitura até salvar).
    if (!window.matchMedia("(min-width: 1024px)").matches) openEditDialog(task);
  }, [allDeals, openEditDialog]);

  // Handle column sort toggle
  const handleColumnSort = useCallback((column: SortOption) => {
    if (sortBy === column) {
      // Toggle direction if same column
      setSortDirection(sortDirection === "asc" ? "desc" : "asc");
    } else {
      // New column - reset to ascending
      setSortBy(column);
      setSortDirection("asc");
    }
  }, [sortBy, sortDirection]);

  const getContactInfoFromTask = useCallback((task: Task) => {
    if (!task.deals) return null;
    
    const deal = task.deals;
    const phone = deal.client?.phone_e164 || deal.lead?.phone || deal.contact_phone;
    const name = deal.client?.full_name || deal.lead?.full_name || deal.contact_name;
    const clientId = deal.client_id || undefined;
    const leadId = deal.lead_id || undefined;
    
    if (!phone) return null;
    
    return { phone, name, clientId, leadId };
  }, []);

  const getInitials = useCallback((name: string) => {
    return name.split(" ").map((n) => n[0]).join("").toUpperCase().slice(0, 2);
  }, []);

  const getDueDateInfo = useCallback((task: Task) => {
    if (!task.due_date) return null;
    const dueDate = parseLocalDate(task.due_date);
    if (!dueDate) return null;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    
    const daysDiff = differenceInDays(dueDate, today);
    const taskStatus = customStatuses.find(s => s.id === task.custom_status_id);
    const isCompleted = taskStatus?.is_completed_status || task.completed_at !== null;
    const formattedDate = format(dueDate, "dd/MM", { locale: ptBR });
    
    if (isCompleted) {
      return { text: formattedDate, className: "text-muted-foreground" };
    }
    
    if (daysDiff < 0) {
      return { text: `${Math.abs(daysDiff)}d atrasado · ${formattedDate}`, className: "text-destructive font-medium" };
    }
    if (daysDiff === 0) {
      return { text: `Hoje · ${formattedDate}`, className: "text-warning dark:text-warning font-medium" };
    }
    if (daysDiff === 1) {
      return { text: `Amanhã · ${formattedDate}`, className: "text-warning dark:text-warning" };
    }
    if (daysDiff <= 7) {
      return { text: `${daysDiff} dias · ${formattedDate}`, className: "text-foreground" };
    }
    return { text: formattedDate, className: "text-muted-foreground" };
  }, [customStatuses]);

  // Chave da negociação vinculada a uma tarefa (negócio tem prioridade sobre lead)
  const negotiationKey = useCallback((task: Task): string | null => {
    if (task.deal_id) return `deal:${task.deal_id}`;
    if (task.lead_id) return `lead:${task.lead_id}`;
    return null;
  }, []);

  // Busca local: título, descrição e também cliente, lead e negociação vinculados.
  const matchesTaskSearch = useCallback((task: Task): boolean => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return true;
    const haystack = [
      task.title,
      task.description,
      task.clients?.full_name,
      task.leads?.full_name,
      task.deals?.title,
      task.deals?.contact_name,
      task.deals?.client?.full_name,
      task.deals?.lead?.full_name,
    ];
    return haystack.some((v) => !!v && v.toLowerCase().includes(term));
  }, [searchTerm]);


  // Base filtered tasks - applies all filters EXCEPT tab (for dynamic stats cards)
  // Com busca, `tasks` já chega filtrado, ordenado e paginado pelo servidor
  // (search_tasks_page2): nenhum filtro local é reaplicado depois da página.
  const baseFilteredTasks = useMemo(() => serverSearch ? tasks : tasks.filter((task) => {
    // Search filter
    const matchesSearch = matchesTaskSearch(task);
    
    // User filter
    const matchesUser = filterUser === "all" || 
      (filterUser === "mine" ? (task.assigned_to === currentUser?.id) : (task.assigned_to === filterUser));

    // Activity type filter
    const matchesActivityType = filterActivityType === "all" || 
      task.activity_type?.id === filterActivityType;

    // Sector filter - STRICT isolation, never show tasks from other sectors
    const activitySectorId = task.activity_type?.sector_id;
    
    let matchesSector = true;
    if (isHistoricalUserFilter) {
      // O filtro nominal é uma auditoria histórica: não oculta atividades que
      // tenham sido classificadas em outro setor antes da saída do colaborador.
      matchesSector = true;
    } else if (currentSector?.id === "vendas") {
      // For Sales: include if activity belongs to vendas, or has deal_id/lead_id with no sector specified
      // EXCLUDE if activity explicitly belongs to another sector
      if (activitySectorId && activitySectorId !== "vendas") {
        matchesSector = false;
      } else {
        matchesSector = activitySectorId === "vendas" ||
          ((!!task.deal_id || !!task.lead_id) && !activitySectorId);
      }
    } else if (currentSector?.id === "operacoes") {
      // For Operations: include if activity belongs to operacoes, or has client (without deal) or lead with no sector
      // EXCLUDE if activity explicitly belongs to another sector
      if (activitySectorId && activitySectorId !== "operacoes") {
        matchesSector = false;
      } else {
        matchesSector = activitySectorId === "operacoes" ||
          ((!!task.client_id && !task.deal_id && !activitySectorId));
      }
    } else if (currentSector?.id) {
      // For other sectors: only match exact sector_id
      matchesSector = activitySectorId === currentSector.id;
    }

    // Date range filter on due_date
    const hasDateFilter = filterDateStart !== "" || filterDateEnd !== "";
    let matchesDateRange = true;
    if (hasDateFilter) {
      if (!task.due_date) {
        matchesDateRange = false;
      } else {
        if (filterDateStart && task.due_date < filterDateStart) matchesDateRange = false;
        if (filterDateEnd && task.due_date > filterDateEnd) matchesDateRange = false;
      }
    }


    // Stage filter
    const matchesStage = filterStage === "all" || 
      task.deals?.stage?.id === filterStage;

    // Negotiation (deal/lead) filter
    const matchesLead = filterLead === "all" || negotiationKey(task) === filterLead;

    return matchesSearch && matchesUser && matchesActivityType && matchesSector && matchesDateRange && matchesStage && matchesLead;
  }), [serverSearch, tasks, searchTerm, matchesTaskSearch, filterUser, filterActivityType, currentUser?.id, currentSector?.id, filterDateStart, filterDateEnd, filterStage, filterLead, isHistoricalUserFilter]);

  // Same filters as baseFilteredTasks but WITHOUT the due_date range filter.
  // Used for the "Concluídas" stat card which filters by completed_at instead.
  const baseFilteredTasksIgnoringDate = useMemo(() => tasks.filter((task) => {
    const matchesSearch = matchesTaskSearch(task);
    const matchesUser = filterUser === "all" ||
      (filterUser === "mine" ? (task.assigned_to === currentUser?.id) : (task.assigned_to === filterUser));
    const matchesActivityType = filterActivityType === "all" ||
      task.activity_type?.id === filterActivityType;
    const activitySectorId = task.activity_type?.sector_id;
    let matchesSector = true;
    if (isHistoricalUserFilter) {
      matchesSector = true;
    } else if (currentSector?.id === "vendas") {
      if (activitySectorId && activitySectorId !== "vendas") matchesSector = false;
      else matchesSector = activitySectorId === "vendas" || ((!!task.deal_id || !!task.lead_id) && !activitySectorId);
    } else if (currentSector?.id === "operacoes") {
      if (activitySectorId && activitySectorId !== "operacoes") matchesSector = false;
      else matchesSector = activitySectorId === "operacoes" || (!!task.client_id && !task.deal_id && !activitySectorId);
    } else if (currentSector?.id) {
      matchesSector = activitySectorId === currentSector.id;
    }
    const matchesStage = filterStage === "all" || task.deals?.stage?.id === filterStage;
    const matchesLead = filterLead === "all" || negotiationKey(task) === filterLead;
    return matchesSearch && matchesUser && matchesActivityType && matchesSector && matchesStage && matchesLead;
  }), [tasks, searchTerm, matchesTaskSearch, filterUser, filterActivityType, currentUser?.id, currentSector?.id, filterStage, filterLead, isHistoricalUserFilter]);

  // Opções de negociação disponíveis a partir das tarefas carregadas
  const leadOptions = useMemo(() => {
    const map = new Map<string, { key: string; label: string; sublabel: string | null; count: number }>();
    tasks.forEach((task) => {
      const key = negotiationKey(task);
      if (!key) return;
      const label =
        task.deals?.title ||
        task.deals?.client?.full_name ||
        task.deals?.lead?.full_name ||
        task.leads?.full_name ||
        "Negociação sem título";
      const sublabel = task.deals ? (task.deals.stage?.name || null) : "Lead";
      const existing = map.get(key);
      if (existing) existing.count += 1;
      else map.set(key, { key, label, sublabel, count: 1 });
    });
    return Array.from(map.values()).sort((a, b) => a.label.localeCompare(b.label, "pt-BR"));
  }, [tasks]);

  const selectedLeadOption = leadOptions.find((o) => o.key === filterLead) || null;

  // Final filtered tasks - applies tab filter on top of base filters
  const filteredTasks = useMemo(() => serverSearch ? baseFilteredTasks : baseFilteredTasks.filter((task) => {
    const defaultStatus = customStatuses.find(s => s.is_default);
    const targetStatus = activeTab ? customStatuses.find(s => s.id === activeTab) : null;

    if (!activeTab) return true;

    // Aba sintética "Atrasadas": tarefas não concluídas com prazo vencido
    if (activeTab === "__overdue__") {
      const completedStatusIds = customStatuses.filter(s => s.is_completed_status).map(s => s.id);
      const isDone = task.completed_at !== null || completedStatusIds.includes(task.custom_status_id || '');
      if (isDone || !task.due_date) return false;
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const dueDate = parseLocalDate(task.due_date);
      return !!dueDate && dueDate < today;
    }

    // Se a aba ativa NAO e de conclusao, excluir tarefas com completed_at
    if (!targetStatus?.is_completed_status && task.completed_at) return false;

    if (task.custom_status_id === activeTab) return true;
    if (!task.custom_status_id && activeTab === defaultStatus?.id && !task.completed_at) return true;
    if (!task.custom_status_id && task.completed_at && targetStatus?.is_completed_status) return true;

    return false;
  }), [serverSearch, baseFilteredTasks, activeTab, customStatuses]);

  // Sort tasks
  const sortedTasks = useMemo(() => {
    if (serverSearch) return filteredTasks; // ordem global já aplicada no servidor
    const sorted = [...filteredTasks].sort((a, b) => {
      let comparison = 0;
      
      if (sortBy === "priority") {
        comparison = PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority];
      } 
      else if (sortBy === "due_date") {
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        
        const getDuePriority = (task: Task) => {
          if (!task.due_date) return Infinity;
          const dueDate = parseLocalDate(task.due_date);
          if (!dueDate) return Infinity;
          return differenceInDays(dueDate, today);
        };
        
        comparison = getDuePriority(a) - getDuePriority(b);
      }
      else if (sortBy === "responsible") {
        const nameA = a.assigned_user?.name?.toLowerCase() || "zzz";
        const nameB = b.assigned_user?.name?.toLowerCase() || "zzz";
        comparison = nameA.localeCompare(nameB, "pt-BR");
      }
      else if (sortBy === "stage") {
        const stageA = a.deals?.stage?.name?.toLowerCase() || "zzz";
        const stageB = b.deals?.stage?.name?.toLowerCase() || "zzz";
        comparison = stageA.localeCompare(stageB, "pt-BR");
      }
      else {
        comparison = new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      }
      
      return sortDirection === "desc" ? -comparison : comparison;
    });
    
    return sorted;
  }, [serverSearch, filteredTasks, sortBy, sortDirection]);

  // Rolagem contínua (sem páginas nem botão): a lista recebe todas as tarefas
  // carregadas e desenha só as que estão perto da tela (VirtualRows); o quadro
  // mostra os cartões de cada coluna aos poucos. Ao chegar ao fim, o próximo
  // bloco do histórico é buscado sozinho.
  const paginatedTasks = sortedTasks;

  // A seleção vale só para o que está na lista: o que sai por filtro, aba ou
  // alteração deixa de estar selecionado. O quadro não tem seleção.
  useEffect(() => {
    if (!selectionMode || (fetchingAnyTasks && paginatedTasks.length === 0)) return;
    setSelectedTaskIds((prev) => {
      const next = pruneTaskSelection(prev, paginatedTasks.map((t) => t.id));
      return next.size === prev.size ? prev : next;
    });
  }, [selectionMode, paginatedTasks, fetchingAnyTasks]);
  useEffect(() => { if (viewMode === "kanban") cancelSelection(); }, [viewMode, cancelSelection]);

  const selectedTasks = useMemo(
    () => paginatedTasks.filter((t) => selectedTaskIds.has(t.id)),
    [paginatedTasks, selectedTaskIds],
  );
  const allVisibleSelected = paginatedTasks.length > 0 && selectedTasks.length === paginatedTasks.length;
  const toggleAllVisible = (selected: boolean) =>
    setSelectedTaskIds(selected ? new Set(paginatedTasks.map((t) => t.id)) : new Set());

  const handleBulkAction = async (action: TaskBulkAction) => {
    if (bulkBusy || selectedTasks.length === 0) return;
    setBulkBusy(true);
    try {
      const steps = planTaskBulkAction(selectedTasks, action, new Date().toISOString());
      const { changed, failed } = await runTaskBulkSteps(steps, async (ids, patch) => {
        const table = supabase.from("internal_tasks");
        const { data, error } = patch === null
          ? await table.delete().in("id", ids).select("id")
          : await table.update(patch as any).in("id", ids).select("id");
        return { data: data as { id: string }[] | null, error };
      });
      const verb = action.kind === "delete" ? "excluída" : "alterada";
      const done = `${changed} ${changed === 1 ? `tarefa ${verb}` : `tarefas ${verb}s`}`;
      if (failed === 0) toast.success(done);
      else if (changed === 0) toast.error("Não foi possível alterar as tarefas selecionadas.");
      else toast.warning(`${done}. ${failed} não ${failed === 1 ? "pôde ser alterada" : "puderam ser alteradas"}.`);
      if (changed > 0) setSelectedTaskIds(new Set());
      invalidateTasks();
    } finally {
      setBulkBusy(false);
    }
  };
  const isKanbanView = viewMode === "kanban";
  const shownCount = isKanbanView ? Math.min(kanbanLimit, longestColumn) : sortedTasks.length;
  const loadedCount = isKanbanView ? longestColumn : sortedTasks.length;
  const loadMoreRef = useAutoLoadMore({
    // Enquanto um filtro novo ainda carrega, a tela mostra o resultado anterior:
    // nada de buscar "mais" em cima dele.
    enabled: !autoPaused && !tasksError && !showingPreviousTasks,
    busy: fetchingMoreTasks,
    tick: `${viewMode}|${shownCount}|${loadedCount}|${tasks.length}`,
    onReachEnd: (scrolled) => {
      if (scrolled) autoFetchesRef.current = 0;
      const step = nextAutoLoadStep({
        shown: shownCount,
        loaded: loadedCount,
        hasMore: hasMoreTasks,
        fetchesWithoutScroll: autoFetchesRef.current,
      });
      if (step === "reveal") {
        setKanbanLimit((n) => n + REVEAL_STEP);
      } else if (step === "fetch") {
        autoFetchesRef.current += 1;
        fetchMoreTasks();
      } else if (step === "pause") {
        setAutoPaused(true);
      }
    },
  });

  // Export (restrito: Jonathan, Maikol e Everton)
  const canExportTasks = useMemo(
    () => TASKS_EXPORT_EMAILS.includes((currentUser?.email || "").trim().toLowerCase()),
    [currentUser?.email]
  );

  const handleExportTasks = useCallback(async () => {
    if (!canExportTasks) return;
    let source: Task[] = sortedTasks;
    {
      // Com ou sem busca, exporta TODAS as correspondências (a lista local é só
      // a página ou o lote carregado)
      // em lotes com o mesmo predicado/aba/ordem; qualquer lote com erro aborta.
      try {
        const ids = await exportTaskIds(
          canExportTasks,
          tasksRpc,
          buildSearchTasksRpcParams({
            ...buildFilterInput(await loadSectorActivityTypeIds(), serverSearch || ""),
            // Mesmo recorte da tela: no Kanban não há aba (todas as colunas).
            tab: viewMode === "kanban" ? null : activeTab, sortBy, sortDirection, limit: 500, offset: 0,
          })
        );
        if (!ids) return;
        source = await hydrateTasks(ids);
      } catch (error) {
        console.error("Erro ao exportar tarefas:", error);
        toast.error("Erro ao carregar todas as tarefas para exportar. Nada foi exportado.");
        return;
      }
    }
    if (source.length === 0) {
      toast.error("Nenhuma tarefa para exportar com os filtros atuais");
      return;
    }
    try {
      const XLSX = await import("xlsx");
      const statusName = (task: Task) => {
        const custom = customStatuses.find((s) => s.id === task.custom_status_id);
        if (custom) return custom.name;
        if (task.completed_at) return "Concluído";
        return STATUS_CONFIG[task.status]?.label || task.status;
      };
      const rows = source.map((task) => ({
        "Título": task.title,
        "Descrição": task.description || "",
        "Status": statusName(task),
        "Prioridade": PRIORITY_CONFIG[task.priority]?.label || task.priority,
        "Tipo de atividade": task.activity_type?.name || "",
        "Ferramenta": getContactChannelLabel(task.contact_channel),
        "Responsável": task.assigned_user?.name || "",
        "Cliente": task.clients?.full_name || "",
        "Lead": task.leads?.full_name || "",
        "Negócio": task.deals?.title || "",
        "Etapa": task.deals?.stage?.name || "",
        "Prazo": task.due_date ? format(parseLocalDate(task.due_date) || new Date(task.due_date), "dd/MM/yyyy") : "",
        "Hora": task.due_time || "",
        "Criado em": format(new Date(task.created_at), "dd/MM/yyyy HH:mm"),
        "Concluído em": task.completed_at ? format(new Date(task.completed_at), "dd/MM/yyyy HH:mm") : "",
      }));
      const sheet = XLSX.utils.json_to_sheet(rows);
      sheet["!cols"] = Object.keys(rows[0]).map(() => ({ wch: 22 }));
      const book = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(book, sheet, "Tarefas");
      XLSX.writeFile(book, `tarefas-${format(new Date(), "yyyy-MM-dd-HHmm")}.xlsx`);
      toast.success(`${rows.length} tarefa(s) exportada(s)`);
    } catch (error) {
      console.error("Erro ao exportar tarefas:", error);
      toast.error("Erro ao gerar a planilha");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canExportTasks, sortedTasks, customStatuses, serverSearch, activeTab, viewMode, sortBy, sortDirection, filterUser, filterActivityType, filterStage, filterLead, filterDateStart, filterDateEnd, currentSector?.id, currentUser?.account_id]);



  // Reset page when filters change
  useEffect(() => {
    setKanbanLimit(REVEAL_STEP);
    autoFetchesRef.current = 0;
    setAutoPaused(false);
  }, [searchTerm, filterUser, filterActivityType, activeTab, filterDateStart, filterDateEnd, filterStage, filterLead, sortBy, sortDirection, viewMode]);

  // Count tasks per status - uses baseFilteredTasks for dynamic filtering
  const statusCounts = useMemo(() => {
    if (serverSearch) {
      const counts: Record<string, number> = {};
      customStatuses.forEach((st) => { counts[st.id] = searchCounts?.[st.id] ?? 0; });
      return counts;
    }
    const counts: Record<string, number> = {};
    const defaultStatus = customStatuses.find(s => s.is_default);
    customStatuses.forEach(status => {
      counts[status.id] = baseFilteredTasks.filter(t => {
        // Espelha exatamente o filtro da aba (filteredTasks)
        if (!status.is_completed_status && t.completed_at) return false;
        if (t.custom_status_id === status.id) return true;
        if (!t.custom_status_id && status.id === defaultStatus?.id && !t.completed_at) return true;
        if (!t.custom_status_id && t.completed_at && status.is_completed_status) return true;
        return false;
      }).length;
    });
    return counts;
  }, [serverSearch, searchCounts, baseFilteredTasks, customStatuses]);

  // For stats cards - uses baseFilteredTasks for dynamic filtering with applied filters
  const { pendingCount, overdueCount, inProgressCount, doneCount } = useMemo(() => {
    const pendingStatus = customStatuses.find(s => s.name.toLowerCase().includes('pendente'));
    const inProgressStatus = customStatuses.find(s => s.name.toLowerCase().includes('andamento'));
    const doneStatus = customStatuses.find(s => s.is_completed_status || s.name.toLowerCase().includes('conclu'));
    
    // Espelha a lógica das abas: tarefa com completed_at nunca conta como pendente/em andamento
    const pendingCount = baseFilteredTasks.filter(t =>
      !t.completed_at && (
        t.custom_status_id === pendingStatus?.id ||
        (!t.custom_status_id && pendingStatus?.is_default)
      )
    ).length;

    const inProgressCount = baseFilteredTasks.filter(t =>
      !t.completed_at && t.custom_status_id === inProgressStatus?.id
    ).length;

    // Concluídas: filtra por completed_at dentro do range (não por due_date),
    // para representar "o que foi entregue no período".
    const completedStatusIdsForDone = customStatuses.filter(s => s.is_completed_status).map(s => s.id);
    const hasDateFilter = filterDateStart !== "" || filterDateEnd !== "";
    const doneCount = baseFilteredTasksIgnoringDate.filter(t => {
      const isDone = t.completed_at !== null || completedStatusIdsForDone.includes(t.custom_status_id || '');
      if (!isDone) return false;
      if (!hasDateFilter) return true;
      if (!t.completed_at) return false;
      const completedDay = t.completed_at.slice(0, 10);
      if (filterDateStart && completedDay < filterDateStart) return false;
      if (filterDateEnd && completedDay > filterDateEnd) return false;
      return true;
    }).length;

    // Overdue: tasks past due_date that are not completed
    const completedStatusIds = customStatuses.filter(s => s.is_completed_status).map(s => s.id);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const overdueCount = baseFilteredTasks.filter(t => {
      const isTaskCompleted = t.completed_at !== null || completedStatusIds.includes(t.custom_status_id || '');
      if (!t.due_date || isTaskCompleted) return false;
      const dueDate = parseLocalDate(t.due_date);
      if (!dueDate) return false;
      return dueDate < today;
    }).length;

    const hasAnyFilter =
      hasDateFilter ||
      filterUser !== "all" ||
      filterActivityType !== "all" ||
      filterStage !== "all" ||
      filterLead !== "all" ||
      searchTerm.trim() !== "";

    if (serverSearch) {
      return {
        pendingCount: searchCounts?.pending ?? 0,
        overdueCount: searchCounts?.overdue ?? 0,
        inProgressCount: searchCounts?.in_progress ?? 0,
        doneCount: searchCounts?.done ?? 0,
      };
    }

    if (!hasAnyFilter && accountTaskTotals) {
      return {
        pendingCount: accountTaskTotals.pending,
        overdueCount: accountTaskTotals.overdue,
        inProgressCount: accountTaskTotals.inProgress,
        doneCount: accountTaskTotals.done,
      };
    }

    return { pendingCount, overdueCount, inProgressCount, doneCount };
  }, [
    baseFilteredTasks,
    baseFilteredTasksIgnoringDate,
    customStatuses,
    filterDateStart,
    filterDateEnd,
    filterUser,
    filterActivityType,
    filterStage,
    filterLead,
    searchTerm,
    accountTaskTotals,
    serverSearch,
    searchCounts,
  ]);


  if (loading) {
    return <LoadingScreen message="Carregando tarefas..." fullScreen={false} />;
  }

  // Fim da lista/quadro: marcador que dispara o carregamento ao rolar e uma
  // linha discreta com o que já está na tela.
  const renderLoadFooter = () => (
    <div className="relative">
      <div ref={loadMoreRef} aria-hidden className="pointer-events-none absolute bottom-0 left-0 h-[600px] w-px" />
      <div className="flex flex-col items-center gap-1 py-3 text-xs text-muted-foreground" aria-live="polite">
        {fetchingMoreTasks && (
          <span className="inline-flex items-center gap-2">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            Carregando mais tarefas...
          </span>
        )}
        {autoPaused && hasMoreTasks && !fetchingMoreTasks && (
          <button
            type="button"
            className="min-h-11 rounded-md px-3 font-medium text-foreground underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-8"
            onClick={() => { autoFetchesRef.current = 0; setAutoPaused(false); }}
          >
            Continuar buscando no histórico
          </button>
        )}
        {serverSearch ? (
          <span>
            {tasksError
              ? "Busca com erro — resultado não carregado."
              : showingPreviousTasks
              ? "Buscando em todo o histórico..."
              : <>Busca em todo o histórico — exibindo {tasks.length} de {totalHistoryCount ?? tasks.length} tarefa(s) encontrada(s).</>}
          </span>
        ) : (
          <>
            {!isKanbanView && sortedTasks.length > 0 && (
              <span>{sortedTasks.length} {sortedTasks.length === 1 ? "tarefa" : "tarefas"} nesta lista</span>
            )}
            {hasMoreTasks && (
              <span>
                {tasks.length}
                {typeof totalHistoryCount === "number" ? ` de ${totalHistoryCount}` : ""} tarefas do histórico carregadas
                {isHistoricalUserFilter ? " (auditoria histórica)" : ""} — as mais antigas aparecem ao rolar
              </span>
            )}
          </>
        )}
      </div>
    </div>
  );

  // ===== Mobile (<1024px): lista derivada da mesma lógica da TaskTable =====
  const resolveTaskStatus = (task: Task) => {
    let taskStatus = customStatuses.find(s => s.id === task.custom_status_id);
    if (!taskStatus && task.completed_at) taskStatus = customStatuses.find(s => s.is_completed_status);
    if (!taskStatus && !task.completed_at) {
      taskStatus = customStatuses.find(s => s.is_default)
        ?? customStatuses.find(s => s.name.toLowerCase().includes('pendente'));
    }
    return taskStatus;
  };
  const isoInDays = (days: number, months = 0) => {
    const d = new Date();
    d.setDate(d.getDate() + days);
    if (months) d.setMonth(d.getMonth() + months);
    return d.toISOString().split('T')[0];
  };

  const TaskMobileList = ({ tasks, isLoading }: { tasks: Task[]; isLoading?: boolean }) => {
    if (isLoading && tasks.length === 0) {
      return (
        <MobileListGroup className="lg:hidden" aria-busy="true" aria-label="Carregando tarefas">
          {Array.from({ length: 6 }).map((_, i) => (
            <MobileListRow key={i} className="gap-3 px-4">
              <Skeleton className="h-5 w-5 rounded-full" />
              <div className="flex-1 space-y-2"><Skeleton className="h-3.5 w-2/3" /><Skeleton className="h-3 w-1/2" /></div>
            </MobileListRow>
          ))}
        </MobileListGroup>
      );
    }
    if (tasks.length === 0) {
      return (
        <div className="lg:hidden rounded-[20px] bg-card px-6 py-10 text-center shadow-ios">
          <ClipboardList className="mx-auto mb-3 h-6 w-6 text-muted-foreground" />
          <p className="font-medium">Nenhuma tarefa encontrada</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {searchTerm || tasksFiltersActive ? "Tente outra busca ou limpe os filtros." : "Toque em + para criar uma tarefa."}
          </p>
          {(searchTerm || tasksFiltersActive) && (
            <Button variant="outline" className="mt-4 h-11" onClick={() => { setSearchTerm(""); clearTaskFilters(); }}>Limpar busca e filtros</Button>
          )}
        </div>
      );
    }
    return (
      <MobileListGroup className={cn("lg:hidden", isLoading && "opacity-60")} aria-label="Tarefas">
        <VirtualRows
          items={tasks}
          getKey={(task) => task.id}
          estimateSize={76}
          spacer="li"
          renderRow={(task, rowProps) => {
          const taskStatus = resolveTaskStatus(task);
          const isCompleted = taskStatus?.is_completed_status || task.completed_at !== null;
          const dueDateInfo = getDueDateInfo(task);
          const priorityConfig = PRIORITY_CONFIG[task.priority];
          const context = (isInVendasSector && task.deals?.title) || (isInVendasSector && task.leads?.full_name) || task.clients?.full_name || null;
          const contactInfo = getContactInfoFromTask(task);
          const title = task.activity_type?.name || task.title;
          return (
            <MobileListRow key={task.id} {...rowProps}>
              <button
                type="button"
                role="checkbox"
                aria-checked={selectionMode ? selectedTaskIds.has(task.id) : isCompleted}
                aria-label={selectionMode ? `Selecionar ${title}` : isCompleted ? `Reabrir ${title}` : `Concluir ${title}`}
                onClick={() => {
                  if (selectionMode) { toggleTaskSelected(task.id); return; }
                  const completedStatus = customStatuses.find(s => s.is_completed_status);
                  const pendingStatus = customStatuses.find(s => !s.is_completed_status);
                  const newStatusId = isCompleted ? pendingStatus?.id : completedStatus?.id;
                  if (newStatusId) handleStatusChange(task.id, newStatusId as Task["status"]);
                }}
                className="ml-1 flex h-11 w-11 shrink-0 items-center justify-center self-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span aria-hidden className={cn("flex h-5 w-5 items-center justify-center border", selectionMode ? "rounded" : "rounded-full", selectionMode ? (selectedTaskIds.has(task.id) ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground/50") : isCompleted ? "border-success bg-success text-success-foreground" : "border-muted-foreground/50")}>
                  {(selectionMode ? selectedTaskIds.has(task.id) : isCompleted) && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
                </span>
              </button>
              <button
                type="button"
                onClick={() => selectionMode ? toggleTaskSelected(task.id) : handleTaskRowClick(task)}
                className="flex min-w-0 flex-1 flex-col items-start self-stretch justify-center py-3 pr-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              >
                <span className={cn("w-full truncate text-base font-semibold leading-tight", isCompleted && "line-through text-muted-foreground")}>{title}</span>
                {context && <span className="mt-0.5 w-full truncate text-[13px] text-muted-foreground">{context}</span>}
                <span className="mt-1 flex w-full min-w-0 items-center gap-1.5 text-[13px] text-muted-foreground">
                  <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: taskStatus?.color }} aria-hidden />
                  <span className="shrink-0">{taskStatus?.name || "Sem status"}</span>
                  {dueDateInfo && <><span aria-hidden>·</span><span className={cn("shrink-0", dueDateInfo.className)}>{dueDateInfo.text}</span></>}
                  {(task.priority === "urgent" || task.priority === "high") && <><span aria-hidden>·</span><span className="shrink-0">{priorityConfig.label}</span></>}
                  {task.assigned_user && <span className="ml-auto truncate pl-1">{task.assigned_user.name?.split(" ")[0]}{task.assigned_user.is_active === false ? " (inativo)" : ""}</span>}
                </span>
              </button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button type="button" className={cn(MobileIconButtonClass(), "mr-1 text-muted-foreground")} aria-label={`Ações para ${title}`}>
                    <MoreHorizontal className="h-4 w-4" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuSub>
                    <DropdownMenuSubTrigger className="h-11">Status: {taskStatus?.name || "—"}</DropdownMenuSubTrigger>
                    <DropdownMenuSubContent>
                      {customStatuses.map((status) => (
                        <DropdownMenuItem key={status.id} className="h-11" onSelect={() => handleStatusChange(task.id, status.id as Task["status"])}>
                          <span className="mr-2 h-2 w-2 rounded-full" style={{ backgroundColor: status.color }} />{status.name}
                          {task.custom_status_id === status.id && <Check className="ml-auto h-4 w-4" />}
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuSubContent>
                  </DropdownMenuSub>
                  <DropdownMenuSub>
                    <DropdownMenuSubTrigger className="h-11">Prioridade: {priorityConfig.label}</DropdownMenuSubTrigger>
                    <DropdownMenuSubContent>
                      {Object.entries(PRIORITY_CONFIG).map(([priority, config]) => (
                        <DropdownMenuItem key={priority} className="h-11" onSelect={() => handlePriorityChange(task.id, priority as Task["priority"])}>
                          {config.label}{task.priority === priority && <Check className="ml-auto h-4 w-4" />}
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuSubContent>
                  </DropdownMenuSub>
                  <DropdownMenuSub>
                    <DropdownMenuSubTrigger className="h-11">Prazo: {dueDateInfo ? dueDateInfo.text : "definir"}</DropdownMenuSubTrigger>
                    <DropdownMenuSubContent>
                      <DropdownMenuItem className="h-11" onSelect={() => handleDueDateChange(task.id, isoInDays(0))}>Hoje</DropdownMenuItem>
                      <DropdownMenuItem className="h-11" onSelect={() => handleDueDateChange(task.id, isoInDays(1))}>Amanhã</DropdownMenuItem>
                      <DropdownMenuItem className="h-11" onSelect={() => handleDueDateChange(task.id, isoInDays(7))}>Em 1 semana</DropdownMenuItem>
                      <DropdownMenuItem className="h-11" onSelect={() => handleDueDateChange(task.id, isoInDays(0, 1))}>Em 1 mês</DropdownMenuItem>
                      {task.due_date && <DropdownMenuItem className="h-11 text-destructive" onSelect={() => handleDueDateChange(task.id, null)}>Remover prazo</DropdownMenuItem>}
                    </DropdownMenuSubContent>
                  </DropdownMenuSub>
                  <DropdownMenuSeparator />
                  {contactInfo && (
                    <DropdownMenuItem className="h-11" disabled={zappLoading} onSelect={() => openZappConversation({ phone: contactInfo.phone, clientId: contactInfo.clientId, leadId: contactInfo.leadId, name: contactInfo.name || undefined })}>
                      <MessageCircle className="mr-2 h-4 w-4" />Conversar
                    </DropdownMenuItem>
                  )}
                  {task.deals && task.deal_id && (
                    <DropdownMenuItem className="h-11" onSelect={() => navigate(`/pipeline?deal=${task.deal_id}`)}>
                      <TrendingUp className="mr-2 h-4 w-4" />Ver negócio
                    </DropdownMenuItem>
                  )}
                  {isInVendasSector && task.leads && task.lead_id && (
                    <DropdownMenuItem className="h-11" onSelect={() => navigate(`/leads?lead=${task.lead_id}`)}>
                      <User2 className="mr-2 h-4 w-4" />Abrir lead
                    </DropdownMenuItem>
                  )}
                  {task.clients && task.client_id && (
                    <DropdownMenuItem className="h-11" onSelect={() => navigate(`/clients/${task.client_id}`)}>
                      <User2 className="mr-2 h-4 w-4" />Abrir cliente
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem className="h-11" onSelect={() => setTimeout(() => openEditDialog(task), 0)}>
                    <Pencil className="mr-2 h-4 w-4" />Editar
                  </DropdownMenuItem>
                  <DropdownMenuItem className="h-11 text-destructive focus:text-destructive" onSelect={() => setTimeout(() => openDeleteDialog(task), 0)}>
                    <Trash2 className="mr-2 h-4 w-4" />Excluir
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </MobileListRow>
          );
          }}
        />
      </MobileListGroup>
    );
  };

  const TaskTable = ({ tasks, isLoading }: { tasks: Task[]; isLoading?: boolean }) => (
    !isLgViewport ? TaskMobileList({ tasks, isLoading }) : (
    <>
    <Card className="hidden lg:block shadow-card overflow-hidden">
      <ScrollArea className="w-full">
        <div className="min-w-max">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/50">
                <TableHead className="w-[40px] text-center">
                  {selectionMode && (
                    <Checkbox
                      checked={allVisibleSelected ? true : selectedTasks.length > 0 ? "indeterminate" : false}
                      disabled={bulkBusy || tasks.length === 0}
                      onCheckedChange={(v) => toggleAllVisible(v === true)}
                      aria-label="Selecionar todas as tarefas da lista"
                    />
                  )}
                </TableHead>
                <TableHead className="font-medium min-w-[250px]">Tarefa</TableHead>
                <TableHead className="font-medium text-center min-w-[100px]">Status</TableHead>
                
                {/* Prioridade - Clicável */}
                <TableHead 
                  className="font-medium text-center min-w-[100px] cursor-pointer hover:bg-muted/80 select-none transition-colors"
                  onClick={() => handleColumnSort("priority")}
                >
                  <div className="flex items-center justify-center gap-1">
                    Prioridade
                    <ArrowUpDown className={cn(
                      "h-3 w-3 transition-transform",
                      sortBy === "priority" ? "text-primary" : "text-muted-foreground/50",
                      sortBy === "priority" && sortDirection === "desc" && "rotate-180"
                    )} />
                  </div>
                </TableHead>
                
                {/* Prazo - Clicável */}
                <TableHead 
                  className="font-medium text-center min-w-[100px] cursor-pointer hover:bg-muted/80 select-none transition-colors"
                  onClick={() => handleColumnSort("due_date")}
                >
                  <div className="flex items-center justify-center gap-1">
                    Prazo
                    <ArrowUpDown className={cn(
                      "h-3 w-3 transition-transform",
                      sortBy === "due_date" ? "text-primary" : "text-muted-foreground/50",
                      sortBy === "due_date" && sortDirection === "desc" && "rotate-180"
                    )} />
                  </div>
                </TableHead>

                {/* Etapa do Funil - Clicável */}
                {isInVendasSector && (
                  <TableHead 
                    className="font-medium text-center min-w-[100px] cursor-pointer hover:bg-muted/80 select-none transition-colors"
                    onClick={() => handleColumnSort("stage")}
                  >
                    <div className="flex items-center justify-center gap-1">
                      Etapa
                      <ArrowUpDown className={cn(
                        "h-3 w-3 transition-transform",
                        sortBy === "stage" ? "text-primary" : "text-muted-foreground/50",
                        sortBy === "stage" && sortDirection === "desc" && "rotate-180"
                      )} />
                    </div>
                  </TableHead>
                )}
                
                <TableHead className="font-medium text-center min-w-[110px]">Ferramenta</TableHead>

                <TableHead className="font-medium min-w-[120px]">
                  {isInVendasSector ? "Contexto" : "Cliente"}
                </TableHead>
                
                {/* Responsável - Clicável */}
                <TableHead 
                  className="font-medium text-center min-w-[80px] cursor-pointer hover:bg-muted/80 select-none transition-colors"
                  onClick={() => handleColumnSort("responsible")}
                >
                  <div className="flex items-center justify-center gap-1">
                    Responsável
                    <ArrowUpDown className={cn(
                      "h-3 w-3 transition-transform",
                      sortBy === "responsible" ? "text-primary" : "text-muted-foreground/50",
                      sortBy === "responsible" && sortDirection === "desc" && "rotate-180"
                    )} />
                  </div>
                </TableHead>
                
                <TableHead className="font-medium text-right min-w-[60px]">Ação</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading && tasks.length === 0 ? (
                // Skeleton de carregamento inicial para não parecer que travou
                Array.from({ length: 6 }).map((_, i) => (
                  <TableRow key={`sk-${i}`} className="hover:bg-transparent">
                    <TableCell><Skeleton className="h-4 w-4 rounded" /></TableCell>
                    <TableCell>
                      <div className="space-y-2">
                        <Skeleton className="h-4 w-48" />
                        <Skeleton className="h-3 w-32" />
                      </div>
                    </TableCell>
                    <TableCell className="text-center"><Skeleton className="h-6 w-20 mx-auto rounded-full" /></TableCell>
                    <TableCell className="text-center"><Skeleton className="h-6 w-16 mx-auto rounded-full" /></TableCell>
                    <TableCell className="text-center"><Skeleton className="h-5 w-24 mx-auto" /></TableCell>
                    {isInVendasSector && <TableCell className="text-center"><Skeleton className="h-5 w-20 mx-auto" /></TableCell>}
                    <TableCell className="text-center"><Skeleton className="h-5 w-20 mx-auto" /></TableCell>
                    <TableCell><Skeleton className="h-4 w-28" /></TableCell>
                    <TableCell className="text-center"><Skeleton className="h-7 w-7 mx-auto rounded-full" /></TableCell>
                    <TableCell className="text-right"><Skeleton className="h-8 w-8 ml-auto rounded" /></TableCell>
                  </TableRow>
                ))
              ) : tasks.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={isInVendasSector ? 10 : 9} className="text-center py-12">
                    <div className="flex flex-col items-center text-muted-foreground">
                      <div className="p-4 rounded-full bg-muted/50 mb-4">
                        <ClipboardList className="h-10 w-10 opacity-50" />
                      </div>
                      <p className="font-medium">Nenhuma tarefa encontrada</p>
                      <p className="text-sm mt-1">Clique em "Nova Tarefa" para começar</p>
                    </div>
                  </TableCell>
                </TableRow>
              ) : (
                <VirtualRows
                  items={tasks}
                  getKey={(task) => task.id}
                  estimateSize={70}
                  spacer="tr"
                  colSpan={isInVendasSector ? 10 : 9}
                  renderRow={(task, rowProps) => {
                  // Find the custom status for this task, with fallback for legacy completed tasks
                  let taskStatus = customStatuses.find(s => s.id === task.custom_status_id);
                  if (!taskStatus && task.completed_at) {
                    // Task was completed via legacy method, find the first completed status
                    taskStatus = customStatuses.find(s => s.is_completed_status);
                  }
                  if (!taskStatus && !task.completed_at) {
                    // Fallback: mostrar tarefas sem status como "Pendente" (status default)
                    taskStatus = customStatuses.find(s => s.is_default)
                      ?? customStatuses.find(s => s.name.toLowerCase().includes('pendente'));
                  }
                  const isCompleted = taskStatus?.is_completed_status || task.completed_at !== null;
                  const priorityConfig = PRIORITY_CONFIG[task.priority];
                  const dueDateInfo = getDueDateInfo(task);

                  return (
                    <TableRow 
                      key={task.id} 
                      {...rowProps}
                      className={cn(
                        "hover:bg-muted/30 cursor-pointer",
                        isCompleted && "opacity-60",
                        selectionMode && selectedTaskIds.has(task.id) && "bg-primary/10 hover:bg-primary/15 opacity-100"
                      )}
                      onClick={(e) => {
                        // Don't trigger row click on interactive elements
                        const target = e.target as HTMLElement;
                        if (target.closest('button, [role="checkbox"], [role="menuitem"], a, [data-radix-collection-item]')) return;
                        if (selectionMode) { toggleTaskSelected(task.id); return; }
                        handleTaskRowClick(task);
                      }}
                    >
                      <TableCell className="text-center">
                        {selectionMode ? (
                          <Checkbox
                            checked={selectedTaskIds.has(task.id)}
                            disabled={bulkBusy}
                            onCheckedChange={() => toggleTaskSelected(task.id)}
                            aria-label={`Selecionar ${task.activity_type?.name || task.title}`}
                          />
                        ) : (
                        <Checkbox
                          checked={isCompleted}
                          onCheckedChange={() => {
                            // Find first completed status or first non-completed status
                            const completedStatus = customStatuses.find(s => s.is_completed_status);
                            const pendingStatus = customStatuses.find(s => !s.is_completed_status);
                            const newStatusId = isCompleted ? pendingStatus?.id : completedStatus?.id;
                            if (newStatusId) handleStatusChange(task.id, newStatusId as Task["status"]);
                          }}
                          className={cn(
                            "h-4 w-4 rounded-full border transition-colors",
                            isCompleted ? "bg-success border-success text-white" : "border-muted-foreground/40"
                          )}
                        />
                        )}
                      </TableCell>
                      <TableCell>
                        <div className="min-w-0">
                          <p className={cn(
                            "font-medium truncate",
                            isCompleted && "line-through text-muted-foreground"
                          )}>
                            {task.activity_type?.name || task.title}
                          </p>
                          {task.description && (
                            <p className="text-xs text-muted-foreground truncate mt-0.5 max-w-[300px]">
                              {task.description}
                            </p>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="text-center">
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <button 
                              className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-xs font-medium cursor-pointer hover:opacity-80 transition-opacity"
                              style={{ 
                                backgroundColor: taskStatus ? `${taskStatus.color}20` : undefined,
                                color: taskStatus?.color 
                              }}
                            >
                              <span 
                                className="w-2 h-2 rounded-full" 
                                style={{ backgroundColor: taskStatus?.color }}
                              />
                              <span>{taskStatus?.name || "Sem status"}</span>
                            </button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="center" className="w-44">
                            {customStatuses.map((status) => (
                              <DropdownMenuItem
                                key={status.id}
                                onClick={() => handleStatusChange(task.id, status.id as Task["status"])}
                                className={cn(task.custom_status_id === status.id && "bg-muted")}
                              >
                                <span 
                                  className="mr-2 w-2 h-2 rounded-full" 
                                  style={{ backgroundColor: status.color }}
                                />
                                {status.name}
                              </DropdownMenuItem>
                            ))}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                      <TableCell className="text-center">
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <button className={cn(
                              "inline-flex px-2 py-1 rounded-md text-xs font-medium cursor-pointer hover:opacity-80 transition-opacity",
                              priorityConfig.className
                            )}>
                              {priorityConfig.label}
                            </button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="center" className="w-32">
                            {Object.entries(PRIORITY_CONFIG).map(([priority, config]) => (
                              <DropdownMenuItem
                                key={priority}
                                onClick={() => handlePriorityChange(task.id, priority as Task["priority"])}
                                className={cn(task.priority === priority && "bg-muted")}
                              >
                                <span className={cn("w-2 h-2 rounded-full mr-2", 
                                  priority === "urgent" && "bg-danger",
                                  priority === "high" && "bg-warning",
                                  priority === "medium" && "bg-info",
                                  priority === "low" && "bg-muted-foreground"
                                )} />
                                {config.label}
                              </DropdownMenuItem>
                            ))}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                      <TableCell className="text-center">
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <button className={cn(
                              "inline-flex items-center gap-1 text-xs cursor-pointer hover:opacity-80 transition-opacity",
                              dueDateInfo ? dueDateInfo.className : "text-muted-foreground"
                            )}>
                              <Calendar className="h-3 w-3" />
                              <span>{dueDateInfo ? dueDateInfo.text : "Definir"}</span>
                            </button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="center" className="w-36">
                            <DropdownMenuItem onClick={() => handleDueDateChange(task.id, new Date().toISOString().split('T')[0])}>
                              Hoje
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={() => {
                              const tomorrow = new Date();
                              tomorrow.setDate(tomorrow.getDate() + 1);
                              handleDueDateChange(task.id, tomorrow.toISOString().split('T')[0]);
                            }}>
                              Amanhã
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={() => {
                              const nextWeek = new Date();
                              nextWeek.setDate(nextWeek.getDate() + 7);
                              handleDueDateChange(task.id, nextWeek.toISOString().split('T')[0]);
                            }}>
                              Em 1 semana
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={() => {
                              const nextMonth = new Date();
                              nextMonth.setMonth(nextMonth.getMonth() + 1);
                              handleDueDateChange(task.id, nextMonth.toISOString().split('T')[0]);
                            }}>
                              Em 1 mês
                            </DropdownMenuItem>
                            {task.due_date && (
                              <DropdownMenuItem 
                                onClick={() => handleDueDateChange(task.id, null)}
                                className="text-destructive"
                              >
                                Remover prazo
                              </DropdownMenuItem>
                            )}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                      {/* Etapa do Funil */}
                      {isInVendasSector && (
                        <TableCell className="text-center">
                          {task.deals?.stage ? (
                            <span
                              className="inline-flex px-2 py-1 rounded-md text-xs font-medium"
                              style={{
                                backgroundColor: `${task.deals.stage.color}20`,
                                color: task.deals.stage.color,
                              }}
                            >
                              {task.deals.stage.name}
                            </span>
                          ) : (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </TableCell>
                      )}
                      <TableCell className="text-center">
                        {task.contact_channel ? (
                          <span className="inline-flex px-2 py-1 rounded-md text-xs font-medium bg-muted text-foreground/80">
                            {getContactChannelLabel(task.contact_channel)}
                          </span>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-col gap-0.5">
                          {isInVendasSector && task.deals ? (
                            <Link 
                              to={`/pipeline?deal=${task.deal_id}`}
                              className="flex items-center gap-1.5 text-xs hover:text-primary transition-colors"
                            >
                              <TrendingUp className="h-3 w-3 text-info" />
                              <span className="truncate max-w-[100px]">{task.deals.title}</span>
                            </Link>
                          ) : null}
                          {isInVendasSector && task.leads ? (
                            <Link 
                              to={`/leads?lead=${task.lead_id}`}
                              className="flex items-center gap-1.5 text-xs hover:text-primary transition-colors"
                            >
                              <User2 className="h-3 w-3 text-warning" />
                              <span className="truncate max-w-[100px]">{task.leads.full_name}</span>
                            </Link>
                          ) : null}
                          {task.clients ? (
                            <Link 
                              to={`/clients/${task.client_id}`}
                              className="flex items-center gap-1.5 text-xs hover:text-primary transition-colors"
                            >
                              <User2 className="h-3 w-3 text-muted-foreground" />
                              <span className="truncate max-w-[100px]">{task.clients.full_name}</span>
                            </Link>
                          ) : null}
                          {(!isInVendasSector || (!task.deals && !task.leads)) && !task.clients && (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="text-center">
                        {task.assigned_user ? (
                          task.assigned_user.is_active === false ? (
                            <TooltipProvider>
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <Badge variant="outline" className="text-[10px] border-dashed text-muted-foreground font-normal">
                                    Usuário inativo
                                  </Badge>
                                </TooltipTrigger>
                                <TooltipContent side="top" className="text-xs">
                                  <span className="font-medium">{task.assigned_user.name}</span> (inativo)
                                </TooltipContent>
                              </Tooltip>
                            </TooltipProvider>
                          ) : (
                            <TooltipProvider>
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <Avatar className="h-7 w-7 mx-auto border-2 border-background shadow-sm">
                                    <AvatarImage src={task.assigned_user.avatar_url || undefined} />
                                    <AvatarFallback className="text-[10px] bg-primary/10 text-primary font-medium">
                                      {getInitials(task.assigned_user.name)}
                                    </AvatarFallback>
                                  </Avatar>
                                </TooltipTrigger>
                                <TooltipContent side="top" className="text-xs">
                                  <span className="font-medium">{task.assigned_user.name}</span>
                                </TooltipContent>
                              </Tooltip>
                            </TooltipProvider>
                          )
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" className="h-8 w-8">
                              <MoreVertical className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-48">
                            {(() => {
                              const contactInfo = getContactInfoFromTask(task);
                              if (!contactInfo) return null;
                              return (
                                <DropdownMenuItem
                                  onClick={() => openZappConversation({
                                    phone: contactInfo.phone,
                                    clientId: contactInfo.clientId,
                                    leadId: contactInfo.leadId,
                                    name: contactInfo.name || undefined,
                                  })}
                                  className="text-success dark:text-success"
                                  disabled={zappLoading}
                                >
                                  <MessageCircle className="mr-2 h-4 w-4" />
                                  Conversar
                                </DropdownMenuItem>
                              );
                            })()}
                            {task.deals && task.deal_id && (
                              <DropdownMenuItem 
                                onClick={() => navigate(`/pipeline?deal=${task.deal_id}`)}
                                className="text-info dark:text-info"
                              >
                                <TrendingUp className="mr-2 h-4 w-4" />
                                Ver Negócio
                              </DropdownMenuItem>
                            )}
                            <DropdownMenuItem onClick={() => openEditDialog(task)}>
                              <Pencil className="mr-2 h-4 w-4" />
                              Editar
                            </DropdownMenuItem>
                            <DropdownMenuItem 
                              onClick={() => openDeleteDialog(task)}
                              className="text-destructive focus:text-destructive"
                            >
                              <Trash2 className="mr-2 h-4 w-4" />
                              Excluir
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    </TableRow>
                  );
                  }}
                />
              )}
            </TableBody>
          </Table>
        </div>
      </ScrollArea>
    </Card>
    </>
    )
  );

  const renderTasksMobileHeader = () => {
    const statusOpts = [
      { value: "all", label: "Todas", count: serverSearch ? (searchCounts?.total ?? 0) : baseFilteredTasks.length, color: undefined as string | undefined },
      ...customStatuses.filter((s) => !s.name.toLowerCase().includes("cancel")).map((s) => ({ value: s.id, label: s.name, count: statusCounts[s.id] || 0, color: s.color })),
      { value: "__overdue__", label: "Atrasadas", count: overdueCount, color: "hsl(var(--destructive))" },
    ];
    const current = statusOpts.find((o) => o.value === (activeTab || "all")) ?? statusOpts[0];
    return (
      <div className="lg:hidden space-y-3">
        <div className="-mx-1 flex items-center gap-1">
          {viewMode === "list" ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button type="button" className="inline-flex h-11 min-w-0 items-center gap-1.5 rounded-full px-3 text-[15px] font-semibold hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring touch-press" aria-label={`Status: ${current.label}, ${current.count} tarefas. Trocar status`}>
                  <span className="truncate">{current.label}</span>
                  <span className="font-normal tabular-nums text-muted-foreground">· {current.count}</span>
                  <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-64 max-h-[60dvh] overflow-y-auto">
                <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Status da tarefa</DropdownMenuLabel>
                {statusOpts.map((o) => (
                  <DropdownMenuItem key={o.value} className="h-11 justify-between" onSelect={() => setActiveTab(o.value === "all" ? null : o.value)}>
                    <span className="flex min-w-0 items-center gap-2">
                      <Check className={cn("h-4 w-4 shrink-0", current.value === o.value ? "text-accent" : "opacity-0")} />
                      {o.color && <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: o.color }} />}
                      <span className="truncate">{o.label}</span>
                    </span>
                    <span className="tabular-nums text-muted-foreground">{o.count}</span>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <span className="px-3 text-[15px] font-semibold">Kanban</span>
          )}
          <div className="ml-auto flex items-center gap-1">
            <button type="button" className={cn(MobileIconButtonClass(), "bg-primary text-primary-foreground hover:bg-primary/90")} onClick={() => openNewTaskDialog()} aria-label="Nova tarefa">
              <Plus className="h-5 w-5" />
            </button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button type="button" className={MobileIconButtonClass()} aria-label="Mais ações">
                  <MoreHorizontal className="h-5 w-5" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-64">
                <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Visualização</DropdownMenuLabel>
                <DropdownMenuItem className="h-11" onSelect={() => setViewMode("list")}>
                  <Check className={cn("mr-2 h-4 w-4", viewMode === "list" ? "text-accent" : "opacity-0")} />Lista
                </DropdownMenuItem>
                <DropdownMenuItem className="h-11" onSelect={() => setViewMode("kanban")}>
                  <Check className={cn("mr-2 h-4 w-4", viewMode === "kanban" ? "text-accent" : "opacity-0")} />Kanban
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                {viewMode === "list" && (
                  <DropdownMenuItem className="h-11" onSelect={() => selectionMode ? cancelSelection() : setSelectionMode(true)}>
                    <ListChecks className="mr-2 h-4 w-4" />{selectionMode ? "Cancelar seleção" : "Selecionar tarefas"}
                  </DropdownMenuItem>
                )}
                {canExportTasks && (
                  <DropdownMenuItem className="h-11" onSelect={() => handleExportTasks()}>
                    <Download className="mr-2 h-4 w-4" />Exportar tarefas
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem className="h-11" onSelect={() => setTimeout(() => setRulerLaunchOpen(true), 0)}>
                  <CalendarClock className="mr-2 h-4 w-4" />Régua de relacionamento
                </DropdownMenuItem>
                <DropdownMenuItem className="h-11" onSelect={() => setTimeout(() => setStatusManagerOpen(true), 0)}>
                  <Settings className="mr-2 h-4 w-4" />Personalizar status
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input type="search" aria-label="Buscar tarefas" placeholder="Buscar tarefas" value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} className="h-11 rounded-xl border-transparent bg-muted/70 pl-10 shadow-none focus-visible:bg-card" />
          </div>
          <button ref={tasksFiltersBtnRef} type="button" onClick={() => setTasksFiltersOpen(true)} className={cn(MobileIconButtonClass(tasksFiltersActive), "relative rounded-xl bg-muted/70")} aria-label={tasksFiltersActive ? "Filtros (ativos)" : "Filtros"}>
            <SlidersHorizontal className="h-5 w-5" />
            {tasksFiltersActive && <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-accent ring-2 ring-background" aria-hidden />}
          </button>
        </div>

        <div className="flex min-h-[44px] items-center gap-2">
        <button type="button" onClick={() => setShowTaskIndicators((v) => !v)} aria-expanded={showTaskIndicators} aria-label="Mostrar indicadores" className="flex min-h-[44px] min-w-0 flex-1 items-center gap-1.5 text-left text-[13px] text-muted-foreground tabular-nums">
          <span>Pendentes <b className="font-semibold text-foreground">{pendingCount}</b></span>
          <span aria-hidden>·</span>
          <span>Atrasadas <b className={cn("font-semibold", overdueCount > 0 ? "text-destructive" : "text-foreground")}>{overdueCount}</b></span>
          <span aria-hidden>·</span>
          <span>Concluídas <b className="font-semibold text-foreground">{doneCount}</b></span>
          <ChevronDown className={cn("ml-auto h-4 w-4 shrink-0 transition-transform", showTaskIndicators && "rotate-180")} />
        </button>
        {tasksFiltersActive && <button type="button" onClick={clearTaskFilters} className="h-8 shrink-0 text-[13px] font-medium text-foreground">Limpar filtros</button>}
        </div>
        {showTaskIndicators && (
          <div className="grid grid-cols-3 gap-2">
            {[
              { label: "Pendentes", value: pendingCount, cls: "" },
              { label: "Atrasadas", value: overdueCount, cls: overdueCount > 0 ? "text-destructive" : "" },
              { label: "Concluídas", value: doneCount, cls: "" },
            ].map((k) => (
              <div key={k.label} className="rounded-2xl bg-card px-3 py-2.5 shadow-ios">
                <p className="text-[11px] text-muted-foreground">{k.label}</p>
                <p className={cn("text-xl font-semibold tabular-nums", k.cls)}>{k.value}</p>
              </div>
            ))}
            <p className="col-span-3 text-[11px] text-muted-foreground">Concluídas contam pela data de conclusão no período; as demais, pelo prazo.</p>
          </div>
        )}

        <Drawer open={tasksFiltersOpen} onOpenChange={(o) => { setTasksFiltersOpen(o); if (!o) setTimeout(() => tasksFiltersBtnRef.current?.focus(), 350); }} shouldScaleBackground={false}>
          <DrawerContent className="max-h-[88dvh] lg:hidden" aria-describedby={undefined} onCloseAutoFocus={(e) => { e.preventDefault(); tasksFiltersBtnRef.current?.focus(); }}>
            <DrawerHeader className="flex items-center justify-between px-4 py-2 text-left">
              <DrawerTitle className="text-[17px] font-semibold">Filtros e ordenação</DrawerTitle>
              <DrawerClose asChild>
                <button type="button" className={MobileIconButtonClass()} aria-label="Fechar filtros"><X className="h-5 w-5" /></button>
              </DrawerClose>
            </DrawerHeader>
            <div className="flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 pb-4 [&>div]:!w-full [&_button[role=combobox]]:!h-11 [&_button[role=combobox]]:!w-full [&_button[role=combobox]]:bg-card">
              {!isLgViewport && taskFilterItems}
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1.5">
                  <Label htmlFor="tasks-m-start" className="text-xs text-muted-foreground">De</Label>
                  <Input id="tasks-m-start" type="date" value={filterDateStart} onChange={(e) => setFilterDateStart(e.target.value)} className="h-11 bg-card" />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="tasks-m-end" className="text-xs text-muted-foreground">Até</Label>
                  <Input id="tasks-m-end" type="date" value={filterDateEnd} onChange={(e) => setFilterDateEnd(e.target.value)} className="h-11 bg-card" />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Direção da ordenação</Label>
                <div className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1" role="radiogroup" aria-label="Direção da ordenação">
                  {(["asc", "desc"] as SortDirection[]).map((d) => (
                    <button key={d} type="button" role="radio" aria-checked={sortDirection === d} onClick={() => setSortDirection(d)} className={cn("h-10 rounded-lg text-sm font-medium", sortDirection === d ? "bg-card text-foreground shadow-sm" : "text-muted-foreground")}>
                      {d === "asc" ? "Crescente" : "Decrescente"}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <DrawerFooter className="flex-row gap-2 border-t border-border/60 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              <Button variant="ghost" className="h-11 flex-1" onClick={clearTaskFilters} disabled={!tasksFiltersActive}>Limpar tudo</Button>
              <DrawerClose asChild><Button className="h-11 flex-[2]">Ver tarefas</Button></DrawerClose>
            </DrawerFooter>
          </DrawerContent>
        </Drawer>
      </div>
    );
  };

  const tasksFiltersActive = filterUser !== "all" || filterActivityType !== "all" || filterDateStart !== "" || filterDateEnd !== "" || filterStage !== "all" || filterLead !== "all";
  const clearTaskFilters = () => {
    setFilterUser("all");
    setFilterActivityType("all");
    setFilterDateStart("");
    setFilterDateEnd("");
    setFilterStage("all");
    setFilterLead("all");
  };
  const taskFilterItems = (<>
        <FilterItem>
          <Select value={filterUser} onValueChange={handleUserFilterChange}>
            <SelectTrigger aria-label="Pessoa vinculada" className="w-full sm:w-[180px] h-10">
              <div className="flex items-center gap-2">
                <Filter className="h-4 w-4 text-muted-foreground" />
                <SelectValue placeholder="Pessoa vinculada" />
              </div>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos</SelectItem>
              <SelectItem value="mine">
                <div className="flex items-center gap-2">
                  <span>🎯</span>
                  <span>Minhas tarefas</span>
                </div>
              </SelectItem>
              {users.map((user) => (
                <SelectItem key={user.id} value={user.id}>
                  <div className="flex items-center gap-2">
                    <Avatar className="h-5 w-5">
                      <AvatarImage src={user.avatar_url || undefined} />
                      <AvatarFallback className="text-[9px]">
                        {getInitials(user.name)}
                      </AvatarFallback>
                    </Avatar>
                    <span>{user.name}</span>
                  </div>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FilterItem>
        <FilterItem>
          <Select value={filterActivityType} onValueChange={setFilterActivityType}>
            <SelectTrigger aria-label="Tipo de tarefa" className="w-full sm:w-[180px] h-10">
              <div className="flex items-center gap-2">
                <ClipboardList className="h-4 w-4 text-muted-foreground" />
                <SelectValue placeholder="Tipo de Tarefa" />
              </div>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos os tipos</SelectItem>
              {activityTypes.map((type) => (
                <SelectItem key={type.id} value={type.id}>
                  <div className="flex items-center gap-2">
                    <span 
                      className="w-2 h-2 rounded-full" 
                      style={{ backgroundColor: type.color || '#6b7280' }}
                    />
                    <span>{type.name}</span>
                  </div>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FilterItem>
        {isInVendasSector && (
          <FilterItem>
            <Select value={filterStage} onValueChange={setFilterStage}>
              <SelectTrigger aria-label="Etapa do funil" className="w-full sm:w-[180px] h-10">
                <div className="flex items-center gap-2">
                  <TrendingUp className="h-4 w-4 text-muted-foreground" />
                  <SelectValue placeholder="Etapa do Funil" />
                </div>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas as etapas</SelectItem>
                {stageGroups.map((group) => (
                  <SelectGroup key={group.id}>
                    <SelectLabel className="pl-2 pt-2 text-[11px] uppercase tracking-wide text-muted-foreground border-t border-border/60 mt-1">
                      Funil {group.name}
                    </SelectLabel>
                    {group.stages.map((stage) => (
                      <SelectItem key={stage.id} value={stage.id}>
                        <div className="flex items-center gap-2">
                          <span
                            className="w-2 h-2 rounded-full"
                            style={{ backgroundColor: stage.color }}
                          />
                          <span>{stage.name}</span>
                          <span className="text-xs text-muted-foreground">({group.name})</span>
                        </div>
                      </SelectItem>
                    ))}
                  </SelectGroup>
                ))}
              </SelectContent>
            </Select>
          </FilterItem>
        )}
        <FilterItem>
          <Popover open={leadFilterOpen} onOpenChange={setLeadFilterOpen}>
            <PopoverTrigger asChild>
              <Button
                variant="outline"
                role="combobox"
                aria-label="Negociação"
                aria-expanded={leadFilterOpen}
                className="w-full sm:w-[240px] h-10 justify-between font-normal"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Briefcase className="h-4 w-4 text-muted-foreground shrink-0" />
                  <span className="truncate">
                    {selectedLeadOption ? selectedLeadOption.label : "Todas as negociações"}
                  </span>
                </span>
                <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-[320px] p-0" align="start">
              <Command>
                <CommandInput placeholder="Buscar negociação ou lead..." />
                <CommandList>
                  <CommandEmpty>Nenhuma negociação nas tarefas carregadas.</CommandEmpty>
                  <CommandGroup>
                    <CommandItem
                      value="Todas as negociações"
                      onSelect={() => {
                        setFilterLead("all");
                        setLeadFilterOpen(false);
                      }}
                    >
                      Todas as negociações
                    </CommandItem>
                    {leadOptions.map((opt) => (
                      <CommandItem
                        key={opt.key}
                        value={`${opt.label} ${opt.sublabel ?? ""}`}
                        onSelect={() => {
                          setFilterLead(opt.key);
                          setLeadFilterOpen(false);
                        }}
                      >
                        <div className="flex items-center justify-between gap-2 w-full min-w-0">
                          <div className="min-w-0">
                            <p className="truncate text-sm">{opt.label}</p>
                            {opt.sublabel && (
                              <p className="truncate text-xs text-muted-foreground">{opt.sublabel}</p>
                            )}
                          </div>
                          <Badge variant="secondary" className="shrink-0 text-[10px]">
                            {opt.count}
                          </Badge>
                        </div>
                      </CommandItem>
                    ))}
                  </CommandGroup>
                </CommandList>
              </Command>
            </PopoverContent>
          </Popover>
        </FilterItem>
        {selectedLeadOption && (
          <FilterItem>
            <Button
              variant="secondary"
              className="h-10 gap-2"
              onClick={() => {
                const [kind, id] = filterLead.split(":");
                navigate(kind === "deal" ? `/pipeline?deal=${id}` : `/leads?lead=${id}`);
              }}
            >
              <ArrowRight className="h-4 w-4" />
              Ver no pipeline
            </Button>
          </FilterItem>
        )}
        <FilterItem>
          <Select value={sortBy} onValueChange={(v) => setSortBy(v as SortOption)}>
            <SelectTrigger aria-label="Ordenar por" className="w-full sm:w-[160px] h-10">
              <div className="flex items-center gap-2">
                <ArrowUpDown className="h-4 w-4 text-muted-foreground" />
                <SelectValue placeholder="Ordenar por" />
              </div>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="priority">Prioridade</SelectItem>
              <SelectItem value="due_date">Data de entrega</SelectItem>
              <SelectItem value="created_at">Data de criação</SelectItem>
              {isInVendasSector && <SelectItem value="stage">Etapa do funil</SelectItem>}
            </SelectContent>
          </Select>
        </FilterItem>
  </>);

  return (
    <div className="px-4 pt-2 pb-6 sm:px-6 lg:p-8 space-y-3 lg:space-y-6 animate-fade-in">
      {renderTasksMobileHeader()}
      {/* Header */}
      <div className="hidden lg:flex flex-col gap-6">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-gradient-to-br from-primary/20 to-primary/5 border border-primary/10">
                <ListTodo className="h-6 w-6 text-primary" />
              </div>
              <div>
                <h1 className="text-2xl font-bold tracking-tight">Tarefas</h1>
                <p className="text-sm text-muted-foreground">
                  Gerencie suas tarefas e acompanhe o progresso
                </p>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {/* Date Range Filter */}
            <div className="flex w-full items-center gap-1.5 sm:w-auto">
              <label className="text-xs text-muted-foreground whitespace-nowrap">De</label>
              <Input
                type="date"
                value={filterDateStart}
                onChange={(e) => setFilterDateStart(e.target.value)}
                className="h-9 min-w-0 flex-1 sm:w-[150px] sm:flex-none"
              />
              <label className="text-xs text-muted-foreground whitespace-nowrap">Até</label>
              <Input
                type="date"
                value={filterDateEnd}
                onChange={(e) => setFilterDateEnd(e.target.value)}
                className="h-9 min-w-0 flex-1 sm:w-[150px] sm:flex-none"
              />
              {(filterDateStart || filterDateEnd) && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8"
                  onClick={() => { setFilterDateStart(""); setFilterDateEnd(""); }}
                >
                  <XCircle className="h-4 w-4 text-muted-foreground" />
                </Button>
              )}
            </div>

            {/* View Mode Toggle */}
            <div className="flex items-center border rounded-lg p-1 bg-muted/50">
              <Button
                variant={viewMode === "list" ? "secondary" : "ghost"}
                size="sm"
                onClick={() => setViewMode("list")}
                className="h-8 px-3"
              >
                <List className="h-4 w-4 mr-1.5" />
                Lista
              </Button>
              <Button
                variant={viewMode === "kanban" ? "secondary" : "ghost"}
                size="sm"
                onClick={() => setViewMode("kanban")}
                className="h-8 px-3"
              >
                <LayoutGrid className="h-4 w-4 mr-1.5" />
                Kanban
              </Button>
            </div>
            {viewMode === "list" && (
              <Button
                variant={selectionMode ? "secondary" : "outline"}
                size="sm"
                onClick={() => selectionMode ? cancelSelection() : setSelectionMode(true)}
                className="h-9"
                aria-pressed={selectionMode}
              >
                <ListChecks className="h-4 w-4 mr-1.5" />
                Selecionar
              </Button>
            )}
            {canExportTasks && (
              <Button
                variant="outline"
                size="sm"
                onClick={handleExportTasks}
                className="h-9"
              >
                <Download className="h-4 w-4 mr-1.5" />
                Exportar
              </Button>
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={() => setRulerLaunchOpen(true)}
              className="h-9"
            >
              <CalendarClock className="h-4 w-4 mr-1.5" />
              Régua
            </Button>

            <Button 
              variant="outline"
              size="sm"
              onClick={() => setStatusManagerOpen(true)}
              className="h-9"
            >
              <Settings className="h-4 w-4 mr-1.5" />
              Personalizar
            </Button>


            <Button 
              onClick={() => openNewTaskDialog()}
              className="shadow-sm"
            >
              <Plus className="h-4 w-4 mr-2" />
              Nova Tarefa
            </Button>
          </div>
        </div>

        {/* Stats Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Card className="border-l-4 border-l-amber-500 bg-gradient-to-r from-warning/5 to-transparent">
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Pendentes</p>
                  <p className="text-3xl font-bold mt-1">{pendingCount}</p>
                </div>
                <div className="p-2.5 rounded-full bg-warning/10">
                  <Clock className="h-5 w-5 text-warning" />
                </div>
              </div>
            </CardContent>
          </Card>


          <Card className={cn(
            "border-l-4 bg-gradient-to-r to-transparent",
            overdueCount > 0 
              ? "border-l-destructive from-destructive/5" 
              : "border-l-muted from-muted/5"
          )}>
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Atrasadas</p>
                  <p className={cn(
                    "text-3xl font-bold mt-1",
                    overdueCount > 0 && "text-destructive"
                  )}>{overdueCount}</p>
                </div>
                <div className={cn(
                  "p-2.5 rounded-full",
                  overdueCount > 0 ? "bg-destructive/10" : "bg-muted"
                )}>
                  <AlertTriangle className={cn(
                    "h-5 w-5",
                    overdueCount > 0 ? "text-destructive" : "text-muted-foreground"
                  )} />
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="border-l-4 border-l-green-500 bg-gradient-to-r from-success/5 to-transparent">
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Concluídas</p>
                  <p className="text-3xl font-bold mt-1">{doneCount}</p>
                </div>
                <div className="p-2.5 rounded-full bg-success/10">
                  <CheckCircle2 className="h-5 w-5 text-success" />
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Filters */}
      <FilterBar
        className="hidden lg:flex"
        searchValue={searchTerm}
        onSearchChange={setSearchTerm}
        searchPlaceholder="Buscar por título, descrição ou cliente..."
        filtersActive={tasksFiltersActive}
        onClearFilters={clearTaskFilters}
      >
        {isLgViewport && taskFilterItems}
      </FilterBar>

      {serverSearch && (tasksError || searchCountsError) && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          <span>Não foi possível carregar a busca. Os números e a lista abaixo podem não refletir este termo.</span>
          <Button variant="outline" size="sm" className="min-h-11" onClick={() => { refetchTasks(); refetchSearchCounts(); }}>
            Tentar de novo
          </Button>
        </div>
      )}

      {/* Content based on view mode */}
      {viewMode === "kanban" ? (
        <>
          <TaskKanban
            tasks={serverSearch ? tasks : tasks.filter((task) => {
              const matchesSearch = matchesTaskSearch(task);
              
              const matchesUser = filterUser === "all" || 
                (filterUser === "mine" ? (task.assigned_to === currentUser?.id) : (task.assigned_to === filterUser));

              const matchesActivityType = filterActivityType === "all" || 
                task.activity_type?.id === filterActivityType;

              return matchesSearch && matchesUser && matchesActivityType;
            })}
            onEditTask={openEditDialog}
            onDeleteTask={openDeleteDialog}
            onStatusChange={handleStatusChange}
            onAddTask={openNewTaskDialog}
            columnLimit={kanbanLimit}
            onLongestColumn={setLongestColumn}
          />

          {renderLoadFooter()}
        </>
      ) : (
        <>
        {selectionMode && (
          <TaskBulkBar
            count={selectedTasks.length}
            completedCount={selectedTasks.filter((t) => t.completed_at).length}
            visibleCount={paginatedTasks.length}
            allSelected={allVisibleSelected}
            busy={bulkBusy}
            statuses={customStatuses as any}
            users={users}
            onToggleAll={toggleAllVisible}
            onApply={handleBulkAction}
            onCancel={cancelSelection}
          />
        )}
        <Tabs value={activeTab || "all"} onValueChange={(v) => setActiveTab(v === "all" ? null : v)} className="space-y-3 lg:space-y-4">
          <TabsList className="hidden lg:flex bg-muted/50 p-1 flex-wrap h-auto gap-1">
            <TabsTrigger 
              value="all" 
              className="gap-2 data-[state=active]:bg-background data-[state=active]:shadow-sm"
            >
              Todas
              {(serverSearch ? (searchCounts?.total ?? 0) : baseFilteredTasks.length) > 0 && (
                <Badge variant="secondary" className="h-5 px-1.5 text-[10px] ml-1">
                  {serverSearch ? searchCounts?.total : baseFilteredTasks.length}
                </Badge>
              )}
            </TabsTrigger>
            {customStatuses
              .filter((status) => !status.name.toLowerCase().includes("cancel"))
              .map((status) => (
                <TabsTrigger 
                  key={status.id} 
                  value={status.id} 
                  className="gap-2 data-[state=active]:bg-background data-[state=active]:shadow-sm"
                >
                  <span 
                    className="w-2 h-2 rounded-full" 
                    style={{ backgroundColor: status.color }}
                  />
                  {status.name}
                  {(statusCounts[status.id] || 0) > 0 && (
                    <Badge variant="secondary" className="h-5 px-1.5 text-[10px] ml-1">
                      {statusCounts[status.id]}
                    </Badge>
                  )}
                </TabsTrigger>
              ))}
            <TabsTrigger
              value="__overdue__"
              className="gap-2 data-[state=active]:bg-background data-[state=active]:shadow-sm"
            >
              <span className="w-2 h-2 rounded-full bg-destructive" />
              Atrasadas
              {overdueCount > 0 && (
                <Badge variant="secondary" className="h-5 px-1.5 text-[10px] ml-1">
                  {overdueCount}
                </Badge>
              )}
            </TabsTrigger>
          </TabsList>

          <TabsContent value="all" className="mt-0 lg:mt-6">
            {TaskTable({ tasks: paginatedTasks, isLoading: fetchingTasks })}
          </TabsContent>
          {customStatuses.map((status) => (
            <TabsContent key={status.id} value={status.id} className="mt-0 lg:mt-6">
              {TaskTable({ tasks: paginatedTasks, isLoading: fetchingTasks })}
            </TabsContent>
          ))}
          <TabsContent value="__overdue__" className="mt-0 lg:mt-6">
            {TaskTable({ tasks: paginatedTasks, isLoading: fetchingTasks })}
          </TabsContent>




          {/* Mensagem de fallback para buscas históricas demoradas */}
          {showSlowLoadMessage && (
            <div className="flex items-center justify-center gap-2 py-2 text-sm text-muted-foreground animate-pulse">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>A busca está demorando mais que o esperado... aguarde enquanto o histórico é carregado.</span>
            </div>
          )}

          {renderLoadFooter()}
        </Tabs>
        </>
      )}

      {/* Task Dialog */}
      <TaskDialog
        open={dialogOpen}
        onOpenChange={(open) => {
          setDialogOpen(open);
          if (!open) setFollowUpDealId(null);
        }}
        task={editingTask}
        dealId={followUpDealId || undefined}
        initialStatus={initialStatus}
        onSuccess={invalidateTasks}
      />

      {/* Deal Detail Sheet */}
      {isInVendasSector && (
        <DealDetailSheet
          open={isDealDetailOpen}
          onOpenChange={setIsDealDetailOpen}
          deal={selectedDealForDetail}
          stages={dealStages}
          allDeals={allDeals}
          onEdit={() => {
            setIsDealDetailOpen(false);
            if (selectedDealForDetail) {
              navigate(`/pipeline?deal=${selectedDealForDetail.id}`);
            }
          }}
          onMarkAsWon={async (dealId) => { await markAsWon(dealId); }}
          onMarkAsLost={async (dealId, reason) => { await markAsLost(dealId, reason); }}
          onReopen={async (dealId) => { await reopenDeal(dealId); }}
          onStageChange={async (dealId, stageId) => { return await moveDeal(dealId, stageId); }}
          onDealUpdated={invalidateTasks}
        />
      )}

      {/* Delete Dialog */}
      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir tarefa?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta ação não pode ser desfeita. A tarefa "{taskToDelete?.title}" será permanentemente excluída.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteTask} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Status Manager Dialog */}
      <TaskStatusManager 
        open={statusManagerOpen} 
        onOpenChange={setStatusManagerOpen} 
      />

      {/* Régua de relacionamento */}
      <RulerQuickLaunchDialog open={rulerLaunchOpen} onOpenChange={setRulerLaunchOpen} />

      
      {/* Dialogs for WhatsApp instance selection and PIN */}
      {InstanceSelectorDialog}
      {PinDialog}
    </div>
  );
}
