import express from "express";

const app = express();

app.get("/", (_req, res) => {
  res.send("Welcome to express ");
});

export default app;
