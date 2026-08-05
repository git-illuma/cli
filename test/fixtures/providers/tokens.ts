import { NodeToken } from "@illuma/core";

export const CONFIG = new NodeToken<string>("CONFIG");
export const DB = new NodeToken<{ cfg: string }>("DB");
export const SERVICE = new NodeToken<unknown>("SERVICE");
export const PRIMARY_DB = new NodeToken<{ cfg: string }>("PRIMARY_DB");
