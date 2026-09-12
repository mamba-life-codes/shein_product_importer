/** Safe subset of request headers (no cookies / auth / session). */
export interface SafeRequestHeaders {
  contentType: string | null;
  accept: string | null;
  acceptLanguage: string | null;
  origin: string | null;
  referer: string | null;
  /** Other non-sensitive headers that may be needed to understand the call. */
  other: Record<string, string>;
}

export interface CartShareRequestCapture {
  url: string;
  method: string;
  contentType: string | null;
  body: string | null;
  headers: SafeRequestHeaders;
  capturedAt: string;
}

export interface CartShareResponseCapture {
  status: number | null;
  contentType: string | null;
  bodyText: string;
  responseIsJson: boolean;
  sizeBytes: number;
  capturedAt: string;
}

export interface DiscoveredProductFields {
  productId: { value: string | null; path: string | null };
  name: { value: string | null; path: string | null };
  originalOrListPrice: { value: string | null; path: string | null };
  salePrice: { value: string | null; path: string | null };
  currency: { value: string | null; path: string | null };
  sizes: { values: string[]; paths: string[] };
  imageUrls: { values: string[]; paths: string[] };
  /** Absolute JSON path to the product-like object. */
  objectPath: string;
  /** All keys present on this object (and shallow nested price/size objects). */
  keysObserved: string[];
}

export interface CartShareAnalysis {
  endpointObserved: boolean;
  status: number | null;
  contentType: string | null;
  responseIsJson: boolean;
  productDataFound: boolean;
  productCount: number;
  products: DiscoveredProductFields[];
  fieldPaths: Record<string, string[]>;
  imageCount: number;
  possibleNextSteps: string[];
  finalUrl: string;
  notes: string[];
  responseSizeBytes: number;
}
