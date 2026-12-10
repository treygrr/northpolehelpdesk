import { createHmac } from "node:crypto";
import { db } from "./data.ts";

/** A keyed hash with this site's secret. Used to sign tokens and to check answers without storing them. */
export const keyedHash = (text: string) =>
  createHmac("sha256", db.signingSecret).update(text).digest("base64url");
