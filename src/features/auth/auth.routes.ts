import express from "express";
import { AuthController } from "./auth.controller.js";
import { AuthRepository } from "./auth.repository.js";
import { prisma } from "../../config/db.js";
import { AuthService } from "./auth.service.js";
import { validate } from "../../middlewares/validate.js";
import { loginSchema, registerSchema } from "./auth.schemas.js";

const router = express.Router();

const authRepository = new AuthRepository(prisma);
const authService = new AuthService(authRepository);
const authController = new AuthController(authService);

router.post("/register", validate({ body: registerSchema }), (req, res, next) =>
  authController.register(req, res, next),
);

router.post("/login", validate({ body: loginSchema }), (req, res) =>
  authController.login(req, res),
);

export default router;
