/**
 * ai-quota.service.ts
 *
 * Phase AI-01K: AI Cost Accounting & Per-Student Quotas.
 * Stores configuration under SystemSetting key `AI_PRACTICE_QUOTA_CONFIG`
 * and computes token & cost analytics across `AIEvaluation` and `StudentTutorMessage`.
 */

import prisma from "@/lib/prisma";
import { logAudit } from "./audit.service";
import type { Prisma } from "@prisma/client";

export interface AiQuotaConfig {
  quotasEnabled: boolean;
  dailyTutorLimit: number;
  dailySyllabusUploadsLimit: number;
  monthlyBudgetUsd: number;
}

export const DEFAULT_AI_QUOTA_CONFIG: AiQuotaConfig = {
  quotasEnabled: true,
  dailyTutorLimit: 25,
  dailySyllabusUploadsLimit: 5,
  monthlyBudgetUsd: 25,
};

const QUOTA_SETTING_KEY = "AI_PRACTICE_QUOTA_CONFIG";

export async function getAiQuotaConfig(): Promise<AiQuotaConfig> {
  try {
    const setting = await prisma.systemSetting.findUnique({
      where: { key: QUOTA_SETTING_KEY },
    });
    const raw = (setting?.value as Partial<AiQuotaConfig> | null) ?? null;
    if (!raw) return { ...DEFAULT_AI_QUOTA_CONFIG };
    return {
      quotasEnabled: raw.quotasEnabled ?? DEFAULT_AI_QUOTA_CONFIG.quotasEnabled,
      dailyTutorLimit:
        typeof raw.dailyTutorLimit === "number" && raw.dailyTutorLimit > 0
          ? raw.dailyTutorLimit
          : DEFAULT_AI_QUOTA_CONFIG.dailyTutorLimit,
      dailySyllabusUploadsLimit:
        typeof raw.dailySyllabusUploadsLimit === "number" && raw.dailySyllabusUploadsLimit > 0
          ? raw.dailySyllabusUploadsLimit
          : DEFAULT_AI_QUOTA_CONFIG.dailySyllabusUploadsLimit,
      monthlyBudgetUsd:
        typeof raw.monthlyBudgetUsd === "number" && raw.monthlyBudgetUsd > 0
          ? raw.monthlyBudgetUsd
          : DEFAULT_AI_QUOTA_CONFIG.monthlyBudgetUsd,
    };
  } catch {
    return { ...DEFAULT_AI_QUOTA_CONFIG };
  }
}

export async function updateAiQuotaConfig(
  input: Partial<AiQuotaConfig>,
  actor: { userId: string; role: string },
  ipAddress?: string | null
): Promise<AiQuotaConfig> {
  const current = await getAiQuotaConfig();
  const next: AiQuotaConfig = {
    quotasEnabled:
      typeof input.quotasEnabled === "boolean" ? input.quotasEnabled : current.quotasEnabled,
    dailyTutorLimit:
      typeof input.dailyTutorLimit === "number" && input.dailyTutorLimit >= 1 && input.dailyTutorLimit <= 500
        ? Math.floor(input.dailyTutorLimit)
        : current.dailyTutorLimit,
    dailySyllabusUploadsLimit:
      typeof input.dailySyllabusUploadsLimit === "number" &&
      input.dailySyllabusUploadsLimit >= 1 &&
      input.dailySyllabusUploadsLimit <= 100
        ? Math.floor(input.dailySyllabusUploadsLimit)
        : current.dailySyllabusUploadsLimit,
    monthlyBudgetUsd:
      typeof input.monthlyBudgetUsd === "number" && input.monthlyBudgetUsd >= 1 && input.monthlyBudgetUsd <= 5000
        ? Number(input.monthlyBudgetUsd.toFixed(2))
        : current.monthlyBudgetUsd,
  };

  await prisma.systemSetting.upsert({
    where: { key: QUOTA_SETTING_KEY },
    update: { value: next as unknown as Prisma.InputJsonValue },
    create: {
      key: QUOTA_SETTING_KEY,
      value: next as unknown as Prisma.InputJsonValue,
      description: "Per-student AI daily quotas and monthly spend cap",
    },
  });

  await logAudit({
    actorId: actor.userId,
    actorRole: actor.role,
    action: "AI_QUOTA_CONFIG_UPDATED",
    entityType: "SystemSetting",
    entityId: QUOTA_SETTING_KEY,
    oldValue: current as unknown as Record<string, unknown>,
    newValue: next as unknown as Record<string, unknown>,
    ipAddress,
  });

  return next;
}

