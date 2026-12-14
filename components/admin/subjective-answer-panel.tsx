"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  ChevronDown,
  FileText,
  Loader2,
  MapPin,
  Maximize2,
  RotateCcw,
  RotateCw,
  Sparkles,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import type { SubjectiveReviewBundle } from "@/lib/services/subjective-review-bundle.service";

/**
 * AI-01I B2 — teacher-facing answer evidence.
 *
 * All extracted text is rendered as React children, so it is escaped. The
 * component never uses dangerouslySetInnerHTML: extracted handwriting is
 * untrusted content.
 */

type Bundle = SubjectiveReviewBundle;

interface SubjectiveAnswerPanelProps {
  bundle: Bundle;
}

interface SerPayload {
  plainText?: string;
  markdown?: string;
  overallConfidence?: number;
  pages?: Array<{ pageNumber: number; blocks: Array<{ text: string; confidence: number }> }>;
}

function mappingBadge(status: string | undefined) {
  if (status === "MATCHED") return <Badge variant="success">Mapping matched</Badge>;
  if (status === "AMBIGUOUS") return <Badge variant="warning">Mapping ambiguous</Badge>;
  if (status === "UNMATCHED") return <Badge variant="danger">Mapping unmatched</Badge>;
  return <Badge variant="outline">Mapping unknown</Badge>;
}

