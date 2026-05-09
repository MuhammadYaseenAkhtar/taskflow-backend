import supertest from "supertest";
import app from "../../app.js";

/**
 * Supertest agent wrapping the Express app.
 * No port binding needed — supertest handles that internally.
 * Import this in every integration test file.
 */
export const request = supertest(app);
