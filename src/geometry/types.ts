/**
 * PlanGeometry v1: the canonical room geometry shared by every client and the backend (docs/planner-api-contract.md,
 * "Room capture and 3D"). Metres, right-handed, y up, floor at y = 0. Plan coordinates are [x, z].
 *
 * This folder is pure TypeScript (no React, no React Native, no three.js) so it can be shared with web and admin.
 */
export type Vec2 = [number, number];
export type Vec3 = [number, number, number];

export type CaptureMethod = "ROOMPLAN" | "ARCORE_GUIDED" | "MANUAL";
export type OpeningType = "DOOR" | "WINDOW" | "OPENING";
export type Confidence = "HIGH" | "MEDIUM" | "LOW";

export interface PlanWall {
  id: string;
  start: Vec2;
  end: Vec2;
  height: number;
  thickness: number;
}

export interface PlanOpening {
  id: string;
  wallId: string;
  type: OpeningType;
  /** Distance in metres along the wall from its start to the opening's near edge. */
  offset: number;
  width: number;
  height: number;
  /** Height of the opening's bottom edge above the floor (0 for doors). */
  sillHeight: number;
}

export interface PlanObject {
  id: string;
  category: string;
  /** Centre of the object's bounding box. */
  position: Vec3;
  rotationY: number;
  size: Vec3;
}

export interface PlanRoom {
  id: string;
  name: string;
  floorIndex: number;
  ceilingHeight: number;
  /** Closed polygon (first point not repeated), counter-clockwise = positive shoelace area in (x, z). */
  floorPolygon: Vec2[];
  walls: PlanWall[];
  openings: PlanOpening[];
  objects: PlanObject[];
  confidence: Confidence;
}

export interface PlanGeometry {
  version: 1;
  units: "m";
  source: CaptureMethod;
  capturedAt: string;
  device: { model: string; os: string; appVersion: string };
  rooms: PlanRoom[];
}

/** Measurement kinds and provenance used by the API (integer millimetres). */
export type MeasurementKind = "LENGTH" | "WIDTH" | "HEIGHT" | "DOOR" | "WINDOW";
export type MeasurementSource = "CUSTOMER" | "PROVIDER" | "AI_SUGGESTED" | CaptureMethod | "LASER";
export type MeasurementStatus = "UNCONFIRMED" | "CUSTOMER_CONFIRMED" | "PRO_VERIFIED";
