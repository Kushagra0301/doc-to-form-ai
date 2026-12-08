"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, ApiError } from "@/lib/api";

// One place for query keys, so every screen that shows documents or forms shares the same cache.
export const keys = {
  documents: ["documents"] as const,
  forms: ["forms"] as const,
};

export const useDocuments = () => useQuery({ queryKey: keys.documents, queryFn: api.listDocuments });
export const useForms = () => useQuery({ queryKey: keys.forms, queryFn: api.listForms });

function errorText(e: unknown) {
  return e instanceof ApiError ? (e.detail ?? e.message) : "Something went wrong. Try again.";
}

// Deleting a document also clears its link on forms, so both lists are refreshed.
export function useDeleteItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ kind, id }: { kind: "document" | "form"; id: string; name: string }) =>
      kind === "document" ? api.deleteDocument(id) : api.deleteForm(id),
    onSuccess: (_, v) => {
      toast.success(`Deleted ${v.name}`);
      qc.invalidateQueries({ queryKey: keys.documents });
      qc.invalidateQueries({ queryKey: keys.forms });
    },
    onError: (e) => toast.error("Couldn't delete", { description: errorText(e) }),
  });
}

export const useDocument = (id: string) =>
  useQuery({ queryKey: [...keys.documents, id], queryFn: () => api.getDocument(id) });

// Signed links to an original file last 10 minutes; get a fresh one every 8 so an open page keeps working.
export const useFileLink = (id: string | undefined, download = false) =>
  useQuery({
    queryKey: ["file-link", id, download],
    queryFn: () => api.documentFileLink(id!, download),
    enabled: !!id,
    staleTime: 8 * 60_000,
    refetchInterval: 8 * 60_000,
  });

// Asked again when the tab comes back into focus, so a role the owner changed meanwhile shows up.
export const useForm = (id: string) =>
  useQuery({ queryKey: [...keys.forms, id], queryFn: () => api.getForm(id), refetchOnWindowFocus: true });

export { errorText };