export function SubjectiveAnswerPanel({ bundle }: SubjectiveAnswerPanelProps) {
  const { submission, document, mapping, evaluation, currentExtractionId } = bundle;
  const isHandwritten = submission.submissionFormat === "HANDWRITTEN_DOCUMENT";

  const [ser, setSer] = useState<SerPayload | null>(null);
  const [isLoadingSer, setIsLoadingSer] = useState(false);
  const [serError, setSerError] = useState<string | null>(null);

  const [rotationDeg, setRotationDeg] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [imgLoaded, setImgLoaded] = useState(false);
  const [imgError, setImgError] = useState(false);

  const isImageDocument = Boolean(document?.mimeType?.startsWith("image/"));
  const documentUrl = document ? `/api/documents/${document.id}` : null;

  const rotateRight = () => setRotationDeg((r) => (r + 90) % 360);
  const zoomIn = () => setZoom((z) => Math.min(2.5, Number((z + 0.25).toFixed(2))));
  const zoomOut = () => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))));
  const resetView = () => {
    setRotationDeg(0);
    setZoom(1);
  };

  // Loaded on demand so the modal stays light on mobile.
  async function loadExtraction() {
    if (ser || isLoadingSer) return;
    setIsLoadingSer(true);
    setSerError(null);
    try {
      const res = await fetch(`/api/documents/${currentExtractionId}/extraction`);
      const data = await res.json();
      if (!res.ok || !data.success) {
        setSerError(data?.error || "Could not load the extracted text.");
        return;
      }
      setSer(data.extraction as SerPayload);
    } catch {
      setSerError("Could not load the extracted text.");
    } finally {
      setIsLoadingSer(false);
    }
  }

  return (
    <div className="space-y-4">
      {isHandwritten ? (
        <section className="space-y-3">
          <h4 className="text-body-sm font-bold uppercase tracking-wider text-ink-700">
            Handwritten submission
          </h4>

          {document ? (
            <div className="space-y-2.5">
              <div className="rounded-control border-2 border-ink-200 bg-surface-sunken p-3 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3">
                <FileText className="h-5 w-5 text-brand-600 shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="text-body font-semibold text-ink-900 truncate">
                    {document.originalFilename}
                  </p>
                  <p className="text-body-sm text-ink-500">
                    {document.mimeType} · {document.pageCount} page
                    {document.pageCount === 1 ? "" : "s"}
                  </p>
                </div>
                <a
                  href={`/api/documents/${document.id}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex h-11 items-center justify-center rounded-control border-2 border-brand-200 bg-surface-raised px-3 text-body-sm font-bold text-brand-700 hover:bg-brand-50"
                >
                  Open original
                </a>
              </div>

              {isImageDocument && documentUrl ? (
                <div className="rounded-control border-2 border-ink-200 bg-surface-raised overflow-hidden">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink-200 bg-surface-sunken px-3 py-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={rotateRight}
                        className="min-h-[44px]"
                        aria-label="Rotate image right 90 degrees"
                      >
                        <RotateCw className="h-4 w-4 mr-1.5" />
                        Rotate 90°
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={zoomOut}
                        disabled={zoom <= 0.5}
                        className="min-h-[44px]"
                        aria-label="Zoom out"
                      >
                        <ZoomOut className="h-4 w-4" />
                      </Button>
                      <span className="px-1.5 text-label font-semibold tabular-nums text-ink-700">
                        {Math.round(zoom * 100)}%
                      </span>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={zoomIn}
                        disabled={zoom >= 2.5}
                        className="min-h-[44px]"
                        aria-label="Zoom in"
                      >
                        <ZoomIn className="h-4 w-4" />
                      </Button>
                      {(rotationDeg !== 0 || zoom !== 1) && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={resetView}
                          className="min-h-[44px]"
                        >
                          <RotateCcw className="h-4 w-4 mr-1" />
                          Reset
                        </Button>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      {rotationDeg !== 0 && (
                        <Badge variant="outline" size="sm" className="tabular-nums">
                          {rotationDeg}°
                        </Badge>
                      )}
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => setIsFullscreen(true)}
                        className="min-h-[44px]"
                      >
                        <Maximize2 className="h-4 w-4 mr-1.5" />
                        Fullscreen
                      </Button>
                    </div>
                  </div>

                  <div className="relative flex min-h-[260px] max-h-[420px] items-center justify-center overflow-auto bg-surface-page p-4">
                    {!imgLoaded && !imgError && (
                      <p className="inline-flex items-center text-body-sm text-ink-500">
                        <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                        Loading answer image…
                      </p>
                    )}
                    {imgError ? (
                      <p className="rounded-base bg-warning-bg px-3 py-2 text-body-sm text-warning-fg">
                        Could not render inline preview. Use &ldquo;Open original&rdquo; above.
                      </p>
                    ) : (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={documentUrl}
                        alt={`Handwritten answer: ${document.originalFilename}`}
                        onLoad={() => setImgLoaded(true)}
                        onError={() => setImgError(true)}
                        style={{
                          transform: `rotate(${rotationDeg}deg) scale(${zoom})`,
                          transformOrigin: "center center",
                        }}
                        className={`max-h-[360px] w-auto rounded-base border border-ink-200 object-contain transition-transform duration-fast ease-base select-none ${
                          imgLoaded ? "opacity-100" : "opacity-0 absolute"
                        }`}
                      />
                    )}
                  </div>
                </div>
              ) : null}
            </div>
          ) : (
            <p className="text-body-sm text-ink-500">No document has been uploaded for this answer.</p>
          )}

          <p className="text-body-sm text-ink-500">
            {isImageDocument
              ? "Use Rotate 90° or Zoom above to inspect sideways handwriting, or open the original file in a new tab."
              : "The original file opens in a new tab. Page images are not available yet, so a multi-page document is viewed in the device's document viewer."}
          </p>

          <details
            className="rounded-control border-2 border-ink-200 bg-surface-raised"
            onToggle={(e) => {
              if ((e.target as HTMLDetailsElement).open) void loadExtraction();
            }}
          >
            <summary className="flex min-h-[44px] cursor-pointer items-center justify-between gap-2 px-3 py-2.5 text-body-sm font-bold text-ink-900">
              <span className="inline-flex items-center">
                <ChevronDown className="h-4 w-4 mr-2 text-ink-400" />
                Extracted text (machine transcription)
              </span>
              {evaluation?.legibility ? (
                <Badge variant={evaluation.legibility === "CLEAR" ? "success" : "warning"}>
                  {evaluation.legibility}
                </Badge>
              ) : null}
            </summary>
            <div className="border-t-2 border-ink-100 p-3 space-y-3">
              {isLoadingSer ? (
                <p className="inline-flex items-center text-body-sm text-ink-500">
                  <Loader2 className="h-3.5 w-3.5 mr-2 animate-spin" /> Loading extracted text…
                </p>
              ) : serError ? (
                <p className="text-body-sm text-danger-fg">{serError}</p>
              ) : ser ? (
                <>
                  {typeof ser.overallConfidence === "number" ? (
                    <p className="text-body-sm text-ink-500">
                      Overall extraction confidence: {(ser.overallConfidence * 100).toFixed(0)}%
                    </p>
                  ) : null}
                  {ser.markdown ? (
                    <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-base bg-surface-sunken p-3 text-body-sm text-ink-900 font-sans">
                      {ser.markdown}
                    </pre>
                  ) : (
                    <p className="whitespace-pre-wrap break-words text-body-sm text-ink-900">
                      {ser.plainText || "No text was extracted."}
                    </p>
                  )}
                </>
              ) : (
                <p className="text-body-sm text-ink-500">Expand to load the extracted text.</p>
              )}
            </div>
          </details>

          <details className="rounded-control border-2 border-ink-200 bg-surface-raised">
            <summary className="flex min-h-[44px] cursor-pointer items-center justify-between gap-2 px-3 py-2.5 text-body-sm font-bold text-ink-900">
              <span className="inline-flex items-center">
                <MapPin className="h-4 w-4 mr-2 text-ink-400" />
                Question matching
              </span>
              {mappingBadge(mapping?.status)}
            </summary>
            <div className="border-t-2 border-ink-100 p-3 space-y-2 text-body-sm text-ink-700">
              {mapping?.reason ? <p>{mapping.reason}</p> : <p className="text-ink-500">No mapping reason recorded.</p>}
              {mapping?.status !== "MATCHED" ? (
                <p className="inline-flex items-start gap-1.5 rounded-base bg-warning-bg p-2 text-warning-fg">
                  <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                  This answer is not matched to a question, so it cannot be reviewed until matching succeeds.
                </p>
              ) : null}
            </div>
          </details>
        </section>
      ) : (
        <section className="space-y-2">
          <h4 className="text-body-sm font-bold uppercase tracking-wider text-ink-700">Student answer</h4>
          <p className="whitespace-pre-wrap break-words rounded-control border-2 border-ink-200 bg-surface-sunken p-3 text-body text-ink-900">
            {submission.typedContent?.trim() || "No answer text was recorded."}
          </p>
        </section>
      )}

      <details className="rounded-control border-2 border-ink-200 bg-surface-raised">
        <summary className="flex min-h-[44px] cursor-pointer items-center gap-2 px-3 py-2.5 text-body-sm font-bold text-ink-900">
          <Sparkles className="h-4 w-4 text-ink-400" />
          Technical provenance
        </summary>
        <dl className="space-y-1 border-t-2 border-ink-100 p-3 text-body-sm text-ink-500">
          <div className="flex gap-2">
            <dt className="font-semibold">Submission format</dt>
            <dd>{submission.submissionFormat}</dd>
          </div>
          <div className="flex gap-2">
            <dt className="font-semibold">Current extraction</dt>
            <dd className="break-all font-mono">{currentExtractionId || "—"}</dd>
          </div>
          {evaluation ? (
            <div className="flex gap-2">
              <dt className="font-semibold">Prompt version</dt>
              <dd>{evaluation.promptVersion}</dd>
            </div>
          ) : null}
        </dl>
      </details>

      {isImageDocument && document && documentUrl ? (
        <Modal
          isOpen={isFullscreen}
          onClose={() => setIsFullscreen(false)}
          size="lg"
          title={document.originalFilename}
          description={`Rotation ${rotationDeg}° · Zoom ${Math.round(zoom * 100)}%`}
        >
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-ink-200 bg-surface-sunken p-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={rotateRight}
                  className="min-h-[44px]"
                >
                  <RotateCw className="h-4 w-4 mr-1.5" />
                  Rotate 90°
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={zoomOut}
                  disabled={zoom <= 0.5}
                  className="min-h-[44px]"
                  aria-label="Zoom out"
                >
                  <ZoomOut className="h-4 w-4" />
                </Button>
                <span className="px-1.5 text-label font-semibold tabular-nums text-ink-700">
                  {Math.round(zoom * 100)}%
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={zoomIn}
                  disabled={zoom >= 2.5}
                  className="min-h-[44px]"
                  aria-label="Zoom in"
                >
                  <ZoomIn className="h-4 w-4" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={resetView}
                  className="min-h-[44px]"
                >
                  <RotateCcw className="h-4 w-4 mr-1" />
                  Reset
                </Button>
              </div>
              <a
                href={documentUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-[44px] items-center justify-center rounded-control border border-brand-200 bg-surface-raised px-3 text-body-sm font-bold text-brand-700 hover:bg-brand-50"
              >
                Open original
              </a>
            </div>

            <div className="flex min-h-[55vh] max-h-[68vh] items-center justify-center overflow-auto rounded-control border border-ink-200 bg-surface-page p-6">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={documentUrl}
                alt={`Fullscreen handwritten answer: ${document.originalFilename}`}
                style={{
                  transform: `rotate(${rotationDeg}deg) scale(${zoom})`,
                  transformOrigin: "center center",
                }}
                className="max-h-[58vh] w-auto object-contain transition-transform duration-fast ease-base select-none"
              />
            </div>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
