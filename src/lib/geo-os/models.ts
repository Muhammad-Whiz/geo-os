import { z } from "zod";

// GEO-OS shared data models (Phase 1). These are the persisted shapes the
// Phase 2 foundation will store (workspace, project, dataset, layer), defined
// once here so API routes, the future store, and validation all agree.
// Persistence itself is deliberately out of this slice; the roadmap Phase 2
// acceptance criteria own the storage + migration drill.

export const layerSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(200),
  kind: z.enum(["vector", "raster", "tile", "service"]),
  sourceRef: z.string().min(1),
  crs: z.string().min(3),
  visible: z.boolean().default(true),
  opacity: z.number().min(0).max(1).default(1),
  createdAt: z.string().datetime().optional(),
});

export const datasetSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(200),
  format: z.enum(["GeoJSON", "CSV+coords", "Shapefile-zip", "GeoPackage", "COG", "KML"]),
  sizeBytes: z.number().int().nonnegative(),
  crs: z.string().min(3),
  provenance: z.string().default("unrecorded"),
  license: z.string().default("unrecorded"),
});

export const projectSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(200),
  workspaceId: z.string().min(1),
  layerIds: z.array(z.string()).default([]),
  createdAt: z.string().datetime().optional(),
});

export const workspaceSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(200),
  projectIds: z.array(z.string()).default([]),
  createdAt: z.string().datetime().optional(),
});

export type Layer = z.infer<typeof layerSchema>;
export type Dataset = z.infer<typeof datasetSchema>;
export type Project = z.infer<typeof projectSchema>;
export type Workspace = z.infer<typeof workspaceSchema>;
