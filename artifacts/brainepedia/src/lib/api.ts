import { getToken } from "./auth";
import {
  extractApiMessage,
  getApiErrorMessage,
  isAbortError,
  isOfflineError,
  parseApiError,
  sanitizeErrorForDisplay,
} from "./apiErrorHandler";
import {
  AI_CREDITS_EXHAUSTED_EVENT,
  extractCreditsExhausted,
  extractErrorCode,
  type CreditsExhaustedEventDetail,
} from "./aiCredits";
import type {
  BrainiacCreditBalanceDto,
  BrainiacCreditsExhaustedDto,
  CreditRechargeRequest,
  ProfilePrivacySettingsDto,
} from "./types/billingCredits";

const viteEnv = (import.meta as { env?: { VITE_API_BASE_URL?: string } }).env;
export const API_BASE_URL = viteEnv?.VITE_API_BASE_URL || "https://api.brainepedia.com";
const BASE_URL = API_BASE_URL;
const DEFAULT_TIMEOUT_MS = 30_000;
const AI_TIMEOUT_MS = 120_000;

export type PaginationHeader = {
  totalCount?: number;
  pageSize?: number;
  currentPage?: number;
  totalPages?: number;
  hasNext?: boolean;
  hasPrevious?: boolean;
};

export type ApiResult<T = any> = {
  ok: boolean;
  data?: T;
  error?: string;
  message?: string;
  status?: number;
  errorCode?: string;
  creditsExhausted?: BrainiacCreditsExhaustedDto | null;
  pagination?: PaginationHeader | null;
};

export type CreateJobRequest = {
  title?: string | null;
  description?: string | null;
  location?: string | null;
  salaryRange?: string | null;
  professionName?: string | null;
  linkAssessmentNodeId?: string | null;
  expiryDate?: string | null;
  /** Omitted or null means false on create. On update, omitted or null leaves the saved value unchanged. */
  shareToFeed?: boolean | null;
};

export type UpdateJobRequest = CreateJobRequest;

export type SaveCandidateRequest = {
  candidateUserId?: string | null;
  notes?: string | null;
};

export type UpdateStatusRequest = {
  newStatus?: string | null;
  notes?: string | null;
};

type FetchApiOptions = RequestInit & {
  suppressUnauthorized?: boolean;
  suppressForbidden?: boolean;
  suppressCreditsExhausted?: boolean;
  skipAuth?: boolean;
  timeoutMs?: number;
  signal?: AbortSignal;
};

export { extractApiMessage, getApiErrorMessage, parseApiError, sanitizeErrorForDisplay };

function resolveTimeoutMs(endpoint: string, explicit?: number): number {
  if (explicit != null) return explicit;
  if (/\/Evaluations\/|\/ai-generate|\/generate-profession|\/seed-districts|\/restructure|\/generate-smart-cv|\/compatibility-report/i.test(endpoint)) {
    return AI_TIMEOUT_MS;
  }
  return DEFAULT_TIMEOUT_MS;
}

export async function fetchApi<T = any>(endpoint: string, options: FetchApiOptions = {}): Promise<ApiResult<T>> {
  const { suppressUnauthorized, suppressForbidden, suppressCreditsExhausted, skipAuth, timeoutMs, signal, ...fetchOptions } = options;
  const headers: Record<string, string> = {
    ...((fetchOptions.headers as any) || {}),
  };

  const isFormData = typeof FormData !== "undefined" && fetchOptions.body instanceof FormData;

  if (fetchOptions.body && !headers["Content-Type"] && !isFormData) {
    headers["Content-Type"] = "application/json";
  }
  if (isFormData) delete headers["Content-Type"];

  const token = getToken();
  if (!skipAuth && token && !headers["Authorization"]) {
    headers["Authorization"] = `Bearer ${token}`;
    // IIS on Windows shared hosting (iisnode) sometimes strips the Authorization
    // header before passing the request to Node.js. We send the token in a
    // custom header too so the proxy can restore it if needed.
    headers["X-Token"] = `Bearer ${token}`;
  }

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), resolveTimeoutMs(endpoint, timeoutMs));
  const onExternalAbort = () => controller.abort();
  signal?.addEventListener("abort", onExternalAbort);

  try {
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      const offline = parseApiError({ error: new TypeError("Failed to fetch") });
      return { ok: false, error: offline.message, message: offline.message };
    }

    const response = await fetch(`${BASE_URL}${endpoint}`, {
      ...fetchOptions,
      headers,
      signal: controller.signal,
    });

    const isJson = response.headers.get("content-type")?.includes("application/json");
    let data: any = undefined;
    if (response.status !== 204) {
      data = isJson ? await response.json() : await response.text();
    }

    const pagination = readPaginationHeader(response);

    if (!response.ok) {
      const parsed = parseApiError({ status: response.status, data });
      const exhausted = extractCreditsExhausted(response.status, data);
      const errorCode = exhausted?.errorCode || extractErrorCode(data) || undefined;
      let errorMsg = sanitizeErrorForDisplay(exhausted?.message || parsed.message);

      if (response.status === 401) {
        const { clearToken } = await import("./auth");
        clearToken();
        if (!suppressUnauthorized) {
          window.dispatchEvent(new CustomEvent("api-unauthorized"));
        }
        if (!extractApiMessage(data)) {
          errorMsg = "Your session has expired. Please log in again.";
        }
      }

      if (response.status === 403 && !suppressForbidden) {
        window.dispatchEvent(new CustomEvent("api-forbidden", { detail: { message: errorMsg } }));
      }

      if (exhausted && !suppressCreditsExhausted && typeof window !== "undefined") {
        const detail: CreditsExhaustedEventDetail = {
          payload: exhausted,
          organizationWallet: /suggest-applicants/i.test(endpoint),
        };
        window.dispatchEvent(new CustomEvent(AI_CREDITS_EXHAUSTED_EVENT, { detail }));
      }

      return {
        ok: false,
        data,
        error: errorMsg,
        message: errorMsg,
        status: response.status,
        errorCode,
        creditsExhausted: exhausted,
        pagination,
      };
    }

    return { ok: true, data, message: extractApiMessage(data), status: response.status, pagination };
  } catch (err: any) {
    if (isAbortError(err)) {
      if (signal?.aborted) {
        return { ok: false, error: "Request cancelled.", message: "Request cancelled." };
      }
      const timeoutError = parseApiError({ error: new Error("Request timed out") });
      return { ok: false, error: timeoutError.message, message: timeoutError.message };
    }
    if (isOfflineError(err)) {
      const offline = parseApiError({ error: err });
      return { ok: false, error: offline.message, message: offline.message };
    }
    const parsed = parseApiError({ error: err });
    const errorMsg = sanitizeErrorForDisplay(parsed.message);
    return { ok: false, error: errorMsg, message: errorMsg };
  } finally {
    window.clearTimeout(timeout);
    signal?.removeEventListener("abort", onExternalAbort);
  }
}

