"use client";

import { Box, FileSpreadsheet, FileText, Trash2, UploadCloud } from "lucide-react";
import { useRef, useState, type DragEvent } from "react";
import { Button } from "@/ui/controls";
import type { WorkspaceFile } from "@/workspace/state";
import type { Workspace } from "./use-workspace";

const ACCEPTED = [".pdf", ".jpg", ".jpeg", ".png", ".webp", ".csv", ".xlsx", ".glb", ".gltf"];
const PARALLEL_UPLOADS = 3;

type Upload = {
  id: string;
  file: File;
  progress: number;
  status: "waiting" | "uploading" | "failed";
  message?: string;
  retryable?: boolean;
};

function send(projectId: string, file: File, onProgress: (value: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("POST", `/api/projects/${projectId}/assets`);
    request.responseType = "json";
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };
    request.onload = () => {
      const payload = request.response as { ok?: boolean; message?: string } | null;
      if (payload?.ok) {
        resolve();
      } else {
        reject(new Error(payload?.message ?? "The file was not saved."));
      }
    };
    request.onerror = () => reject(new Error("The upload was interrupted."));
    const body = new FormData();
    body.set("file", file);
    request.send(body);
  });
}

function fileSize(bytes: number): string {
  return bytes >= 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function FileIcon({ file }: { file: WorkspaceFile }) {
  const Icon =
    file.mimeType === "application/pdf" ? FileText : file.mimeType.startsWith("model/") ? Box : FileSpreadsheet;
  return (
    <span className="flex h-12 w-16 shrink-0 items-center justify-center overflow-hidden rounded-sm bg-stone/60 text-muted">
      {file.mimeType.startsWith("image/") ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`/api/assets/${file.id}?size=thumbnail`} alt="" className="h-full w-full object-cover" />
      ) : (
        <Icon size={20} aria-hidden />
      )}
    </span>
  );
}

