export type HouseholdCategory =
  | 'Bathroom'
  | 'Bedroom'
  | 'Household'
  | 'Kitchen'
  | 'Living Room'
  | 'Personal'
  | 'School';

export type RequestPriority = 'Low' | 'Normal' | 'Urgent';
export type TaskPriority = 'High' | 'Medium' | 'Low';
export type RequestStatus =
  | 'Needed'
  | 'Needs Amendment'
  | 'Validated'
  | 'Approved'
  | 'Purchased'
  | 'Closed';

export interface ProofAttachment {
  id: string;
  fileName: string;
  mimeType: string;
  dataUrl: string;
  uploadedBy: string;
  uploadedAt: string;
  note?: string;
}

export interface HouseholdRequest {
  id: string;
  category: HouseholdCategory;
  item: string;
  quantity: string;
  unitCost?: number;
  estimatedCost: number;
  priority: RequestPriority;
  status: RequestStatus;
  requestedBy: string;
  validatedBy?: string;
  validatedAt?: string;
  approvedBy?: string;
  approvedAt?: string;
  purchasedBy?: string;
  purchasedAt?: string;
  closedBy?: string;
  closedAt?: string;
  amendmentNote?: string;
  returnedBy?: string;
  returnedAt?: string;
  returnedFromLevel?: 'Validation' | 'Approval';
  proofs?: ProofAttachment[];
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export type CoreBillCategory =
  | 'Electricity(UEDCL)'
  | 'Water(NWSC)'
  | 'Rent'
  | 'Garbage Collection'
  | 'Home Internet'
  | 'Television Subscription'
  | 'Security'
  | 'School fees';

export type BillCategory = CoreBillCategory | (string & {});

export interface CustomBillCategory {
  id: string;
  name: string;
  emoji?: string;
  createdAt?: string;
}

export type RecurrenceFrequency =
  | 'Monthly'
  | 'Bi-Weekly'
  | 'Quarterly'
  | 'Termly'
  | 'Annual';

export type BillPaymentStatus = 'Pending' | 'Paid';

export interface MemberRights {
  canManageBills: boolean;
  canValidateRequests: boolean;
  canApproveRequests: boolean;
  canValidateMeals: boolean;
  canAssignTasks: boolean;
  canEditCalendar: boolean;
  canManageLedger: boolean;
  canEditInventory: boolean;
}

export type NotificationCategory =
  | 'announcement'
  | 'request'
  | 'bill'
  | 'budget'
  | 'sacco'
  | 'meal'
  | 'task'
  | 'calendar'
  | 'mailbox'
  | 'inventory'
  | 'security'
  | 'social';

export interface MemberNotificationPrefs {
  enabled: boolean;
  browserPush: boolean;
  categories: Record<NotificationCategory, boolean>;
}

export interface MemberNotification {
  id: string;
  title: string;
  message: string;
  category: NotificationCategory;
  targetTab: ActiveTab;
  recipientMemberIds: 'all' | string[];
  readByMemberIds: string[];
  dismissedByMemberIds?: string[];
  actorMemberId?: string;
  actorName?: string;
  dedupeKey?: string;
  createdAt: string;
}

export interface FamilyMember {
  id: string;
  name: string;
  firstName?: string;
  middleName?: string;
  surname?: string;
  role:
    | 'System Administrator'
    | 'Head of Household'
    | 'Parent'
    | 'Child'
    | 'Relative'
    | 'Household Staff';
  email: string;
  phone?: string;
  photoUrl?: string;
  birthday?: string;
  dietaryNotes?: string;
  isAdmin?: boolean;
  accountLabel?: string;
  rights?: MemberRights;
  notificationPrefs?: MemberNotificationPrefs;
  pinHash?: string;
  pinSalt?: string;
  mustChangePin?: boolean;
  tempPinIssuedAt?: string;
  invitationToken?: string;
  invitationStatus?: 'Pending' | 'Accepted';
  invitedAt?: string;
  isOnline?: boolean;
  lastSeenAt?: string;
  createdAt: string;
}

export interface RecurringBillRule {
  id: string;
  category: BillCategory;
  title: string;
  amount: number;
  frequency: RecurrenceFrequency;
  dueDay: number;
  autoGenerate: boolean;
  providerAccount?: string;
  requestedBy?: string;
  responsibleMemberId?: string;
  remindMe?: boolean;
  lastGeneratedCycle?: string;
  createdAt: string;
}

export interface BillEntry {
  id: string;
  category: BillCategory;
  title: string;
  dueDate: string; // YYYY-MM-DD
  amountDue: number;
  amountPaid: number;
  status: BillPaymentStatus;
  paidDate?: string; // YYYY-MM-DD
  reference?: string;
  notes?: string;
  requestedBy?: string;
  responsibleMemberId?: string;
  remindMe?: boolean;
  closedOut?: boolean;
  closedBy?: string;
  closedAt?: string;
  proofs?: ProofAttachment[];
  recurringRuleId?: string;
  cycleKey?: string;
  createdAt: string;
}

export interface ExpenseEntry {
  id: string;
  category: HouseholdCategory | 'General';
  description: string;
  date: string; // YYYY-MM-DD
  amount: number;
  notes?: string;
  createdAt: string;
}

export interface MailboxMessage {
  id: string;
  householdId?: string;
  householdName?: string;
  fromMemberId: string;
  fromName: string;
  toMemberId: string; // 'all', FamilyMember.id, or 'external'
  toName: string;
  toEmail?: string;
  replyTo?: string;
  deliveryChannel?: 'Registered Mailbox' | 'In-App' | 'External Email';
  deliveryStatus?: 'Delivered' | 'QueuedLocally' | 'Failed';
  isExternal?: boolean;
  subject: string;
  body: string;
  tag: 'Family' | 'Utility Notice' | 'School' | 'Reminder';
  inviteLink?: string;
  inviteToken?: string;
  inviteMemberId?: string;
  read: boolean;
  starred: boolean;
  sentAt: string;
}

export interface PrayerRequest {
  id: string;
  authorId: string;
  authorName: string;
  intention: string;
  category?: 'Thanksgiving' | 'Guidance' | 'Healing' | 'Provision' | 'Family Peace';
  prayedByMemberIds: string[];
  createdAt: string;
}

export type MealSlot = 'Breakfast' | 'Lunch' | 'Dinner' | 'Snack';

export type MealFoodCategory =
  | 'Food'
  | 'Sauce'
  | 'Vegetables & Local Greens'
  | 'Beverages & Drinks'
  | 'Fruits'
  | 'Snacks';

export interface MealPlanEntry {
  id: string;
  date: string; // YYYY-MM-DD
  slot: MealSlot;
  dishName: string;
  cookName: string;
  ingredients: string[];
  selections?: Partial<Record<MealFoodCategory, string[]>>;
  validated?: boolean;
  validatedBy?: string;
  validatedAt?: string;
  notes?: string;
}

export type CoreRecipeTag =
  | 'Breakfast'
  | 'Lunch'
  | 'Dinner'
  | 'Snacks'
  | 'Healthy'
  | 'Vegan'
  | 'Traditional'
  | 'Quick';

export type RecipeTag = CoreRecipeTag | (string & {});

export interface HouseholdRecipe {
  id: string;
  name: string;
  category: MealFoodCategory;
  type: 'Dish' | 'Snack' | 'Beverage';
  tags: RecipeTag[];
  prepTime: string;
  ingredients: string[];
  instructions: string;
  isCustom?: boolean;
}

export type TaskStatus = 'To Do' | 'In Progress' | 'Done';
export type TaskCategory = 'Cleaning' | 'Maintenance' | 'Errands' | 'School' | 'Garden' | 'Kitchen';

export interface HouseholdTask {
  id: string;
  title: string;
  category: TaskCategory;
  assignedTo: string;
  dueDate: string; // YYYY-MM-DD
  recurrence: 'Once' | 'Daily' | 'Weekly' | 'Monthly';
  priority: TaskPriority;
  status: TaskStatus;
  notes?: string;
  createdAt: string;
}

export type EventCategory =
  | 'Family'
  | 'School'
  | 'Appointment'
  | 'Maintenance'
  | 'Celebration'
  | 'Committee Meeting';

export interface FamilyEvent {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD
  time: string;
  location: string;
  category: EventCategory;
  attendees: string[];
  notes?: string;
  autoBirthdayMemberId?: string;
  meetingId?: string;
}

export type AccountType = 'Mobile Money' | 'Bank Account' | 'Cash Wallet' | 'Savings';

export interface LedgerAccount {
  id: string;
  name: string;
  accountNumber?: string;
  type: AccountType;
  institution: string;
  openingBalance: number;
  notes?: string;
}

export interface LedgerTransaction {
  id: string;
  accountId: string;
  date: string; // YYYY-MM-DD
  type: 'Income' | 'Expense';
  category: string;
  description: string;
  amount: number;
  reference?: string;
}

export interface CategoryBudget {
  category: string;
  monthlyLimit: number;
}

export interface ShoppingItem {
  id: string;
  name: string;
  category: HouseholdCategory | 'General';
  quantity: string;
  estimatedPrice: number;
  checked: boolean;
  addedFrom?: string;
  sourceRequestId?: string;
}

export interface InventoryUsageEntry {
  id: string;
  date: string; // YYYY-MM-DD or ISO timestamp
  delta: number; // negative for consumption, positive for restock
  quantityAfter: number;
  type: 'consumption' | 'restock';
  note?: string;
}

export interface InventoryItem {
  id: string;
  name: string;
  category: HouseholdCategory;
  quantity: number;
  minThreshold: number;
  lowStockEmailAlert?: boolean;
  unit: string;
  location: string;
  updatedAt: string;
  usageHistory?: InventoryUsageEntry[];
}

export type CurrencyCode = 'UGX' | 'USD';

export type AccentTheme = 'teal' | 'slate' | 'indigo' | 'emerald' | 'rose';

export type ColorMode = 'light' | 'dark';

export interface FamilyAnnouncement {
  id: string;
  title: string;
  message: string;
  author: string;
  pinned: boolean;
  createdAt: string;
}

export interface SocialComment {
  id: string;
  authorId: string;
  authorName: string;
  text: string;
  createdAt: string;
}

export interface SocialPost {
  id: string;
  authorId: string;
  authorName: string;
  content: string;
  photoUrl?: string;
  photoCaption?: string;
  topic?: 'Family Life' | 'Celebration' | 'Faith & Reflection' | 'Kitchen & Garden' | 'General';
  likedByMemberIds: string[];
  comments: SocialComment[];
  createdAt: string;
}

export interface DeviceSyncRecord {
  deviceId: string;
  deviceName: string;
  memberId: string;
  memberName: string;
  platform: string;
  lastSyncedAt: string;
  status: 'Synced' | 'Offline Pending';
}

export type AuditLogSeverity = 'info' | 'warning' | 'security' | 'success';

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  eventType: string;
  category: 'Security' | 'User Management' | 'Configuration' | 'System' | 'Operations';
  actorName: string;
  actorId?: string;
  target?: string;
  description: string;
  severity: AuditLogSeverity;
  metadata?: Record<string, string | number | boolean>;
}