function readPaginationHeader(response: Response): PaginationHeader | null {
  const raw = response.headers.get("X-Pagination") || response.headers.get("x-pagination");
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const num = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : undefined);
    return {
      totalCount: num(parsed.totalCount),
      pageSize: num(parsed.pageSize),
      currentPage: num(parsed.currentPage),
      totalPages: num(parsed.totalPages),
      hasNext: Boolean(parsed.hasNext),
      hasPrevious: Boolean(parsed.hasPrevious),
    };
  } catch {
    return null;
  }
}

export function queryString(params: Record<string, any> = {}): string {
  const q = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && String(value).trim() !== "") q.set(key, String(value));
  });
  const qs = q.toString();
  return qs ? `?${qs}` : "";
}

function portfolioList(endpoint: string, params: { page?: number; pageSize?: number } = {}) {
  return fetchApi(`${endpoint}/list${queryString(params)}`);
}

function portfolioWrite(endpoint: string, data: any) {
  if (typeof FormData !== "undefined" && data instanceof FormData) {
    return fetchApi(endpoint, { method: "POST", body: data });
  }
  return fetchApi(endpoint, { method: "POST", body: JSON.stringify(data) });
}

function crudPortfolio(base: string) {
  return {
    list: (params: { page?: number; pageSize?: number } = {}) => portfolioList(base, params),
    add: (data: any) => portfolioWrite(`${base}/add`, data),
    edit: (data: any) => portfolioWrite(`${base}/edit`, data),
    delete: (id: string) => fetchApi(`${base}/${encodeURIComponent(id)}`, { method: "DELETE" }),
  };
}

