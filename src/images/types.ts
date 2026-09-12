export type ImageCandidateType =
  | "primary"
  | "origin"
  | "processed"
  | "gallery"
  | "thumbnail"
  | "unknown";

export type ImageCandidate = {
  url: string;
  type: ImageCandidateType;
  width?: number | null;
  height?: number | null;
  order: number;
  sourceField: string;
};

export type SelectedProductImages = {
  goodsId: string;
  name: string;
  availability: "available" | "unavailable";
  rawCandidateCount: number;
  selectedCount: number;
  candidates: ImageCandidate[];
  images: string[];
};

export type ImageUrlProbeResult = {
  url: string;
  status: number | null;
  contentType: string | null;
  sizeBytes: number | null;
  finalUrl: string | null;
  redirected: boolean;
  ok: boolean;
  error?: string;
};
