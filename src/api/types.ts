/**
 * Shapes of joserver /api/planner (docs/planner-api-contract.md, v1 phase 1). Keep in step with the contract; the
 * backend is built against the same document. Everything API-specific lives in src/api so it is easy to adjust.
 */
import type { DesignMode, RoomType, StyleId } from "../design/styles";
import type { MeasurementKind, PlanGeometry } from "../geometry/types";

export type ProjectStatus = "DRAFT" | "PLANNING" | "PUBLISHED" | "IN_PROGRESS" | "CLOSED";
export type Standard = "BASIC" | "STANDARD" | "PREMIUM";
export type MeasurementSourceApi = "CUSTOMER" | "PROVIDER" | "AI_SUGGESTED" | "ROOMPLAN" | "ARCORE_GUIDED" | "MANUAL" | "LASER";
export type MeasurementStatusApi = "UNCONFIRMED" | "CUSTOMER_CONFIRMED" | "PRO_VERIFIED";
export type MediaStatus = "PENDING_UPLOAD" | "QUARANTINED" | "CLEAN" | "BLOCKED" | "FAILED";
export type MediaKind = "PHOTO" | "VIDEO";

export interface PlannerConfig {
  enabled: boolean;
  imageAnalysisEnabled: boolean;
  maxPhotoBytes: number;
  maxVideoBytes: number;
  maxMediaPerProject: number;
  mediaRetentionDays: number;
  /** Design studio switched on (absent on older servers = off). */
  designEnabled?: boolean;
  /** AI floor-plan import switched on. */
  planImportEnabled?: boolean;
  categories: { code: string; name: string; enabled: boolean; services: { code: string; name: string; estimate: { from: number; to: number } | null }[] }[];
}

export interface Measurement {
  id: string;
  kind: MeasurementKind;
  valueMm: number | null;
  widthMm: number | null;
  heightMm: number | null;
  label: string | null;
  source: MeasurementSourceApi;
  status: MeasurementStatusApi;
  uncertaintyMm?: number | null;
  createdAt: string;
}

export interface Room {
  id: string;
  name: string;
  floor: number | null;
  roomType: string | null;
  measurements: Measurement[];
  floorAreaM2: number | null;
  wallAreaM2: number | null;
  openingsAreaM2: number | null;
}

export interface Media {
  id: string;
  roomId: string | null;
  kind: MediaKind;
  contentType: string;
  bytes: number;
  status: MediaStatus;
  description: string | null;
  shareWithProviders: boolean;
  markup: unknown | null;
  url: string | null;
  thumbnailUrl: string | null;
  createdAt: string;
}

export interface Trade {
  id: string;
  serviceCode: string;
  categoryCode: string;
  title: string;
  description: string;
  answers: unknown;
  mediaIds: string[];
  source: "AI" | "CUSTOMER";
  selected: boolean;
  requiresAuthorisedProfessional: boolean;
  requestId: string | null;
  requestStatus: string | null;
  createdAt: string;
}

export interface Estimate {
  currency: "NOK";
  ranges: { serviceCode: string; from: number | null; to: number | null; basis: string }[];
  totalFrom: number | null;
  totalTo: number | null;
  assumptions: string[];
  uncertainty: "LOW" | "MEDIUM" | "HIGH";
  missingData: string[];
  indicative: true;
}

export interface ProjectFields {
  title: string;
  description?: string | null;
  postcode?: string | null;
  city?: string | null;
  addressLine?: string | null;
  budgetFromNok?: number | null;
  budgetToNok?: number | null;
  desiredStart?: string | null;
  standard?: Standard | null;
}

export interface ProjectSummary {
  id: string;
  reference: string;
  title: string;
  status: ProjectStatus;
  updatedAt: string;
  createdAt?: string;
  postcode?: string | null;
}

export interface Project {
  id: string;
  reference: string;
  title: string;
  description: string | null;
  postcode: string | null;
  city: string | null;
  addressLine: string | null;
  budgetFromNok: number | null;
  budgetToNok: number | null;
  desiredStart: string | null;
  standard: Standard | null;
  status: ProjectStatus;
  rowVersion: string | number;
  createdAt: string;
  updatedAt: string;
  rooms: Room[];
  media: Media[];
  trades: Trade[];
  estimate: Estimate | null;
}

export type AssistantAction =
  | { kind: "ask"; questions: string[] }
  | { kind: "propose_trades"; trades: { serviceCode: string; title: string; reason: string; requiresAuthorisedProfessional: boolean }[] }
  | { kind: "draft_description"; tradeId: string | null; text: string }
  | { kind: "suggest_measurement"; roomId: string | null; measurement: { kind: MeasurementKind; valueMm?: number; widthMm?: number; heightMm?: number }; reason: string }
  | { kind: "estimate"; estimate: Estimate };

export interface AssistantMessage {
  id: string;
  role: "user" | "assistant" | "system";
  text: string;
  actions: AssistantAction[];
  createdAt: string;
}

export interface UploadTicket {
  mediaId: string;
  uploadUrl: string;
  method: "PUT";
  headers: Record<string, string>;
  expiresAt: string;
}

export type CaptureFileName = "capturedRoom.json" | "room.usdz" | "geometry.json";

export interface CaptureTicket {
  captureId: string;
  uploads: { name: CaptureFileName; uploadUrl: string; headers: Record<string, string>; expiresAt: string }[];
}

export interface PublishResult {
  project: Project;
  requests: { tradeId: string; requestId: string; reference: string }[];
}

export interface ModelResponse {
  geometry: PlanGeometry | null;
  version: number | string | null;
}

/* ---- Design studio (contract "Design studio") ---- */
export type DesignStatus = "QUEUED" | "RUNNING" | "DONE" | "FAILED" | "BLOCKED";

export interface DesignImage {
  id: string;
  url: string | null;
  thumbnailUrl: string | null;
  width: number | null;
  height: number | null;
}

export interface Design {
  id: string;
  projectId: string;
  roomId: string | null;
  mode: DesignMode;
  style: StyleId | null;
  roomType: RoomType | null;
  prompt: string | null;
  sourceMediaId: string | null;
  referenceMediaId: string | null;
  galleryItemId: string | null;
  /** Read URL of the source photo (before), CLEAN only. */
  sourceUrl: string | null;
  status: DesignStatus;
  images: DesignImage[];
  favourite: boolean;
  errorCode: string | null;
  createdAt: string;
}

export interface GalleryItem {
  id: string;
  style: StyleId;
  roomType: RoomType;
  title: string | null;
  imageUrl: string;
  thumbnailUrl: string | null;
}

export interface LayoutResponse {
  layout: unknown | null;
  rowVersion: string | number | null;
}

export interface PlanImportRoom {
  name: string;
  floor: number | null;
  roomType: string | null;
  lengthMm: number | null;
  widthMm: number | null;
  heightMm: number | null;
  areaM2: number | null;
}

export interface PlanImportResult {
  rooms: PlanImportRoom[];
  notes: string[];
}