export interface StudentQuotaStatus {
  quotasEnabled: boolean;
  dailyTutorLimit: number;
  usedToday: number;
  remainingToday: number;
  dailySyllabusUploadsLimit: number;
  syllabusUsedToday: number;
}

export async function getStudentQuotaStatus(studentId: string): Promise<StudentQuotaStatus> {
  const config = await getAiQuotaConfig();
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);

  const [usedToday, syllabusUsedToday] = await Promise.all([
    prisma.studentTutorMessage.count({
      where: {
        studentId,
        role: "user",
        createdAt: { gte: startOfDay },
      },
    }),
    prisma.syllabusPlan.count({
      where: {
        studentId,
        createdAt: { gte: startOfDay },
      },
    }),
  ]);

  return {
    quotasEnabled: config.quotasEnabled,
    dailyTutorLimit: config.dailyTutorLimit,
    usedToday,
    remainingToday: config.quotasEnabled
      ? Math.max(0, config.dailyTutorLimit - usedToday)
      : config.dailyTutorLimit,
    dailySyllabusUploadsLimit: config.dailySyllabusUploadsLimit,
    syllabusUsedToday,
  };
}

export interface AdminAiUsageAnalytics {
  config: AiQuotaConfig;
  currentMonthSpendUsd: number;
  budgetUtilizationPercent: number;
  totalEvaluationCalls: number;
  totalEvaluationCostUsd: number;
  totalTutorMessages: number;
  totalTutorTokens: number;
  totalTutorCostUsd: number;
  totalSyllabusPlans: number;
  omnirouteConfigured: boolean;
}

export async function getAdminAiUsageAnalytics(): Promise<AdminAiUsageAnalytics> {
  const config = await getAiQuotaConfig();
  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);

  const [evalAgg, evalMonthAgg, tutorAgg, tutorMonthAgg, syllabusCount] = await Promise.all([
    prisma.aIEvaluation.aggregate({
      _count: { id: true },
      _sum: { estimatedCostUsd: true },
    }),
    prisma.aIEvaluation.aggregate({
      where: { createdAt: { gte: monthStart } },
      _sum: { estimatedCostUsd: true },
    }),
    prisma.studentTutorMessage.aggregate({
      where: { role: "assistant" },
      _count: { id: true },
      _sum: { totalTokens: true, estimatedCostUsd: true },
    }),
    prisma.studentTutorMessage.aggregate({
      where: { role: "assistant", createdAt: { gte: monthStart } },
      _sum: { estimatedCostUsd: true },
    }),
    prisma.syllabusPlan.count(),
  ]);

  const totalEvaluationCostUsd = Number((evalAgg._sum.estimatedCostUsd ?? 0).toFixed(4));
  const totalTutorCostUsd = Number((tutorAgg._sum.estimatedCostUsd ?? 0).toFixed(4));
  const currentMonthSpendUsd = Number(
    ((evalMonthAgg._sum.estimatedCostUsd ?? 0) + (tutorMonthAgg._sum.estimatedCostUsd ?? 0)).toFixed(4)
  );
  const budgetUtilizationPercent =
    config.monthlyBudgetUsd > 0
      ? Number(Math.min(100, (currentMonthSpendUsd / config.monthlyBudgetUsd) * 100).toFixed(1))
      : 0;

  return {
    config,
    currentMonthSpendUsd,
    budgetUtilizationPercent,
    totalEvaluationCalls: evalAgg._count.id,
    totalEvaluationCostUsd,
    totalTutorMessages: tutorAgg._count.id,
    totalTutorTokens: tutorAgg._sum.totalTokens ?? 0,
    totalTutorCostUsd,
    totalSyllabusPlans: syllabusCount,
    omnirouteConfigured: Boolean(process.env.OMNIROUTE_API_KEY && process.env.OMNIROUTE_BASE_URL),
  };
}
