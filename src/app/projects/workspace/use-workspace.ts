"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Correction } from "@/generation/corrections";
import type { WorkspaceState } from "@/workspace/state";

type Payload = { ok: boolean; message?: string; workspace?: WorkspaceState };

async function request(url: string, method = "GET", body?: unknown): Promise<WorkspaceState> {
  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error("The connection was lost. Check your network and try again.");
  }
  const payload = (await response.json().catch(() => null)) as Payload | null;
  if (!payload?.ok || !payload.workspace) {
    throw new Error(payload?.message ?? "Something went wrong. Please try again.");
  }
  return payload.workspace;
}

const POLL_MS = 1000;

export function useWorkspace(initial: WorkspaceState | null) {
  const [workspace, setWorkspace] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(0);
  // Edits run one after another: each one is applied to the result of the last.
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  const run = useCallback((url: string, method: string, body?: unknown): Promise<boolean> => {
    const work = async () => {
      setPending((count) => count + 1);
      setError(null);
      try {
        setWorkspace(await request(url, method, body));
        return true;
      } catch (failure) {
        setError(failure instanceof Error ? failure.message : "Something went wrong.");
        return false;
      } finally {
        setPending((count) => count - 1);
      }
    };
    const result = queue.current.then(work);
    queue.current = result;
    return result;
  }, []);

  const id = workspace?.project.id;
  const base = `/api/projects/${id}`;
  const running = workspace?.job?.status === "running";

  useEffect(() => {
    if (!running) {
      return;
    }
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const next = await request(`/api/projects/${id}`);
        if (active) {
          setWorkspace(next);
        }
      } catch {
        // A missed update is retried on the next tick.
      }
      if (active) {
        timer = setTimeout(poll, POLL_MS);
      }
    };
    timer = setTimeout(poll, POLL_MS);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [id, running]);

  /** The project is created with the first file, so abandoned visits leave nothing behind. */
  const creation = useRef<Promise<string> | null>(null);
  const ensureProject = useCallback((): Promise<string> => {
    if (id) {
      return Promise.resolve(id);
    }
    // Files dropped while the project is being created must join the same one.
    creation.current ??= request("/api/projects", "POST", {}).then(
      (created) => {
        setWorkspace(created);
        window.history.replaceState(null, "", `/projects/${created.project.id}?step=upload`);
        return created.project.id;
      },
      (failure: unknown) => {
        creation.current = null;
        throw failure;
      },
    );
    return creation.current;
  }, [id]);

  return {
    workspace,
    error,
    saving: pending > 0,
    ensureProject,
    refresh: (projectId: string) => run(`/api/projects/${projectId}`, "GET"),
    correct: (correction: Correction) => run(`${base}/corrections`, "POST", correction),
    removeFile: (assetId: string) => run(`${base}/assets/${assetId}`, "DELETE"),
    generate: () => run(`${base}/generate`, "POST"),
    publish: (version?: number) => run(`${base}/publish`, "POST", { version }),
    unpublish: () => run(`${base}/publish`, "DELETE"),
  };
}

export type Workspace = ReturnType<typeof useWorkspace>;