export const api = {
  auth: {
    register: (data: any, recaptchaToken?: string) =>
      fetchApi("/api/Account/register", {
        method: "POST",
        body: JSON.stringify(data),
        ...(recaptchaToken ? { headers: { "X-Recaptcha-Token": recaptchaToken } } : {}),
      }),
    login: (data: any) => fetchApi("/api/Account/auth_login", { method: "POST", body: JSON.stringify(data) }),
    forgotPassword: (email: string) => fetchApi(`/api/Account/forgot_password?email=${encodeURIComponent(email)}`, { method: "GET" }),
    resetPassword: (data: any) => fetchApi("/api/Account/reset_password", { method: "POST", body: JSON.stringify(data) }),
    verifyOtp: (data: any) => fetchApi("/api/Account/post_otp", { method: "POST", body: JSON.stringify(data) }),
    resendOtp: (email: string) => fetchApi(`/api/Account/resend_otp?email=${encodeURIComponent(email)}`, { method: "GET" }),
    changePassword: (data: any) => fetchApi("/api/Account/change_password", { method: "POST", body: JSON.stringify(data) }),
  },
  account: {
    /**
     * GET /api/Account/reset_user_password?email={email}&userId={adminUserId}
     * Generates a temporary password and emails it to the user.
     */
    resetUserPassword: (email: string, adminUserId: string) =>
      fetchApi(
        `/api/Account/reset_user_password?email=${encodeURIComponent(email)}&userId=${encodeURIComponent(adminUserId)}`,
        { method: "GET" }
      ),
  },
  profiles: {
    /**
     * GET /api/Profiles/{userId} — may 404 if no profile; use search() + client filter as fallback.
     */
    get: (userId: string) => fetchApi(`/api/Profiles/${encodeURIComponent(userId)}`),
    stats: (userId: string) => fetchApi(`/api/Profiles/stats/${encodeURIComponent(userId)}`),
    /** GET /api/Profiles/map/{userId} — returns array of district progress objects */
    map: (userId: string) => fetchApi(`/api/Profiles/map/${encodeURIComponent(userId)}`),
    /**
     * Search / list all profiles.
     * Real route: GET /api/Profiles  (no /search suffix)
     */
    search: (params: { profession?: string; minXP?: number } = {}) => {
      const q = new URLSearchParams();
      if (params.profession) q.set("profession", params.profession);
      if (typeof params.minXP === "number") q.set("minXP", String(params.minXP));
      const qs = q.toString();
      return fetchApi(`/api/Profiles${qs ? `?${qs}` : ""}`);
    },
    create: (formData: FormData) =>
      fetchApi("/api/Profiles", { method: "POST", body: formData }),
    update: (profileId: string, userId: string, formData: FormData) =>
      fetchApi(`/api/Profiles/edit/${encodeURIComponent(profileId)}?userId=${encodeURIComponent(userId)}`, { method: "POST", body: formData }),
  virtualSelfChat: (
      userId: string,
      data: {
        message: string;
        conversationId?: string | null;
        visitorLabel?: string | null;
        history?: Array<{ role?: string | null; content?: string | null }>;
      },
      opts?: { skipAuth?: boolean },
    ) =>
      fetchApi(`/api/Profiles/${encodeURIComponent(userId)}/virtual-self/chat`, {
        method: "POST",
        body: JSON.stringify(data),
        skipAuth: opts?.skipAuth,
        suppressUnauthorized: opts?.skipAuth,
        suppressCreditsExhausted: Boolean(opts?.skipAuth),
        timeoutMs: AI_TIMEOUT_MS,
      }),
    listVirtualSelfHistory: (
      userId: string,
      params: { pageNumber?: number; pageSize?: number } = {},
    ) =>
      fetchApi(
        `/api/Profiles/${encodeURIComponent(userId)}/virtual-self/history${queryString({
          pageNumber: params.pageNumber ?? 1,
          pageSize: params.pageSize ?? 20,
        })}`,
        { suppressForbidden: true },
      ),
    getVirtualSelfThread: (userId: string, conversationId: string) =>
      fetchApi(
        `/api/Profiles/${encodeURIComponent(userId)}/virtual-self/history/${encodeURIComponent(conversationId)}`,
        { suppressForbidden: true },
      ),
    listSmartDocuments: (
      userId: string,
      params: { documentType?: string; includeContent?: boolean; pageNumber?: number; pageSize?: number } = {},
    ) =>
      fetchApi(
        `/api/Profiles/${encodeURIComponent(userId)}/smart-documents${queryString({
          documentType: params.documentType,
          includeContent: params.includeContent,
          pageNumber: params.pageNumber ?? 1,
          pageSize: params.pageSize ?? 20,
        })}`,
        { suppressForbidden: true },
      ),
    getSmartDocument: (userId: string, smartDocHistoryId: string) =>
      fetchApi(
        `/api/Profiles/${encodeURIComponent(userId)}/smart-documents/${encodeURIComponent(smartDocHistoryId)}`,
        { suppressForbidden: true },
      ),
    publicPortfolio: (userId: string, opts?: { public?: boolean }) =>
      fetchApi(`/api/Profiles/public-portfolio/${encodeURIComponent(userId)}`, {
        skipAuth: opts?.public,
        suppressUnauthorized: opts?.public,
      }),
    getPrivacySettings: () =>
      fetchApi<ProfilePrivacySettingsDto>("/api/Profiles/privacy-settings"),
    updatePrivacySettings: (data: ProfilePrivacySettingsDto) =>
      fetchApi<ProfilePrivacySettingsDto>("/api/Profiles/privacy-settings", {
        method: "PUT",
        body: JSON.stringify(data),
      }),
  },
  brainiacCredits: {
    balance: () => fetchApi<BrainiacCreditBalanceDto>("/api/BrainiacCredits/balance"),
    organizationBalance: () =>
      fetchApi<BrainiacCreditBalanceDto>("/api/BrainiacCredits/organization-balance", {
        suppressForbidden: true,
      }),
    teamSeatBalance: (teamMemberUserId: string) =>
      fetchApi<BrainiacCreditBalanceDto>(
        `/api/BrainiacCredits/team-seat-balance/${encodeURIComponent(teamMemberUserId)}`,
        { suppressForbidden: true },
      ),
    usage: (page = 1, pageSize = 20) =>
      fetchApi(`/api/BrainiacCredits/usage?page=${encodeURIComponent(String(page))}&pageSize=${encodeURIComponent(String(pageSize))}`),
  },
  publicChallenges: {
    current: () => fetchApi("/api/PublicMissionChallenges/current"),
    get: (challengeId: string) => fetchApi(`/api/PublicMissionChallenges/${encodeURIComponent(challengeId)}`),
    adminList: () => fetchApi("/api/PublicMissionChallenges/admin"),
    create: (body: Record<string, unknown>) =>
      fetchApi("/api/PublicMissionChallenges/admin", { method: "POST", body: JSON.stringify(body) }),
    update: (challengeId: string, body: Record<string, unknown>) =>
      fetchApi(`/api/PublicMissionChallenges/admin/${encodeURIComponent(challengeId)}`, { method: "PUT", body: JSON.stringify(body) }),
    publish: (challengeId: string) =>
      fetchApi(`/api/PublicMissionChallenges/admin/${encodeURIComponent(challengeId)}/publish`, { method: "POST" }),
    cancel: (challengeId: string, reason: string) =>
      fetchApi(`/api/PublicMissionChallenges/admin/${encodeURIComponent(challengeId)}/cancel`, {
        method: "POST",
        body: JSON.stringify({ reason }),
      }),
    participants: (challengeId: string) =>
      fetchApi(`/api/PublicMissionChallenges/admin/${encodeURIComponent(challengeId)}/participants`),
  },
  accountAdmin: {
    status: (userId: string) => fetchApi(`/api/Admin/Users/${encodeURIComponent(userId)}/account-status`),
    deactivate: (userId: string, reason: string) =>
      fetchApi(`/api/Admin/Users/${encodeURIComponent(userId)}/deactivate`, {
        method: "POST",
        body: JSON.stringify({ reason }),
      }),
    reactivate: (userId: string, reason: string) =>
      fetchApi(`/api/Admin/Users/${encodeURIComponent(userId)}/reactivate`, {
        method: "POST",
        body: JSON.stringify({ reason }),
      }),
    missionActivity: (userId: string) =>
      fetchApi(`/api/Admin/Users/${encodeURIComponent(userId)}/mission-activity`),
    missionActivityDetail: (userId: string, sessionId: string) =>
      fetchApi(`/api/Admin/Users/${encodeURIComponent(userId)}/mission-activity/${encodeURIComponent(sessionId)}`),
  },
  userProgresses: {
    /** Legacy alias kept for any remaining callers */
    map: (userId: string, opts?: { suppressUnauthorized?: boolean }) =>
      fetchApi(`/api/Profiles/map/${encodeURIComponent(userId)}`, { suppressUnauthorized: opts?.suppressUnauthorized }),
  },
  userBadges: {
    /**
     * Real route: GET /api/UserBadges/{userId}  (NOT /user/{userId})
     * rarity field is an int: 0=Common, 1=Rare, 2=Epic, 3=Legendary
     */
    forUser: (userId: string, opts?: { suppressUnauthorized?: boolean }) =>
      fetchApi(`/api/UserBadges/${encodeURIComponent(userId)}`, { suppressUnauthorized: opts?.suppressUnauthorized }),
    award: (data: { userId: string; name: string; description?: string; rarity?: number; iconUrl?: string }) =>
      fetchApi("/api/UserBadges/award", { method: "POST", body: JSON.stringify(data) }),
  },
  activityLogs: {
    forUser: (userId: string) => fetchApi(`/api/ActivityLogs/${encodeURIComponent(userId)}`),
    systemWide: (params: {
      search?: string;
      role?: string;
      activityType?: string;
      userId?: string;
      fromDate?: string;
      toDate?: string;
      page?: number;
      pageSize?: number;
    } = {}) =>
      fetchApi(`/api/ActivityLogs/system-wide${queryString({
        search: params.search,
        role: params.role,
        activityType: params.activityType,
        userId: params.userId,
        fromDate: params.fromDate,
        toDate: params.toDate,
        page: params.page,
        pageSize: params.pageSize,
      })}`),
    create: (data: { userId: string; activity: string; performedBy?: string }) =>
      fetchApi("/api/ActivityLogs", { method: "POST", body: JSON.stringify(data) }),
    /** GET /api/ActivityLogs/mission-activities — platform-wide mission activity feed */
    missionActivities: (params: { pageNumber?: number; pageSize?: number } = {}) =>
      fetchApi(
        `/api/ActivityLogs/mission-activities${queryString({
          pageNumber: params.pageNumber ?? 1,
          pageSize: params.pageSize ?? 20,
        })}`,
      ),
  },
  experienceCredits: {
    forUser: (userId: string) => fetchApi(`/api/ExperienceCredits/user/${encodeURIComponent(userId)}`),
  },
  subscriptions: {
    initialize: (data: any) => fetchApi("/api/Subscriptions/initialize", { method: "POST", body: JSON.stringify(data) }),
    /** POST /api/Subscriptions/initialize-upgrade — body: { userId, newTier, currency, source } */
    initializeUpgrade: (data: { userId: string; newTier: string | number; currency?: string; source?: string }) =>
      fetchApi("/api/Subscriptions/initialize-upgrade", { method: "POST", body: JSON.stringify(data) }),
    /** GET /api/Subscriptions/verify-payment?reference=xxx */
    verifyPayment: (reference: string) =>
      fetchApi(`/api/Subscriptions/verify-payment?reference=${encodeURIComponent(reference)}`),
    /** POST /api/Subscriptions/employer/initialize-upgrade — body: { userId, newTier } */
    initializeEmployerUpgrade: (data: { userId: string; newTier: string | number; currency?: string; source?: string }) =>
      fetchApi("/api/Subscriptions/employer/initialize-upgrade", { method: "POST", body: JSON.stringify(data) }),
    /** GET /api/Subscriptions/verify-employer-payment?reference=xxx */
    verifyEmployerPayment: (reference: string) =>
      fetchApi(`/api/Subscriptions/verify-employer-payment?reference=${encodeURIComponent(reference)}`),
    /** GET /api/Subscriptions/users/{userId}/subscription-details — shared subscription contract for all roles */
    details: (userId: string) =>
      fetchApi(`/api/Subscriptions/users/${encodeURIComponent(userId)}/subscription-details`),
    organizationBilling: () =>
      fetchApi("/api/Subscriptions/organization-billing", { suppressForbidden: true }),
    initializeCreditRecharge: (data: CreditRechargeRequest) =>
      fetchApi("/api/Subscriptions/initialize-credit-recharge", {
        method: "POST",
        body: JSON.stringify(data),
      }),
    /** GET /api/Subscriptions/admin/subscriptions */
    listAll: (params: { search?: string; tier?: string; isActive?: string; page?: number; pageSize?: number } = {}) => {
      const q = new URLSearchParams();
      if (params.search) q.set("search", params.search);
      if (params.tier) q.set("tier", params.tier);
      if (params.isActive) q.set("isActive", params.isActive);
      if (params.page) q.set("page", String(params.page));
      if (params.pageSize) q.set("pageSize", String(params.pageSize));
      const qs = q.toString();
      return fetchApi(`/api/Subscriptions/admin/subscriptions${qs ? `?${qs}` : ""}`);
    },
  },
  admin: {
    /** GET /api/Dashboard/stats — global system stats (totalUsers, activeSubscriptions, totalXpAwarded) */
    stats: () => fetchApi("/api/Dashboard/stats"),
    /** GET /api/Dashboard/analytics — platform analytics metrics */
    analytics: () => fetchApi("/api/Dashboard/analytics"),
    /** GET /api/Dashboard/users — all platform users */
    users: (params: { search?: string; role?: string } = {}) => {
      const q = new URLSearchParams();
      if (params.search) q.set("search", params.search);
      if (params.role) q.set("role", params.role);
      const qs = q.toString();
      return fetchApi(`/api/Dashboard/users${qs ? `?${qs}` : ""}`);
    },
    /** GET /api/ExperienceCredits/system-summary — total XP awarded platform-wide */
    xpSummary: () => fetchApi("/api/ExperienceCredits/system-summary"),
  },
  professions: {
    list: () => fetchApi("/api/Professions", { skipAuth: true, suppressUnauthorized: true }),
    get: (id: string) => fetchApi(`/api/Professions/${encodeURIComponent(id)}`),
    city: (id: string, userId?: string | null) =>
      fetchApi(`/api/Professions/${encodeURIComponent(id)}/city${userId ? `?userId=${encodeURIComponent(userId)}` : ""}`),
    /**
     * POST /api/Professions?userId=...
     * userId MUST be a query param. FormData fields: Name, IconFile, IconUrl.
     */
    create: (userId: string, formData: FormData) =>
      fetchApi(`/api/Professions?userId=${encodeURIComponent(userId)}`, { method: "POST", body: formData }),
    /**
     * POST /api/Professions/edit/{id}?ProfessionId=...&Name=...&IconUrl=...
     * Name, ProfessionId, IconUrl are query params. Only IconFile goes in FormData.
     */
    update: (id: string, params: { name: string; iconUrl?: string | null }, iconFile?: File | null) => {
      const qs = new URLSearchParams({ ProfessionId: id, Name: params.name });
      if (params.iconUrl) qs.set("IconUrl", params.iconUrl);
      const fd = new FormData();
      if (iconFile) fd.append("IconFile", iconFile);
      return fetchApi(`/api/Professions/edit/${encodeURIComponent(id)}?${qs.toString()}`, {
        method: "POST",
        body: fd,
      });
    },
    /** DELETE /api/Professions/{id}?userId=... */
    delete: (id: string, userId: string) =>
      fetchApi(`/api/Professions/${encodeURIComponent(id)}?userId=${encodeURIComponent(userId)}`, { method: "DELETE" }),
    /** POST /api/Districts/generate-profession — body: { ProfessionName, DistrictCount } */
    generateSeed: (data: { ProfessionName: string; DistrictCount: number }) =>
      fetchApi("/api/Districts/generate-profession", { method: "POST", body: JSON.stringify(data) }),
    restructure: (data: { TargetModule: string; OriginalText: string; ToneInstruction?: string | null }) =>
      fetchApi("/api/Professions/restructure", { method: "POST", body: JSON.stringify(data) }),
    generateSmartCv: (dynamicCustomRequest: any) =>
      fetchApi("/api/Professions/generate-smart-cv", { method: "POST", body: JSON.stringify({ dynamicCustomRequest }) }),
  },
  portfolio: {
    education: {
      list: (params: { page?: number; pageSize?: number } = {}) => {
        const q = new URLSearchParams();
        if (params.page) q.set("page", String(params.page));
        if (params.pageSize) q.set("pageSize", String(params.pageSize));
        const qs = q.toString();
        return fetchApi(`/api/portfolio/education/list${qs ? `?${qs}` : ""}`);
      },
      add: (data: any) => fetchApi("/api/portfolio/education/add", { method: "POST", body: JSON.stringify(data) }),
      edit: (data: any) => fetchApi("/api/portfolio/education/edit", { method: "POST", body: JSON.stringify(data) }),
      delete: (id: string) => fetchApi(`/api/portfolio/education/${encodeURIComponent(id)}`, { method: "DELETE" }),
    },
    workExperience: crudPortfolio("/api/portfolio/work-experience"),
    skills: crudPortfolio("/api/portfolio/skills"),
    interests: crudPortfolio("/api/portfolio/interests"),
    services: crudPortfolio("/api/portfolio/services"),
    projects: {
      list: (params: { page?: number; pageSize?: number } = {}) => portfolioList("/api/portfolio/projects", params),
      add: (data: any) => portfolioWrite("/api/portfolio/projects/add", data),
      edit: (data: any) => portfolioWrite("/api/portfolio/projects/edit", data),
      delete: (id: string) => fetchApi(`/api/portfolio/projects/${encodeURIComponent(id)}`, { method: "DELETE" }),
    },
  },
  billing: {
    personalLedger: (params: { pageNumber?: number; pageSize?: number } = {}) =>
      fetchApi(`/api/billing/transactions/my-personal-ledger${queryString({
        pageNumber: params.pageNumber ?? 1,
        pageSize: params.pageSize ?? 20,
      })}`),
    adminAll: (params: { searchEmail?: string; pageNumber?: number; pageSize?: number } = {}) =>
      fetchApi(`/api/billing/transactions/admin/all${queryString({
        searchEmail: params.searchEmail,
        pageNumber: params.pageNumber ?? 1,
        pageSize: params.pageSize ?? 20,
      })}`),
    corporateLedger: (params: { pageNumber?: number; pageSize?: number } = {}) =>
      fetchApi(`/api/billing/transactions/corporate-ledger${queryString({
        pageNumber: params.pageNumber ?? 1,
        pageSize: params.pageSize ?? 20,
      })}`),
    transactionDetails: (id: string) =>
      fetchApi(`/api/billing/transactions/${encodeURIComponent(id)}`),
  },
  districts: {
    byProfession: (professionId: string) =>
      fetchApi(`/api/Districts/by-profession/${encodeURIComponent(professionId)}`),
    get: (id: string) => fetchApi(`/api/Districts/${encodeURIComponent(id)}`),
    /**
     * POST /api/Districts?userId=...
     * userId MUST be a query param. All other fields (Name, Description, ProfessionId, etc.) in FormData.
     */
    create: (userId: string, formData: FormData) =>
      fetchApi(`/api/Districts?userId=${encodeURIComponent(userId)}`, { method: "POST", body: formData }),
    /**
     * POST /api/Districts/edit/{id}?userId=...
     * userId MUST be a query param. All other fields in FormData.
     */
    update: (id: string, userId: string, formData: FormData) =>
      fetchApi(`/api/Districts/edit/${encodeURIComponent(id)}?userId=${encodeURIComponent(userId)}`, { method: "POST", body: formData }),
    /** DELETE /api/Districts/{id}?userId=... */
    delete: (id: string, userId: string) =>
      fetchApi(`/api/Districts/${encodeURIComponent(id)}?userId=${encodeURIComponent(userId)}`, { method: "DELETE" }),
    /** POST /api/Districts/seed-districts/{professionId} — AI-generates districts for a profession */
    seedDistricts: (professionId: string) =>
      fetchApi(`/api/Districts/seed-districts/${encodeURIComponent(professionId)}`, { method: "POST" }),
  },
  difficulties: {
    list: () => fetchApi("/api/Difficulties"),
  },
  experienceSessions: {
    list: () => fetchApi("/api/ExperienceSessions", { suppressForbidden: true }),
    get: (sessionId: string) =>
      fetchApi(`/api/ExperienceSessions/${encodeURIComponent(sessionId)}`),
    getActive: (userId: string, problemNodeId: string) =>
      fetchApi(`/api/ExperienceSessions/active/${encodeURIComponent(userId)}/${encodeURIComponent(problemNodeId)}`),
    start: (data: { userId: string; problemNodeId: string; employerChallengeAssignmentId?: string | null; publicMissionChallengeId?: string | null }) =>
      fetchApi("/api/ExperienceSessions/start", { method: "POST", body: JSON.stringify(data) }),
    abandon: (sessionId: string, userId: string) =>
      fetchApi(`/api/ExperienceSessions/${encodeURIComponent(sessionId)}/abandon?userId=${encodeURIComponent(userId)}`, { method: "PATCH" }),
  },
  missionExecution: {
    getWorkspace: (sessionId: string) =>
      fetchApi(`/api/MissionExecution/workspace/${encodeURIComponent(sessionId)}`),
    markBriefReviewed: (sessionId: string) =>
      fetchApi(`/api/MissionExecution/brief-reviewed/${encodeURIComponent(sessionId)}`, { method: "POST" }),
    getCheckpoints: (sessionId: string) =>
      fetchApi(`/api/MissionExecution/checkpoints/${encodeURIComponent(sessionId)}`),
    completeCheckpoint: (sessionId: string, body: { checkpointProgressId: string; notes?: string }) =>
      fetchApi(`/api/MissionExecution/checkpoints/${encodeURIComponent(sessionId)}/complete`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    addEvidence: (body: {
      experienceSessionId: string;
      title: string;
      description: string;
      evidenceType: number;
      url: string;
    }) =>
      fetchApi("/api/MissionExecution/evidence", { method: "POST", body: JSON.stringify(body) }),
    saveDraft: (body: {
      experienceSessionId: string;
      approachExplanation: string;
      codeSnippet: string;
      evidenceLinks?: string[];
    }) =>
      fetchApi("/api/MissionExecution/draft", { method: "POST", body: JSON.stringify(body) }),
    getDraft: (sessionId: string) =>
      fetchApi(`/api/MissionExecution/draft/${encodeURIComponent(sessionId)}`),
    requestReview: (sessionId: string) =>
      fetchApi(`/api/MissionExecution/request-review/${encodeURIComponent(sessionId)}`, { method: "POST" }),
    getReadiness: (sessionId: string) =>
      fetchApi(`/api/MissionExecution/readiness/${encodeURIComponent(sessionId)}`),
    mentor: (body: {
      experienceSessionId: string;
      userMessage: string;
      intent: number;
      currentApproach?: string;
      currentDraft?: string;
    }) =>
      fetchApi("/api/MissionExecution/mentor", { method: "POST", body: JSON.stringify(body) }),
    getMentorHistory: (sessionId: string) =>
      fetchApi(`/api/MissionExecution/mentor/history/${encodeURIComponent(sessionId)}`),
    reviewDraft: (sessionId: string, draftContent: string) =>
      fetchApi(`/api/MissionExecution/mentor/review-draft/${encodeURIComponent(sessionId)}`, {
        method: "POST",
        body: JSON.stringify(draftContent),
      }),
    finalSubmit: (formData: FormData) =>
      fetchApi("/api/MissionExecution/final-submit", { method: "POST", body: formData }),
    saveReflection: (body: {
      experienceSessionId: string;
      whatLearned: string;
      whatToImprove: string;
      whatChallenged: string;
    }) =>
      fetchApi("/api/MissionExecution/reflection", { method: "POST", body: JSON.stringify(body) }),
    getReflection: (sessionId: string) =>
      fetchApi(`/api/MissionExecution/reflection/${encodeURIComponent(sessionId)}`),
  },
  submissions: {
    submit: (formData: FormData) =>
      fetchApi("/api/Submissions/submit", { method: "POST", body: formData }),
    get: (submissionId: string) =>
      fetchApi(`/api/Submissions/${encodeURIComponent(submissionId)}`),
    /** GET /api/Submissions/session/{sessionId} — submissions for a session */
    getBySession: (sessionId: string) =>
      fetchApi(`/api/Submissions/session/${encodeURIComponent(sessionId)}`),
    /** GET /api/Submissions/user/{userId} — all submissions for a user (ActivityFeed) */
    forUser: (userId: string) =>
      fetchApi(`/api/Submissions/user/${encodeURIComponent(userId)}`),
  },
  dashboard: {
    /** GET /api/Dashboard/dashboard/summary — employer dashboard summary */
    summary: () => fetchApi("/api/Dashboard/dashboard/summary"),
    /** GET /api/Dashboard/stats/{userId} */
    stats: (userId: string) => fetchApi(`/api/Dashboard/stats/${encodeURIComponent(userId)}`),
    /** GET /api/Dashboard/leaderboard?userId=&count=N */
    leaderboard: (userId: string, count = 20) => fetchApi(`/api/Dashboard/leaderboard?userId=${encodeURIComponent(userId)}&count=${count}`),
    /** GET /api/Dashboard/assigned-challenges */
    assignedChallenges: () => fetchApi("/api/Dashboard/assigned-challenges"),
    /** GET /api/Dashboard/user-mission-statistics?userId= */
    userMissionStatistics: (userId: string) =>
      fetchApi(`/api/Dashboard/user-mission-statistics?userId=${encodeURIComponent(userId)}`),
  },
  evaluations: {
    askBrainiac: (data: { sessionId: string; userId: string; currentApproach: string; currentCode: string }) =>
      fetchApi("/api/Evaluations/ask-brainiac", { method: "POST", body: JSON.stringify(data) }),
    chatBrainiac: (data: { prompt: string; context?: string }, userId?: string | null) =>
      fetchApi(`/api/Evaluations/chat-brainaic${userId ? `?userId=${encodeURIComponent(userId)}` : ""}`, { method: "POST", body: JSON.stringify(data) }),
    process: (submissionId: string) =>
      fetchApi(`/api/Evaluations/process/${encodeURIComponent(submissionId)}`, { method: "POST" }),
    /** GET /api/Evaluations/results/{sessionId} — full evaluated result by session ID */
    getResult: (sessionId: string) =>
      fetchApi(`/api/Evaluations/results/${encodeURIComponent(sessionId)}`),
    /** GET /api/Evaluations/node-results/{problemNodeId}?userId= — result by problem node (for completed missions) */
    getNodeResult: (problemNodeId: string, userId?: string | null, opts?: { suppressUnauthorized?: boolean }) =>
      fetchApi(
        `/api/Evaluations/node-results/${encodeURIComponent(problemNodeId)}${userId ? `?userId=${encodeURIComponent(userId)}` : ""}`,
        { suppressUnauthorized: opts?.suppressUnauthorized },
      ),
  },
  identity: {
    /** GET /api/Profiles/professional-identity?userId= */
    professionalIdentity: (userId: string) =>
      fetchApi(`/api/Profiles/professional-identity?userId=${encodeURIComponent(userId)}`),
    /** GET /api/Profiles/user-public-profile?userId= */
    publicProfile: (userId: string) =>
      fetchApi(`/api/Profiles/user-public-profile?userId=${encodeURIComponent(userId)}`),
  },
  problemNodes: {
    byDistrict: (districtId: string, userId?: string | null) =>
      fetchApi(`/api/ProblemNodes/by-district/${encodeURIComponent(districtId)}${userId ? `?userId=${encodeURIComponent(userId)}` : ""}`),
    byProfession: (professionName: string) =>
      fetchApi(`/api/ProblemNodes/by-profession?professionName=${encodeURIComponent(professionName)}`),
    get: (id: string, params: { employerChallengeAssignmentId?: string | null } = {}) => {
      const q = new URLSearchParams();
      if (params.employerChallengeAssignmentId) {
        q.set("employerChallengeAssignmentId", params.employerChallengeAssignmentId);
      }
      const qs = q.toString();
      return fetchApi(`/api/ProblemNodes/${encodeURIComponent(id)}${qs ? `?${qs}` : ""}`);
    },
    /** POST /api/ProblemNodes?userId=... — userId as query param, rest in FormData */
    create: (userId: string, formData: FormData) =>
      fetchApi(`/api/ProblemNodes?userId=${encodeURIComponent(userId)}`, { method: "POST", body: formData }),
    /** POST /api/ProblemNodes/edit/{id}?userId=... — userId as query param, rest in FormData */
    update: (id: string, userId: string, formData: FormData) =>
      fetchApi(`/api/ProblemNodes/edit/${encodeURIComponent(id)}?userId=${encodeURIComponent(userId)}`, { method: "POST", body: formData }),
    /** DELETE /api/ProblemNodes/{id}?userId=... */
    delete: (id: string, userId: string) =>
      fetchApi(`/api/ProblemNodes/${encodeURIComponent(id)}?userId=${encodeURIComponent(userId)}`, { method: "DELETE" }),
    /**
     * POST /api/ProblemNodes/ai-generate
     * userId is optional. When it is omitted the signed-in Global Admin is used,
     * so generation is attributed to a real wallet.
     */
    aiGenerate: (data: { topic: string; districtId: string; difficultyId: string; userId?: string }) => {
      const userId = data.userId?.trim();
      const qs = userId ? `?userId=${encodeURIComponent(userId)}` : "";
      return fetchApi(`/api/ProblemNodes/ai-generate${qs}`, {
        method: "POST",
        body: JSON.stringify(data),
      });
    },
  },
  employers: {
    /** POST /api/Employers/onboard — create employer account */
    onboard: (data: {
      firstName: string; lastName: string; email: string; password: string;
      confirmPassword: string; phoneNumber: string; companyName: string;
      companyLogoUrl: string; websiteUrl: string; aboutCompany: string;
      isEmployer?: boolean;
    }) => fetchApi("/api/Employers/onboard", { method: "POST", body: JSON.stringify(data) }),
    /** GET /api/Employers/my-profile */
    myProfile: () => fetchApi("/api/Employers/my-profile"),
    /** GET /api/Employers/my-company-profile */
    myCompanyProfile: () => fetchApi("/api/Employers/my-company-profile"),
    /** PUT /api/Employers/my-profile/update */
    updateProfile: (data: {
      companyName: string; companyEmail: string; companyPhoneNumber: string;
      companyLogoUrl: string; websiteUrl: string; aboutCompany: string;
    }) => fetchApi("/api/Employers/my-profile/update", { method: "PUT", body: JSON.stringify(data) }),
    updateCompanyProfile: (formData: FormData) =>
      fetchApi("/api/Employers/my-profile/update", { method: "PUT", body: formData }),
    /** POST /api/Employers/team/provision */
    provisionTeam: (data: { firstName: string; lastName: string; employeeEmail: string; profession: string }) =>
      fetchApi("/api/Employers/team/provision", { method: "POST", body: JSON.stringify(data) }),
    /** GET /api/Employers/team/members */
    teamMembers: () => fetchApi("/api/Employers/team/members"),
    /** GET /api/Employers/my-team-roster */
    myTeamRoster: () => fetchApi("/api/Employers/my-team-roster"),
    /** POST /api/Employers/team/private-challenges/create */
    createChallenge: (data: { challengeName: string; problemNodeId: string; endDate: string }) =>
      fetchApi("/api/Employers/team/private-challenges/create", { method: "POST", body: JSON.stringify(data) }),
    /** GET /api/Employers/team/private-challenges */
    listChallenges: () => fetchApi("/api/Employers/team/private-challenges"),
    /** GET /api/Employers/team/challenges/{assignmentId}/participants */
    challengeParticipants: (assignmentId: string) =>
      fetchApi(`/api/Employers/team/challenges/${encodeURIComponent(assignmentId)}/participants`),
    /** POST /api/Employers/candidates/assign-private-mission */
    assignMission: (data: { candidateEmail: string; firstName: string; lastName: string; problemNodeId: string }) =>
      fetchApi("/api/Employers/candidates/assign-private-mission", { method: "POST", body: JSON.stringify(data) }),
    /** GET /api/Employers/candidate/assessments */
    listAssessments: () => fetchApi("/api/Employers/candidate/assessments"),
    /** GET /api/Employers/team/analytics */
    teamAnalytics: () => fetchApi("/api/Employers/team/analytics"),
    /** GET /api/Employers/billing/current-month-seats */
    billingSeats: () => fetchApi("/api/Employers/billing/current-month-seats"),
    /** POST /api/Employers/team/{employeeUserId}/initialize-seat-payment */
    initializeSeatPayment: (employeeUserId: string) =>
      fetchApi(`/api/Employers/team/${encodeURIComponent(employeeUserId)}/initialize-seat-payment`, { method: "POST" }),
    admin: {
      /** GET /api/Employers/admin/all-employers?page=&pageSize= */
      allEmployers: (page = 1, pageSize = 15) =>
        fetchApi(`/api/Employers/admin/all-employers?page=${page}&pageSize=${pageSize}`),
      /** GET /api/Employers/admin/{employerId}/details */
      employerDetails: (employerId: string) =>
        fetchApi(`/api/Employers/admin/${encodeURIComponent(employerId)}/details`),
    },
  },
  forum: {
    /** GET /api/Forum/categories */
    getCategories: () => fetchApi("/api/Forum/categories"),
    /** GET /api/Forum/categories/{categoryId}/threads?page=&pageSize=&sortBy= */
    getThreads: (categoryId: string, page = 1, pageSize = 20, sortBy = "newest") =>
      fetchApi(
        `/api/Forum/categories/${encodeURIComponent(categoryId)}/threads?page=${page}&pageSize=${pageSize}&sortBy=${sortBy}`,
        { suppressUnauthorized: true }
      ),
    /** GET /api/Forum/threads/{threadId} — returns { threadDetails, replies } */
    getThread: (threadId: string) =>
      fetchApi(`/api/Forum/threads/${encodeURIComponent(threadId)}`, { suppressUnauthorized: true }),
    /** POST /api/Forum/threads/create */
    createThread: (data: { categoryId: string; title: string; content: string; shareToFeed?: boolean }) =>
      fetchApi("/api/Forum/threads/create", { method: "POST", body: JSON.stringify(data) }),
    /** POST /api/Forum/threads/{threadId}/replies/create */
    createReply: (threadId: string, data: { content: string; shareToFeed?: boolean }) =>
      fetchApi(`/api/Forum/threads/${encodeURIComponent(threadId)}/replies/create`, {
        method: "POST",
        body: JSON.stringify(data),
      }),
    /** POST /api/Forum/categories/create */
    createCategory: (data: { Name: string; Description: string }) =>
      fetchApi("/api/Forum/categories/create", { method: "POST", body: JSON.stringify(data) }),
  },
  jobs: {
    /** GET /api/Jobs/candidates/explore?profession=&page=&pageSize= */
    exploreCandidates: (params: { profession?: string; page?: number; pageSize?: number } = {}) => {
      const q = new URLSearchParams();
      if (params.profession) q.set("profession", params.profession);
      q.set("page", String(params.page ?? 1));
      q.set("pageSize", String(params.pageSize ?? 20));
      return fetchApi(`/api/Jobs/candidates/explore?${q.toString()}`);
    },
    /** GET /api/Jobs/candidates/{userId}/dossier */
    candidateDossier: (userId: string) =>
      fetchApi(`/api/Jobs/candidates/${encodeURIComponent(userId)}/dossier`),
    /** GET /api/Jobs/candidates/saved */
    savedCandidates: () => fetchApi("/api/Jobs/candidates/saved"),
    /** POST /api/Jobs/candidates/save — body: SaveCandidateRequest */
    saveCandidate: (data: SaveCandidateRequest) =>
      fetchApi("/api/Jobs/candidates/save", { method: "POST", body: JSON.stringify(data) }),
    /** POST /api/Jobs/jobs/create — body: CreateJobRequest */
    createJob: (data: CreateJobRequest) =>
      fetchApi("/api/Jobs/jobs/create", { method: "POST", body: JSON.stringify(data) }),
    /** GET /api/Jobs/my-postings */
    myPostings: () => fetchApi("/api/Jobs/my-postings"),
    /** GET /api/Jobs/jobs/{jobpostingId}/applicants */
    postingApplicants: (jobPostingId: string) =>
      fetchApi(`/api/Jobs/jobs/${encodeURIComponent(jobPostingId)}/applicants`),
    /** GET /api/Jobs/feed?page=&pageSize= */
    feed: (page = 1, pageSize = 10, opts: { public?: boolean } = {}) =>
      fetchApi(`/api/Jobs/feed?page=${page}&pageSize=${pageSize}`, { skipAuth: opts.public, suppressUnauthorized: opts.public }),
    /** GET /api/Jobs/{jobId}/details */
    details: (jobId: string, opts: { public?: boolean } = {}) =>
      fetchApi(`/api/Jobs/${encodeURIComponent(jobId)}/details`, { skipAuth: opts.public, suppressUnauthorized: opts.public }),
    /** GET /api/Jobs/my-jobs/{jobId} */
    myJob: (jobId: string) =>
      fetchApi(`/api/Jobs/my-jobs/${encodeURIComponent(jobId)}`),
    /** PUT /api/Jobs/my-jobs/{jobId}/update */
    updateJob: (jobId: string, data: UpdateJobRequest) =>
      fetchApi(`/api/Jobs/my-jobs/${encodeURIComponent(jobId)}/update`, { method: "PUT", body: JSON.stringify(data) }),
    /** PATCH /api/Jobs/my-jobs/{jobId}/status?newStatus= */
    updateJobStatus: (jobId: string, isActive: boolean) =>
      fetchApi(
        `/api/Jobs/my-jobs/${encodeURIComponent(jobId)}/status?newStatus=${encodeURIComponent(String(isActive))}`,
        { method: "PATCH" }
      ),
    /** POST /api/Jobs/{jobId}/apply */
    apply: (jobId: string) =>
      fetchApi(`/api/Jobs/${encodeURIComponent(jobId)}/apply`, { method: "POST" }),
    /** GET /api/Jobs/my-applications */
    myApplications: () => fetchApi("/api/Jobs/my-applications"),
    /** GET /api/Jobs/{jobPostingId}/suggest-applicants */
    suggestApplicants: (jobPostingId: string) =>
      fetchApi(`/api/Jobs/${encodeURIComponent(jobPostingId)}/suggest-applicants`),
    /** GET /api/Jobs/postings/{jobId}/applications */
    applications: (jobId: string) =>
      fetchApi(`/api/Jobs/postings/${encodeURIComponent(jobId)}/applications`),
    /** POST /api/Jobs/applications/{applicationId}/update-status — body: UpdateStatusRequest */
    updateApplicationStatus: (applicationId: string, data: UpdateStatusRequest) =>
      fetchApi(`/api/Jobs/applications/${encodeURIComponent(applicationId)}/update-status`, {
        method: "POST",
        body: JSON.stringify(data),
      }),
  },
};