export interface HubPreferences {
  householdId?: string;
  currency: CurrencyCode;
  householdName: string;
  monthlySpendingCap: number;
  accentTheme: AccentTheme;
  colorMode?: ColorMode;
  activeMemberId?: string;
  defaultInventoryAlertThreshold?: number;
  emailInvitationRuleEnabled?: boolean;
  autoSignoutMinutes?: number;
  strictExternalEmailBlocked?: boolean;
  requireMealValidation?: boolean;
  autoGenerateRecurringBills?: boolean;
  residenceAddress?: string;
  residenceAddedBy?: string;
  residenceAddedAt?: string;
  residenceNotes?: string;
  residenceSetupCompleted?: boolean;
  categoryAlertThresholds?: Record<string, number>;
}

export interface HouseholdWorkspace {
  householdId: string;
  state: HubState;
  createdAt: string;
  updatedAt: string;
}

export interface MultiHouseholdStore {
  version: 2;
  activeHouseholdId: string;
  testEnvironment?: boolean;
  households: Record<string, HouseholdWorkspace>;
}

export interface HouseholdAdminResolution {
  householdId: string;
  householdState: HubState;
  adminMember: FamilyMember;
}

export interface SaccoDepositEntry {
  id: string;
  memberId: string;
  memberName: string;
  amount: number;
  date: string;
  weekNumber?: number;
  tierLabel?: string;
  paymentMethod: 'Cash' | 'Mobile Money' | 'Bank Transfer' | 'Savings Deduction';
  reference?: string;
  proofs?: ProofAttachment[];
  notes?: string;
  status: 'Approved' | 'Pending';
  verifiedBy?: string;
  verifiedAt?: string;
  createdAt: string;
}

