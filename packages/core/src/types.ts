// MongoDB document shapes, unchanged from FlowBAT 1.5.x so that a migrated
// database works as-is. Ids are Meteor-style strings (17 chars from the
// "unmistakable" alphabet, or verbose fixture ids such as "Default").

export type Id = string;

export type QueryInterface = "builder" | "cmd";
export type QueryOutput = "rwcut" | "rwstats" | "rwcount";
export type QueryPresentation = "table" | "chart";
export type StartDateType = "interval" | "offset";
export type RwstatsDirection = "top" | "bottom";
export type RwstatsMode = "count" | "threshold" | "percentage";

/** `queries` collection. See defaults.ts for the insert defaults. */
export interface QueryDoc {
  _id: Id;
  name: string;
  // --- input (rwfilter) ---
  /** "builder" uses the form fields below; anything else (normally "cmd") uses `cmd`. */
  interface: QueryInterface | string;
  cmd: string;
  exclusionsCmd: string;
  startDateType: StartDateType | string;
  startDateOffsetEnabled: boolean;
  startDateOffset: string;
  startDateEnabled: boolean;
  startDate: string;
  endDateEnabled: boolean;
  endDate: string;
  sensorEnabled: boolean;
  sensor: string;
  typesEnabled: boolean;
  types: string[];
  daddressEnabled: boolean;
  daddress: string;
  saddressEnabled: boolean;
  saddress: string;
  anyAddressEnabled: boolean;
  anyAddress: string;
  dipSetEnabled: boolean;
  dipSet: Id | null;
  sipSetEnabled: boolean;
  sipSet: Id | null;
  anySetEnabled: boolean;
  anySet: Id | null;
  tupleFileEnabled: boolean;
  tupleFile: Id | null;
  tupleDirectionEnabled: boolean;
  tupleDirection: string;
  tupleDelimiterEnabled: boolean;
  tupleDelimiter: string;
  tupleFieldsEnabled: boolean;
  tupleFields: string;
  dportEnabled: boolean;
  dport: string;
  sportEnabled: boolean;
  sport: string;
  aportEnabled: boolean;
  aport: string;
  dccEnabled: boolean;
  dcc: string[];
  sccEnabled: boolean;
  scc: string[];
  protocolEnabled: boolean;
  protocol: string;
  flagsAllEnabled: boolean;
  flagsAll: string;
  activeTimeEnabled: boolean;
  activeTime: string;
  additionalParametersEnabled: boolean;
  additionalParameters: string;
  additionalExclusionsCmdEnabled: boolean;
  additionalExclusionsCmd: string;
  // --- output: rwcut ---
  fields: string[];
  fieldsOrder: string[];
  // --- output: rwstats ---
  rwstatsDirection: RwstatsDirection | string;
  rwstatsMode: RwstatsMode | string;
  rwstatsCountModeValue: string;
  rwstatsThresholdModeValue: string;
  rwstatsPercentageModeValue: string;
  rwstatsBinTimeEnabled: boolean;
  rwstatsBinTime: string;
  rwstatsFields: string[];
  rwstatsFieldsOrder: string[];
  rwstatsValues: string[];
  rwstatsValuesOrder: string[];
  rwstatsPrimaryValue: string;
  rwstatsCmd: string;
  // --- output: rwcount ---
  rwcountBinSizeEnabled: boolean;
  rwcountBinSize: string;
  rwcountLoadSchemeEnabled: boolean;
  rwcountLoadScheme: string;
  rwcountSkipZeroes: boolean;
  rwcountFields: string[];
  rwcountCmd: string;
  // --- results ---
  result: string;
  error: string;
  /** Exit code of the last command. Written by execution, never by clients. */
  code?: number;
  output: QueryOutput | string;
  presentation: QueryPresentation | string;
  chartType: string;
  chartHeight: number;
  chartHiddenFields: string[];
  expandedFieldsets: string[];
  // --- paging / sorting ---
  startRecNum: number;
  sortField: string;
  sortReverse: boolean;
  // --- scheduling ---
  /** Re-run interval in ms; 0 = off. */
  executingInterval: number;
  executingAt: Date | null;
  // --- state ---
  isInputStale: boolean;
  isOutputStale: boolean;
  isUTC: boolean;
  isQuick: boolean;
  isNew: boolean;
  ownerId: Id;
  updatedAt: Date;
  createdAt: Date;
}

/** `configs` collection: a single document (fixture id "Default"). */
export interface ConfigDoc {
  _id: Id;
  isSetupComplete?: boolean;
  isSSH?: boolean;
  host?: string;
  port?: string;
  user?: string;
  identityFile?: string;
  siteConfigFile?: string;
  dataRootdir?: string;
  dataTempdir?: string;
  isNew?: boolean;
  updatedAt?: Date;
  createdAt?: Date;
}

/** `ipsets` collection. `contents` is one IP/CIDR per line, fed to rwsetbuild. */
export interface IPSetDoc {
  _id: Id;
  name: string;
  note: string;
  contents: string;
  isOutputStale: boolean;
  isNew: boolean;
  ownerId: Id;
  updatedAt: Date;
  createdAt: Date;
}

/** `tuples` collection: same shape as IPSetDoc; `contents` is a SiLK tuple file. */
export type TupleDoc = IPSetDoc;

export type UserGroup = "admin" | "analyst";

export interface UserProfile {
  name: string;
  initials?: string;
  numRecs: number;
  dashboardQueryIds: Id[];
  isRealName: boolean;
  locale?: string;
}

/** Meteor accounts user document (`users` collection). */
export interface UserDoc {
  _id: Id;
  emails: { address: string; verified: boolean }[];
  profile: UserProfile;
  group?: UserGroup | string;
  services?: {
    password?: { bcrypt?: string; reset?: { token: string; email: string; when: Date; reason?: string } };
    resume?: { loginTokens?: { hashedToken: string; when: Date }[] };
    [service: string]: unknown;
  };
  isNew?: boolean;
  isInvitation?: boolean;
  invitations?: unknown[];
  status?: unknown;
  createdAt: Date;
}

/** `emails` collection: the outgoing mail queue (server/startup.coffee). */
export interface EmailDoc {
  _id: Id;
  from: string;
  to: string;
  subject: string;
  html?: string;
  text?: string;
}

/** The subset of user.profile the command builders read. */
export interface CommandProfile {
  numRecs?: number | string;
  [key: string]: unknown;
}
