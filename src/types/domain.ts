export type GrantStatusType = "CONCEDIDA" | "EN_EJECUCION" | "JUSTIFICADA" | "CERRADA";
export type ProjectStatusType = "PLANIFICADO" | "EN_CURSO" | "FINALIZADO";
export type AlertSeverityType = "INFO" | "WARNING" | "CRITICAL";
export type UserRoleType = "VIEWER" | "EDITOR";

export interface AuthUserDTO {
  id: string;
  username: string;
  fullName: string;
  role: UserRoleType;
  isActive: boolean;
}

export interface UserDTO extends AuthUserDTO {
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateUserInput {
  username: string;
  fullName: string;
  password: string;
  role: UserRoleType;
}

export interface UpdateUserInput {
  id: string;
  username: string;
  fullName: string;
  role: UserRoleType;
  isActive: boolean;
  newPassword?: string;
}

export interface AlertDTO {
  id: string;
  message: string;
  severity: AlertSeverityType;
  isResolved: boolean;
  grantId: string | null;
  projectId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AlertFormItem {
  id?: string;
  message: string;
  severity: AlertSeverityType;
  isResolved?: boolean;
}

export interface UpsertAlertInput {
  id?: string;
  message: string;
  severity: AlertSeverityType;
  grantId: string | null;
  projectId: string | null;
}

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
  revenueBudgetApp: string | null;
  displayOrder: number;
  createdAt: string;
  updatedAt: string;
  allocations: GrantAllocationSummaryDTO[];
  documents: DocumentDTO[];
  alerts: AlertDTO[];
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
  expenseBudgetApp: string | null;
  status: ProjectStatusType;
  contractAwarded: boolean;
  contractorName: string | null;
  contractorCif: string | null;
  awardAmount: number | null;
  awardDate: string | null;
  awardResolutionNumber: string | null;
  createdAt: string;
  updatedAt: string;
  allocations: ProjectGrantAllocationDTO[];
  documents: DocumentDTO[];
  alerts: AlertDTO[];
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
  revenueBudgetApp?: string | null;
  alerts?: AlertFormItem[];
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
  expenseBudgetApp?: string | null;
  status: ProjectStatusType;
  contractAwarded?: boolean;
  contractorName?: string | null;
  contractorCif?: string | null;
  awardAmount?: number | null;
  awardDate?: string | null;
  awardResolutionNumber?: string | null;
  allocations: ProjectGrantAssignmentInput[];
  alerts?: AlertFormItem[];
}

export type PdfImportMode = "AUTO" | "GRANT" | "PROJECT" | "BOTH";
export type PdfRecordOperation = "CREATE" | "UPDATE" | "ATTACH_ONLY";

export interface ExtractedGrantDraft {
  include: boolean;
  operation: PdfRecordOperation;
  existingGrantId: string | null;
  matchReason: string;
  /** Obligatorio = true cuando operation === "UPDATE" (autorización explícita del usuario) */
  authorized: boolean;
  title: string;
  grantingBody: string;
  totalAmount: number;
  resolutionDate: string;
  justificationDeadline: string;
  status: GrantStatusType;
  revenueBudgetApp: string;
  notes: string;
}

export interface ExtractedProjectDraft {
  include: boolean;
  operation: PdfRecordOperation;
  existingProjectId: string | null;
  matchReason: string;
  /** Obligatorio = true cuando operation === "UPDATE" (autorización explícita del usuario) */
  authorized: boolean;
  name: string;
  description: string;
  totalBudget: number;
  ownFundsAmount: number;
  adminFileNumber: string;
  budgetModFileNumber: string;
  expenseBudgetApp: string;
  status: ProjectStatusType;
  linkedNewGrantIndex: number | null;
  linkedExistingGrantId: string | null;
  allocatedAmount: number;
  contractAwarded: boolean;
  contractorName: string;
  contractorCif: string;
  awardAmount: number | null;
  awardDate: string;
  awardResolutionNumber: string;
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
