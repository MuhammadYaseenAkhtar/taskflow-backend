import express from "express";
import globalErrorHandler from "./middlewares/globalErrorHandler.js";
import { ApiError } from "./utils/ApiError.js";

const app = express();

app.get("/", (_req, res) => {
  res.send("Welcome to express ");
});

// 404 - Not Found
app.use((req, _res, next) => {
  next(new ApiError(404, `Cannot ${req.method} ${req.path}`));
});

// *** Global Error Handler - Must be last ***
app.use(globalErrorHandler);

export default app;
