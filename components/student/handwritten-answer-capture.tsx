"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Camera,
  CheckCircle2,
  Crop,
  ImagePlus,
  Loader2,
  RotateCw,
  Sparkles,
  SwitchCamera,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";

interface HandwrittenAnswerCaptureProps {
  attemptId: string;
  examQuestionId: string;
  initialUploadCount?: number;
}

interface CropRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

type DragHandle = "move" | "nw" | "ne" | "sw" | "se" | null;

const DEFAULT_CROP: CropRect = { x: 0.06, y: 0.08, w: 0.88, h: 0.84 };

export function HandwrittenAnswerCapture({
  attemptId,
  examQuestionId,
  initialUploadCount = 0,
}: HandwrittenAnswerCaptureProps) {
  const [cameraOpen, setCameraOpen] = useState(false);
  const [facingMode, setFacingMode] = useState<"environment" | "user">("environment");
  const [cameraError, setCameraError] = useState<string | null>(null);

  // Raw captured/selected dataURL before cropping
  const [sourceDataUrl, setSourceDataUrl] = useState<string | null>(null);
  const [rotationDeg, setRotationDeg] = useState(0);
  const [crop, setCrop] = useState<CropRect>(DEFAULT_CROP);
  const [dragHandle, setDragHandle] = useState<DragHandle>(null);
  const dragStartRef = useRef<{ px: number; py: number; crop: CropRect } | null>(null);

  const [uploading, setUploading] = useState(false);
  const [uploadCount, setUploadCount] = useState(initialUploadCount);
  const [statusMessage, setStatusMessage] = useState<string | null>(
    initialUploadCount > 0
      ? `Draft photo saved (${initialUploadCount}). Linked to this question for AI grading on submit.`
      : null
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [uploadedPreviewUrl, setUploadedPreviewUrl] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const cropBoxRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const nativeCaptureRef = useRef<HTMLInputElement | null>(null);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }, []);

  const startCamera = useCallback(
    async (mode: "environment" | "user") => {
      stopCamera();
      setCameraError(null);
      if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
        setCameraError("Browser camera stream unavailable. Use photo capture below.");
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: mode },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
          audio: false,
        });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
      } catch {
        setCameraError("Camera permission blocked or unavailable. You can use device capture or choose an image.");
      }
    },
    [stopCamera]
  );

  useEffect(() => {
    if (cameraOpen) {
      startCamera(facingMode);
    } else {
      stopCamera();
    }
    return () => stopCamera();
  }, [cameraOpen, facingMode, startCamera, stopCamera]);

  const handleCaptureFrame = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.92);
    setCameraOpen(false);
    setRotationDeg(0);
    setCrop(DEFAULT_CROP);
    setSourceDataUrl(dataUrl);
  };

  const handleFilePicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setRotationDeg(0);
        setCrop(DEFAULT_CROP);
        setSourceDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const onPointerDown = (handle: DragHandle, e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setDragHandle(handle);
    dragStartRef.current = { px: e.clientX, py: e.clientY, crop: { ...crop } };
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!dragHandle || !dragStartRef.current || !cropBoxRef.current) return;
    const rect = cropBoxRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const dx = (e.clientX - dragStartRef.current.px) / rect.width;
    const dy = (e.clientY - dragStartRef.current.py) / rect.height;
    const orig = dragStartRef.current.crop;
    const minSize = 0.14;

    let { x, y, w, h } = orig;
    if (dragHandle === "move") {
      x = Math.min(Math.max(0, orig.x + dx), 1 - orig.w);
      y = Math.min(Math.max(0, orig.y + dy), 1 - orig.h);
    } else if (dragHandle === "nw") {
      const nx = Math.min(Math.max(0, orig.x + dx), orig.x + orig.w - minSize);
      const ny = Math.min(Math.max(0, orig.y + dy), orig.y + orig.h - minSize);
      w = orig.x + orig.w - nx;
      h = orig.y + orig.h - ny;
      x = nx;
      y = ny;
    } else if (dragHandle === "ne") {
      const ny = Math.min(Math.max(0, orig.y + dy), orig.y + orig.h - minSize);
      w = Math.min(Math.max(minSize, orig.w + dx), 1 - orig.x);
      h = orig.y + orig.h - ny;
      y = ny;
    } else if (dragHandle === "sw") {
      const nx = Math.min(Math.max(0, orig.x + dx), orig.x + orig.w - minSize);
      w = orig.x + orig.w - nx;
      h = Math.min(Math.max(minSize, orig.h + dy), 1 - orig.y);
      x = nx;
    } else if (dragHandle === "se") {
      w = Math.min(Math.max(minSize, orig.w + dx), 1 - orig.x);
      h = Math.min(Math.max(minSize, orig.h + dy), 1 - orig.y);
    }
    setCrop({ x, y, w, h });
  };

  const onPointerUp = () => {
    setDragHandle(null);
    dragStartRef.current = null;
  };

  const handleCropAndUpload = async () => {
    if (!sourceDataUrl) return;
    setUploading(true);
    setErrorMessage(null);
    setStatusMessage("Cropping & uploading handwritten answer...");

    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const i = new Image();
        i.onload = () => resolve(i);
        i.onerror = reject;
        i.src = sourceDataUrl;
      });

      // Step 1: render rotated image onto temp canvas
      const rotCanvas = document.createElement("canvas");
      const swap = rotationDeg % 180 !== 0;
      rotCanvas.width = swap ? img.naturalHeight : img.naturalWidth;
      rotCanvas.height = swap ? img.naturalWidth : img.naturalHeight;
      const rCtx = rotCanvas.getContext("2d");
      if (!rCtx) throw new Error("Canvas context unavailable");
      rCtx.translate(rotCanvas.width / 2, rotCanvas.height / 2);
      rCtx.rotate((rotationDeg * Math.PI) / 180);
      rCtx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);

      // Step 2: slice crop rectangle & cap longest edge to 1400px for WhatsApp-speed uploads
      const sx = Math.round(crop.x * rotCanvas.width);
      const sy = Math.round(crop.y * rotCanvas.height);
      const sw = Math.max(20, Math.round(crop.w * rotCanvas.width));
      const sh = Math.max(20, Math.round(crop.h * rotCanvas.height));

      const scale = Math.min(1, 1400 / Math.max(sw, sh));
      const outCanvas = document.createElement("canvas");
      outCanvas.width = Math.max(1, Math.round(sw * scale));
      outCanvas.height = Math.max(1, Math.round(sh * scale));
      const oCtx = outCanvas.getContext("2d");
      if (!oCtx) throw new Error("Output canvas unavailable");
      oCtx.drawImage(rotCanvas, sx, sy, sw, sh, 0, 0, outCanvas.width, outCanvas.height);

      const encodeCanvas = (mime: string, quality: number) =>
        new Promise<Blob | null>((resolve) => outCanvas.toBlob(resolve, mime, quality));

      let blob = await encodeCanvas("image/webp", 0.78);
      if (!blob || blob.type !== "image/webp") {
        const avifBlob = await encodeCanvas("image/avif", 0.68);
        if (avifBlob && avifBlob.type === "image/avif") {
          blob = avifBlob;
        } else {
          blob = await encodeCanvas("image/jpeg", 0.8);
        }
      }
      if (!blob) throw new Error("Failed to encode cropped image");

      const ext =
        blob.type === "image/webp" ? "webp" : blob.type === "image/avif" ? "avif" : "jpg";
      const croppedUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () =>
          typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("Preview failed"));
        reader.onerror = () => reject(new Error("Preview failed"));
        reader.readAsDataURL(blob);
      });

      const form = new FormData();
      form.append("file", new File([blob], `handwritten-answer.${ext}`, { type: blob.type }));

      const uploadRes = await fetch(
        `/api/student/attempts/${attemptId}/${examQuestionId}/upload`,
        { method: "POST", body: form }
      );
      const uploadJson = await uploadRes.json();
      if (!uploadRes.ok || !uploadJson.success) {
        throw new Error(uploadJson.error || "Upload failed");
      }

      setUploadedPreviewUrl(croppedUrl);
      setSourceDataUrl(null);
      setUploadCount((c) => c + 1);
      setStatusMessage("Draft photo saved to server. AI OCR & grading will run after you submit the exam.");
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to upload cropped photo");
      setStatusMessage(null);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="mt-3 rounded-xl border border-brand-200/70 bg-brand-50/40 p-3 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-ink-800">
          <Camera className="h-4 w-4 text-brand-500" />
          <span>Handwritten Answer Photo (Click, Crop & AI OCR)</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setCameraOpen(true)}
            disabled={uploading}
          >
            <Camera className="mr-1.5 h-3.5 w-3.5" />
            Take Photo
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
          >
            <ImagePlus className="mr-1.5 h-3.5 w-3.5" />
            Choose Image
          </Button>
        </div>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/avif"
        className="hidden"
        onChange={handleFilePicked}
      />
      <input
        ref={nativeCaptureRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={handleFilePicked}
      />

      {uploading && (
        <div className="flex items-center gap-2 text-xs text-brand-700">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          <span>{statusMessage || "Processing..."}</span>
        </div>
      )}

      {!uploading && statusMessage && (
        <div className="flex items-center gap-1.5 text-xs text-success-fg">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          <span>{statusMessage}</span>
        </div>
      )}

      {errorMessage && (
        <p className="text-xs text-danger-fg">{errorMessage}</p>
      )}

      {uploadedPreviewUrl && (
        <div className="flex flex-col sm:flex-row gap-3 rounded-lg border border-ink-200 bg-surface-raised p-2.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={uploadedPreviewUrl}
            alt="Cropped handwritten answer"
            className="h-24 w-auto rounded-md border border-ink-200 object-contain"
          />
          <div className="flex-1 space-y-1 text-xs">
            <div className="flex items-center gap-1 font-semibold text-brand-600">
              <Sparkles className="h-3.5 w-3.5" />
              <span>Draft Attached ({uploadCount})</span>
            </div>
            <p className="text-ink-600">
              Linked to this question. It stays saved as a draft until you submit your exam.
            </p>
          </div>
        </div>
      )}

      {/* In-Browser Live Camera Modal */}
      {cameraOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md">
          <div className="w-full max-w-lg rounded-2xl border border-white/20 bg-[#0d1022]/95 p-4 text-white shadow-2xl space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold">Capture Answer Photo</span>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setFacingMode((m) => (m === "environment" ? "user" : "environment"))}
                >
                  <SwitchCamera className="h-4 w-4" />
                </Button>
                <Button type="button" size="sm" variant="outline" onClick={() => setCameraOpen(false)}>
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </div>

            {cameraError ? (
              <div className="space-y-3 rounded-xl border border-amber-400/40 bg-amber-500/10 p-4 text-xs text-amber-200">
                <p>{cameraError}</p>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    setCameraOpen(false);
                    nativeCaptureRef.current?.click();
                  }}
                >
                  Open Device Camera / Picker
                </Button>
              </div>
            ) : (
              <div className="relative overflow-hidden rounded-xl bg-black aspect-[4/3]">
                <video ref={videoRef} playsInline muted className="h-full w-full object-cover" />
              </div>
            )}

            {!cameraError && (
              <div className="flex justify-center">
                <Button type="button" onClick={handleCaptureFrame} className="px-6">
                  <Camera className="mr-2 h-4 w-4" />
                  Click Picture
                </Button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Interactive Preview & Crop Modal */}
      {sourceDataUrl && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-md">
          <div className="w-full max-w-xl rounded-2xl border border-white/20 bg-zinc-950/95 p-4 text-white shadow-2xl space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Crop className="h-4 w-4 text-amber-400" />
                <span>Preview & Crop Answer</span>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setRotationDeg((r) => (r + 90) % 360)}
                >
                  <RotateCw className="mr-1 h-3.5 w-3.5" />
                  Rotate
                </Button>
                <Button type="button" size="sm" variant="outline" onClick={() => setCrop(DEFAULT_CROP)}>
                  Reset
                </Button>
                <Button type="button" size="sm" variant="outline" onClick={() => setSourceDataUrl(null)}>
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </div>

            <div
              ref={cropBoxRef}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              className="relative mx-auto max-h-[60vh] w-full overflow-hidden rounded-xl bg-black select-none touch-none"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={sourceDataUrl}
                alt="Preview to crop"
                className="mx-auto max-h-[60vh] w-full object-contain transition-transform"
                style={{ transform: `rotate(${rotationDeg}deg)` }}
                draggable={false}
              />

              {/* Interactive Crop Frame */}
              <div
                onPointerDown={(e) => onPointerDown("move", e)}
                style={{
                  left: `${crop.x * 100}%`,
                  top: `${crop.y * 100}%`,
                  width: `${crop.w * 100}%`,
                  height: `${crop.h * 100}%`,
                }}
                className="absolute cursor-move border-2 border-amber-400 bg-amber-500/10 shadow-[0_0_0_9999px_rgba(0,0,0,0.48)]"
              >
                <div
                  onPointerDown={(e) => onPointerDown("nw", e)}
                  className="absolute -left-2 -top-2 h-4 w-4 cursor-nwse-resize rounded-full border border-white bg-amber-500"
                />
                <div
                  onPointerDown={(e) => onPointerDown("ne", e)}
                  className="absolute -right-2 -top-2 h-4 w-4 cursor-nesw-resize rounded-full border border-white bg-amber-500"
                />
                <div
                  onPointerDown={(e) => onPointerDown("sw", e)}
                  className="absolute -bottom-2 -left-2 h-4 w-4 cursor-nesw-resize rounded-full border border-white bg-amber-500"
                />
                <div
                  onPointerDown={(e) => onPointerDown("se", e)}
                  className="absolute -bottom-2 -right-2 h-4 w-4 cursor-nwse-resize rounded-full border border-white bg-amber-500"
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setSourceDataUrl(null);
                  setCameraOpen(true);
                }}
              >
                Retake
              </Button>
              <Button type="button" onClick={handleCropAndUpload} disabled={uploading}>
                {uploading ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Uploading...
                  </>
                ) : (
                  "Crop & Send Answer"
                )}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
