"use client";

import { useRef, useState, type DragEvent } from "react";
import type { AssetRecord } from "@/domain/project";

const ACCEPT = ".pdf,.jpg,.jpeg,.png,.webp,.csv,.xlsx,.glb,.gltf";

type UploadItem = {
  id: string;
  file: File;
  progress: number;
  status: "queued" | "uploading" | "saved" | "error";
  message?: string;
};

function uploadWithProgress(
  projectId: string,
  file: File,
  onProgress: (value: number) => void,
): Promise<AssetRecord> {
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
      const payload = request.response as { ok?: boolean; message?: string; asset?: AssetRecord } | null;
      if (request.status >= 200 && request.status < 300 && payload?.ok && payload.asset) {
        resolve(payload.asset);
        return;
      }
      reject(new Error(payload?.message ?? "The file was not saved."));
    };
    request.onerror = () => reject(new Error("The upload was interrupted. You can retry this file."));
    const body = new FormData();
    body.set("file", file);
    request.send(body);
  });
}

export function UploadPanel({
  projectId,
  initialAssets,
}: {
  projectId: string;
  initialAssets: AssetRecord[];
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [assets, setAssets] = useState(initialAssets);
  const [items, setItems] = useState<UploadItem[]>([]);
  const [dragging, setDragging] = useState(false);

  async function startUpload(item: UploadItem) {
    setItems((current) =>
      current.map((row) =>
        row.id === item.id ? { ...row, status: "uploading", progress: 0, message: undefined } : row,
      ),
    );
    try {
      const asset = await uploadWithProgress(projectId, item.file, (progress) => {
        setItems((current) =>
          current.map((row) => (row.id === item.id ? { ...row, progress } : row)),
        );
      });
      setAssets((current) => [asset, ...current.filter((row) => row.id !== asset.id)]);
      setItems((current) =>
        current.map((row) =>
          row.id === item.id ? { ...row, status: "saved", progress: 100 } : row,
        ),
      );
    } catch (error) {
      setItems((current) =>
        current.map((row) =>
          row.id === item.id
            ? {
                ...row,
                status: "error",
                message: error instanceof Error ? error.message : "The file was not saved.",
              }
            : row,
        ),
      );
    }
  }

  function enqueue(files: FileList | File[]) {
    const next = [...files].map((file) => ({
      id: `${file.name}-${file.size}-${crypto.randomUUID()}`,
      file,
      progress: 0,
      status: "queued" as const,
    }));
    setItems((current) => [...next, ...current]);
    for (const item of next) {
      void startUpload(item);
    }
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    if (event.dataTransfer.files.length > 0) {
      enqueue(event.dataTransfer.files);
    }
  }

  return (
    <section className="mt-10">
      <h2 className="font-serif text-3xl">Property materials</h2>
      <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">
        Upload PDF brochures, JPG, PNG or WebP images, floor plans, CSV or XLSX inventory,
        logos, panoramas, and GLB or glTF models. Originals are stored privately for this
        workspace.
      </p>
      <div
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={`mt-5 border border-dashed px-6 py-10 text-center ${
          dragging ? "border-copper bg-paper-strong" : "border-[var(--line)]"
        }`}
      >
        <p className="text-sm text-muted">Drop files here, or choose them from your device.</p>
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="mt-4 border border-[var(--line)] px-4 py-2 text-xs tracking-[0.16em] uppercase"
        >
          Choose files
        </button>
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPT}
          multiple
          className="hidden"
          onChange={(event) => {
            if (event.target.files) {
              enqueue(event.target.files);
              event.target.value = "";
            }
          }}
        />
      </div>

      {items.length > 0 ? (
        <ul className="mt-5 space-y-3">
          {items.map((item) => (
            <li key={item.id} className="border border-[var(--line)] px-4 py-3">
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm">{item.file.name}</p>
                <p className="text-xs tracking-[0.14em] text-muted uppercase">{item.status}</p>
              </div>
              <div className="mt-2 h-1 bg-stone">
                <div className="h-1 bg-copper" style={{ width: `${item.progress}%` }} />
              </div>
              {item.status === "error" ? (
                <div className="mt-2 flex items-center justify-between gap-3">
                  <p className="text-sm text-copper">{item.message}</p>
                  <button
                    type="button"
                    onClick={() => startUpload(item)}
                    className="text-xs tracking-[0.14em] uppercase"
                  >
                    Retry
                  </button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}

      <ul className="mt-8 space-y-2">
        {assets.map((asset) => (
          <li key={asset.id} className="flex items-center justify-between gap-3 border-b border-[var(--line)] py-2 text-sm">
            <span>{asset.originalFilename}</span>
            <a href={`/api/assets/${asset.id}`} className="text-muted">
              Open original
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
