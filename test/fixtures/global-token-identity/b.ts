import { NodeToken } from "@illuma/core";

export const SHARED_ALIAS = new NodeToken<string>("SHARED", { global: true });

export const LOCAL = new NodeToken<string>("LOCAL");
