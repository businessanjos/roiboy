import { filterVisiblePeople, visiblePeopleQuery } from "@/lib/peopleVisibility";
import { clientFilterProducts } from "@/lib/clients/filterProducts";
import { formatRevenueMonth } from "@/lib/cs/clientRevenue";
import { useEffect, useState, useRef } from "react";
import { usePersistedFilter } from "@/hooks/usePersistedFilter";
import { useCompany } from "@/contexts/CompanyContext";
import { CompanyFilter } from "@/components/companies/CompanyFilter";
import { useCompanyClientList } from "@/hooks/useCompanyClientList";
import { Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { usePlanLimits } from "@/hooks/usePlanLimits";
import { useAuditLog } from "@/hooks/useAuditLog";
import { useSector } from "@/contexts/SectorContext";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Badge } from "@/components/ui/badge";
import { VipBadge } from "@/components/client/VipBadge";
import { getCountryFromPhone } from "@/lib/phoneCountry";
import { Checkbox } from "@/components/ui/checkbox";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Plus, Search, ArrowRight, ArrowUp, ArrowDown, ArrowUpDown, Upload, FileSpreadsheet, AlertCircle, CheckCircle2, Loader2, Download, Package, ChevronRight, RefreshCw, MessageCircle, Settings2, LayoutGrid, List, User, Camera, X, Layers, Check, Clock, AlertTriangle, CalendarIcon, Pencil, FileText, Filter, ChevronDown, XCircle, Lock, Trash2, Kanban, PauseCircle, Ban, GitMerge, ChevronLeft, Target, GraduationCap, TrendingUp, TrendingDown, Trophy, Building2, CalendarDays, MoreHorizontal, SlidersHorizontal, RotateCw } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Drawer, DrawerClose, DrawerContent, DrawerFooter, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { MobileListGroup, MobileListRow, MobileIconButtonClass } from "@/components/mobile/MobileListGroup";
import * as XLSX from "xlsx";
import { ClientKanban } from "@/components/client/ClientKanban";
import { OnboardingOrchestrated } from "@/components/client/OnboardingOrchestrated";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { ClinicUsageBadge } from "@/components/ryka/ClinicUsageBadge";

const RYKA_USAGE_OPTIONS = [
  { value: "em_uso", label: "Em uso (acessou em até 14 dias)" },
  { value: "atencao", label: "15 a 30 dias sem acesso" },
  { value: "parada", label: "Mais de 1 mês sem acesso" },
  { value: "sem_uso", label: "Sem uso (nunca acessou)" },
];
import { Progress } from "@/components/ui/progress";
import { toast } from "sonner";
import { ClientInfoForm, ClientFormData, getEmptyClientFormData, mergePendingEmail } from "@/components/client/ClientInfoForm";
import { validateCPF, validateCNPJ } from "@/lib/validators";
import { CustomFieldsManager, CustomField, FieldOption, FieldValueEditor } from "@/components/custom-fields";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { format, startOfDay, endOfDay, startOfMonth, endOfMonth, subDays, subMonths } from "date-fns";
import { ptBR } from "date-fns/locale";
import { cn } from "@/lib/utils";
import { PlanLimitAlert } from "@/components/plan/PlanLimitAlert";
import { ContractDialog } from "@/components/client/ContractDialog";
import { ProductDialog } from "@/components/client/ProductDialog";
import { DuplicateAlert } from "@/components/client/DuplicateAlert";
import { useDuplicateDetection } from "@/hooks/useDuplicateDetection";
import { MergeClientDialog } from "@/components/client/MergeClientDialog";
import { useClientMerge } from "@/hooks/useClientMerge";
import { useClientsFinancialStatusBatch } from "@/hooks/useClientsFinancialStatusBatch";
import { OverdueBadge } from "@/components/client/OverdueBadge";
import { RevenueImportDialog } from "@/components/client/RevenueImportDialog";
import { getCurrentClientProduct } from "@/lib/client/currentProduct";

// E.164 format: + followed by 1-15 digits
const E164_REGEX = /^\+[1-9]\d{1,14}$/;

const validateE164 = (phone: string): { valid: boolean; message?: string } => {
  if (!phone) return { valid: false, message: "Telefone é obrigatório" };
  if (!phone.startsWith("+")) return { valid: false, message: "Deve começar com +" };
  if (!E164_REGEX.test(phone)) return { valid: false, message: "Formato inválido. Ex: +5511999999999" };
  return { valid: true };
};

// Mask phone input to E.164 format
const formatPhoneE164 = (value: string): string => {
  let digits = value.replace(/[^\d+]/g, "");
  if (!digits.startsWith("+")) {
    digits = "+" + digits.replace(/\+/g, "");
  }
  digits = "+" + digits.slice(1).replace(/\+/g, "");
  return digits.slice(0, 16);
};

interface CsvRow {
  full_name: string;
  phone_e164: string;
  email?: string;
  cpf?: string;
  cnpj?: string;
  birth_date?: string;
  company_name?: string;
  tags?: string[];
  status?: string;
  zip_code?: string;
  street?: string;
  street_number?: string;
  neighborhood?: string;
  city?: string;
  state?: string;
  notes?: string;
  valid: boolean;
  error?: string;
}

interface Product {
  id: string;
  name: string;
  price: number;
  is_active: boolean;
}

// Helper to find column index with multiple possible names
const findColumnIndex = (header: string[], ...names: string[]): number => {
  return header.findIndex(h => names.some(name => h.includes(name.toLowerCase()) || h === name.toLowerCase()));
};

// Parse date from various formats
const parseDate = (dateStr: string): string | undefined => {
  if (!dateStr || !dateStr.trim()) return undefined;
  
  // Try DD/MM/YYYY format (Brazilian)
  const brMatch = dateStr.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (brMatch) {
    const [, day, month, year] = brMatch;
    return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  }
  
  // Try YYYY-MM-DD format
  const isoMatch = dateStr.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/);
  if (isoMatch) {
    const [, year, month, day] = isoMatch;
    return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  }
  
  return undefined;
};

// Format CPF (remove non-digits and validate length)
const formatCPF = (cpf: string): string | undefined => {
  if (!cpf) return undefined;
  const digits = cpf.replace(/\D/g, '');
  if (digits.length !== 11) return undefined;
  return digits;
};

// Format CNPJ (remove non-digits and validate length)
const formatCNPJ = (cnpj: string): string | undefined => {
  if (!cnpj) return undefined;
  const digits = cnpj.replace(/\D/g, '');
  if (digits.length !== 14) return undefined;
  return digits;
};

// Parse tags from comma-separated or semicolon-separated string
const parseTags = (tagsStr: string): string[] => {
  if (!tagsStr) return [];
  return tagsStr.split(/[;|]/).map(t => t.trim()).filter(t => t.length > 0);
};

// Validate status
const validateStatus = (status: string): string | undefined => {
  const validStatuses = ['active', 'inactive', 'prospect', 'churned', 'paused'];
  const normalized = status?.toLowerCase().trim();
  
  // Map Portuguese to English status
  const statusMap: Record<string, string> = {
    'ativo': 'active',
    'inativo': 'inactive',
    'prospecto': 'prospect',
    'churn': 'churned',
    'cancelado': 'churned',
    'pausado': 'paused',
  };
  
  if (statusMap[normalized]) return statusMap[normalized];
  if (validStatuses.includes(normalized)) return normalized;
  return undefined;
};