export function UploadStep({ api, onGenerate }: { api: Workspace; onGenerate: () => void }) {
  const { workspace } = api;
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [dragging, setDragging] = useState(false);

  const files = workspace?.files ?? [];
  const uploading = uploads.some((item) => item.status !== "failed");
  const running = workspace?.job?.status === "running";
  const hasMaterial = files.some(
    (file) => file.mimeType === "application/pdf" || file.mimeType.startsWith("image/"),
  );

  function patch(id: string, change: Partial<Upload>) {
    setUploads((current) => current.map((item) => (item.id === id ? { ...item, ...change } : item)));
  }

  async function process(batch: Upload[]) {
    let projectId: string;
    try {
      projectId = await api.ensureProject();
    } catch (error) {
      const message = error instanceof Error ? error.message : "The showroom could not be started.";
      batch.forEach((item) => patch(item.id, { status: "failed", message, retryable: true }));
      return;
    }
    const waiting = [...batch];
    const worker = async () => {
      for (let item = waiting.shift(); item; item = waiting.shift()) {
        const { id, file } = item;
        patch(id, { status: "uploading", progress: 0, message: undefined });
        try {
          await send(projectId, file, (progress) => patch(id, { progress }));
          await api.refresh(projectId);
          setUploads((current) => current.filter((entry) => entry.id !== id));
        } catch (error) {
          patch(id, {
            status: "failed",
            message: error instanceof Error ? error.message : "The file was not saved.",
            retryable: true,
          });
        }
      }
    };
    await Promise.all(Array.from({ length: PARALLEL_UPLOADS }, worker));
  }

  function add(list: FileList) {
    const batch = [...list].map((file): Upload => {
      const accepted = ACCEPTED.some((extension) => file.name.toLowerCase().endsWith(extension));
      return {
        id: crypto.randomUUID(),
        file,
        progress: 0,
        status: accepted ? "waiting" : "failed",
        message: accepted ? undefined : "This file type cannot be used. Add a PDF, JPG, PNG, WebP, CSV, Excel, GLB or glTF file.",
      };
    });
    setUploads((current) => [...current, ...batch]);
    const ready = batch.filter((item) => item.status === "waiting");
    if (ready.length > 0) {
      void process(ready);
    }
  }

  function onDrop(event: DragEvent) {
    event.preventDefault();
    setDragging(false);
    if (event.dataTransfer.files.length > 0) {
      add(event.dataTransfer.files);
    }
  }

  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-10 md:px-8 md:py-14">
      <h1 className="font-serif text-4xl md:text-5xl">Upload your property materials</h1>
      <p className="mt-4 max-w-xl text-base leading-7 text-muted">
        A brochure is enough to start. Renders, floor plans, a price list, 360° panoramas and a 3D
        model make the showroom richer.
      </p>

      <div
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={`mt-8 flex flex-col items-center rounded-sm border border-dashed px-6 py-12 text-center transition-colors ${
          dragging ? "border-accent bg-accent/8" : "border-ink/30 bg-paper-strong"
        }`}
      >
        <UploadCloud size={28} strokeWidth={1.4} className="text-accent" aria-hidden />
        <p className="mt-4 text-base">Drop your files here</p>
        <p className="mt-1 text-sm text-muted">PDF, JPG, PNG, WebP, CSV, Excel, GLB or glTF. PDFs up to 100 MB, 3D models up to 80 MB.</p>
        <Button variant="secondary" className="mt-5" onClick={() => inputRef.current?.click()}>
          Choose files
        </Button>
        <input
          ref={inputRef}
          type="file"
          aria-label="Property files"
          accept={ACCEPTED.join(",")}
          multiple
          className="hidden"
          onChange={(event) => {
            if (event.target.files) {
              add(event.target.files);
              event.target.value = "";
            }
          }}
        />
      </div>

      {files.length + uploads.length > 0 ? (
        <ul aria-label="Files" className="mt-6 divide-y divide-line border-y border-line">
          {files.map((file) => (
            <li key={file.id} className="flex items-center gap-4 py-3">
              <FileIcon file={file} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm">{file.originalFilename}</p>
                <p className="text-xs text-muted">{fileSize(file.byteSize)}</p>
              </div>
              <button
                type="button"
                disabled={running}
                onClick={() => void api.removeFile(file.id)}
                aria-label={`Remove ${file.originalFilename}`}
                className="p-2 text-muted hover:text-danger disabled:opacity-40"
              >
                <Trash2 size={16} />
              </button>
            </li>
          ))}
          {uploads.map((item) => (
            <li key={item.id} className="py-3">
              <div className="flex items-center gap-4">
                <p className="min-w-0 flex-1 truncate text-sm">{item.file.name}</p>
                {item.status === "failed" ? (
                  <>
                    {item.retryable ? (
                      <Button variant="secondary" size="small" onClick={() => void process([item])}>
                        Retry
                      </Button>
                    ) : null}
                    <Button
                      variant="quiet"
                      size="small"
                      onClick={() => setUploads((current) => current.filter((entry) => entry.id !== item.id))}
                    >
                      Dismiss
                    </Button>
                  </>
                ) : (
                  <span className="text-xs text-muted">
                    {item.status === "waiting" ? "Waiting" : `${item.progress}%`}
                  </span>
                )}
              </div>
              {item.status === "failed" ? (
                <p role="alert" className="mt-1 text-sm text-danger">
                  {item.message}
                </p>
              ) : (
                <div className="mt-2 h-0.5 bg-stone">
                  <div className="h-0.5 bg-accent transition-[width]" style={{ width: `${item.progress}%` }} />
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : null}

      <div className="mt-8 flex flex-wrap items-center gap-4">
        <Button disabled={!hasMaterial || uploading || running || api.saving} onClick={onGenerate}>
          {workspace?.model ? "Update showroom" : "Generate showroom"}
        </Button>
        {files.length > 0 && !hasMaterial ? (
          <p className="text-sm text-muted">Add a brochure or at least one image to continue.</p>
        ) : workspace?.model ? (
          <p className="text-sm text-muted">Your edits are kept when the showroom is updated.</p>
        ) : null}
      </div>
    </main>
  );
}