export interface SaccoSavingsGoal {
  id: string;
  title: string;
  targetAmount: number;
  currentAmount: number;
  deadline?: string;
  description?: string;
  createdBy: string;
  createdAt: string;
}

export interface SaccoLoanRepayment {
  id: string;
  amountPaid: number;
  date: string;
  paymentMethod: 'Cash' | 'Mobile Money' | 'Bank Transfer' | 'Wallet Deduction';
  reference?: string;
  proofs: ProofAttachment[];
  notes?: string;
  recordedBy: string;
  createdAt: string;
}

export interface SaccoLoanEntry {
  id: string;
  memberId: string;
  memberName: string;
  memberRole?: string;
  amountRequested: number;
  amountRepaid?: number;
  repayments?: SaccoLoanRepayment[];
  purpose: string;
  interestRate: number; // 0% interest-free
  repaymentPeriodMonths?: number; // Optional - flexible / open-ended
  monthlyInstallment?: number; // Optional
  status: 'Pending Approval' | 'Approved' | 'Disbursed' | 'Repaid' | 'Rejected';
  guarantorMemberId?: string; // Optional - no guarantor required
  guarantorName?: string;
  requiredApproverRole: 'Sacco Chairman (Dad)' | 'Sacco Treasurer (Mum)';
  approvedBy?: string;
  approvedAt?: string;
  rejectionReason?: string;
  createdAt: string;
}