const parseCSV = (content: string): CsvRow[] => {
  const lines = content.split(/\r?\n/).filter(line => line.trim());
  if (lines.length < 2) return [];

  const header = lines[0].toLowerCase().split(/[,;]/).map(h => h.trim().replace(/"/g, ""));
  
  // Required columns
  const nameIndex = findColumnIndex(header, "nome", "name", "full_name", "nome completo");
  const phoneIndex = findColumnIndex(header, "telefone", "phone", "phone_e164", "celular", "whatsapp");

  if (nameIndex === -1 || phoneIndex === -1) {
    return [];
  }
  
  // Optional columns
  const emailIndex = findColumnIndex(header, "email", "e-mail", "email principal");
  const cpfIndex = findColumnIndex(header, "cpf");
  const cnpjIndex = findColumnIndex(header, "cnpj");
  const birthDateIndex = findColumnIndex(header, "nascimento", "data_nascimento", "birth_date", "aniversário", "aniversario", "data de nascimento");
  const companyIndex = findColumnIndex(header, "empresa", "company", "company_name", "razão social", "razao social");
  const tagsIndex = findColumnIndex(header, "tags", "etiquetas", "categorias");
  const statusIndex = findColumnIndex(header, "status", "situação", "situacao");
  const zipIndex = findColumnIndex(header, "cep", "zip", "zip_code", "código postal");
  const streetIndex = findColumnIndex(header, "rua", "street", "logradouro", "endereço", "endereco");
  const numberIndex = findColumnIndex(header, "número", "numero", "street_number", "nº");
  const neighborhoodIndex = findColumnIndex(header, "bairro", "neighborhood");
  const cityIndex = findColumnIndex(header, "cidade", "city");
  const stateIndex = findColumnIndex(header, "estado", "state", "uf");
  const notesIndex = findColumnIndex(header, "observações", "observacoes", "notes", "notas", "anotações");

  return lines.slice(1).map(line => {
    const values = line.split(/[,;]/).map(v => v.trim().replace(/^"|"$/g, ""));
    const name = values[nameIndex] || "";
    let phone = values[phoneIndex] || "";
    
    // Auto-format phone
    phone = formatPhoneE164(phone);
    
    const phoneValidation = validateE164(phone);
    
    // Extract optional fields
    const email = emailIndex !== -1 ? values[emailIndex]?.trim() : undefined;
    const cpf = cpfIndex !== -1 ? formatCPF(values[cpfIndex]) : undefined;
    const cnpj = cnpjIndex !== -1 ? formatCNPJ(values[cnpjIndex]) : undefined;
    const birth_date = birthDateIndex !== -1 ? parseDate(values[birthDateIndex]) : undefined;
    const company_name = companyIndex !== -1 ? values[companyIndex]?.trim() : undefined;
    const tags = tagsIndex !== -1 ? parseTags(values[tagsIndex]) : undefined;
    const status = statusIndex !== -1 ? validateStatus(values[statusIndex]) : undefined;
    const zip_code = zipIndex !== -1 ? values[zipIndex]?.replace(/\D/g, '') : undefined;
    const street = streetIndex !== -1 ? values[streetIndex]?.trim() : undefined;
    const street_number = numberIndex !== -1 ? values[numberIndex]?.trim() : undefined;
    const neighborhood = neighborhoodIndex !== -1 ? values[neighborhoodIndex]?.trim() : undefined;
    const city = cityIndex !== -1 ? values[cityIndex]?.trim() : undefined;
    const state = stateIndex !== -1 ? values[stateIndex]?.trim().toUpperCase() : undefined;
    const notes = notesIndex !== -1 ? values[notesIndex]?.trim() : undefined;
    
    // Validate email format if provided
    const emailValid = !email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
    
    const errors: string[] = [];
    if (!name) errors.push("Nome vazio");
    if (!phoneValidation.valid) errors.push(phoneValidation.message || "Telefone inválido");
    if (email && !emailValid) errors.push("Email inválido");
    
    return {
      full_name: name,
      phone_e164: phone,
      email: emailValid ? email : undefined,
      cpf,
      cnpj,
      birth_date,
      company_name,
      tags,
      status,
      zip_code,
      street,
      street_number,
      neighborhood,
      city,
      state,
      notes,
      valid: errors.length === 0,
      error: errors.length > 0 ? errors.join("; ") : undefined,
    };
  });
};

export default function Clients() {
  const { currentUser } = useCurrentUser();
  const { companies, loading: companiesLoading } = useCompany();
  const [filterCompany, setFilterCompany] = usePersistedFilter<string>("clients", "company", "all");
  const readClientList = useCompanyClientList(filterCompany);
  const clientRequestId = useRef(0);
  const countsRequestId = useRef(0);
  const { canCreate, isNearLimit, data: planData } = usePlanLimits();
  const { logAudit } = useAuditLog();
  const { currentSector } = useSector();
  const [clients, setClients] = useState<any[]>([]);
  const [contractMap, setContractMap] = useState<Record<string, { status: string; start_date: string | null; end_date: string | null }>>({});
  const [whatsappMap, setWhatsappMap] = useState<Record<string, { hasConversation: boolean; messageCount: number; lastMessageAt: string | null }>>({});
  const [linksMap, setLinksMap] = useState<Record<string, { id: string; full_name: string }[]>>({});
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  
  // Pagination state
  const [pageSize, setPageSize] = useState(20);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalClients, setTotalClients] = useState(0);
  // Cadastros da equipe que continuam na lista, mas não são clientes: aparecem
  // marcados "Interno" e ficam fora do total.
  const [internalIds, setInternalIds] = useState<string[]>([]);
  const internalBadge = (
    <Badge
      variant="secondary"
      className="h-5 shrink-0 rounded-full px-2 text-[10px] font-semibold uppercase tracking-wide"
      title="Cadastro da equipe — não conta como cliente"
    >
      Interno
    </Badge>
  );
  const [tabCounts, setTabCounts] = useState<Record<string, number>>({ active: 0, awaiting: 0, hold: 0, cancelled: 0 });
  const [showFilters, setShowFilters] = useState(false);
  
  // Filter states
  const [filterClientStatus, setFilterClientStatus] = usePersistedFilter<string>("clients", "clientStatus", "all");
  const [filterStatus, setFilterStatus] = usePersistedFilter<string>("clients", "status", "all"); // Keep for backward compatibility
  const [filterProduct, setFilterProduct] = usePersistedFilter<string>("clients", "product", "all");
  
  const [filterContract, setFilterContract] = usePersistedFilter<string>("clients", "contract", "all");
  const [filterRyka, setFilterRyka] = usePersistedFilter<string>("clients", "rykaUsage", "all");
  const [filterResponsible, setFilterResponsible] = usePersistedFilter<string>("clients", "responsible", "all");
  const [filterLinks, setFilterLinks] = usePersistedFilter<string>("clients", "links", "all");
  const [filterCountry, setFilterCountry] = usePersistedFilter<string>("clients", "country", "all");
  const [filterRisk, setFilterRisk] = usePersistedFilter<string>("clients", "risk", "all");
  const [filterEducation, setFilterEducation] = usePersistedFilter<string>("clients", "education", "all");
  const [filterArea, setFilterArea] = usePersistedFilter<string>("clients", "area", "all");
  const [filterSpecialty, setFilterSpecialty] = usePersistedFilter<string>("clients", "specialty", "all");
  const [filterRevenueMissing, setFilterRevenueMissing] = usePersistedFilter<string>("clients", "revenueMissing", "all");
  const [sortOrder, setSortOrder] = usePersistedFilter<string>("clients", "sortOrder", "recent");
  // Período (última atualização do cliente)
  const [filterPeriod, setFilterPeriod] = usePersistedFilter<string>("clients", "period", "all");
  const [filterPeriodStart, setFilterPeriodStart] = usePersistedFilter<string>("clients", "periodStart", "");
  const [filterPeriodEnd, setFilterPeriodEnd] = usePersistedFilter<string>("clients", "periodEnd", "");
  const [periodPopoverOpen, setPeriodPopoverOpen] = useState(false);
  const [activeTab, setActiveTab] = usePersistedFilter<string>("clients", "activeTab", "active");
  const [areaOptions, setAreaOptions] = useState<string[]>([]);
  const [specialtyOptions, setSpecialtyOptions] = useState<string[]>([]);

  // Intervalo do filtro de período (baseado na última atualização do cliente)
  const periodRange = (() => {
    const now = new Date();
    switch (filterPeriod) {
      case "today":
        return { from: startOfDay(now), to: endOfDay(now) };
      case "7d":
        return { from: startOfDay(subDays(now, 6)), to: endOfDay(now) };
      case "30d":
        return { from: startOfDay(subDays(now, 29)), to: endOfDay(now) };
      case "this_month":
        return { from: startOfMonth(now), to: endOfMonth(now) };
      case "last_month": {
        const prev = subMonths(now, 1);
        return { from: startOfMonth(prev), to: endOfMonth(prev) };
      }
      case "custom": {
        if (!filterPeriodStart || !filterPeriodEnd) return null;
        return { from: startOfDay(new Date(filterPeriodStart)), to: endOfDay(new Date(filterPeriodEnd)) };
      }
      default:
        return null;
    }
  })();

  const PERIOD_LABELS: Record<string, string> = {
    today: "Hoje",
    "7d": "Últimos 7 dias",
    "30d": "Últimos 30 dias",
    this_month: "Mês atual",
    last_month: "Mês passado",
    custom: "Personalizado",
  };

  const periodLabel =
    filterPeriod === "custom" && periodRange
      ? `${format(periodRange.from, "dd/MM/yy")} - ${format(periodRange.to, "dd/MM/yy")}`
      : PERIOD_LABELS[filterPeriod] ?? "Período: todo";

  const applyPeriodParams = (p: URLSearchParams | Record<string, string>) => {
    if (!periodRange) return;
    const from = periodRange.from.toISOString();
    const to = periodRange.to.toISOString();
    if (p instanceof URLSearchParams) {
      p.set("updated_from", from);
      p.set("updated_to", to);
    } else {
      p["updated_from"] = from;
      p["updated_to"] = to;
    }
  };

  // Tab → contract filter mapping (overrides filterContract on fetch)
  const tabContractFilter: Record<string, string | null> = {
    active: "active",
    awaiting: "none",
    hold: "paused,suspended",
    cancelled: "cancelled,dismissed,ended",
  };
  // User's explicit contract filter (when not "all") wins over the tab default,
  // so "Expirado / Expira em 30/60 dias" actually narrows the list instead of being shadowed by the tab.
  const effectiveContractFilter = filterContract !== "all" ? filterContract : (tabContractFilter[activeTab] ?? null);
  
  const [dialogOpen, setDialogOpen] = useState(false);
  const [selectedProducts, setSelectedProducts] = useState<string[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  // Opções do filtro de produto: ativos + desativados que algum cliente ainda tem
  const [filterProducts, setFilterProducts] = useState<Product[]>([]);
  const [newClientData, setNewClientData] = useState<ClientFormData>(getEmptyClientFormData());
  // E-mail digitado mas ainda não confirmado no botão "+"
  const newClientPendingEmailRef = useRef<string>("");
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});

  // CSV Import state
  const [importDialogOpen, setImportDialogOpen] = useState(false);
  const [csvData, setCsvData] = useState<CsvRow[]>([]);
  const [importing, setImporting] = useState(false);
  const [showOnlyInvalid, setShowOnlyInvalid] = useState(false);

  const [syncingProducts, setSyncingProducts] = useState(false);
  const [revenueOpen, setRevenueOpen] = useState(false);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const mobileFiltersBtnRef = useRef<HTMLButtonElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Custom fields state
  const [customFields, setCustomFields] = useState<CustomField[]>([]);
  const [fieldValues, setFieldValues] = useState<Record<string, Record<string, any>>>({});
  const [accountId, setAccountId] = useState<string | null>(null);
  const [fieldsDialogOpen, setFieldsDialogOpen] = useState(false);
  // No celular a tabela larga fica ilegível: abre em cards por padrão.
  const [viewMode, setViewMode] = useState<"cards" | "table" | "onboarding">(
    typeof window !== "undefined" && window.innerWidth < 768 ? "cards" : "table",
  );

  const [teamUsers, setTeamUsers] = useState<{ id: string; name: string; email: string }[]>([]);
  const [clientStages, setClientStages] = useState<Array<{ id: string; name: string; color: string; display_order: number }>>([]);
  
  // Avatar upload state for new client
  const [newClientAvatar, setNewClientAvatar] = useState<File | null>(null);
  const [newClientAvatarPreview, setNewClientAvatarPreview] = useState<string | null>(null);
  const avatarInputRef = useRef<HTMLInputElement>(null);
  
  // Custom field values for new client
  const [newClientFieldValues, setNewClientFieldValues] = useState<Record<string, any>>({});
  
  // Saving state for new client
  const [savingClient, setSavingClient] = useState(false);

  // Pending form sends state - tracks clients with unanswered forms
  const [pendingFormSends, setPendingFormSends] = useState<Record<string, { formId: string; formTitle: string; sentAt: string }[]>>({});

  // Delete client state
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [clientToDelete, setClientToDelete] = useState<{ id: string; name: string } | null>(null);
  const [deletingClient, setDeletingClient] = useState(false);

  // Contract dialog state (for quick add from clients list)
  const [contractDialogOpen, setContractDialogOpen] = useState(false);
  const [contractClientData, setContractClientData] = useState<{ id: string; name: string } | null>(null);

  // Product dialog state (for quick add from clients list)
  const [productDialogOpen, setProductDialogOpen] = useState(false);
  const [productClientData, setProductClientData] = useState<{ id: string; name: string; productIds: string[] } | null>(null);

  // Duplicate detection
  const { duplicates, checkDuplicates, clearDuplicates, loading: checkingDuplicates } = useDuplicateDetection();
  const [dismissedDuplicates, setDismissedDuplicates] = useState(false);

  // Required badges collapse state
  const [showRequiredBadges, setShowRequiredBadges] = useState(false);

  // Merge client state
  const [mergeDialogOpen, setMergeDialogOpen] = useState(false);
  const [clientToMerge, setClientToMerge] = useState<any | null>(null);
  const { mergeClients } = useClientMerge();

  // Get required custom fields
  const requiredFields = customFields.filter(f => f.is_required);

  // Export clients function - fetches ALL clients with pagination
  const [exporting, setExporting] = useState(false);

  const exportClients = async (exportFormat: 'csv' | 'xlsx') => {
    if (exporting) return;
    setExporting(true);
    toast.info("Preparando exportação...");

    try {
      const accId = currentUser?.account_id;
      const userId = currentUser?.id;
      if (!accId || !userId) {
        toast.error("Usuário não autenticado");
        setExporting(false);
        return;
      }

      // Build filter params (same as fetchClients)
      const baseParams: Record<string, string> = {};
      if (searchQuery) baseParams["search"] = searchQuery;
      if (filterResponsible !== "all") baseParams["responsible_user_id"] = filterResponsible;
      if (filterProduct !== "all") baseParams["product_id"] = filterProduct;
      if (filterRyka !== "all") baseParams["ryka_usage"] = filterRyka;
      
      if (effectiveContractFilter) baseParams["contract_filter"] = effectiveContractFilter;
      if (filterClientStatus !== "all" && activeTab === "all") baseParams["client_status"] = filterClientStatus;
      if (filterLinks === "with") baseParams["with_links"] = "true";
      if (filterCountry !== "all") baseParams["country"] = filterCountry;
      if (filterEducation !== "all") baseParams["education"] = filterEducation;
      if (filterArea !== "all") baseParams["area"] = filterArea;
      if (filterSpecialty !== "all") baseParams["specialty"] = filterSpecialty;
      if (filterRevenueMissing !== "all") baseParams["revenue_missing"] = filterRevenueMissing;
      baseParams["sort"] = sortOrder;
      applyPeriodParams(baseParams);

      const pageSize = 200;
      let allClients: any[] = [];
      let offset = 0;
      let hasMore = true;

      while (hasMore) {
        const params = new URLSearchParams({
          ...baseParams,
          limit: String(pageSize),
          offset: String(offset),
        });

        const result = await readClientList(params, offset === 0);
        const batch = result.clients || [];
        allClients = [...allClients, ...batch];

        if (batch.length < pageSize) {
          hasMore = false;
        } else {
          offset += pageSize;
        }
      }

      if (allClients.length === 0) {
        toast.error("Nenhum cliente para exportar");
        setExporting(false);
        return;
      }

      // Helper to extract first email from emails field
      const getEmail = (client: any): string => {
        if (!client.emails) return "";
        if (Array.isArray(client.emails)) return client.emails[0] || "";
        if (typeof client.emails === "string") return client.emails;
        return "";
      };

      const rows = allClients.map((client: any) => {
        const contract = client.contract;
        const responsible = client.responsible_user;
        const productNames = client.products?.map((p: any) => p.name).filter(Boolean).join(", ") || "";
        const tags = Array.isArray(client.tags) ? client.tags.join(", ") : "";

        return {
          "Nome": client.full_name || "",
          "Telefone": client.phone_e164 || "",
          "Email": getEmail(client),
          "Instagram": client.instagram || "",
          "CPF": client.cpf || "",
          "CNPJ": client.cnpj || "",
          "Empresa": client.company_name || "",
          "Status": client.status || "",
          "Produto(s)": productNames,
          "Status Contrato": contract?.status || "",
          "Início Contrato": contract?.start_date || "",
          "Fim Contrato": contract?.end_date || "",
          "Responsável": responsible?.name || "",
          "Tags": tags,
          "Observações": client.notes || "",
        };
      });

      const fileName = `clientes_${new Date().toISOString().slice(0, 10)}.${exportFormat}`;

      if (exportFormat === 'csv') {
        const headers = Object.keys(rows[0]);
        const csvContent = [
          headers.join(";"),
          ...rows.map(row => headers.map(h => {
            const val = String((row as any)[h] ?? "").replace(/"/g, '""');
            return `"${val}"`;
          }).join(";"))
        ].join("\n");

        const BOM = "\uFEFF";
        const blob = new Blob([BOM + csvContent], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = fileName;
        a.click();
        URL.revokeObjectURL(url);
      } else {
        const ws = XLSX.utils.json_to_sheet(rows);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "Clientes");
        XLSX.writeFile(wb, fileName);
      }

      toast.success(`Exportação concluída! ${allClients.length} clientes exportados.`);
    } catch (error) {
      console.error("Export error:", error);
      toast.error("Erro ao exportar clientes");
    } finally {
      setExporting(false);
    }
  };

  const fetchClients = async (page = currentPage) => {
    const requestId = ++clientRequestId.current;
    // Use accountId from currentUser hook
    if (currentUser?.account_id) {
      setAccountId(currentUser.account_id);
    }

    const accId = currentUser?.account_id;
    const userId = currentUser?.id;
    if (!accId || !userId) {
      setLoading(false);
      return;
    }

    setLoading(true);
    
    try {
      // Use optimized edge function for faster loading with server-side filters
      const offset = (page - 1) * pageSize;
      const params = new URLSearchParams({
        limit: String(pageSize),
        offset: String(offset),
      });
      
      // Add server-side filter parameters
      if (searchQuery) params.set("search", searchQuery);
      if (filterResponsible !== "all") params.set("responsible_user_id", filterResponsible);
      if (filterProduct !== "all") params.set("product_id", filterProduct);
      if (filterRyka !== "all") params.set("ryka_usage", filterRyka);
      
      if (effectiveContractFilter) params.set("contract_filter", effectiveContractFilter);
      if (filterClientStatus !== "all" && activeTab === "all") params.set("client_status", filterClientStatus);
      if (filterLinks === "with") params.set("with_links", "true");
      if (filterCountry !== "all") params.set("country", filterCountry);
      if (filterEducation !== "all") params.set("education", filterEducation);
      if (filterArea !== "all") params.set("area", filterArea);
      if (filterSpecialty !== "all") params.set("specialty", filterSpecialty);
      if (filterRevenueMissing !== "all") params.set("revenue_missing", filterRevenueMissing);
      params.set("sort", sortOrder);
      applyPeriodParams(params);
      
      const result = await readClientList(params, page === 1);
      if (requestId !== clientRequestId.current) return;
      
      // Transform enriched clients to match expected format
      const transformedClients = result.clients.map((c: any) => ({
        ...c,
        client_products: Array.isArray(c.products_history) && c.products_history.length > 0
          ? c.products_history.map((h: any) => ({
              product_id: h.product_id,
              is_active: h.is_active !== false,
              products: h.products,
            }))
          : c.products?.map((p: any) => ({
              product_id: p.id,
              is_active: true,
              products: p
            })) || []
      }));

      
      setClients(transformedClients);
      setTotalClients(result.total || 0);
      setInternalIds(Array.isArray(result.internal_ids) ? result.internal_ids : []);
      if (result.team_users) {
        setTeamUsers(filterVisiblePeople(result.team_users));
      }
      
      // Build maps from enriched data
      const contractsGrouped: Record<string, { status: string; start_date: string | null; end_date: string | null }> = {};
      const whatsappGrouped: Record<string, { hasConversation: boolean; messageCount: number; lastMessageAt: string | null }> = {};
      const pendingFormsGrouped: Record<string, { formId: string; formTitle: string; sentAt: string }[]> = {};
      
      result.clients.forEach((client: any) => {
        if (client.contract) {
          contractsGrouped[client.id] = {
            status: client.contract.status,
            start_date: client.contract.start_date,
            end_date: client.contract.end_date,
          };
        }
        whatsappGrouped[client.id] = {
          hasConversation: client.has_conversation || false,
          messageCount: client.message_count || 0,
          lastMessageAt: null,
        };
        if (client.pending_forms && client.pending_forms.length > 0) {
          pendingFormsGrouped[client.id] = client.pending_forms.map((pf: any) => ({
            formId: "",
            formTitle: pf.form_title,
            sentAt: pf.sent_at,
          }));
        }
      });
      
      setContractMap(contractsGrouped);
      setWhatsappMap(whatsappGrouped);
      setPendingFormSends(pendingFormsGrouped);

      // Fetch relationship links for the visible clients
      const visibleIds = transformedClients.map((c: any) => c.id);
      if (visibleIds.length > 0) {
        const { data: rels } = await supabase
          .from("client_relationships")
          .select(`
            primary_client_id,
            related_client_id,
            primary_client:clients!client_relationships_primary_client_id_fkey(id, full_name),
            related_client:clients!client_relationships_related_client_id_fkey(id, full_name)
          `)
          .eq("is_active", true)
          .or(`primary_client_id.in.(${visibleIds.join(",")}),related_client_id.in.(${visibleIds.join(",")})`);

        const lm: Record<string, { id: string; full_name: string }[]> = {};
        (rels || []).forEach((r: any) => {
          if (visibleIds.includes(r.primary_client_id) && r.related_client) {
            (lm[r.primary_client_id] ||= []).push({ id: r.related_client.id, full_name: r.related_client.full_name });
          }
          if (visibleIds.includes(r.related_client_id) && r.primary_client) {
            (lm[r.related_client_id] ||= []).push({ id: r.primary_client.id, full_name: r.primary_client.full_name });
          }
        });
        if (requestId === clientRequestId.current) setLinksMap(lm);
      } else {
        setLinksMap({});
      }

    } catch (error) {
      if (requestId !== clientRequestId.current) return;
      console.error("Error fetching clients:", error);
      setClients([]);
      setTotalClients(0);
      toast.error("Erro ao carregar clientes. Tente atualizar a lista.");
    }
    
    if (requestId === clientRequestId.current) setLoading(false);
  };

  const fetchProducts = async () => {
    const { data, error } = await supabase
      .from("products")
      .select("*")
      .order("name");

    if (error) return;
    const all = (data || []) as Product[];
    const active = all.filter((p) => p.is_active);
    setProducts(active);
    setFilterProducts(active);

    const inactive = all.filter((p) => !p.is_active);
    if (inactive.length === 0) return;
    const checks = await Promise.all(inactive.map(async (p) => {
      const { count, error: countError } = await supabase
        .from("client_products")
        .select("client_id", { count: "exact", head: true })
        .eq("product_id", p.id)
        .eq("is_active", true);
      return !countError && (count ?? 0) > 0 ? p.id : null;
    }));
    setFilterProducts(clientFilterProducts(all, checks.filter((id): id is string => !!id)));
  };

  const fetchCustomFields = async () => {
    const { data, error } = await supabase
      .from("custom_fields")
      .select("*")
      .eq("is_active", true)
      .eq("show_in_clients", true)
      .order("display_order");

    if (!error && data) {
      const mappedFields: CustomField[] = data.map(f => ({
        id: f.id,
        name: f.name,
        field_type: f.field_type as CustomField["field_type"],
        options: (f.options as unknown as FieldOption[]) || [],
        is_required: f.is_required,
        display_order: f.display_order,
        is_active: f.is_active,
      }));
      setCustomFields(mappedFields);
    }
  };

  const fetchTeamUsers = async () => {
    const { data, error } = await visiblePeopleQuery(supabase
      .from("users")
      .select("id, name, email"))
      .order("name");
    
    if (!error && data) {
      setTeamUsers(data);
    }
  };

  const fetchFieldValues = async (clientIds: string[]) => {
    if (clientIds.length === 0) return;

    const { data, error } = await supabase
      .from("client_field_values")
      .select("*")
      .in("client_id", clientIds);

    if (!error && data) {
      const valuesMap: Record<string, Record<string, any>> = {};
      data.forEach((v: any) => {
        if (!valuesMap[v.client_id]) {
          valuesMap[v.client_id] = {};
        }
        // Get the value based on field type
        const value = v.value_boolean !== null ? v.value_boolean :
                     v.value_number !== null ? v.value_number :
                     v.value_date !== null ? v.value_date :
                     v.value_json !== null ? v.value_json :
                     v.value_text;
        valuesMap[v.client_id][v.field_id] = value;
      });
      setFieldValues(valuesMap);
    }
  };

  const fetchPendingFormSends = async (clientIds: string[]) => {
    if (clientIds.length === 0) return;

    // Fetch pending form sends (sent but not responded)
    const { data, error } = await supabase
      .from("client_form_sends")
      .select("client_id, form_id, sent_at, forms!inner(title)")
      .in("client_id", clientIds)
      .is("responded_at", null);

    if (!error && data) {
      const pendingMap: Record<string, { formId: string; formTitle: string; sentAt: string }[]> = {};
      data.forEach((send: any) => {
        if (!pendingMap[send.client_id]) {
          pendingMap[send.client_id] = [];
        }
        pendingMap[send.client_id].push({
          formId: send.form_id,
          formTitle: send.forms?.title || "Formulário",
          sentAt: send.sent_at,
        });
      });
      setPendingFormSends(pendingMap);
    }
  };

  const fetchClientStages = async () => {
    const accId = accountId || currentUser?.account_id;
    if (!accId) return;
    
    const { data, error } = await supabase
      .from("client_stages")
      .select("id, name, color, display_order")
      .eq("account_id", accId)
      .order("display_order");
    
    if (!error) {
      setClientStages(data || []);
    } else {
      console.error("Error fetching client stages:", error);
    }
  };

  const handleClientStageChange = async (clientId: string, stageId: string | null) => {
    try {
      const { error } = await supabase
        .from("clients")
        .update({ stage_id: stageId })
        .eq("id", clientId);

      if (error) throw error;

      // Update local state
      setClients(prev => prev.map(c => 
        c.id === clientId ? { ...c, stage_id: stageId } : c
      ));
      toast.success("Cliente movido com sucesso");
    } catch (error) {
      console.error("Error updating client stage:", error);
      toast.error("Erro ao mover cliente");
    }
  };

  useEffect(() => {
    fetchClients();
    fetchTabCounts();
    fetchProducts();
    fetchCustomFields();
    // Note: teamUsers now comes from edge function response
  }, [currentSector?.id, currentUser?.account_id, currentPage, pageSize]);
  
  // Fetch counts for each status tab respecting current filters (excluding tab/contract)
  const fetchTabCounts = async () => {
    const requestId = ++countsRequestId.current;
    const accId = currentUser?.account_id;
    const userId = currentUser?.id;
    if (!accId || !userId) return;
    const tabs: Array<{ key: string; contract: string }> = [
      { key: "active", contract: "active" },
      { key: "awaiting", contract: "none" },
      { key: "hold", contract: "paused,suspended" },
      { key: "cancelled", contract: "cancelled,dismissed,ended" },
    ];
    const buildParams = (contract: string) => {
      const p = new URLSearchParams({ limit: "1", offset: "0" });
      if (searchQuery) p.set("search", searchQuery);
      if (filterResponsible !== "all") p.set("responsible_user_id", filterResponsible);
      if (filterProduct !== "all") p.set("product_id", filterProduct);
      if (filterRyka !== "all") p.set("ryka_usage", filterRyka);
      // Respect user's explicit contract filter; otherwise scope by tab
      if (filterContract !== "all") p.set("contract_filter", filterContract);
      else p.set("contract_filter", contract);
      if (filterLinks === "with") p.set("with_links", "true");
      if (filterCountry !== "all") p.set("country", filterCountry);
      if (filterEducation !== "all") p.set("education", filterEducation);
      if (filterArea !== "all") p.set("area", filterArea);
      if (filterSpecialty !== "all") p.set("specialty", filterSpecialty);
      if (filterRevenueMissing !== "all") p.set("revenue_missing", filterRevenueMissing);
      p.set("sort", sortOrder);
      applyPeriodParams(p);
      return p;
    };
    try {
      const results = await Promise.all(
        tabs.map(async (t) => {
          const result = await readClientList(buildParams(t.contract));
          return { key: t.key, total: result.total || 0 };
        })
      );
      if (requestId !== countsRequestId.current) return;
      const next: Record<string, number> = {};
      results.forEach(r => { next[r.key] = r.total; });
      setTabCounts(next);
    } catch (e) {
      if (requestId !== countsRequestId.current) return;
      console.error("Error fetching tab counts:", e);
      setTabCounts({ active: 0, awaiting: 0, hold: 0, cancelled: 0 });
    }
  };

  // Refetch clients when filters change (server-side filtering) - 800ms debounce to reduce API calls
  // Reset to page 1 when filters change
  useEffect(() => {
    clientRequestId.current += 1;
    countsRequestId.current += 1;
    setLoading(true);
    setTabCounts({ active: 0, awaiting: 0, hold: 0, cancelled: 0 });
    setCurrentPage(1);
    const timer = setTimeout(() => {
      fetchClients(1);
      fetchTabCounts();
    }, 800);
    return () => clearTimeout(timer);
  }, [searchQuery, filterCompany, filterResponsible, filterProduct, filterRyka, filterContract, filterClientStatus, filterLinks, filterCountry, filterEducation, filterArea, filterSpecialty, filterRevenueMissing, sortOrder, activeTab, filterPeriod, filterPeriodStart, filterPeriodEnd]);

  // Fetch client stages when account is available
  useEffect(() => {
    if (accountId || currentUser?.account_id) {
      fetchClientStages();
    }
  }, [accountId, currentUser?.account_id]);

  // Opções do filtro de Área: catálogo oficial (practice_areas) + valores já usados
  useEffect(() => {
    const accId = accountId || currentUser?.account_id;
    if (!accId) return;
    (async () => {
      const [{ data: catalog }, { data, error: nicheError }] = await Promise.all([
        supabase
          .from("practice_areas")
          .select("label,sort_order")
          .eq("active", true)
          .order("sort_order", { ascending: true }),
        fetchAllRows<any>((from, to) =>
          supabase
            .from("clients")
            .select("business_niche, id")
            .eq("account_id", accId)
            .not("business_niche", "is", null)
            .neq("business_niche", "")
            .order("id")
            .range(from, to),
        ),
      ]);
      if (nicheError) {
        console.error("[Clients] erro ao carregar opções de área:", nicheError);
        return;
      }
      const catalogLabels = (catalog || []).map((a: any) => (a.label || "").trim()).filter(Boolean);
      const used = (data || [])
        .flatMap((r: any) => String(r.business_niche || "").split(","))
        .map((s: string) => s.trim())
        .filter(Boolean);
      const extras = Array.from(new Set(used.filter((u) => !catalogLabels.includes(u)))).sort(
        (a, b) => a.localeCompare(b, "pt-BR"),
      );
      setAreaOptions([...catalogLabels, ...extras]);
    })();
  }, [accountId, currentUser?.account_id]);

  // Opções do filtro de Especialidade: valores já cadastrados nos clientes
  useEffect(() => {
    const accId = accountId || currentUser?.account_id;
    if (!accId) return;
    (async () => {
      const { data, error: specialtyError } = await fetchAllRows<any>((from, to) =>
        supabase
          .from("clients")
          .select("education_specialty, id")
          .eq("account_id", accId)
          .not("education_specialty", "is", null)
          .neq("education_specialty", "")
          .order("id")
          .range(from, to),
      );
      if (specialtyError) {
        console.error("[Clients] erro ao carregar opções de especialidade:", specialtyError);
        return;
      }
      const used = Array.from(
        new Set(
          (data || [])
            .flatMap((r: any) => String(r.education_specialty || "").split(","))
            .map((s: string) => s.trim())
            .filter(Boolean),
        ),
      ).sort((a, b) => a.localeCompare(b, "pt-BR"));
      setSpecialtyOptions(used);
    })();
  }, [accountId, currentUser?.account_id]);




  // Fetch field values when clients are loaded
  // Note: pendingFormSends now comes from edge function response
  useEffect(() => {
    if (clients.length > 0) {
      const clientIds = clients.map(c => c.id);
      fetchFieldValues(clientIds);
    }
  }, [clients]);

  // Avatar handlers for new client
  const handleAvatarSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    
    if (!file.type.startsWith("image/")) {
      toast.error("Por favor, selecione uma imagem válida");
      return;
    }
    if (file.size > 50 * 1024 * 1024) {
      toast.error("A imagem deve ter no máximo 50MB");
      return;
    }
    
    setNewClientAvatar(file);
    const reader = new FileReader();
    reader.onloadend = () => {
      setNewClientAvatarPreview(reader.result as string);
    };
    reader.readAsDataURL(file);
  };

  const clearNewClientAvatar = () => {
    setNewClientAvatar(null);
    setNewClientAvatarPreview(null);
    if (avatarInputRef.current) {
      avatarInputRef.current.value = "";
    }
  };

  const handleAddClient = async () => {
    // Garante que um e-mail digitado sem clicar em "+" também seja considerado
    const mergedEmails = mergePendingEmail(newClientData.emails, newClientPendingEmailRef.current);
    if (mergedEmails.length !== newClientData.emails.length) {
      setNewClientData({ ...newClientData, emails: mergedEmails });
    }
    const errors: Record<string, string> = {};
    if (!newClientData.full_name.trim()) errors.full_name = "Nome é obrigatório";
    if (!newClientData.phone_e164.trim() || !/^\+[1-9]\d{1,14}$/.test(newClientData.phone_e164)) {
      errors.phone_e164 = "Telefone inválido. Ex: +5511999999999";
    }
    // Validate at least one email is provided
    const validEmails = mergedEmails.filter(e => e.trim());
    if (validEmails.length === 0) {
      errors.emails = "Pelo menos um email é obrigatório";
    } else {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      const invalidEmail = validEmails.find(e => !emailRegex.test(e.trim()));
      if (invalidEmail) {
        errors.emails = "Email inválido: " + invalidEmail;
      }
    }
    if (newClientData.cpf && !validateCPF(newClientData.cpf)) errors.cpf = "CPF inválido";
    if (newClientData.cnpj && !validateCNPJ(newClientData.cnpj)) errors.cnpj = "CNPJ inválido";
    
    // Custom fields are NOT validated during creation - they are filled later
    
    if (Object.keys(errors).length > 0) {
      setFormErrors(errors);
      const errorCount = Object.keys(errors).length;
      toast.error(`${errorCount} campo${errorCount > 1 ? 's' : ''} obrigatório${errorCount > 1 ? 's' : ''} não preenchido${errorCount > 1 ? 's' : ''}`, {
        description: "Preencha os campos destacados em vermelho"
      });
      
      // Scroll to first error field
      setTimeout(() => {
        const firstError = document.querySelector('[data-error="true"]');
        if (firstError) {
          firstError.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }, 100);
      return;
    }
    setFormErrors({});
    setSavingClient(true);

    try {
      if (!currentUser?.account_id) {
        toast.error("Sessão expirada. Faça login novamente.");
        return;
      }

      // Create client first
      const { data: newClient, error } = await supabase.from("clients").insert({
        account_id: currentUser.account_id,
        full_name: newClientData.full_name.trim(),
        phone_e164: newClientData.phone_e164.trim(),
        emails: mergedEmails,
        additional_phones: newClientData.additional_phones as unknown as import("@/integrations/supabase/types").Json,
        cpf: newClientData.cpf?.replace(/\D/g, '') || null,
        cnpj: newClientData.cnpj?.replace(/\D/g, '') || null,
        birth_date: newClientData.birth_date || null,
        company_name: newClientData.company_name || null,
        notes: newClientData.notes || null,
        street: newClientData.street || null,
        street_number: newClientData.street_number || null,
        complement: newClientData.complement || null,
        neighborhood: newClientData.neighborhood || null,
        city: newClientData.city || null,
        state: newClientData.state || null,
        zip_code: newClientData.zip_code?.replace(/\D/g, '') || null,
        business_street: newClientData.business_street || null,
        business_street_number: newClientData.business_street_number || null,
        business_complement: newClientData.business_complement || null,
        business_neighborhood: newClientData.business_neighborhood || null,
        business_city: newClientData.business_city || null,
        business_state: newClientData.business_state || null,
        business_zip_code: newClientData.business_zip_code?.replace(/\D/g, '') || null,
        contract_start_date: newClientData.contract_start_date || null,
        contract_end_date: newClientData.contract_end_date || null,
        is_mls: newClientData.is_mls,
        mls_level: newClientData.is_mls ? (newClientData.mls_level || null) : null,
        responsible_user_id: newClientData.responsible_user_id || null,
        timezone: newClientData.timezone || null,
        education: newClientData.education || null,
        education_specialty: newClientData.education_specialty || null,
      } as any).select().single();

      if (error) throw error;

      // Upload avatar if provided
      if (newClientAvatar && newClient) {
        try {
          const fileName = `clients/${newClient.id}-${Date.now()}.jpg`;
          const { error: uploadError } = await supabase.storage
            .from("avatars")
            .upload(fileName, newClientAvatar, { 
              upsert: true,
              contentType: newClientAvatar.type
            });

          if (!uploadError) {
            const { data: urlData } = supabase.storage
              .from("avatars")
              .getPublicUrl(fileName);

            await supabase
              .from("clients")
              .update({ avatar_url: urlData.publicUrl })
              .eq("id", newClient.id);
          }
        } catch (avatarError) {
          console.error("Error uploading avatar:", avatarError);
          // Don't fail the whole operation if avatar upload fails
        }
      }

      if (selectedProducts.length > 0 && newClient) {
        const clientProducts = selectedProducts.map(productId => ({
          account_id: currentUser.account_id,
          client_id: newClient.id,
          product_id: productId,
        }));
        await supabase.from("client_products").insert(clientProducts);
      }

      // Save custom field values
      if (Object.keys(newClientFieldValues).length > 0 && newClient) {
        const fieldValuesToInsert = Object.entries(newClientFieldValues).map(([fieldId, value]) => {
          const field = customFields.find(f => f.id === fieldId);
          if (!field) return null;
          
          const valueData: any = {
            account_id: currentUser.account_id,
            client_id: newClient.id,
            field_id: fieldId,
            value_text: null,
            value_number: null,
            value_boolean: null,
            value_date: null,
            value_json: null,
          };

          switch (field.field_type) {
            case "boolean":
              valueData.value_boolean = value;
              break;
            case "number":
            case "currency":
              valueData.value_number = value;
              break;
            case "date":
              valueData.value_date = value;
              break;
            case "select":
            case "text":
              valueData.value_text = value;
              break;
            case "multi_select":
            case "user":
              valueData.value_json = value;
              break;
          }

          return valueData;
        }).filter(Boolean);

        if (fieldValuesToInsert.length > 0) {
          await supabase.from("client_field_values").insert(fieldValuesToInsert);
        }
      }
      
      // Log audit
      logAudit({
        action: "create",
        entityType: "client",
        entityId: newClient.id,
        entityName: newClientData.full_name.trim(),
        details: { products: selectedProducts.length }
      });
      
      toast.success("Cliente adicionado!");
      setDialogOpen(false);
      setNewClientData(getEmptyClientFormData());
      setSelectedProducts([]);
      setNewClientAvatar(null);
      setNewClientAvatarPreview(null);
      setNewClientFieldValues({});
      fetchClients();
    } catch (error: any) {
      toast.error(error.message || "Erro ao adicionar cliente");
    } finally {
      setSavingClient(false);
    }
  };

  const toggleProduct = (productId: string) => {
    setSelectedProducts(prev => 
      prev.includes(productId) 
        ? prev.filter(id => id !== productId)
        : [...prev, productId]
    );
  };

  const handleDeleteClient = async () => {
    if (!clientToDelete) return;
    
    setDeletingClient(true);
    try {
      const { error } = await supabase
        .from("clients")
        .delete()
        .eq("id", clientToDelete.id);

      if (error) throw error;

      // Log audit
      logAudit({
        action: "delete",
        entityType: "client",
        entityId: clientToDelete.id,
        entityName: clientToDelete.name,
      });

      toast.success("Cliente excluído com sucesso!");
      setDeleteDialogOpen(false);
      setClientToDelete(null);
      fetchClients();
    } catch (error: any) {
      console.error("Error deleting client:", error);
      toast.error(error.message || "Erro ao excluir cliente");
    } finally {
      setDeletingClient(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.name.endsWith(".csv")) {
      toast.error("Por favor, selecione um arquivo CSV");
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      const parsed = parseCSV(content);
      
      if (parsed.length === 0) {
        toast.error("CSV inválido. Certifique-se de ter colunas 'nome' e 'telefone'.");
        return;
      }
      
      setCsvData(parsed);
    };
    reader.readAsText(file);
  };

  const handleImport = async () => {
    const validRows = csvData.filter(row => row.valid);
    if (validRows.length === 0) {
      toast.error("Nenhum registro válido para importar");
      return;
    }

    if (!currentUser?.account_id) {
      toast.error("Perfil não encontrado. Faça logout e login novamente.");
      return;
    }

    setImporting(true);
    try {
      const clientsToInsert = validRows.map(row => {
        const client: Record<string, any> = {
          account_id: currentUser.account_id,
          full_name: row.full_name,
          phone_e164: row.phone_e164,
        };
        
        // Add optional fields if present
        if (row.email) client.emails = [{ email: row.email, label: 'principal' }];
        if (row.cpf) client.cpf = row.cpf;
        if (row.cnpj) client.cnpj = row.cnpj;
        if (row.birth_date) client.birth_date = row.birth_date;
        if (row.company_name) client.company_name = row.company_name;
        if (row.tags && row.tags.length > 0) client.tags = row.tags;
        if (row.status) client.status = row.status;
        if (row.zip_code) client.zip_code = row.zip_code;
        if (row.street) client.street = row.street;
        if (row.street_number) client.street_number = row.street_number;
        if (row.neighborhood) client.neighborhood = row.neighborhood;
        if (row.city) client.city = row.city;
        if (row.state) client.state = row.state;
        if (row.notes) client.notes = row.notes;
        
        return client;
      });

      const { error } = await supabase.from("clients").insert(clientsToInsert as any);

      if (error) throw error;

      toast.success(`${validRows.length} cliente(s) importado(s) com sucesso!`);
      setImportDialogOpen(false);
      setCsvData([]);
      if (fileInputRef.current) fileInputRef.current.value = "";
      fetchClients();
    } catch (error: any) {
      console.error("Import error:", error);
      toast.error(error.message || "Erro ao importar clientes");
    } finally {
      setImporting(false);
    }
  };

  const downloadTemplate = () => {
    const headers = [
      "nome", "telefone", "email", "cpf", "cnpj", "nascimento", 
      "empresa", "tags", "status", "cep", "rua", "número", 
      "bairro", "cidade", "estado", "observações"
    ];
    const example1 = [
      "João Silva", "+5511999999999", "joao@email.com", "12345678901", "",
      "15/03/1985", "Empresa ABC", "premium|vip", "ativo", "01310100",
      "Av. Paulista", "1000", "Bela Vista", "São Paulo", "SP", "Cliente desde 2020"
    ];
    const example2 = [
      "Maria Santos", "+5521988888888", "maria@email.com", "", "12345678000199",
      "22/07/1990", "Santos Ltda", "novo", "prospecto", "20040020",
      "Rua do Ouvidor", "50", "Centro", "Rio de Janeiro", "RJ", ""
    ];
    
    const template = [headers.join(","), example1.join(","), example2.join(",")].join("\n");
    const blob = new Blob(["\uFEFF" + template], { type: "text/csv;charset=utf-8;" }); // BOM for Excel
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "clientes_template.csv";
    link.click();
    URL.revokeObjectURL(url);
  };




  // Sync products from contracts to client_products
  const syncProductsFromContracts = async () => {
    if (!accountId) return;
    
    setSyncingProducts(true);
    try {
      // Get all active/pending contracts with products
      const { data: contracts, error: contractsError } = await supabase
        .from("client_contracts")
        .select("client_id, product_id")
        .eq("account_id", accountId)
        .in("status", ["active", "pending"])
        .not("product_id", "is", null);

      if (contractsError) throw contractsError;

      if (!contracts || contracts.length === 0) {
        toast.info("Nenhum contrato com produto encontrado");
        setSyncingProducts(false);
        return;
      }

      // Get existing client_products
      const { data: existingProducts, error: existingError } = await supabase
        .from("client_products")
        .select("client_id, product_id")
        .eq("account_id", accountId);

      if (existingError) throw existingError;

      // Create a set of existing combinations
      const existingSet = new Set(
        (existingProducts || []).map(ep => `${ep.client_id}-${ep.product_id}`)
      );

      // Filter contracts to only those not already in client_products
      const toInsert = contracts
        .filter(c => c.product_id && !existingSet.has(`${c.client_id}-${c.product_id}`))
        .map(c => ({
          account_id: accountId,
          client_id: c.client_id,
          product_id: c.product_id!
        }));

      // Remove duplicates (same client-product combo might appear in multiple contracts)
      const uniqueToInsert = Array.from(
        new Map(toInsert.map(item => [`${item.client_id}-${item.product_id}`, item])).values()
      );

      if (uniqueToInsert.length === 0) {
        toast.success("Produtos já estão sincronizados!");
        setSyncingProducts(false);
        return;
      }

      // Insert new client_products
      const { error: insertError } = await supabase
        .from("client_products")
        .insert(uniqueToInsert);

      if (insertError) throw insertError;

      toast.success(`${uniqueToInsert.length} produto(s) vinculado(s) aos clientes!`);
      fetchClients();
    } catch (error) {
      console.error("Error syncing products:", error);
      toast.error("Erro ao sincronizar produtos");
    } finally {
      setSyncingProducts(false);
    }
  };

  const validCount = csvData.filter(r => r.valid).length;
  const invalidCount = csvData.filter(r => !r.valid).length;

  // Calculate active filter count
  const activeFilterCount = [
    filterCompany !== "all",
    filterClientStatus !== "all",
    filterProduct !== "all",
    filterRyka !== "all",
    filterContract !== "all",
    filterResponsible !== "all",
    filterLinks !== "all",
    filterCountry !== "all",
    filterEducation !== "all",
    filterArea !== "all",
    filterSpecialty !== "all",
    filterRevenueMissing !== "all",
    filterRisk !== "all",
    !!periodRange,
  ].filter(Boolean).length;

  const clearAllFilters = () => {
    setFilterCompany("all");
    setFilterClientStatus("all");
    setFilterProduct("all");
    setFilterRyka("all");
    setFilterContract("all");
    setFilterResponsible("all");
    setFilterLinks("all");
    setFilterCountry("all");
    setFilterEducation("all");
    setFilterRevenueMissing("all");
    setFilterArea("all");
    setFilterSpecialty("all");
    setFilterRisk("all");
    setFilterPeriod("all");
    setFilterPeriodStart("");
    setFilterPeriodEnd("");
  };

  // Country options for the filter dropdown.
  // Static list (server filters globally by DDI). Counts are not shown to
  // avoid misleading numbers based on the current page only.
  const countryOptions = [
    { code: "BR", name: "Brasil", flag: "🇧🇷" },
    { code: "US", name: "EUA / Canadá", flag: "🇺🇸" },
    { code: "PT", name: "Portugal", flag: "🇵🇹" },
    { code: "ES", name: "Espanha", flag: "🇪🇸" },
    { code: "AR", name: "Argentina", flag: "🇦🇷" },
    { code: "PY", name: "Paraguai", flag: "🇵🇾" },
    { code: "UY", name: "Uruguai", flag: "🇺🇾" },
    { code: "CL", name: "Chile", flag: "🇨🇱" },
    { code: "CO", name: "Colômbia", flag: "🇨🇴" },
    { code: "MX", name: "México", flag: "🇲🇽" },
    { code: "PE", name: "Peru", flag: "🇵🇪" },
    { code: "FR", name: "França", flag: "🇫🇷" },
    { code: "DE", name: "Alemanha", flag: "🇩🇪" },
    { code: "IT", name: "Itália", flag: "🇮🇹" },
    { code: "GB", name: "Reino Unido", flag: "🇬🇧" },
    { code: "CH", name: "Suíça", flag: "🇨🇭" },
    { code: "NL", name: "Holanda", flag: "🇳🇱" },
    { code: "AU", name: "Austrália", flag: "🇦🇺" },
    { code: "NZ", name: "Nova Zelândia", flag: "🇳🇿" },
    { code: "JP", name: "Japão", flag: "🇯🇵" },
    { code: "CN", name: "China", flag: "🇨🇳" },
    { code: "IN", name: "Índia", flag: "🇮🇳" },
    { code: "AE", name: "Emirados Árabes", flag: "🇦🇪" },
    { code: "IL", name: "Israel", flag: "🇮🇱" },
    { code: "MD", name: "Moldávia", flag: "🇲🇩" },
    { code: "UNKNOWN", name: "Sem DDI / inválido", flag: "🏳️" },
  ];

  // Server-side filter handles country now; just use clients as-is
  const baseFiltered = clients;
  const clientIdsForStatus = baseFiltered.map((c: any) => c.id);
  const { data: financialStatusMap } = useClientsFinancialStatusBatch(clientIdsForStatus);
  const filtered = (filterRisk === "all"
    ? baseFiltered
    : baseFiltered.filter((c: any) => {
        const s = financialStatusMap?.get(c.id);
        if (filterRisk === "ok") return !s || s.risk === "ok";
        return s?.risk === filterRisk;
      })) as typeof baseFiltered;

  const handleFieldValueChange = (clientId: string, fieldId: string, newValue: any) => {
    setFieldValues(prev => ({
      ...prev,
      [clientId]: {
        ...(prev[clientId] || {}),
        [fieldId]: newValue
      }
    }));
  };

  // Helper to get responsible user for a client
  const getResponsibleUser = (client: any) => {
    if (!client.responsible_user_id) return null;
    return teamUsers.find(u => u.id === client.responsible_user_id) || null;
  };

  // Helper to get initials from name
  const getInitials = (name: string) => {
    return name
      .split(" ")
      .map(n => n[0])
      .slice(0, 2)
      .join("")
      .toUpperCase();
  };

  // Helper to check contract expiry status
  const getContractExpiryStatus = (contractEndDate?: string | null) => {
    if (!contractEndDate) return null;
    
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const endDate = new Date(contractEndDate);
    endDate.setHours(0, 0, 0, 0);
    
    const diffDays = Math.ceil((endDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
    
    if (diffDays < 0) {
      return { type: "expired", days: Math.abs(diffDays), label: `Expirado há ${Math.abs(diffDays)} dia(s)` };
    } else if (diffDays <= 30) {
      return { type: "urgent", days: diffDays, label: `Expira em ${diffDays} dia(s)` };
    } else if (diffDays <= 60) {
      return { type: "warning", days: diffDays, label: `Expira em ${diffDays} dia(s)` };
    }
    return null;
  };

  const updateContractDate = async (clientId: string, field: 'contract_start_date' | 'contract_end_date', date: Date | undefined) => {
    try {
      const { error } = await supabase
        .from("clients")
        .update({ [field]: date ? format(date, 'yyyy-MM-dd') : null })
        .eq("id", clientId);

      if (error) throw error;

      // Update local state
      setClients(prev => prev.map(c => 
        c.id === clientId 
          ? { ...c, [field]: date ? format(date, 'yyyy-MM-dd') : null }
          : c
      ));
      toast.success("Data do contrato atualizada");
    } catch (error: any) {
      console.error("Error updating contract date:", error);
      toast.error("Erro ao atualizar data do contrato");
    }
  };

  const filterFields = (<>
              <CompanyFilter companies={companies} value={filterCompany} onChange={setFilterCompany} loading={companiesLoading} />
              {/* Client Status Filter */}
              <div className="space-y-1.5 min-w-[160px]">
                <Label className="text-xs text-muted-foreground">Status do Cliente</Label>
                <Select value={filterClientStatus} onValueChange={setFilterClientStatus}>
                  <SelectTrigger className="h-9 bg-background" aria-label="Status do Cliente">
                    <SelectValue placeholder="Todos" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todos</SelectItem>
                    <SelectItem value="active">Ativo</SelectItem>
                    <SelectItem value="churn_risk">Risco de Churn</SelectItem>
                    <SelectItem value="churned">Churned</SelectItem>
                    <SelectItem value="no_contract">Sem contrato</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Product Filter */}
              <div className="space-y-1.5 min-w-[160px]">
                <Label className="text-xs text-muted-foreground">Produto</Label>
                <Select value={filterProduct} onValueChange={setFilterProduct}>
                  <SelectTrigger className="h-9 bg-background" aria-label="Produto">
                    <SelectValue placeholder="Todos" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todos os produtos</SelectItem>
                    <SelectItem value="none">Sem produto</SelectItem>
                    {filterProducts.map(p => (
                      <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Uso do Clínica Ryka */}
              <div className="space-y-1.5 min-w-[160px]">
                <Label className="text-xs text-muted-foreground">Clínica Ryka</Label>
                <Select value={filterRyka} onValueChange={setFilterRyka}>
                  <SelectTrigger className="h-9 bg-background" aria-label="Clínica Ryka">
                    <SelectValue placeholder="Todos" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todos</SelectItem>
                    {RYKA_USAGE_OPTIONS.map((o) => (
                      <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Contract Filter */}
              {!["awaiting", "hold", "cancelled"].includes(activeTab) && (
              <div className="space-y-1.5 min-w-[160px]">
                <Label className="text-xs text-muted-foreground">Contrato</Label>
                <Select value={filterContract} onValueChange={setFilterContract}>
                  <SelectTrigger className="h-9 bg-background" aria-label="Contrato">
                    <SelectValue placeholder="Todos" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todos</SelectItem>
                    <SelectItem value="active">Ativo</SelectItem>
                    <SelectItem value="expired">Expirado</SelectItem>
                    <SelectItem value="urgent">Expira em 30 dias</SelectItem>
                    <SelectItem value="warning">Expira em 60 dias</SelectItem>
                    
                    <SelectItem value="pending">Pendente</SelectItem>
                    <SelectItem value="cancelled">Cancelado</SelectItem>
                    <SelectItem value="suspended">Suspenso</SelectItem>
                    <SelectItem value="none">Sem contrato</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              )}

              {/* Responsible Filter */}
              {teamUsers.length > 0 && (
                <div className="space-y-1.5 min-w-[160px]">
                  <Label className="text-xs text-muted-foreground">Responsável</Label>
                  <Select value={filterResponsible} onValueChange={setFilterResponsible}>
                    <SelectTrigger className="h-9 bg-background" aria-label="Responsável">
                      <SelectValue placeholder="Todos" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Todos</SelectItem>
                      {teamUsers.map(u => (
                        <SelectItem key={u.id} value={u.id}>{u.name}</SelectItem>
                      ))}
                      <SelectItem value="none">Sem responsável</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}

              {/* Vínculos Filter */}
              <div className="space-y-1.5 min-w-[160px]">
                <Label className="text-xs text-muted-foreground">Vínculos</Label>
                <Select value={filterLinks} onValueChange={setFilterLinks}>
                  <SelectTrigger className="h-9 bg-background" aria-label="Vínculos">
                    <SelectValue placeholder="Todos" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todos</SelectItem>
                    <SelectItem value="with">Com vínculos</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Risco financeiro */}
              <div className="space-y-1.5 min-w-[180px]">
                <Label className="text-xs text-muted-foreground">Risco financeiro</Label>
                <Select value={filterRisk} onValueChange={setFilterRisk}>
                  <SelectTrigger className="h-9 bg-background" aria-label="Risco financeiro">
                    <SelectValue placeholder="Todos" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todos</SelectItem>
                    <SelectItem value="critical">🔴 Inadimplente (&gt;30d ou &gt;R$5k)</SelectItem>
                    <SelectItem value="high">🟠 Em atraso</SelectItem>
                    <SelectItem value="warning">🟡 Vence ≤7 dias</SelectItem>
                    <SelectItem value="ok">🟢 Em dia</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5 min-w-[180px]">
                <Label className="text-xs text-muted-foreground">País (DDI)</Label>
                <Select value={filterCountry} onValueChange={setFilterCountry}>
                  <SelectTrigger className="h-9 bg-background" aria-label="País (DDI)">
                    <SelectValue placeholder="Todos" />
                  </SelectTrigger>
                  <SelectContent className="max-h-[300px]">
                    <SelectItem value="all">Todos os países</SelectItem>
                    {countryOptions.map((opt) => (
                      <SelectItem key={opt.code} value={opt.code}>
                        <span className="inline-flex items-center gap-2">
                          <span>{opt.flag}</span>
                          <span>{opt.name}</span>
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Formação Filter */}
              <div className="space-y-1.5 min-w-[180px]">
                <Label className="text-xs text-muted-foreground">Formação</Label>
                <Select value={filterEducation} onValueChange={setFilterEducation}>
                  <SelectTrigger className="h-9 bg-background" aria-label="Formação">
                    <SelectValue placeholder="Todas" />
                  </SelectTrigger>
                  <SelectContent className="max-h-[300px]">
                    <SelectItem value="all">Todas as formações</SelectItem>
                    <SelectItem value="Médico">Médico</SelectItem>
                    <SelectItem value="Dentista">Dentista</SelectItem>
                    <SelectItem value="Nutricionista">Nutricionista</SelectItem>
                    <SelectItem value="Fisioterapeuta">Fisioterapeuta</SelectItem>
                    <SelectItem value="Psicólogo">Psicólogo</SelectItem>
                    <SelectItem value="Veterinário">Veterinário</SelectItem>
                    <SelectItem value="Biomédico">Biomédico</SelectItem>
                    <SelectItem value="Enfermeiro">Enfermeiro</SelectItem>
                    <SelectItem value="Farmacêutico">Farmacêutico</SelectItem>
                    <SelectItem value="Fonoaudiólogo">Fonoaudiólogo</SelectItem>
                    <SelectItem value="Terapeuta Ocupacional">Terapeuta Ocupacional</SelectItem>
                    <SelectItem value="Educador Físico">Educador Físico</SelectItem>
                    <SelectItem value="Esteticista">Esteticista</SelectItem>
                    <SelectItem value="Outro">Outro</SelectItem>
                    <SelectItem value="none">Sem formação</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Área de Atuação Filter */}
              <div className="space-y-1.5 min-w-[180px]">
                <Label className="text-xs text-muted-foreground">Área de Atuação</Label>
                <Select value={filterArea} onValueChange={setFilterArea}>
                  <SelectTrigger className="h-9 bg-background" aria-label="Área de Atuação">
                    <SelectValue placeholder="Todas" />
                  </SelectTrigger>
                  <SelectContent className="max-h-[300px]">
                    <SelectItem value="all">Todas as áreas</SelectItem>
                    {areaOptions.map((a) => (
                      <SelectItem key={a} value={a}>{a}</SelectItem>
                    ))}
                    <SelectItem value="none">Sem área</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Especialidade Filter */}
              <div className="space-y-1.5 min-w-[180px]">
                <Label className="text-xs text-muted-foreground">Especialidade</Label>
                <Select value={filterSpecialty} onValueChange={setFilterSpecialty}>
                  <SelectTrigger className="h-9 bg-background" aria-label="Especialidade">
                    <SelectValue placeholder="Todas" />
                  </SelectTrigger>
                  <SelectContent className="max-h-[300px]">
                    <SelectItem value="all">Todas as especialidades</SelectItem>
                    {specialtyOptions.map((s) => (
                      <SelectItem key={s} value={s}>{s}</SelectItem>
                    ))}
                    <SelectItem value="none">Sem especialidade</SelectItem>
                  </SelectContent>
                </Select>
              </div>








  </>);
  // ===== Mobile (<1024px) composition — reuses the same state/handlers as desktop =====
  const STATUS_OPTIONS: { value: string; label: string }[] = [
    { value: "active", label: "Ativos" },
    { value: "awaiting", label: "Aguardando contrato" },
    { value: "hold", label: "Hold" },
    { value: "cancelled", label: "Cancelados" },
  ];
  const SORT_OPTIONS: { value: string; label: string }[] = [
    { value: "recent", label: "Mais recentes" },
    { value: "alphabetical", label: "Nome (A–Z)" },
    { value: "initial_desc", label: "Faturamento inicial (maior)" },
    { value: "initial_asc", label: "Faturamento inicial (menor)" },
    { value: "current_desc", label: "Faturamento atual (maior)" },
    { value: "current_asc", label: "Faturamento atual (menor)" },
    { value: "evolution_desc", label: "Evolução (maior)" },
    { value: "evolution_asc", label: "Evolução (menor)" },
    { value: "record_desc", label: "Recorde (maior)" },
    { value: "record_asc", label: "Recorde (menor)" },
  ];
  const RISK_LABELS: Record<string, string> = {
    critical: "Inadimplente", high: "Em atraso", warning: "Vence em até 7 dias", ok: "Em dia",
  };
  const openFromMenu = (fn: () => void) => () => setTimeout(fn, 0);

  const renderMobileView = () => {
    const statusLabel = STATUS_OPTIONS.find((s) => s.value === activeTab)?.label ?? "Ativos";
    const totalPages = Math.max(1, Math.ceil(totalClients / pageSize));
    const chips: { key: string; label: string; clear: () => void }[] = [];
    if (filterCompany !== "all") chips.push({ key: "company", label: companies.find((c) => c.id === filterCompany)?.trade_name || companies.find((c) => c.id === filterCompany)?.legal_name || "Empresa", clear: () => setFilterCompany("all") });
    if (sortOrder !== "recent") chips.push({ key: "sort", label: SORT_OPTIONS.find((o) => o.value === sortOrder)?.label ?? sortOrder, clear: () => setSortOrder("recent") });
    if (filterRevenueMissing !== "all") chips.push({ key: "rev", label: filterRevenueMissing === "initial" ? "Sem fat. inicial" : filterRevenueMissing === "current" ? "Sem fat. atual" : "Sem faturamento", clear: () => setFilterRevenueMissing("all") });
    if (periodRange) chips.push({ key: "period", label: `Período: ${periodLabel}`, clear: () => { setFilterPeriod("all"); setFilterPeriodStart(""); setFilterPeriodEnd(""); } });
    if (filterClientStatus !== "all") chips.push({ key: "cs", label: filterClientStatus === "active" ? "Status: Ativo" : filterClientStatus === "churn_risk" ? "Risco de churn" : filterClientStatus === "no_contract" ? "Sem contrato" : "Churned", clear: () => setFilterClientStatus("all") });
    if (filterProduct !== "all") chips.push({ key: "prod", label: filterProducts.find((p) => p.id === filterProduct)?.name || "Produto", clear: () => setFilterProduct("all") });
    if (filterRyka !== "all") chips.push({ key: "ryka", label: `Clínica Ryka: ${RYKA_USAGE_OPTIONS.find((o) => o.value === filterRyka)?.label ?? filterRyka}`, clear: () => setFilterRyka("all") });
    if (filterContract !== "all") chips.push({ key: "ct", label: `Contrato: ${({ active: "Ativo", expired: "Expirado", urgent: "30 dias", warning: "60 dias", pending: "Pendente", cancelled: "Cancelado", suspended: "Suspenso", none: "Sem contrato" } as Record<string, string>)[filterContract] ?? filterContract}`, clear: () => setFilterContract("all") });
    if (filterResponsible !== "all") chips.push({ key: "resp", label: filterResponsible === "none" ? "Sem responsável" : teamUsers.find((u) => u.id === filterResponsible)?.name || "Responsável", clear: () => setFilterResponsible("all") });
    if (filterLinks !== "all") chips.push({ key: "links", label: "Com vínculos", clear: () => setFilterLinks("all") });
    if (filterRisk !== "all") chips.push({ key: "risk", label: RISK_LABELS[filterRisk] ?? filterRisk, clear: () => setFilterRisk("all") });
    if (filterCountry !== "all") chips.push({ key: "country", label: countryOptions.find((o) => o.code === filterCountry)?.name || filterCountry, clear: () => setFilterCountry("all") });
    if (filterEducation !== "all") chips.push({ key: "edu", label: filterEducation === "none" ? "Sem formação" : filterEducation, clear: () => setFilterEducation("all") });
    if (filterArea !== "all") chips.push({ key: "area", label: filterArea === "none" ? "Sem área" : filterArea, clear: () => setFilterArea("all") });
    if (filterSpecialty !== "all") chips.push({ key: "spec", label: filterSpecialty === "none" ? "Sem especialidade" : filterSpecialty, clear: () => setFilterSpecialty("all") });
    const filterBadge = activeFilterCount + (sortOrder !== "recent" ? 1 : 0);

    return (
      <div className="lg:hidden space-y-3">
        {/* Linha de ações: status + novo + mais */}
        <div className="flex items-center gap-1 -mx-1">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="inline-flex h-11 min-w-0 items-center gap-1.5 rounded-full px-3 text-[15px] font-semibold text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring touch-press"
                aria-label={`Status: ${statusLabel}, ${tabCounts[activeTab] ?? 0} clientes. Trocar status`}
              >
                <span className="truncate">{statusLabel}</span>
                <span className="text-muted-foreground font-normal tabular-nums">· {tabCounts[activeTab] ?? 0}</span>
                <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-64">
              <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Status do cliente</DropdownMenuLabel>
              {STATUS_OPTIONS.map((s) => (
                <DropdownMenuItem key={s.value} className="h-11 justify-between" onSelect={() => setActiveTab(s.value)}>
                  <span className="flex items-center gap-2">
                    <Check className={cn("h-4 w-4", activeTab === s.value ? "text-accent" : "opacity-0")} />
                    {s.label}
                  </span>
                  <span className="tabular-nums text-muted-foreground">{tabCounts[s.value] ?? 0}</span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <div className="ml-auto flex items-center gap-1">
            <button
              type="button"
              className={cn(MobileIconButtonClass(), "bg-primary text-primary-foreground hover:bg-primary/90")}
              onClick={() => setDialogOpen(true)}
              disabled={!canCreate("clients")}
              aria-label={canCreate("clients") ? "Novo cliente" : "Limite de clientes atingido"}
              title={!canCreate("clients") ? "Limite de clientes atingido. Faça upgrade do plano." : undefined}
            >
              {canCreate("clients") ? <Plus className="h-5 w-5" /> : <Lock className="h-4 w-4" />}
            </button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button type="button" className={MobileIconButtonClass()} aria-label="Mais ações">
                  <MoreHorizontal className="h-5 w-5" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-72 max-h-[70dvh] overflow-y-auto">
                <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Visualização</DropdownMenuLabel>
                <DropdownMenuItem className="h-11" onSelect={() => setViewMode("cards")}>
                  <Check className={cn("h-4 w-4 mr-2", viewMode !== "onboarding" ? "text-accent" : "opacity-0")} />Lista de clientes
                </DropdownMenuItem>
                <DropdownMenuItem className="h-11" onSelect={() => setViewMode("onboarding")}>
                  <Check className={cn("h-4 w-4 mr-2", viewMode === "onboarding" ? "text-accent" : "opacity-0")} />Onboarding orquestrado
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem className="h-11" onSelect={() => { fetchClients(); fetchTabCounts(); }}>
                  <RotateCw className="h-4 w-4 mr-2" />Atualizar lista
                </DropdownMenuItem>
                <DropdownMenuItem className="h-11" onSelect={openFromMenu(() => setFieldsDialogOpen(true))}>
                  <Settings2 className="h-4 w-4 mr-2" />Campos personalizados
                </DropdownMenuItem>
                <DropdownMenuItem className="h-11" disabled={syncingProducts} onSelect={() => syncProductsFromContracts()}>
                  {syncingProducts ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <RefreshCw className="h-4 w-4 mr-2" />}
                  Sincronizar produtos dos contratos
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Exportar base de clientes</DropdownMenuLabel>
                <DropdownMenuItem className="h-11" disabled={exporting} onSelect={() => exportClients("csv")}>
                  <FileText className="h-4 w-4 mr-2" />Exportar CSV
                </DropdownMenuItem>
                <DropdownMenuItem className="h-11" disabled={exporting} onSelect={() => exportClients("xlsx")}>
                  <FileSpreadsheet className="h-4 w-4 mr-2" />Exportar Excel (XLSX)
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Importar</DropdownMenuLabel>
                <DropdownMenuItem className="h-11" onSelect={openFromMenu(() => setImportDialogOpen(true))}>
                  <Upload className="h-4 w-4 mr-2" />Importar clientes (CSV)
                </DropdownMenuItem>
                <DropdownMenuItem className="h-11" onSelect={openFromMenu(() => setRevenueOpen(true))}>
                  <TrendingUp className="h-4 w-4 mr-2" />Importar faturamento mensal
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        {/* Busca + filtros */}
        <div className="flex items-center gap-2">
          <div className="relative flex-1 min-w-0">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              aria-label="Buscar clientes"
              placeholder="Buscar clientes"
              className="h-11 rounded-xl border-transparent bg-muted/70 pl-10 shadow-none focus-visible:bg-card"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
          <button
            type="button"
            ref={mobileFiltersBtnRef}
            onClick={() => setMobileFiltersOpen(true)}
            className={cn(MobileIconButtonClass(filterBadge > 0), "relative rounded-xl bg-muted/70")}
            aria-label={filterBadge > 0 ? `Filtros e ordenação (${filterBadge} ativos)` : "Filtros e ordenação"}
          >
            <SlidersHorizontal className="h-5 w-5" />
            {filterBadge > 0 && <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-accent ring-2 ring-background" aria-hidden />}
          </button>
        </div>

        {/* Resumo + critérios ativos */}
        <div className="flex items-center gap-2 text-[13px] text-muted-foreground min-h-[20px]">
          <span className="shrink-0 tabular-nums">
            {loading ? "Carregando…" : filterRisk !== "all"
              ? `${filtered.length} nesta página · ${RISK_LABELS[filterRisk]}`
              : `${totalClients} cliente${totalClients !== 1 ? "s" : ""}`}
          </span>
          {chips.length > 0 && (
            <button type="button" onClick={() => { clearAllFilters(); setSortOrder("recent"); }} className="ml-auto shrink-0 font-medium text-foreground underline-offset-2 hover:underline h-8">
              Limpar
            </button>
          )}
        </div>
        {chips.length > 0 && (
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
            {chips.map((c) => (
              <button
                key={c.key}
                type="button"
                onClick={c.clear}
                className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full bg-muted px-3 text-xs text-foreground"
                aria-label={`Remover filtro ${c.label}`}
              >
                <span className="max-w-[180px] truncate">{c.label}</span>
                <X className="h-3.5 w-3.5 text-muted-foreground" />
              </button>
            ))}
          </div>
        )}

        {/* Lista */}
        {viewMode !== "onboarding" && (
          loading && clients.length === 0 ? (
            <MobileListGroup aria-busy="true" aria-label="Carregando clientes">
              {Array.from({ length: 6 }).map((_, i) => (
                <MobileListRow key={i} className="gap-3 px-4">
                  <div className="h-9 w-9 rounded-full bg-muted animate-pulse" />
                  <div className="flex-1 space-y-2">
                    <div className="h-3.5 w-2/3 rounded bg-muted animate-pulse" />
                    <div className="h-3 w-1/2 rounded bg-muted animate-pulse" />
                  </div>
                </MobileListRow>
              ))}
            </MobileListGroup>
          ) : filtered.length === 0 ? (
            <div className="rounded-[20px] bg-card px-6 py-10 text-center shadow-ios">
              <Search className="mx-auto mb-3 h-6 w-6 text-muted-foreground" />
              <p className="font-medium">Nenhum cliente encontrado</p>
              <p className="mt-1 text-sm text-muted-foreground">
                {searchQuery || chips.length > 0 ? "Tente outra busca ou remova filtros." : `Não há clientes em “${statusLabel}”.`}
              </p>
              {(searchQuery || chips.length > 0) && (
                <Button variant="outline" className="mt-4 h-11" onClick={() => { setSearchQuery(""); clearAllFilters(); setSortOrder("recent"); }}>
                  Limpar busca e filtros
                </Button>
              )}
            </div>
          ) : (
            <MobileListGroup aria-label="Clientes" className={cn(loading && "opacity-60 transition-opacity")}>
              {filtered.map((client: any) => {
                const prods = (client.client_products || []).filter((cp: any) => cp.is_active !== false);
                const prod = prods[0]?.products;
                const fin = financialStatusMap?.get(client.id);
                const alert = fin && (fin.risk === "critical" || fin.risk === "high") ? RISK_LABELS[fin.risk] : null;
                const place = [client.city, client.state].filter(Boolean).join(" · ");
                const line2 = [place, client.phone_e164].filter(Boolean).join("  ·  ");
                const expiry = getContractExpiryStatus(client.contract_end_date);
                const pendingForms = pendingFormSends[client.id]?.length ?? 0;
                const flags: { text: string; cls: string; title?: string }[] = [];
                if (alert) flags.push({ text: alert, cls: "text-destructive/90" });
                if (expiry) flags.push({ text: expiry.type === "expired" ? `Contrato vencido há ${expiry.days}d` : `Contrato vence em ${expiry.days}d`, cls: expiry.type === "warning" ? "text-muted-foreground" : expiry.type === "urgent" ? "text-warning-strong dark:text-warning" : "text-destructive/90", title: expiry.label });
                if (pendingForms > 0) flags.push({ text: `${pendingForms} formulário${pendingForms > 1 ? "s" : ""} pendente${pendingForms > 1 ? "s" : ""}`, cls: "text-info", title: pendingFormSends[client.id].map((f) => f.formTitle).join(", ") });
                return (
                  <MobileListRow key={client.id}>
                    <Link
                      to={`/clients/${client.id}`}
                      className="flex min-w-0 flex-1 items-center gap-3 self-stretch py-3 pl-4 pr-1 active:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                    >
                      <Avatar className="h-9 w-9 shrink-0">
                        {client.avatar_url ? <AvatarImage src={client.avatar_url} alt="" /> : null}
                        <AvatarFallback className="bg-muted text-xs font-medium text-muted-foreground">{getInitials(client.full_name)}</AvatarFallback>
                      </Avatar>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-base font-semibold leading-tight">{client.full_name}</span>
                          <VipBadge clientId={client.id} />
                          {internalIds.includes(client.id) && internalBadge}
                        </div>
                        {prod?.name && (
                          <div className="mt-0.5 flex items-center gap-1.5 text-[13px] text-muted-foreground">
                            <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: prod.color || "#6b7280" }} aria-hidden />
                            <span className="truncate">{prod.name}{prods.length > 1 ? ` +${prods.length - 1}` : ""}</span>
                          </div>
                        )}
                        {line2 && (
                          <div className="mt-0.5 truncate text-[13px] tabular-nums text-muted-foreground">{line2}</div>
                        )}
                        {flags.length > 0 && (
                          <div className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-1.5 text-[13px]" aria-label={`Pendências: ${flags.map((f) => f.title ? `${f.text} (${f.title})` : f.text).join("; ")}`}>
                            {flags.map((f, i) => (
                              <span key={i} className="inline-flex items-center gap-1.5">
                                {i > 0 && <span aria-hidden className="text-muted-foreground">·</span>}
                                <span className={f.cls} title={f.title}>{f.text}</span>
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground/60" aria-hidden />
                    </Link>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <button type="button" className={cn(MobileIconButtonClass(), "mr-1 text-muted-foreground")} aria-label={`Ações para ${client.full_name}`}>
                          <MoreHorizontal className="h-4 w-4" />
                        </button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-56">
                        <DropdownMenuItem asChild className="h-11">
                          <Link to={`/clients/${client.id}`}><ArrowRight className="h-4 w-4 mr-2" />Abrir ficha</Link>
                        </DropdownMenuItem>
                        <DropdownMenuItem className="h-11" onSelect={openFromMenu(() => { setClientToMerge(client); setMergeDialogOpen(true); })}>
                          <GitMerge className="h-4 w-4 mr-2" />Mesclar cliente
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem className="h-11 text-destructive focus:text-destructive" onSelect={openFromMenu(() => { setClientToDelete({ id: client.id, name: client.full_name }); setDeleteDialogOpen(true); })}>
                          <Trash2 className="h-4 w-4 mr-2" />Excluir cliente
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </MobileListRow>
                );
              })}
            </MobileListGroup>
          )
        )}

        {/* Paginação no fim */}
        {viewMode !== "onboarding" && totalClients > pageSize && (
          <nav className="flex items-center justify-between gap-2 pt-1" aria-label="Paginação">
            <Button variant="ghost" className="h-11 px-3" onClick={() => setCurrentPage((p) => Math.max(1, p - 1))} disabled={currentPage <= 1 || loading}>
              <ChevronLeft className="h-4 w-4 mr-1" />Anterior
            </Button>
            <span className="text-sm tabular-nums text-muted-foreground">Página {currentPage} de {totalPages}</span>
            <Button variant="ghost" className="h-11 px-3" onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))} disabled={currentPage >= totalPages || loading}>
              Próxima<ChevronRight className="h-4 w-4 ml-1" />
            </Button>
          </nav>
        )}

        {/* Painel inferior de filtros */}
        <Drawer open={mobileFiltersOpen} onOpenChange={(o) => { setMobileFiltersOpen(o); if (!o) setTimeout(() => mobileFiltersBtnRef.current?.focus(), 350); }} shouldScaleBackground={false}>
          <DrawerContent className="max-h-[88dvh] lg:hidden" aria-describedby={undefined} onCloseAutoFocus={(e) => { e.preventDefault(); mobileFiltersBtnRef.current?.focus(); }}>
            <DrawerHeader className="flex items-center justify-between px-4 py-2 text-left">
              <DrawerTitle className="text-[17px] font-semibold">Filtros e ordenação</DrawerTitle>
              <DrawerClose asChild>
                <button type="button" className={MobileIconButtonClass()} aria-label="Fechar filtros">
                  <X className="h-5 w-5" />
                </button>
              </DrawerClose>
            </DrawerHeader>
            <div className="flex-1 overflow-y-auto overscroll-contain px-4 pb-4 space-y-5 [&_button[role=combobox]]:h-11 [&_button[role=combobox]]:bg-card">
              <section className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Ordenar por</Label>
                <Select value={sortOrder} onValueChange={setSortOrder}>
                  <SelectTrigger aria-label="Ordenar por"><SelectValue /></SelectTrigger>
                  <SelectContent>{SORT_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
                </Select>
              </section>
              <section className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Faturamento</Label>
                <Select value={filterRevenueMissing} onValueChange={setFilterRevenueMissing}>
                  <SelectTrigger aria-label="Faturamento"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todos</SelectItem>
                    <SelectItem value="any">Sem faturamento (inicial ou atual)</SelectItem>
                    <SelectItem value="initial">Sem faturamento inicial</SelectItem>
                    <SelectItem value="current">Sem faturamento atual</SelectItem>
                  </SelectContent>
                </Select>
              </section>
              <section className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Última atualização</Label>
                <Select value={filterPeriod} onValueChange={setFilterPeriod}>
                  <SelectTrigger aria-label="Período"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todo o período</SelectItem>
                    <SelectItem value="today">Hoje</SelectItem>
                    <SelectItem value="7d">Últimos 7 dias</SelectItem>
                    <SelectItem value="30d">Últimos 30 dias</SelectItem>
                    <SelectItem value="this_month">Mês atual</SelectItem>
                    <SelectItem value="last_month">Mês passado</SelectItem>
                    <SelectItem value="custom">Personalizado</SelectItem>
                  </SelectContent>
                </Select>
                {filterPeriod === "custom" && (
                  <div className="mt-2 flex justify-center rounded-2xl bg-card">
                    <Calendar
                      mode="range"
                      numberOfMonths={1}
                      locale={ptBR}
                      defaultMonth={filterPeriodStart ? new Date(filterPeriodStart) : undefined}
                      selected={{ from: filterPeriodStart ? new Date(filterPeriodStart) : undefined, to: filterPeriodEnd ? new Date(filterPeriodEnd) : undefined }}
                      onSelect={(r: any) => { setFilterPeriodStart(r?.from ? r.from.toISOString() : ""); setFilterPeriodEnd(r?.to ? r.to.toISOString() : ""); }}
                      className="pointer-events-auto p-2"
                    />
                  </div>
                )}
              </section>
              <div className="grid grid-cols-1 gap-4 [&>div]:min-w-0 [&>div]:w-full">{filterFields}</div>
              <section className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Clientes por página</Label>
                <div className="grid grid-cols-3 gap-1 rounded-xl bg-muted p-1" role="radiogroup" aria-label="Clientes por página">
                  {[20, 50, 100].map((size) => (
                    <button
                      key={size}
                      type="button"
                      role="radio"
                      aria-checked={pageSize === size}
                      onClick={() => { setPageSize(size); setCurrentPage(1); }}
                      className={cn("h-10 rounded-lg text-sm font-medium", pageSize === size ? "bg-card shadow-sm text-foreground" : "text-muted-foreground")}
                    >
                      {size}
                    </button>
                  ))}
                </div>
              </section>
            </div>
            <DrawerFooter className="flex-row gap-2 border-t border-border/60 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              <Button variant="ghost" className="h-11 flex-1" onClick={() => { clearAllFilters(); setSortOrder("recent"); }} disabled={filterBadge === 0}>
                Limpar tudo
              </Button>
              <DrawerClose asChild>
                <Button className="h-11 flex-[2]">Ver {totalClients} resultado{totalClients !== 1 ? "s" : ""}</Button>
              </DrawerClose>
            </DrawerFooter>
          </DrawerContent>
        </Drawer>
      </div>
    );
  };
  const mobileView = renderMobileView();

  return (
    <div className="px-4 pt-2 pb-6 sm:px-6 lg:p-8 space-y-3 lg:space-y-6 animate-fade-in">
      {mobileView}
      <div className="hidden lg:flex lg:justify-between lg:items-center gap-3">
        <div className="flex items-baseline gap-3 flex-wrap">
          <h1 className="text-xl sm:text-2xl font-bold">Clientes</h1>
          <span className="inline-flex items-baseline gap-1.5 text-sm text-muted-foreground">
            <span className="inline-flex items-center justify-center min-w-[1.75rem] h-6 px-2 rounded-full bg-success-soft text-success-strong dark:bg-success/40 dark:text-success text-sm font-semibold">
              {tabCounts.active ?? 0}
            </span>
            <span>ativos</span>
          </span>
        </div>
        <div className="flex gap-2 flex-wrap">
          {/* View Mode Toggle */}
          <div className="flex items-center border rounded-lg overflow-hidden">
            <Button
              variant={viewMode === "table" ? "secondary" : "ghost"}
              size="sm"
              className="rounded-none"
              onClick={() => setViewMode("table")}
              title="Lista"
            >
              <List className="h-4 w-4" />
            </Button>
            <Button
              variant={viewMode === "cards" ? "secondary" : "ghost"}
              size="sm"
              className="rounded-none"
              onClick={() => setViewMode("cards")}
              title="Cards"
            >
              <LayoutGrid className="h-4 w-4" />
            </Button>
            <Button
              variant={viewMode === "onboarding" ? "secondary" : "ghost"}
              size="sm"
              className="rounded-none gap-2"
              onClick={() => setViewMode("onboarding")}
              title="Onboarding Orquestrado"
            >
              <CheckCircle2 className="h-4 w-4" />
              <span className="hidden sm:inline">Onboarding</span>
            </Button>
          </div>

          {/* Custom Fields Manager */}
          <Dialog open={fieldsDialogOpen} onOpenChange={setFieldsDialogOpen}>
            <DialogTrigger asChild>
              <Button variant="outline" size="sm">
                <Settings2 className="h-4 w-4 sm:mr-2" />
                <span className="hidden sm:inline">Campos</span>
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-2xl max-h-[80vh]">
              <DialogHeader>
                <DialogTitle>Configurar Campos</DialogTitle>
                <DialogDescription>
                  Crie campos personalizados para acompanhar o processo dos clientes
                </DialogDescription>
              </DialogHeader>
              <ScrollArea className="max-h-[60vh]">
                <CustomFieldsManager onFieldsChange={() => {
                  fetchCustomFields();
                  setFieldsDialogOpen(false);
                }} />
              </ScrollArea>
            </DialogContent>
          </Dialog>

          {/* Sync Products from Contracts */}
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button 
                  variant="outline" 
                  size="sm"
                  onClick={syncProductsFromContracts}
                  disabled={syncingProducts}
                >
                  {syncingProducts ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <RefreshCw className="h-4 w-4" />
                  )}
                </Button>
              </TooltipTrigger>
              <TooltipContent>
                <p>Sincronizar produtos dos contratos</p>
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>

          {/* Export Dropdown */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm" className="sm:size-default">
                <Download className="h-4 w-4 sm:mr-2" />
                <span className="hidden sm:inline">Exportar</span>
                <ChevronDown className="h-3 w-3 ml-1" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => exportClients('csv')}>
                <FileText className="h-4 w-4 mr-2" />
                Exportar como CSV
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => exportClients('xlsx')}>
                <FileSpreadsheet className="h-4 w-4 mr-2" />
                Exportar como Excel (XLSX)
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Monthly revenue importer */}
          <RevenueImportDialog onImported={() => fetchClients()} open={revenueOpen} onOpenChange={setRevenueOpen} />

          {/* Import CSV Dialog */}
          <Dialog open={importDialogOpen} onOpenChange={(open) => {
            setImportDialogOpen(open);
            if (!open) {
              setCsvData([]);
              if (fileInputRef.current) fileInputRef.current.value = "";
            }
          }}>
            <DialogTrigger asChild>
              <Button variant="outline" size="sm" className="sm:size-default">
                <Upload className="h-4 w-4 sm:mr-2" />
                <span className="hidden sm:inline">Importar CSV</span>
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-4xl max-h-[85vh]">
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <FileSpreadsheet className="h-5 w-5" />
                  Importar Clientes via CSV
                </DialogTitle>
                <DialogDescription className="space-y-2">
                  <p>Faça upload de um arquivo CSV. Colunas obrigatórias: <strong>nome</strong> e <strong>telefone</strong>.</p>
                  <p className="text-xs text-muted-foreground">
                    Colunas opcionais: email, cpf, cnpj, nascimento, empresa, tags, status, cep, rua, número, bairro, cidade, estado, observações
                  </p>
                </DialogDescription>
              </DialogHeader>
              
              <div className="space-y-4 py-4">
                <div className="flex items-center gap-4">
                  <Input
                    ref={fileInputRef}
                    type="file"
                    accept=".csv"
                    onChange={handleFileChange}
                    className="flex-1"
                  />
                  <Button variant="outline" size="sm" onClick={downloadTemplate}>
                    <Download className="h-4 w-4 mr-2" />
                    Template Completo
                  </Button>
                </div>

                {csvData.length > 0 && (
                  <>
                    <div className="flex items-center justify-between gap-4 text-sm flex-wrap">
                      <div className="flex items-center gap-3 flex-wrap">
                        <Badge variant="outline" className="gap-1">
                          <CheckCircle2 className="h-3 w-3 text-success" />
                          {validCount} válido(s)
                        </Badge>
                        {invalidCount > 0 && (
                          <Badge 
                            variant="outline" 
                            className={cn(
                              "gap-1 cursor-pointer transition-colors",
                              showOnlyInvalid 
                                ? "bg-destructive text-destructive-foreground border-destructive" 
                                : "text-destructive border-destructive/30 hover:bg-destructive/10"
                            )}
                            onClick={() => setShowOnlyInvalid(!showOnlyInvalid)}
                          >
                            <AlertCircle className="h-3 w-3" />
                            {invalidCount} inválido(s)
                            {showOnlyInvalid && <X className="h-3 w-3 ml-1" />}
                          </Badge>
                        )}
                        <span className="text-muted-foreground text-xs">
                          {csvData.some(r => r.email) && "• Email "}
                          {csvData.some(r => r.cpf) && "• CPF "}
                          {csvData.some(r => r.cnpj) && "• CNPJ "}
                          {csvData.some(r => r.birth_date) && "• Nascimento "}
                          {csvData.some(r => r.company_name) && "• Empresa "}
                          {csvData.some(r => r.tags && r.tags.length > 0) && "• Tags "}
                          {csvData.some(r => r.city) && "• Endereço "}
                        </span>
                      </div>
                    </div>

                    <ScrollArea className="h-72 border rounded-lg">
                      <div className="overflow-x-auto">
                        <Table className="w-full table-fixed" style={{ minWidth: '1000px' }}>
                          <TableHeader>
                            <TableRow>
                              <TableHead className="w-[60px]">Status</TableHead>
                              <TableHead className="w-[180px]">Nome</TableHead>
                              <TableHead className="w-[150px]">Telefone</TableHead>
                              <TableHead className="w-[200px]">Email</TableHead>
                              <TableHead className="w-[130px]">Empresa</TableHead>
                              <TableHead className="w-[120px]">Cidade/UF</TableHead>
                              <TableHead className="w-[100px]">Tags</TableHead>
                              <TableHead className="w-[180px]">Erro</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {(showOnlyInvalid ? csvData.filter(r => !r.valid) : csvData).map((row, index) => (
                              <TableRow key={index} className={!row.valid ? "bg-destructive/5" : ""}>
                                <TableCell>
                                  {row.valid ? (
                                    <CheckCircle2 className="h-4 w-4 text-success" />
                                  ) : (
                                    <AlertCircle className="h-4 w-4 text-destructive" />
                                  )}
                                </TableCell>
                                <TableCell className="font-medium truncate">{row.full_name || "-"}</TableCell>
                                <TableCell className="font-mono text-sm truncate">{row.phone_e164 || "-"}</TableCell>
                                <TableCell className="text-sm truncate">{row.email || "-"}</TableCell>
                                <TableCell className="text-sm truncate">{row.company_name || "-"}</TableCell>
                                <TableCell className="text-sm truncate">
                                  {row.city && row.state ? `${row.city}/${row.state}` : (row.city || row.state || "-")}
                                </TableCell>
                                <TableCell className="text-xs">
                                  {row.tags && row.tags.length > 0 ? (
                                    <div className="flex flex-wrap gap-1">
                                      {row.tags.slice(0, 2).map((tag, i) => (
                                        <Badge key={i} variant="secondary" className="text-xs px-1 py-0">
                                          {tag}
                                        </Badge>
                                      ))}
                                      {row.tags.length > 2 && (
                                        <Badge variant="secondary" className="text-xs px-1 py-0">
                                          +{row.tags.length - 2}
                                        </Badge>
                                      )}
                                    </div>
                                  ) : "-"}
                                </TableCell>
                                <TableCell className="text-xs text-destructive">{row.error || "-"}</TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </div>
                    </ScrollArea>
                  </>
                )}
              </div>

              <DialogFooter>
                <Button variant="outline" onClick={() => setImportDialogOpen(false)}>
                  Cancelar
                </Button>
                <Button 
                  onClick={handleImport} 
                  disabled={importing || validCount === 0}
                >
                  {importing ? (
                    <>
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      Importando...
                    </>
                  ) : (
                    <>
                      <Upload className="h-4 w-4 mr-2" />
                      Importar {validCount} Cliente(s)
                    </>
                  )}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          {/* Add Single Client Dialog */}
          <Dialog open={dialogOpen} onOpenChange={(open) => {
            setDialogOpen(open);
            if (!open) {
              setNewClientData(getEmptyClientFormData());
              setSelectedProducts([]);
              setFormErrors({});
              setNewClientAvatar(null);
              setNewClientAvatarPreview(null);
              setNewClientFieldValues({});
              clearDuplicates();
              setDismissedDuplicates(false);
            }
          }}>
            <DialogTrigger asChild>
              <Button 
                size="sm" 
                className="sm:size-default"
                disabled={!canCreate("clients")}
                title={!canCreate("clients") ? "Limite de clientes atingido. Faça upgrade do plano." : undefined}
              >
                {!canCreate("clients") ? <Lock className="h-4 w-4 sm:mr-2" /> : <Plus className="h-4 w-4 sm:mr-2" />}
                <span className="hidden sm:inline">{!canCreate("clients") ? "Limite atingido" : "Novo Cliente"}</span>
              </Button>
            </DialogTrigger>
            <DialogContent className="w-[95vw] sm:max-w-2xl max-h-[90vh]">
              {(() => {
                // Calculate progress for required fields
                const requiredChecks = [
                  { label: "Nome", filled: !!newClientData.full_name.trim() },
                  { label: "Telefone", filled: /^\+[1-9]\d{1,14}$/.test(newClientData.phone_e164) },
                ];
                const filledCount = requiredChecks.filter(c => c.filled).length;
                const totalCount = requiredChecks.length;
                const progressPercent = totalCount > 0 ? (filledCount / totalCount) * 100 : 100;
                
                return (
                  <>
                    <DialogHeader className="space-y-3">
                      <DialogTitle>Novo Cliente</DialogTitle>
                      <DialogDescription className="hidden sm:block">Adicione um novo cliente com todos os dados cadastrais.</DialogDescription>
                      
                      {/* Progress Indicator */}
                      {totalCount > 0 && (
                        <div className="space-y-2">
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-muted-foreground">
                              Campos obrigatórios: {filledCount}/{totalCount}
                            </span>
                            {filledCount === totalCount ? (
                              <span className="text-success dark:text-success flex items-center gap-1">
                                <Check className="h-3 w-3" />
                                Completo
                              </span>
                            ) : Object.keys(formErrors).length > 0 ? (
                              <span className="text-destructive flex items-center gap-1">
                                <AlertCircle className="h-3 w-3" />
                                Pendente
                              </span>
                            ) : (
                              <span className="text-muted-foreground">{Math.round(progressPercent)}%</span>
                            )}
                          </div>
                          <Progress 
                            value={progressPercent} 
                            className={`h-1.5 ${Object.keys(formErrors).length > 0 && filledCount < totalCount ? "[&>div]:bg-destructive" : ""}`}
                          />
                          {requiredChecks.length <= 10 ? (
                            <div className="flex flex-wrap gap-1.5 mt-1">
                              {requiredChecks.map((check, idx) => (
                                <span 
                                  key={idx}
                                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] sm:text-xs transition-colors ${
                                    check.filled 
                                      ? "bg-success-soft text-success-strong dark:bg-success/30 dark:text-success" 
                                      : Object.keys(formErrors).length > 0
                                        ? "bg-danger-soft text-danger-strong dark:bg-danger/30 dark:text-danger animate-shake"
                                        : "bg-warning-soft text-warning-strong dark:bg-warning/30 dark:text-warning"
                                  }`}
                                >
                                  {check.filled ? (
                                    <Check className="h-2.5 w-2.5" />
                                  ) : (
                                    <AlertCircle className="h-2.5 w-2.5" />
                                  )}
                                  {check.label}
                                </span>
                              ))}
                            </div>
                          ) : (
                            <div className="mt-1">
                              <button
                                type="button"
                                onClick={() => setShowRequiredBadges(!showRequiredBadges)}
                                className="text-[10px] sm:text-xs text-muted-foreground hover:text-foreground transition-colors underline"
                              >
                                {showRequiredBadges ? "Ocultar campos" : `Ver ${requiredChecks.length} campos`}
                              </button>
                              {showRequiredBadges && (
                                <div className="flex flex-wrap gap-1.5 mt-1.5 max-h-[80px] overflow-y-auto">
                                  {requiredChecks.map((check, idx) => (
                                    <span 
                                      key={idx}
                                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] sm:text-xs transition-colors ${
                                        check.filled 
                                          ? "bg-success-soft text-success-strong dark:bg-success/30 dark:text-success" 
                                          : Object.keys(formErrors).length > 0
                                            ? "bg-danger-soft text-danger-strong dark:bg-danger/30 dark:text-danger animate-shake"
                                            : "bg-warning-soft text-warning-strong dark:bg-warning/30 dark:text-warning"
                                    }`}
                                    >
                                      {check.filled ? (
                                        <Check className="h-2.5 w-2.5" />
                                      ) : (
                                        <AlertCircle className="h-2.5 w-2.5" />
                                      )}
                                      {check.label}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </DialogHeader>
                    <ScrollArea className="max-h-[55vh] sm:max-h-[60vh] pr-3">
                      <div className="space-y-5 pb-2">
                        {/* Avatar Upload */}
                        <div className="flex flex-col items-center gap-2 pb-4 border-b border-border/50">
                          <div className="relative group">
                            {newClientAvatarPreview ? (
                              <div className="relative">
                                <Avatar className="h-16 w-16 sm:h-18 sm:w-18 ring-2 ring-primary/20 shadow-sm">
                                  <AvatarImage src={newClientAvatarPreview} alt="Preview" />
                                  <AvatarFallback className="bg-primary/10 text-primary text-lg">
                                    {newClientData.full_name ? newClientData.full_name.split(" ").map(n => n[0]).join("").toUpperCase().slice(0, 2) : "?"}
                                  </AvatarFallback>
                                </Avatar>
                                <button
                                  type="button"
                                  onClick={clearNewClientAvatar}
                                  className="absolute -top-1 -right-1 h-5 w-5 rounded-full bg-destructive text-destructive-foreground flex items-center justify-center shadow-sm hover:bg-destructive/90 transition-colors"
                                >
                                  <X className="h-3 w-3" />
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => avatarInputRef.current?.click()}
                                className="h-16 w-16 sm:h-18 sm:w-18 rounded-full border-2 border-dashed border-muted-foreground/25 flex flex-col items-center justify-center gap-0.5 hover:border-primary/40 hover:bg-muted/30 transition-all"
                              >
                                <Camera className="h-5 w-5 text-muted-foreground/60" />
                                <span className="text-[9px] text-muted-foreground/60">Foto</span>
                              </button>
                            )}
                          </div>
                          <input
                            ref={avatarInputRef}
                            type="file"
                            accept="image/*"
                            onChange={handleAvatarSelect}
                            className="hidden"
                          />
                        </div>

                  {/* Duplicate Alert */}
                  {duplicates.length > 0 && !dismissedDuplicates && (
                    <div className="pb-3">
                      <DuplicateAlert 
                        duplicates={duplicates}
                        onDismiss={() => setDismissedDuplicates(true)}
                        onSelectClient={(clientId) => {
                          setDialogOpen(false);
                          window.location.href = `/clients/${clientId}`;
                        }}
                      />
                    </div>
                  )}

                  <ClientInfoForm 
                    data={newClientData} 
                    onChange={(data) => {
                      setNewClientData(data);
                      // Check for duplicates when key fields change
                      const phoneDigits = data.phone_e164?.replace(/\D/g, '') || '';
                      const cpfDigits = data.cpf?.replace(/\D/g, '') || '';
                      const cnpjDigits = data.cnpj?.replace(/\D/g, '') || '';
                      if (phoneDigits.length >= 10 || cpfDigits.length === 11 || cnpjDigits.length === 14 || data.emails.length > 0) {
                        checkDuplicates({
                          phone: data.phone_e164,
                          cpf: data.cpf,
                          cnpj: data.cnpj,
                          emails: data.emails,
                        });
                        setDismissedDuplicates(false);
                      }
                    }}
                    errors={formErrors}
                    showBasicFields={true}
                    teamUsers={teamUsers}
                    onPendingEmailChange={(v) => { newClientPendingEmailRef.current = v; }}
                  />
                  
                        {/* Product Selection */}
                        <div className="space-y-2">
                          <Label className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground/70">
                            <Package className="h-3.5 w-3.5" />
                            Produtos
                          </Label>
                          {products.length === 0 ? (
                            <p className="text-sm text-muted-foreground py-2">
                              Nenhum produto cadastrado. <Link to="/products" className="text-primary hover:underline">Criar produtos</Link>
                            </p>
                          ) : (
                            <div className="border rounded-lg p-2 space-y-0.5 max-h-28 overflow-y-auto bg-muted/20">
                              {products.map((product) => (
                                <label
                                  key={product.id}
                                  className="flex items-center gap-2.5 p-2 rounded-md hover:bg-background cursor-pointer transition-colors"
                                >
                                  <Checkbox
                                    checked={selectedProducts.includes(product.id)}
                                    onCheckedChange={() => toggleProduct(product.id)}
                                    className="h-4 w-4"
                                  />
                                  <span className="flex-1 text-sm truncate">{product.name}</span>
                                  <span className="text-xs text-muted-foreground font-medium">
                                    {new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(product.price)}
                                  </span>
                                </label>
                              ))}
                            </div>
                          )}
                        </div>

                        {/* Custom fields removed from creation dialog - filled later in client profile */}
                      </div>
                    </ScrollArea>
                    <DialogFooter className="flex-col-reverse sm:flex-row gap-2 pt-4 border-t border-border/50">
                      <Button 
                        variant="ghost" 
                        onClick={() => setDialogOpen(false)} 
                        disabled={savingClient} 
                        className="w-full sm:w-auto h-9"
                      >
                        Cancelar
                      </Button>
                      <Button 
                        onClick={handleAddClient} 
                        disabled={savingClient} 
                        className="w-full sm:w-auto h-9 min-w-[100px]"
                      >
                        {savingClient ? (
                          <>
                            <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                            Salvando...
                          </>
                        ) : (
                          <>
                            <Check className="h-4 w-4 mr-2" />
                            Salvar
                          </>
                        )}
                      </Button>
                    </DialogFooter>
                  </>
                );
              })()}
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {/* Status tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="hidden lg:block w-full">
        <TabsList className="h-auto w-full flex-wrap justify-start bg-transparent border-b border-border rounded-none p-0 gap-6">
          <TabsTrigger
            value="active"
            className="group relative h-11 px-1 rounded-none border-b-2 border-transparent bg-transparent text-muted-foreground hover:text-foreground data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:text-success data-[state=active]:border-success transition-colors"
          >
            <CheckCircle2 className="h-4 w-4 mr-2" />
            <span className="font-medium">Ativos</span>
            <span className="ml-2 inline-flex items-center justify-center min-w-[1.5rem] h-5 px-1.5 rounded-full bg-success-soft text-success-strong dark:bg-success/40 dark:text-success text-xs font-semibold">
              {tabCounts.active ?? 0}
            </span>
          </TabsTrigger>
          <TabsTrigger
            value="awaiting"
            className="group relative h-11 px-1 rounded-none border-b-2 border-transparent bg-transparent text-muted-foreground hover:text-foreground data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:text-info data-[state=active]:border-info transition-colors"
          >
            <Clock className="h-4 w-4 mr-2" />
            <span className="font-medium">Aguardando Contrato</span>
            <span className="ml-2 inline-flex items-center justify-center min-w-[1.5rem] h-5 px-1.5 rounded-full bg-info-soft text-info-strong dark:bg-info/40 dark:text-info text-xs font-semibold">
              {tabCounts.awaiting ?? 0}
            </span>
          </TabsTrigger>
          <TabsTrigger
            value="hold"
            className="group relative h-11 px-1 rounded-none border-b-2 border-transparent bg-transparent text-muted-foreground hover:text-foreground data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:text-warning data-[state=active]:border-warning transition-colors"
          >
            <PauseCircle className="h-4 w-4 mr-2" />
            <span className="font-medium">Hold</span>
            <span className="ml-2 inline-flex items-center justify-center min-w-[1.5rem] h-5 px-1.5 rounded-full bg-warning-soft text-warning-strong dark:bg-warning/40 dark:text-warning text-xs font-semibold">
              {tabCounts.hold ?? 0}
            </span>
          </TabsTrigger>
          <TabsTrigger
            value="cancelled"
            className="group relative h-11 px-1 rounded-none border-b-2 border-transparent bg-transparent text-muted-foreground hover:text-foreground data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:text-danger data-[state=active]:border-danger transition-colors"
          >
            <XCircle className="h-4 w-4 mr-2" />
            <span className="font-medium">Cancelados</span>
            <span className="ml-2 inline-flex items-center justify-center min-w-[1.5rem] h-5 px-1.5 rounded-full bg-danger-soft text-danger-strong dark:bg-danger/40 dark:text-danger text-xs font-semibold">
              {tabCounts.cancelled ?? 0}
            </span>
          </TabsTrigger>
        </TabsList>
      </Tabs>

      {/* Search and Filters */}
      <div className="hidden lg:block space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Buscar por nome, telefone ou cidade..."
              className="pl-9"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
          <Select value={sortOrder} onValueChange={(v) => setSortOrder(v)}>
            <SelectTrigger className="w-full sm:w-[200px] shrink-0">
              <SelectValue placeholder="Ordenar" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="recent">Mais recentes</SelectItem>
              <SelectItem value="alphabetical">A-Z (Nome)</SelectItem>
              <SelectItem value="initial_desc">Fat. Inicial (maior)</SelectItem>
              <SelectItem value="initial_asc">Fat. Inicial (menor)</SelectItem>
              <SelectItem value="current_desc">Fat. Atual (maior)</SelectItem>
              <SelectItem value="current_asc">Fat. Atual (menor)</SelectItem>
              <SelectItem value="evolution_desc">Evolução (maior)</SelectItem>
              <SelectItem value="evolution_asc">Evolução (menor)</SelectItem>
              <SelectItem value="record_desc">Recorde (maior)</SelectItem>
              <SelectItem value="record_asc">Recorde (menor)</SelectItem>
            </SelectContent>
          </Select>
          <Select value={filterRevenueMissing} onValueChange={setFilterRevenueMissing}>
            <SelectTrigger className="w-full sm:w-[230px] shrink-0" aria-label="Filtro de faturamento">
              <SelectValue placeholder="Faturamento" />
            </SelectTrigger>

            <SelectContent>
              <SelectItem value="all">Faturamento: todos</SelectItem>
              <SelectItem value="any">Sem faturamento (inicial ou atual)</SelectItem>
              <SelectItem value="initial">Sem faturamento inicial</SelectItem>
              <SelectItem value="current">Sem faturamento atual</SelectItem>
            </SelectContent>
          </Select>
          <Select
            value={filterPeriod}
            onValueChange={(v) => {
              setFilterPeriod(v);
              if (v === "custom") setPeriodPopoverOpen(true);
            }}
          >
            <SelectTrigger className="w-full sm:w-[200px] shrink-0" aria-label="Filtro de período">
              <SelectValue placeholder="Período" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Período: todo</SelectItem>
              <SelectItem value="today">Hoje</SelectItem>
              <SelectItem value="7d">Últimos 7 dias</SelectItem>
              <SelectItem value="30d">Últimos 30 dias</SelectItem>
              <SelectItem value="this_month">Mês atual</SelectItem>
              <SelectItem value="last_month">Mês passado</SelectItem>
              <SelectItem value="custom">Personalizado</SelectItem>
            </SelectContent>
          </Select>
          {filterPeriod === "custom" && (
            <Popover open={periodPopoverOpen} onOpenChange={setPeriodPopoverOpen}>
              <PopoverTrigger asChild>
                <Button variant="outline" size="sm" className="gap-2 shrink-0 h-10">
                  <CalendarIcon className="h-4 w-4" />
                  {periodRange ? periodLabel : "Escolher datas"}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="start">
                <Calendar
                  initialFocus
                  mode="range"
                  numberOfMonths={2}
                  defaultMonth={filterPeriodStart ? new Date(filterPeriodStart) : undefined}
                  selected={{
                    from: filterPeriodStart ? new Date(filterPeriodStart) : undefined,
                    to: filterPeriodEnd ? new Date(filterPeriodEnd) : undefined,
                  }}
                  onSelect={(r: any) => {
                    setFilterPeriodStart(r?.from ? r.from.toISOString() : "");
                    setFilterPeriodEnd(r?.to ? r.to.toISOString() : "");
                    if (r?.from && r?.to) setPeriodPopoverOpen(false);
                  }}
                  className="pointer-events-auto p-3"
                />
              </PopoverContent>
            </Popover>
          )}
          <Button 
            variant={showFilters ? "secondary" : "outline"} 
            size="sm"
            onClick={() => setShowFilters(!showFilters)}
            className="relative gap-2 shrink-0 h-10"
          >

            <Filter className="h-4 w-4" />
            <span>Filtros</span>
            {activeFilterCount > 0 && (
              <span className="absolute -top-1 -right-1 h-4 w-4 rounded-full bg-primary text-primary-foreground text-[10px] flex items-center justify-center font-medium">
                {activeFilterCount}
              </span>
            )}
          </Button>

        </div>

        {/* Filter Panel */}
        {showFilters && (
          <Card className="p-4 bg-muted/30 border-dashed animate-fade-in">
            <div className="flex flex-wrap gap-3">
              {filterFields}

              {/* Clear Filters Button */}
              {activeFilterCount > 0 && (
                <div className="flex items-end">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={clearAllFilters}
                    className="h-9 text-muted-foreground hover:text-foreground"
                  >
                    <XCircle className="h-4 w-4 mr-1" />
                    Limpar ({activeFilterCount})
                  </Button>
                </div>
              )}
            </div>

            {/* Active Filters Summary */}
            {activeFilterCount > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-3 pt-3 border-t border-border/50">
                <span className="text-xs text-muted-foreground mr-1">Filtros ativos:</span>
                {filterClientStatus !== "all" && (
                  <Badge variant="secondary" className="text-xs gap-1 px-2 py-0.5">
                    Status: {filterClientStatus === "active" ? "Ativo" : filterClientStatus === "churn_risk" ? "Risco de Churn" : filterClientStatus === "no_contract" ? "Sem contrato" : "Churned"}
                    <button onClick={() => setFilterClientStatus("all")} className="hover:text-destructive">
                      <X className="h-3 w-3" />
                    </button>
                  </Badge>
                )}
                {filterCompany !== "all" && (
                  <Badge variant="secondary" className="text-xs gap-1 px-2 py-0.5 max-w-full">
                    <span className="truncate">Empresa: {companies.find((company) => company.id === filterCompany)?.trade_name || companies.find((company) => company.id === filterCompany)?.legal_name || "..."}</span>
                    <Button variant="ghost" size="icon" onClick={() => setFilterCompany("all")} className="h-5 w-5 shrink-0" aria-label="Remover filtro de empresa"><X className="h-3 w-3" /></Button>
                  </Badge>
                )}
                {filterProduct !== "all" && (
                  <Badge variant="secondary" className="text-xs gap-1 px-2 py-0.5">
                    Produto: {filterProducts.find(p => p.id === filterProduct)?.name || "..."}
                    <button onClick={() => setFilterProduct("all")} className="hover:text-destructive">
                      <X className="h-3 w-3" />
                    </button>
                  </Badge>
                )}
                {filterContract !== "all" && (
                  <Badge variant="secondary" className="text-xs gap-1 px-2 py-0.5">
                    Contrato: {filterContract === "active" ? "Ativo" : filterContract === "expired" ? "Expirado" : filterContract === "urgent" ? "30 dias" : filterContract === "warning" ? "60 dias" : filterContract === "pending" ? "Pendente" : filterContract === "cancelled" ? "Cancelado" : filterContract === "suspended" ? "Suspenso" : "Sem contrato"}
                    <button onClick={() => setFilterContract("all")} className="hover:text-destructive">
                      <X className="h-3 w-3" />
                    </button>
                  </Badge>
                )}
                {filterResponsible !== "all" && (
                  <Badge variant="secondary" className="text-xs gap-1 px-2 py-0.5">
                    Responsável: {filterResponsible === "none" ? "Sem responsável" : teamUsers.find(u => u.id === filterResponsible)?.name || "..."}
                    <button onClick={() => setFilterResponsible("all")} className="hover:text-destructive">
                      <X className="h-3 w-3" />
                    </button>
                  </Badge>
                )}
                {filterLinks !== "all" && (
                  <Badge variant="secondary" className="text-xs gap-1 px-2 py-0.5">
                    Vínculos: Com vínculos
                    <button onClick={() => setFilterLinks("all")} className="hover:text-destructive">
                      <X className="h-3 w-3" />
                    </button>
                  </Badge>
                )}
                {filterCountry !== "all" && (
                  <Badge variant="secondary" className="text-xs gap-1 px-2 py-0.5">
                    País: {countryOptions.find(o => o.code === filterCountry)?.flag} {countryOptions.find(o => o.code === filterCountry)?.name || filterCountry}
                    <button onClick={() => setFilterCountry("all")} className="hover:text-destructive">
                      <X className="h-3 w-3" />
                    </button>
                  </Badge>
                )}
                {filterEducation !== "all" && (
                  <Badge variant="secondary" className="text-xs gap-1 px-2 py-0.5">
                    Formação: {filterEducation === "none" ? "Sem formação" : filterEducation}
                    <button onClick={() => setFilterEducation("all")} className="hover:text-destructive">
                      <X className="h-3 w-3" />
                    </button>
                  </Badge>
                )}
                {filterArea !== "all" && (
                  <Badge variant="secondary" className="text-xs gap-1 px-2 py-0.5">
                    Área: {filterArea === "none" ? "Sem área" : filterArea}
                    <button onClick={() => setFilterArea("all")} className="hover:text-destructive">
                      <X className="h-3 w-3" />
                    </button>
                  </Badge>
                )}
                {filterSpecialty !== "all" && (
                  <Badge variant="secondary" className="text-xs gap-1 px-2 py-0.5">
                    Especialidade: {filterSpecialty === "none" ? "Sem especialidade" : filterSpecialty}
                    <button onClick={() => setFilterSpecialty("all")} className="hover:text-destructive">
                      <X className="h-3 w-3" />
                    </button>
                  </Badge>
                )}
                {periodRange && (
                  <Badge variant="secondary" className="text-xs gap-1 px-2 py-0.5">
                    Período: {periodLabel}
                    <button
                      onClick={() => {
                        setFilterPeriod("all");
                        setFilterPeriodStart("");
                        setFilterPeriodEnd("");
                      }}
                      className="hover:text-destructive"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </Badge>
                )}
                {filterRevenueMissing !== "all" && (
                  <Badge variant="secondary" className="text-xs gap-1 px-2 py-0.5">
                    {filterRevenueMissing === "initial"
                      ? "Sem fat. inicial"
                      : filterRevenueMissing === "current"
                        ? "Sem fat. atual"
                        : "Sem faturamento"}
                    <button onClick={() => setFilterRevenueMissing("all")} className="hover:text-destructive">
                      <X className="h-3 w-3" />
                    </button>
                  </Badge>
                )}
                {filterRisk !== "all" && (
                  <Badge variant="secondary" className="text-xs gap-1 px-2 py-0.5">
                    Risco: {RISK_LABELS[filterRisk] ?? filterRisk} (nesta página)
                    <button onClick={() => setFilterRisk("all")} className="hover:text-destructive" aria-label="Remover filtro de risco">
                      <X className="h-3 w-3" />
                    </button>
                  </Badge>
                )}
              </div>
            )}
          </Card>
        )}

        {/* Results count */}
        <div className="flex items-center justify-between text-sm text-muted-foreground">
          <span>
            {totalClients > 0 
              ? `Mostrando ${((currentPage - 1) * pageSize) + 1}–${Math.min(currentPage * pageSize, totalClients)} de ${totalClients} cliente${totalClients !== 1 ? "s" : ""}`
              : `${filtered.length} cliente${filtered.length !== 1 ? "s" : ""} encontrado${filtered.length !== 1 ? "s" : ""}`
            }
          </span>
          <div className="flex items-center gap-2">
            <span className="text-xs">Por página:</span>
            {[20, 50, 100].map(size => (
              <Button
                key={size}
                variant={pageSize === size ? "default" : "outline"}
                size="sm"
                className="h-7 px-2 text-xs"
                onClick={() => {
                  setPageSize(size);
                  setCurrentPage(1);
                }}
              >
                {size}
              </Button>
            ))}
          </div>
        </div>
      </div>


      {viewMode === "table" ? (
        <Card className="hidden lg:block shadow-card flex-1 overflow-hidden">
          <div className="h-[calc(100vh-260px)] overflow-auto">
            <table className="caption-bottom text-sm min-w-max">
                <TableHeader className="sticky top-0 z-30">
                  <TableRow className="bg-muted hover:bg-muted">
                    <TableHead className="font-medium sticky left-0 top-0 bg-muted z-40 w-[240px] shadow-[2px_0_5px_-2px_rgba(0,0,0,0.1)]">Cliente</TableHead>
                    <TableHead className="font-medium text-center w-[160px] bg-muted">Produto</TableHead>
                    <TableHead className="font-medium text-center min-w-[100px] bg-muted">Clínica Ryka</TableHead>
                    <TableHead className="font-medium text-center min-w-[160px] bg-muted">Vínculo</TableHead>
                    <TableHead className="font-medium text-center min-w-[140px] bg-muted">Área de Atuação</TableHead>
                    <TableHead className="font-medium text-center min-w-[130px] bg-muted">Formação</TableHead>
                    {(() => {
                      const SortHead = ({ label, keyName, width }: { label: string; keyName: "initial" | "current" | "evolution" | "record"; width: string }) => {
                        const asc = `${keyName}_asc`;
                        const desc = `${keyName}_desc`;
                        const active = sortOrder === asc || sortOrder === desc;
                        const isAsc = sortOrder === asc;
                        const Icon = !active ? ArrowUpDown : isAsc ? ArrowUp : ArrowDown;
                        return (
                          <TableHead className={`font-medium text-center ${width} bg-muted`}>
                            <button
                              type="button"
                              onClick={() => setSortOrder(active ? (isAsc ? desc : "recent") : desc)}
                              className={`inline-flex items-center gap-1 mx-auto hover:text-primary transition-colors ${active ? "text-primary" : ""}`}
                              title="Ordenar"
                            >
                              <span>{label}</span>
                              <Icon className="h-3 w-3" />
                            </button>
                          </TableHead>
                        );
                      };
                      return (
                        <>
                          <SortHead label="Fat. Inicial" keyName="initial" width="min-w-[130px]" />
                          <SortHead label="Fat. Atual" keyName="current" width="min-w-[130px]" />
                          <SortHead label="Evolução" keyName="evolution" width="min-w-[110px]" />
                          <SortHead label="Recorde" keyName="record" width="min-w-[130px]" />
                        </>
                      );
                    })()}
                    <TableHead className="font-medium text-center min-w-[110px] bg-muted">Entrada</TableHead>
                    <TableHead className="font-medium text-center min-w-[140px] bg-muted">Contrato</TableHead>

                    <TableHead className="font-medium text-center min-w-[120px] bg-muted">Responsável</TableHead>
                    <TableHead className="font-medium text-right min-w-[80px] bg-muted">Ação</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {loading ? (
                    <TableRow>
                      <TableCell colSpan={13} className="text-center py-8">
                        <Loader2 className="h-5 w-5 animate-spin mx-auto mb-2" />
                        Carregando...
                      </TableCell>
                    </TableRow>
                  ) : filtered.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={13} className="text-center py-8 text-muted-foreground">
                        Nenhum cliente encontrado.
                      </TableCell>
                    </TableRow>
                  ) : (
                    filtered.map((client) => (
                      <TableRow key={client.id} className="hover:bg-muted/30 group">
                        <TableCell className="sticky left-0 bg-background group-hover:bg-muted/30 z-20 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.1)]">
                          <div className="w-[220px] flex items-center gap-2">
                            {/* Client avatar */}
                            <Avatar className="h-9 w-9 flex-shrink-0">
                              {client.avatar_url ? (
                                <AvatarImage src={client.avatar_url} alt={client.full_name} />
                              ) : null}
                              <AvatarFallback className="bg-primary/10 text-primary text-sm">
                                {getInitials(client.full_name)}
                              </AvatarFallback>
                            </Avatar>
                            <div className="min-w-0 flex-1">
                              {(() => {
                                const ci = getCountryFromPhone(client.phone_e164);
                                const isIntl = ci && ci.code !== "BR";
                                return (
                                  <Link
                                    to={`/clients/${client.id}`}
                                    className="font-medium truncate hover:text-primary hover:underline transition-colors flex items-center gap-1.5"
                                  >
                                    {isIntl && (
                                      <span
                                        className="text-base flex-shrink-0 leading-none"
                                        title={ci!.name}
                                        aria-label={`País: ${ci!.name}`}
                                      >
                                        {ci!.flag}
                                      </span>
                                    )}
                                    <span className="truncate">{client.full_name}</span>
                                    <VipBadge clientId={client.id} />
                                    {internalIds.includes(client.id) && internalBadge}
                                    <OverdueBadge status={financialStatusMap?.get(client.id)} compact />
                                  </Link>
                                );
                              })()}
                              <p className="text-xs text-muted-foreground">{client.phone_e164}</p>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="text-center">
                          <button
                            onClick={() => {
                              const productIds = client.client_products?.map((cp: any) => cp.product_id) || [];
                              setProductClientData({ id: client.id, name: client.full_name, productIds });
                              setProductDialogOpen(true);
                            }}
                            className="cursor-pointer hover:opacity-80 transition-opacity"
                          >
                            {client.client_products && client.client_products.length > 0 ? (() => {
                              const currentProduct = getCurrentClientProduct(client) || client.client_products[0];
                              const historyCount = client.client_products.length;
                              return (
                              <TooltipProvider>
                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <div className="flex flex-col gap-1 items-center">
                                      <Badge 
                                        key={currentProduct.product_id} 
                                        className="text-xs font-medium whitespace-nowrap shadow-sm"
                                        style={{ 
                                          backgroundColor: currentProduct.products?.color || '#6b7280',
                                          borderColor: currentProduct.products?.color || '#6b7280',
                                          color: '#fff',
                                          textShadow: '0 1px 2px rgba(0,0,0,0.2)',
                                          boxShadow: `0 0 8px ${currentProduct.products?.color || '#6b7280'}50`
                                        }}
                                      >
                                        {currentProduct.products?.name || "Produto"}
                                      </Badge>
                                    </div>
                                  </TooltipTrigger>
                                  <TooltipContent>
                                    <div className="text-xs space-y-1">
                                      <p className="font-medium">Produto atual</p>
                                      <div className="flex items-center gap-2">
                                        <div 
                                          className="w-2 h-2 rounded-full" 
                                          style={{ backgroundColor: currentProduct.products?.color || '#6b7280' }}
                                        />
                                        <span>{currentProduct.products?.name}</span>
                                      </div>
                                      {historyCount > 1 && (
                                        <>
                                          <p className="pt-1 font-medium text-muted-foreground">Histórico</p>
                                          {client.client_products.map((cp: any) => (
                                            <div key={cp.product_id} className="flex items-center gap-2">
                                              <div 
                                                className="w-2 h-2 rounded-full" 
                                                style={{ backgroundColor: cp.products?.color || '#6b7280' }}
                                              />
                                              <span className={cp.is_active === false ? "line-through opacity-70" : ""}>
                                                {cp.products?.name}
                                                {cp.is_active === false ? " (histórico)" : ""}
                                              </span>
                                            </div>

                                          ))}
                                        </>
                                      )}
                                      <p className="mt-1 text-primary">Clique para editar</p>
                                    </div>
                                  </TooltipContent>
                                </Tooltip>
                              </TooltipProvider>
                              );
                            })() : (
                              <TooltipProvider>
                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <span className="text-xs text-muted-foreground">-</span>
                                  </TooltipTrigger>
                                  <TooltipContent>
                                    <p className="text-xs">Clique para adicionar produtos</p>
                                  </TooltipContent>
                                </Tooltip>
                              </TooltipProvider>
                            )}
                          </button>
                        </TableCell>
                        {/* Clínica Ryka: uso pelo último acesso */}
                        <TableCell className="text-center">
                          {(() => {
                            const s = client.ryka_status || "none";
                            if (s === "none") return <span className="text-xs text-muted-foreground">—</span>;
                            if (s === "active") return <ClinicUsageBadge lastLoginAt={client.ryka_last_login_at ?? null} activeAt={client.ryka_active_at ?? null} />;
                            const meta: Record<string, { label: string; cls: string; dot: string }> = {
                              pending: { label: "Pendente", cls: "text-warning-strong bg-warning-soft dark:bg-warning/30 dark:text-warning", dot: "bg-warning" },
                              error: { label: "Erro", cls: "text-danger-strong bg-danger-soft dark:bg-danger/30 dark:text-danger", dot: "bg-danger" },
                            };
                            const m = meta[s];
                            return (
                              <span className={cn("inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium", m.cls)}>
                                <span className={cn("h-1.5 w-1.5 rounded-full", m.dot)} />
                                {m.label}
                              </span>
                            );
                          })()}
                        </TableCell>
                        <TableCell className="text-center">
                          {linksMap[client.id]?.length ? (
                            <div className="flex flex-col gap-1 items-center">
                              {linksMap[client.id].slice(0, 2).map((l) => (
                                <Link
                                  key={l.id}
                                  to={`/clients/${l.id}`}
                                  className="text-xs font-bold text-foreground hover:underline truncate max-w-[160px]"
                                  title={l.full_name}
                                >
                                  {l.full_name}
                                </Link>
                              ))}
                              {linksMap[client.id].length > 2 && (
                                <span className="text-xs text-muted-foreground">
                                  +{linksMap[client.id].length - 2}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-xs text-muted-foreground">-</span>
                          )}
                        </TableCell>

                        {/* Área de Atuação */}
                        <TableCell className="text-center">
                          {client.business_niche ? (
                            <TooltipProvider>
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <Badge variant="outline" className="text-xs max-w-[130px] truncate">
                                    <Target className="h-3 w-3 mr-1 flex-shrink-0" />
                                    {client.business_niche}
                                  </Badge>
                                </TooltipTrigger>
                                <TooltipContent><p className="text-xs">{client.business_niche}</p></TooltipContent>
                              </Tooltip>
                            </TooltipProvider>
                          ) : (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </TableCell>

                        {/* Formação */}
                        <TableCell className="text-center">
                          {client.education ? (
                            <TooltipProvider>
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <Badge variant="outline" className="text-xs max-w-[120px] truncate">
                                    <GraduationCap className="h-3 w-3 mr-1 flex-shrink-0" />
                                    {client.education}
                                  </Badge>
                                </TooltipTrigger>
                                <TooltipContent>
                                  <p className="text-xs">
                                    {client.education}{client.education_specialty ? ` • ${client.education_specialty}` : ""}
                                  </p>
                                </TooltipContent>
                              </Tooltip>
                            </TooltipProvider>
                          ) : (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </TableCell>

                        {/* Faturamento Inicial */}
                        <TableCell className="text-center">
                          {client.initial_revenue != null ? (
                            <span className="text-xs font-semibold text-muted-foreground">
                              {new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 }).format(Number(client.initial_revenue))}
                            </span>
                          ) : (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </TableCell>

                        {/* Faturamento Atual */}
                        <TableCell className="text-center">
                          {client.current_revenue != null ? (
                            <TooltipProvider>
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <div className="inline-flex flex-col items-center leading-tight">
                                    <span className="text-xs font-semibold text-primary">
                                      {new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 }).format(Number(client.current_revenue))}
                                    </span>
                                    {client.current_revenue_month && (
                                      <span className="text-[10px] text-muted-foreground">
                                        {formatRevenueMonth(client.current_revenue_month)}
                                      </span>
                                    )}
                                  </div>
                                </TooltipTrigger>
                                <TooltipContent>
                                  <p className="text-xs">
                                    Inicial: {client.initial_revenue != null
                                      ? new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 }).format(Number(client.initial_revenue))
                                      : "—"}
                                  </p>
                                </TooltipContent>
                              </Tooltip>
                            </TooltipProvider>
                          ) : (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </TableCell>

                        {/* Evolução */}
                        <TableCell className="text-center">
                          {(() => {
                            const initial = Number(client.initial_revenue) || 0;
                            const current = Number(client.current_revenue) || 0;
                            if (!initial || !current) return <span className="text-xs text-muted-foreground">—</span>;
                            const pct = ((current - initial) / initial) * 100;
                            const positive = pct >= 0;
                            const Icon = positive ? TrendingUp : TrendingDown;
                            return (
                              <span className={cn("inline-flex items-center gap-1 text-xs font-semibold", positive ? "text-success" : "text-danger")}>
                                <Icon className="h-3 w-3" />
                                {positive ? "+" : ""}{pct.toFixed(0)}%
                              </span>
                            );
                          })()}
                        </TableCell>

                        {/* Recorde */}
                        <TableCell className="text-center">
                          {client.revenue_record ? (
                            <TooltipProvider>
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <div className="inline-flex flex-col items-center leading-tight">
                                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-warning">
                                      <Trophy className="h-3 w-3" />
                                      {new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 }).format(Number(client.revenue_record.revenue))}
                                    </span>
                                    <span className="text-[10px] text-muted-foreground">
                                      {formatRevenueMonth(client.revenue_record.month)}
                                    </span>
                                  </div>
                                </TooltipTrigger>
                                <TooltipContent><p className="text-xs">Recorde desde o início da mentoria</p></TooltipContent>
                              </Tooltip>
                            </TooltipProvider>
                          ) : (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </TableCell>


                        {/* Entrada na mentoria */}
                        <TableCell className="text-center">
                          {(() => {
                            const raw = client.onboarding_started_at || client.contract_start_date || client.created_at;
                            if (!raw) return <span className="text-xs text-muted-foreground">—</span>;
                            const d = new Date(raw);
                            const estimated = !client.onboarding_started_at && !client.contract_start_date;
                            const now = new Date();
                            const months = Math.max(0, (now.getFullYear() - d.getFullYear()) * 12 + (now.getMonth() - d.getMonth()));
                            return (
                              <TooltipProvider>
                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <div className="inline-flex flex-col items-center leading-tight">
                                      <span className="inline-flex items-center gap-1 text-xs font-medium">
                                        <CalendarDays className="h-3 w-3" />
                                        {format(d, "MMM/yy", { locale: ptBR })}
                                      </span>
                                      <span className={cn("text-[10px]", estimated ? "text-warning" : "text-muted-foreground")}>
                                        há {months} {months === 1 ? "mês" : "meses"}
                                      </span>
                                    </div>
                                  </TooltipTrigger>
                                  <TooltipContent>
                                    <p className="text-xs">
                                      {format(d, "dd/MM/yyyy", { locale: ptBR })}
                                      {estimated ? " (estimado)" : ""}
                                    </p>
                                  </TooltipContent>
                                </Tooltip>
                              </TooltipProvider>
                            );
                          })()}
                        </TableCell>
                        <TableCell className="text-center">
                          <button
                            onClick={() => {
                              setContractClientData({ id: client.id, name: client.full_name });
                              setContractDialogOpen(true);
                            }}
                            className="cursor-pointer hover:opacity-80 transition-opacity"
                          >
                            {contractMap[client.id] ? (
                              (() => {
                                const contractStatus = contractMap[client.id].status || 'active';
                                const statusConfig: Record<string, { 
                                  label: string; 
                                  labelTooltip: string; 
                                  icon: typeof CheckCircle2; 
                                  bgClass: string; 
                                  textClass: string 
                                }> = {
                                  active: { label: "Ativo", labelTooltip: "Contrato Ativo", icon: CheckCircle2, bgClass: "bg-success-soft dark:bg-success/30", textClass: "text-success-strong dark:text-success" },
                                  pending: { label: "Pendente", labelTooltip: "Contrato Pendente (em assinatura)", icon: Clock, bgClass: "bg-info-soft dark:bg-info/30", textClass: "text-info-strong dark:text-info" },
                                  paused: { label: "Pausado", labelTooltip: "Contrato Pausado", icon: PauseCircle, bgClass: "bg-warning-soft dark:bg-warning/30", textClass: "text-warning-strong dark:text-warning" },
                                  suspended: { label: "Suspenso", labelTooltip: "Contrato Suspenso", icon: AlertTriangle, bgClass: "bg-warning-soft dark:bg-warning/30", textClass: "text-warning-strong dark:text-warning" },
                                  cancelled: { label: "Cancelado", labelTooltip: "Contrato Cancelado", icon: XCircle, bgClass: "bg-danger-soft dark:bg-danger/30", textClass: "text-danger-strong dark:text-danger" },
                                  ended: { label: "Encerrado", labelTooltip: "Contrato Encerrado", icon: Ban, bgClass: "bg-muted dark:bg-muted-foreground/30", textClass: "text-foreground dark:text-muted-foreground" },
                                  dismissed: { label: "Dispensado", labelTooltip: "Contrato Dispensado", icon: XCircle, bgClass: "bg-muted dark:bg-muted-foreground/30", textClass: "text-foreground dark:text-muted-foreground" },
                                  dropout_7d: { label: "Desistência", labelTooltip: "Desistência em 7 dias", icon: XCircle, bgClass: "bg-danger-soft dark:bg-danger/30", textClass: "text-danger-strong dark:text-danger" },
                                };
                                const config = statusConfig[contractStatus] || statusConfig.active;
                                const StatusIcon = config.icon;
                                
                                return (
                                  <TooltipProvider>
                                    <Tooltip>
                                      <TooltipTrigger asChild>
                                        <div className={cn("inline-flex items-center gap-2 px-2 py-1 rounded-md text-xs font-medium", config.bgClass, config.textClass)}>
                                          <StatusIcon className="h-3 w-3" />
                                          <span>{config.label}</span>
                                          {contractMap[client.id].end_date && (
                                            <span className="text-[10px] opacity-75">
                                              até {format(new Date(contractMap[client.id].end_date!), "dd/MM/yy", { locale: ptBR })}
                                            </span>
                                          )}
                                        </div>
                                      </TooltipTrigger>
                                      <TooltipContent>
                                        <div className="text-xs">
                                          <p className={cn("font-medium", config.textClass)}>{config.labelTooltip}</p>
                                          {contractMap[client.id].start_date && (
                                            <p>Início: {format(new Date(contractMap[client.id].start_date!), "dd/MM/yyyy", { locale: ptBR })}</p>
                                          )}
                                          {contractMap[client.id].end_date && (
                                            <p>Fim: {format(new Date(contractMap[client.id].end_date!), "dd/MM/yyyy", { locale: ptBR })}</p>
                                          )}
                                          <p className="mt-1 text-primary">Clique para gerenciar</p>
                                        </div>
                                      </TooltipContent>
                                    </Tooltip>
                                  </TooltipProvider>
                                );
                              })()
                            ) : (
                              <TooltipProvider>
                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <div className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-xs font-medium bg-warning-soft text-warning-strong dark:bg-warning/30 dark:text-warning">
                                      <AlertCircle className="h-3 w-3" />
                                      <span>Sem contrato</span>
                                    </div>
                                  </TooltipTrigger>
                                  <TooltipContent>
                                    <p className="text-xs">Clique para adicionar contrato</p>
                                  </TooltipContent>
                                </Tooltip>
                              </TooltipProvider>
                            )}
                          </button>
                        </TableCell>
                        <TableCell className="text-center">
                          <Select
                            value={client.responsible_user_id || "none"}
                            onValueChange={async (value) => {
                              const newValue = value === "none" ? null : value;
                              try {
                                const { error } = await supabase
                                  .from("clients")
                                  .update({ responsible_user_id: newValue })
                                  .eq("id", client.id);
                                if (error) throw error;
                                setClients(prev => prev.map(c => 
                                  c.id === client.id ? { ...c, responsible_user_id: newValue } : c
                                ));
                                toast.success("Responsável atualizado");
                              } catch (error) {
                                console.error("Error updating responsible:", error);
                                toast.error("Erro ao atualizar responsável");
                              }
                            }}
                          >
                            <SelectTrigger className="h-8 w-[140px] text-xs">
                              <SelectValue>
                                {(() => {
                                  const responsible = getResponsibleUser(client);
                                  if (!responsible) return <span className="text-muted-foreground">Selecionar...</span>;
                                  return (
                                    <div className="flex items-center gap-1.5">
                                      <Avatar className="h-5 w-5">
                                        <AvatarFallback className="bg-primary/10 text-primary text-[10px]">
                                          {getInitials(responsible.name)}
                                        </AvatarFallback>
                                      </Avatar>
                                      <span className="truncate">{responsible.name.split(' ')[0]}</span>
                                    </div>
                                  );
                                })()}
                              </SelectValue>
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="none">
                                <span className="text-muted-foreground">Sem responsável</span>
                              </SelectItem>
                              {teamUsers.map((user) => (
                                <SelectItem key={user.id} value={user.id}>
                                  <div className="flex items-center gap-2">
                                    <Avatar className="h-5 w-5">
                                      <AvatarFallback className="bg-primary/10 text-primary text-[10px]">
                                        {getInitials(user.name)}
                                      </AvatarFallback>
                                    </Avatar>
                                    <span>{user.name}</span>
                                  </div>
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-1">
                            <TooltipProvider>
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <Button 
                                    variant="ghost" 
                                    size="sm"
                                    className="h-8 w-8 p-0"
                                    onClick={() => {
                                      setClientToMerge(client);
                                      setMergeDialogOpen(true);
                                    }}
                                  >
                                    <GitMerge className="h-4 w-4" />
                                  </Button>
                                </TooltipTrigger>
                                <TooltipContent>
                                  <p>Mesclar cliente</p>
                                </TooltipContent>
                              </Tooltip>
                            </TooltipProvider>
                            <TooltipProvider>
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <Button 
                                    variant="ghost" 
                                    size="sm"
                                    className="text-destructive hover:text-destructive hover:bg-destructive/10 h-8 w-8 p-0"
                                    onClick={() => {
                                      setClientToDelete({ id: client.id, name: client.full_name });
                                      setDeleteDialogOpen(true);
                                    }}
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </Button>
                                </TooltipTrigger>
                                <TooltipContent>
                                  <p>Excluir cliente</p>
                                </TooltipContent>
                              </Tooltip>
                            </TooltipProvider>
                            <Button variant="ghost" size="sm" asChild className="h-8 w-8 p-0">
                              <Link to={`/clients/${client.id}`}>
                                <ArrowRight className="h-4 w-4" />
                              </Link>
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </table>
          </div>
        </Card>
      ) : viewMode === "cards" ? (
        <div className="hidden lg:grid grid-cols-1 gap-3 [&>*]:min-w-0">
          {filtered.map((client) => {
            const clientProductsData = (client.client_products || []).filter((cp: any) => cp.is_active !== false);
            
            return (
              <Card key={client.id} className="shadow-card hover:shadow-elevated transition-shadow">
                <CardContent className="p-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      {/* Client avatar */}
                      <Avatar className="h-10 w-10 flex-shrink-0">
                        {client.avatar_url ? (
                          <AvatarImage src={client.avatar_url} alt={client.full_name} />
                        ) : null}
                        <AvatarFallback className="bg-primary/10 text-primary text-sm">
                          {getInitials(client.full_name)}
                        </AvatarFallback>
                      </Avatar>
                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <p className="font-medium truncate">{client.full_name}</p>
                          {internalIds.includes(client.id) && internalBadge}
                          {/* Responsible user avatar */}
                          {(() => {
                            const responsible = getResponsibleUser(client);
                            if (!responsible) return null;
                            return (
                              <TooltipProvider>
                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <Avatar className="h-5 w-5 border border-background flex-shrink-0">
                                      <AvatarFallback className="bg-muted text-muted-foreground text-[10px]">
                                        {getInitials(responsible.name)}
                                      </AvatarFallback>
                                    </Avatar>
                                  </TooltipTrigger>
                                  <TooltipContent>
                                    <p className="text-xs">Responsável: {responsible.name}</p>
                                  </TooltipContent>
                                </Tooltip>
                              </TooltipProvider>
                            );
                          })()}
                          {/* Contract expiry alert */}
                          {(() => {
                            const expiryStatus = getContractExpiryStatus(client.contract_end_date);
                            if (!expiryStatus) return null;
                            return (
                              <TooltipProvider>
                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <div className={`flex-shrink-0 p-1 rounded-full ${
                                      expiryStatus.type === "expired" 
                                        ? "bg-destructive/10 text-destructive" 
                                        : expiryStatus.type === "urgent"
                                          ? "bg-destructive/10 text-destructive animate-pulse"
                                          : "bg-warning-soft text-warning dark:bg-warning/30 dark:text-warning"
                                    }`}>
                                      {expiryStatus.type === "expired" ? (
                                        <AlertTriangle className="h-3.5 w-3.5" />
                                      ) : (
                                        <Clock className="h-3.5 w-3.5" />
                                      )}
                                    </div>
                                  </TooltipTrigger>
                                  <TooltipContent>
                                    <p className="text-xs font-medium">{expiryStatus.label}</p>
                                  </TooltipContent>
                                </Tooltip>
                              </TooltipProvider>
                            );
                          })()}
                          {/* Pending form sends indicator */}
                          {pendingFormSends[client.id] && pendingFormSends[client.id].length > 0 && (
                            <TooltipProvider>
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <div className="flex-shrink-0 p-1 rounded-full bg-warning-soft text-warning dark:bg-warning/30 dark:text-warning">
                                    <FileText className="h-3.5 w-3.5" />
                                  </div>
                                </TooltipTrigger>
                                <TooltipContent>
                                  <div className="text-xs">
                                    <p className="font-medium mb-1">Formulários pendentes:</p>
                                    {pendingFormSends[client.id].map((form, idx) => (
                                      <p key={idx}>{form.formTitle}</p>
                                    ))}
                                  </div>
                                </TooltipContent>
                              </Tooltip>
                            </TooltipProvider>
                          )}
                        </div>
                        <p className="text-sm text-muted-foreground">{client.phone_e164}</p>
                        {clientProductsData.length > 0 && (
                          <div className="flex items-center gap-1.5 flex-wrap pt-1">
                            {clientProductsData.map((cp: any, idx: number) => (
                              <Badge 
                                key={idx} 
                                className="text-xs text-white"
                                style={{ 
                                  backgroundColor: cp.products?.color || '#6b7280',
                                  borderColor: cp.products?.color || '#6b7280'
                                }}
                              >
                                <Package className="h-3 w-3 mr-1" />
                                {cp.products?.name}
                              </Badge>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 sm:gap-3 flex-wrap sm:flex-nowrap">
                      {/* WhatsApp indicator */}
                      <TooltipProvider>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <div className={`flex items-center gap-1 px-2 py-1 rounded-full text-xs ${
                              whatsappMap[client.id]?.messageCount > 0 
                                ? "bg-success/10 text-success" 
                                : "bg-muted text-muted-foreground"
                            }`}>
                              <MessageCircle className="h-3.5 w-3.5" />
                              {whatsappMap[client.id]?.messageCount > 0 && (
                                <span className="font-medium">{whatsappMap[client.id].messageCount}</span>
                              )}
                            </div>
                          </TooltipTrigger>
                          <TooltipContent>
                            {whatsappMap[client.id]?.messageCount > 0 ? (
                              <div className="text-xs">
                                <p className="font-medium">WhatsApp conectado</p>
                                <p>{whatsappMap[client.id].messageCount} mensagem(ns)</p>
                                {whatsappMap[client.id].lastMessageAt && (
                                  <p className="text-muted-foreground">
                                    Última: {new Date(whatsappMap[client.id].lastMessageAt!).toLocaleDateString('pt-BR')}
                                  </p>
                                )}
                              </div>
                            ) : (
                              <p className="text-xs">Sem mensagens WhatsApp</p>
                            )}
                          </TooltipContent>
                        </Tooltip>
                      </TooltipProvider>
                      
                      <TooltipProvider>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button 
                              variant="ghost" 
                              size="sm"
                              onClick={() => {
                                setClientToMerge(client);
                                setMergeDialogOpen(true);
                              }}
                            >
                              <GitMerge className="h-4 w-4" />
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>
                            <p>Mesclar cliente</p>
                          </TooltipContent>
                        </Tooltip>
                      </TooltipProvider>
                      <TooltipProvider>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button 
                              variant="ghost" 
                              size="sm"
                              className="text-destructive hover:text-destructive hover:bg-destructive/10"
                              onClick={() => {
                                setClientToDelete({ id: client.id, name: client.full_name });
                                setDeleteDialogOpen(true);
                              }}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>
                            <p>Excluir cliente</p>
                          </TooltipContent>
                        </Tooltip>
                      </TooltipProvider>
                      <Button variant="ghost" size="sm" asChild className="ml-auto sm:ml-0">
                        <Link to={`/clients/${client.id}`}>
                          <span className="hidden sm:inline">Ver</span>
                          <ArrowRight className="h-4 w-4 sm:ml-1" />
                        </Link>
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
          {!loading && filtered.length === 0 && (
            <p className="text-center text-muted-foreground py-8">Nenhum cliente encontrado.</p>
          )}
        </div>
      ) : null}

      {/* Pagination Controls */}
      {(viewMode === "table" || viewMode === "cards") && totalClients > pageSize && (
        <div className="hidden lg:flex items-center justify-center gap-2 py-4">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
            disabled={currentPage <= 1 || loading}
          >
            <ChevronLeft className="h-4 w-4 sm:mr-1" />
            <span className="hidden sm:inline">Anterior</span>
          </Button>
          <span className="text-sm tabular-nums text-muted-foreground sm:hidden">
            {currentPage} / {Math.ceil(totalClients / pageSize)}
          </span>
          <div className="hidden items-center gap-1 sm:flex">
            {Array.from({ length: Math.min(Math.ceil(totalClients / pageSize), 7) }, (_, i) => {
              const totalPages = Math.ceil(totalClients / pageSize);
              let pageNum: number;
              
              if (totalPages <= 7) {
                pageNum = i + 1;
              } else if (currentPage <= 4) {
                pageNum = i + 1;
              } else if (currentPage >= totalPages - 3) {
                pageNum = totalPages - 6 + i;
              } else {
                pageNum = currentPage - 3 + i;
              }
              
              return (
                <Button
                  key={pageNum}
                  variant={pageNum === currentPage ? "default" : "outline"}
                  size="sm"
                  className="w-9 h-9"
                  onClick={() => setCurrentPage(pageNum)}
                  disabled={loading}
                >
                  {pageNum}
                </Button>
              );
            })}
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setCurrentPage(p => Math.min(Math.ceil(totalClients / pageSize), p + 1))}
            disabled={currentPage >= Math.ceil(totalClients / pageSize) || loading}
          >
            <span className="hidden sm:inline">Próximo</span>
            <ChevronRight className="h-4 w-4 sm:ml-1" />
          </Button>
        </div>
      )}


      {/* Onboarding Orquestrado View */}
      {viewMode === "onboarding" && (accountId || currentUser?.account_id) && (
        <OnboardingOrchestrated
          clients={filtered.map(c => ({
            id: c.id,
            full_name: c.full_name,
            phone_e164: c.phone_e164,
            emails: c.emails,
            company_name: c.company_name,
            avatar_url: c.avatar_url,
            stage_id: c.stage_id,
            status: c.status,
            client_products: c.client_products,
          }))}
          stages={clientStages}
          accountId={accountId || currentUser?.account_id || ''}
          onStageChange={handleClientStageChange}
          onRefreshStages={fetchClientStages}
        />
      )}

      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir cliente</AlertDialogTitle>
            <AlertDialogDescription>
              Tem certeza que deseja excluir o cliente <strong>{clientToDelete?.name}</strong>? 
              Esta ação não pode ser desfeita e todos os dados relacionados serão perdidos.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deletingClient}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDeleteClient}
              disabled={deletingClient}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deletingClient ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Excluindo...
                </>
              ) : (
                "Excluir"
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Contract Dialog for quick add/edit from clients list */}
      <ContractDialog
        open={contractDialogOpen}
        onOpenChange={setContractDialogOpen}
        clientId={contractClientData?.id || ""}
        clientName={contractClientData?.name}
        onSuccess={() => {
          fetchClients();
          setContractClientData(null);
        }}
      />

      {/* Product Dialog for quick add/edit from clients list */}
      <ProductDialog
        open={productDialogOpen}
        onOpenChange={setProductDialogOpen}
        clientId={productClientData?.id || ""}
        clientName={productClientData?.name}
        currentProductIds={productClientData?.productIds || []}
        onSuccess={() => {
          fetchClients();
          setProductClientData(null);
        }}
      />

      {/* Merge Client Dialog */}
      {clientToMerge && (
        <MergeClientDialog
          open={mergeDialogOpen}
          onOpenChange={(open) => {
            setMergeDialogOpen(open);
            if (!open) setClientToMerge(null);
          }}
          sourceClient={clientToMerge}
          clients={clients}
          onMerge={async (sourceId, targetId, mergedData, sourceName) => {
            const success = await mergeClients(sourceId, targetId, mergedData, sourceName);
            if (success) {
              fetchClients();
            }
            return success;
          }}
        />
      )}
    </div>
  );
}