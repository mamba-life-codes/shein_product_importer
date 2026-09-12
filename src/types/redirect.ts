/** One step in the observed navigation/request timeline. */
export type NavigationEventKind = "request" | "response" | "framenavigated";

export interface NavigationEvent {
  kind: NavigationEventKind;
  at: string;
  url: string;
  method?: string;
  resourceType?: string;
  status?: number;
  location?: string | null;
  contentType?: string | null;
  /** Response URL when different from request URL (Playwright response.url()). */
  responseUrl?: string;
}

export interface DocumentRequestRecord {
  url: string;
  method: string;
  status: number | null;
  contentType: string | null;
  location: string | null;
}

export interface RelevantNetworkRequest {
  url: string;
  method: string;
  status: number | null;
  contentType: string | null;
}

export interface IdentifierHit {
  identifier: string;
  location: string;
  /** Short surrounding context. */
  snippet: string;
}

export interface RedirectSignal {
  kind: "window.location" | "location.href" | "location.replace" | "location.assign" | "meta_refresh" | "redirect_url" | "embedded_config" | "json_id";
  snippet: string;
}

export interface FinalPageState {
  finalUrl: string;
  title: string;
  visibleTextPreview: string;
  productLookingElementCount: number;
  imageCount: number;
  linkCount: number;
  xhrFetchCount: number;
}

export interface ProfileRunResult {
  profile: "desktop" | "mobile";
  userAgent: string;
  viewport: { width: number; height: number };
  navigationChain: NavigationEvent[];
  documentRequests: DocumentRequestRecord[];
  relevantNetworkRequests: RelevantNetworkRequest[];
  redirectSignals: RedirectSignal[];
  identifierHits: IdentifierHit[];
  initialHtmlPreview: string;
  finalState: FinalPageState;
  httpRedirectStatuses: number[];
  notes: string[];
}

export type RedirectType = "http" | "javascript" | "meta" | "unknown" | "mixed";

export interface RedirectAnalysis {
  initialUrl: string;
  finalUrl: string;
  redirectType: RedirectType;
  redirectChain: string[];
  sharedLinkIdFound: boolean;
  sharedLinkIdLocations: string[];
  urlFromFound: boolean;
  urlFromLocations: string[];
  possibleShareEndpoints: RelevantNetworkRequest[];
  desktop: ProfileRunResult;
  mobile: ProfileRunResult;
  conclusion: string;
}

export interface NetworkSummary {
  initialUrl: string;
  inspectedAt: string;
  desktop: {
    documentRequests: DocumentRequestRecord[];
    relevantNetworkRequests: RelevantNetworkRequest[];
    xhrFetchCount: number;
    finalUrl: string;
  };
  mobile: {
    documentRequests: DocumentRequestRecord[];
    relevantNetworkRequests: RelevantNetworkRequest[];
    xhrFetchCount: number;
    finalUrl: string;
  };
}
