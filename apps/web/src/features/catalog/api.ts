import {
  CatalogImportPreview,
  CatalogImportResult,
  CatalogType,
  CatalogTypeList,
  ComponentList,
  ComponentListItem,
  type CatalogImportSelection,
  type CatalogTypeKind,
  type ComponentInput,
  type CreateCatalogTypeInput,
  type UpdateCatalogTypeInput,
} from "@cabinet-planner/shared";
import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";

export const componentsQuery = queryOptions({
  queryKey: ["components"],
  queryFn: () => api.get("/api/components", ComponentList),
});

/** Full type lists (inactive ones included) for managing them and for pickers. */
export const typesQuery = (kind: CatalogTypeKind) =>
  queryOptions({
    queryKey: ["types", kind],
    queryFn: () => api.get(`/api/types/${kind}`, CatalogTypeList),
  });

function useCatalogMutation<TInput, TResult>(mutationFn: (input: TInput) => Promise<TResult>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    // Types show "in use", openings show mounted parts: refresh everything that lists them.
    onSuccess: () =>
      Promise.all(
        [["components"], ["types"], ["cabinet-types"], ["cable-glands"], ["projects"]].map(
          (queryKey) => queryClient.invalidateQueries({ queryKey }),
        ),
      ),
  });
}

export const useSaveComponent = () =>
  useCatalogMutation(({ id, input }: { id?: number; input: ComponentInput }) =>
    id === undefined
      ? api.post("/api/components", input, ComponentListItem)
      : api.put(`/api/components/${id}`, input, ComponentListItem),
  );

export const useDeleteComponent = () =>
  useCatalogMutation((id: number) => api.delete(`/api/components/${id}`));

/** Uploads (File) or removes (null) a component's picture. */
export const useComponentImage = () =>
  useCatalogMutation(({ id, file }: { id: number; file: File | null }) =>
    file
      ? api.put(`/api/components/${id}/image`, file, ComponentListItem)
      : api.deleteWith(`/api/components/${id}/image`, ComponentListItem),
  );

export const useSaveType = (kind: CatalogTypeKind) =>
  useCatalogMutation(
    (args: { id: number; patch: UpdateCatalogTypeInput } | { input: CreateCatalogTypeInput }) =>
      "id" in args
        ? api.patch(`/api/types/${kind}/${args.id}`, args.patch, CatalogType)
        : api.post(`/api/types/${kind}`, args.input, CatalogType),
  );

export const useDeleteType = (kind: CatalogTypeKind) =>
  useCatalogMutation((id: number) => api.delete(`/api/types/${kind}/${id}`));

/** Downloads the whole catalog as a ZIP (a plain link: the browser saves the file). */
export const CATALOG_EXPORT_URL = "/api/catalog/export";

/**
 * Uploads a catalog ZIP and returns what importing it would do. Changes nothing yet. The file is
 * sent as application/zip whatever type the browser gave it (Windows says x-zip-compressed or
 * nothing at all).
 */
export const useImportPreview = () =>
  useMutation({
    mutationFn: (file: File) =>
      api.post(
        "/api/catalog/import/preview",
        new Blob([file], { type: "application/zip" }),
        CatalogImportPreview,
      ),
  });

/** Applies the ticked rows of a preview. */
export const useApplyImport = () =>
  useCatalogMutation(({ token, selection }: { token: string; selection: CatalogImportSelection }) =>
    api.post(`/api/catalog/import/${token}`, selection, CatalogImportResult),
  );
