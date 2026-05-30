import { randomBytes } from "node:crypto";

import jwt from "jsonwebtoken";
import type { JwtPayload } from "jsonwebtoken";
import { env } from "../config/env.js";

type JwtExpiry = `${number}${"ms" | "s" | "m" | "h" | "d"}`;

export function generateAccessToken(payload: JwtPayload): string {
  return jwt.sign(payload, env.JWT_SECRET, {
    algorithm: "HS256",
    expiresIn: env.JWT_EXPIRY as JwtExpiry,
    issuer: "taskFlow",
  });
}

export function generateRefreshToken(): string {
  return randomBytes(32).toString("hex"); // randomBytes(64).toString("hex")- 512-bit
}

export function generateToken(): string {
  return randomBytes(32).toString("hex"); // 256-bit
}