export interface SaccoMemberWallet {
  memberId: string;
  memberName: string;
  memberRole: string;
  walletNumber: string;
  availableBalance: number;
  pendingBalance: number;
  totalLifetimeDeposited: number;
  activeLoanBalance: number;
  netSavings: number;
  weeklyStreak: number;
  preferredTier?: string;
  lastDepositDate?: string;
  status?: 'Active' | 'Suspended';
  autoProvisioned?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface SaccoWalletTransaction {
  id: string;
  memberId: string;
  memberName: string;
  type: 'Weekly Deposit' | 'Loan Disbursement' | 'Loan Repayment' | 'Emergency Withdrawal';
  amount: number;
  date: string;
  status: 'Completed' | 'Pending Verification';
  reference?: string;
  proofAttachment?: ProofAttachment;
  notes?: string;
  createdAt: string;
}

export interface HubState {
  familyMembers: FamilyMember[];
  announcements: FamilyAnnouncement[];
  messages: MailboxMessage[];
  notifications: MemberNotification[];
  requests: HouseholdRequest[];
  customRequestItems?: Partial<Record<HouseholdCategory, string[]>>;
  customBillCategories?: CustomBillCategory[];
  prayerRequests?: PrayerRequest[];
  recurringRules: RecurringBillRule[];
  bills: BillEntry[];
  expenses: ExpenseEntry[];
  meals: MealPlanEntry[];
  recipes?: HouseholdRecipe[];
  tasks: HouseholdTask[];
  events: FamilyEvent[];
  ledgerAccounts: LedgerAccount[];
  ledgerTransactions: LedgerTransaction[];
  categoryBudgets: CategoryBudget[];
  shoppingList: ShoppingItem[];
  inventory: InventoryItem[];
  socialPosts?: SocialPost[];
  meetings?: MeetingEntry[];
  saccoDeposits?: SaccoDepositEntry[];
  saccoGoals?: SaccoSavingsGoal[];
  saccoLoans?: SaccoLoanEntry[];
  saccoWallets?: SaccoMemberWallet[];
  preferences: HubPreferences;
  lastCycleSyncAt: string;
  lastSyncedAt?: string;
  deviceSyncs?: DeviceSyncRecord[];
  auditLogs?: AuditLogEntry[];
}

export interface DailyLiturgyPassage {
  citation: string;
  heading?: string;
  text: string;
  response?: string;
}

export interface DailyLiturgyPayload {
  date: string; // YYYY-MM-DD
  season: string;
  liturgicalTitle: string;
  liturgicalColor: 'violet' | 'white' | 'green' | 'red' | 'rose';
  firstReading: DailyLiturgyPassage;
  psalm: DailyLiturgyPassage;
  secondReading: DailyLiturgyPassage | null;
  gospelAcclamation?: DailyLiturgyPassage | null;
  gospel: DailyLiturgyPassage;
  usccbLink?: string;
  universalisLink?: string;
  syncedAt?: string;
  source: 'universalis' | 'lectionary-api' | 'offline-cache';
}

export interface MeetingAttendee {
  memberId: string;
  name: string;
  status: 'Present' | 'Absent' | 'Apology';
  rsvpStatus?: 'Confirmed' | 'Pending' | 'Declined';
  rsvpAt?: string;
}

export interface MeetingDocument {
  id: string;
  kind: 'file' | 'link' | 'whiteboard';
  title: string;
  fileName?: string;
  mimeType?: string;
  dataUrl?: string;
  url?: string;
  uploadedBy: string;
  uploadedAt: string;
  note?: string;
}

export interface WhiteboardPoint {
  x: number;
  y: number;
}

export interface WhiteboardStroke {
  id: string;
  authorId: string;
  authorName: string;
  tool: 'pen' | 'highlighter' | 'eraser' | 'text';
  color: string;
  size: number;
  points: WhiteboardPoint[];
  text?: string;
  createdAt: string;
}

export interface MeetingActionItem {
  id: string;
  title: string;
  assignedTo: string;
  category: TaskCategory;
  priority: TaskPriority;
  dueDate: string;
  notes?: string;
  taskId?: string;
}

export interface MeetingEntry {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:MM
  location: string;
  agenda: string;
  attendees: MeetingAttendee[];
  notes: string;
  aiSummary?: string;
  extractedActionItems?: MeetingActionItem[];
  documents?: MeetingDocument[];
  whiteboardStrokes?: WhiteboardStroke[];
  whiteboardUpdatedBy?: string;
  whiteboardUpdatedAt?: string;
  status: 'Scheduled' | 'In Progress' | 'Completed';
  createdAt: string;
}

export type ActiveTab =
  | 'overview'
  | 'readings'
  | 'social'
  | 'family'
  | 'mailbox'
  | 'requests'
  | 'bills'
  | 'meals'
  | 'tasks'
  | 'calendar'
  | 'meetings'
  | 'sacco'
  | 'ledger'
  | 'analytics'
  | 'calculator'
  | 'inventory'
  | 'settings'
  | 'backup'
  | 'admin';

