"use client";

import React, { useState, useEffect } from "react";
import { LoadingState } from "@/components/ui/loading-state";
import { ErrorState } from "@/components/ui/error-state";
import {
  InstitutionalIntelligenceView,
  type AiUsageSummary,
  type OverviewOverviewData,
} from "@/components/admin/institutional-intelligence-view";
import type { StudentAttentionProfile } from "@/lib/services/analytics.service";
import { AdminPageHeader } from "@/components/admin/v3-ui";

export default function AdminAnalyticsPage() {
  const [data, setData] = useState<OverviewOverviewData | null>(null);
  const [attentionStudents, setAttentionStudents] = useState<StudentAttentionProfile[]>([]);
  const [aiUsage, setAiUsage] = useState<AiUsageSummary | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    async function loadAnalytics() {
      try {
        setIsLoading(true);
        const [ovRes, attRes, aiRes] = await Promise.all([
          fetch("/api/analytics/admin/overview"),
          fetch("/api/analytics/admin/needs-attention"),
          fetch("/api/admin/ai-usage"),
        ]);

        const ovData = await ovRes.json();
        const attData = await attRes.json();
        let aiJson: { success?: boolean; data?: AiUsageSummary } = {};
        try {
          aiJson = await aiRes.json();
        } catch {
          aiJson = {};
        }

        if (!ovRes.ok || !ovData.success) {
          throw new Error(ovData.error || "Could not load the analytics overview.");
        }

        setLoadError(null);
        setData(ovData.data);
        if (attData.success) setAttentionStudents(attData.students);
        if (aiJson.success && aiJson.data) setAiUsage(aiJson.data);
      } catch (err) {
        setLoadError(err instanceof Error ? err.message : "Could not load analytics.");
      } finally {
        setIsLoading(false);
      }
    }
    void loadAnalytics();
  }, [reloadNonce]);

  if (isLoading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <LoadingState label="Calculating academic analytics..." />
      </div>
    );
  }

  if (loadError || !data) {
    return (
      <ErrorState
        title="Could not load analytics"
        description={loadError || "The analytics overview did not return any data."}
        onRetry={() => {
          setIsLoading(true);
          setReloadNonce((n) => n + 1);
        }}
        retryLabel="Retry"
      />
    );
  }

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title="Analytics"
        subtitle="Institutional academic performance, learning mastery, engagement, and fee collections."
      />

      <InstitutionalIntelligenceView
        overviewData={data}
        attentionStudents={attentionStudents}
        aiUsage={aiUsage}
      />
    </div>
  );
}
