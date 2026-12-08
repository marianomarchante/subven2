export type GrantStatusType = "CONCEDIDA" | "EN_EJECUCION" | "JUSTIFICADA" | "CERRADA";
export type ProjectStatusType = "PLANIFICADO" | "EN_CURSO" | "FINALIZADO";

export interface DocumentDTO {
  id: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  aiSummary: string | null;
  createdAt: string;
}

export interface GrantAllocationSummaryDTO {
  id: string;
  projectId: string;
  projectName: string;
  adminFileNumber: string;
  allocatedAmount: number;
}

export interface GrantDTO {
  id: string;
  title: string;
  grantingBody: string;
  totalAmount: number;
  allocatedTotal: number;
  availableAmount: number;
  allocatedPercentage: number;
  resolutionDate: string;
  justificationDeadline: string;
  status: GrantStatusType;
  displayOrder: number;
  createdAt: string;
  updatedAt: string;
  allocations: GrantAllocationSummaryDTO[];
  documents: DocumentDTO[];
}

export interface ProjectGrantAllocationDTO {
  id: string;
  grantId: string;
  grantTitle: string;
  grantingBody: string;
  grantStatus: GrantStatusType;
  allocatedAmount: number;
}

export interface ProjectDTO {
  id: string;
  name: string;
  description: string | null;
  totalBudget: number;
  ownFundsAmount: number;
  grantsAllocatedTotal: number;
  coveredBudgetTotal: number;
  isBudgetBalanced: boolean;
  adminFileNumber: string;
  budgetModFileNumber: string;
  status: ProjectStatusType;
  createdAt: string;
  updatedAt: string;
  allocations: ProjectGrantAllocationDTO[];
  documents: DocumentDTO[];
}

export interface NoteDTO {
  id: string;
  content: string;
  grantId: string | null;
  projectId: string | null;
  updatedAt: string;
}

export interface DashboardInitialData {
  grants: GrantDTO[];
  projects: ProjectDTO[];
  notes: NoteDTO[];
  isFallbackMode?: boolean;
}

export interface UpsertGrantInput {
  id?: string;
  title: string;
  grantingBody: string;
  totalAmount: number;
  resolutionDate: string;
  justificationDeadline: string;
  status: GrantStatusType;
}

export interface ProjectGrantAssignmentInput {
  grantId: string;
  allocatedAmount: number;
}

export interface UpsertProjectInput {
  id?: string;
  name: string;
  description?: string;
  totalBudget: number;
  ownFundsAmount: number;
  adminFileNumber: string;
  budgetModFileNumber: string;
  status: ProjectStatusType;
  allocations: ProjectGrantAssignmentInput[];
}

export type PdfImportMode = "AUTO" | "GRANT" | "PROJECT" | "BOTH";

export interface ExtractedGrantDraft {
  include: boolean;
  title: string;
  grantingBody: string;
  totalAmount: number;
  resolutionDate: string;
  justificationDeadline: string;
  status: GrantStatusType;
  notes: string;
}

export interface ExtractedProjectDraft {
  include: boolean;
  name: string;
  description: string;
  totalBudget: number;
  ownFundsAmount: number;
  adminFileNumber: string;
  budgetModFileNumber: string;
  status: ProjectStatusType;
  linkedNewGrantIndex: number | null;
  linkedExistingGrantId: string | null;
  allocatedAmount: number;
  notes: string;
}

export interface PdfAnalysisResultDTO {
  stagingId: string;
  originalName: string;
  sizeBytes: number;
  model: string;
  detectedType: "GRANT" | "PROJECT" | "BOTH";
  targetEntityDetected: string | null;
  documentSummary: string;
  grants: ExtractedGrantDraft[];
  projects: ExtractedProjectDraft[];
}

export interface ActionResponse<T = undefined> {
  success: boolean;
  error?: string;
  data?: T;
}
