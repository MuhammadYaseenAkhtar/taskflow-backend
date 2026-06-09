import express from "express";
import { AuthController } from "./auth.controller.js";
import { AuthRepository } from "./auth.repository.js";
import { prisma } from "../../config/db.js";
import { AuthService } from "./auth.service.js";
import { validate } from "../../middlewares/validate.js";
import { loginSchema, registerSchema } from "./auth.schemas.js";
import { authenticate } from "../../middlewares/authenticate.js";
import { verifyActiveUser } from "../../middlewares/verifyActiveUser.js";
import { strictLimiter } from "../../middlewares/rateLimiter.js";

const router = express.Router();

const authRepository = new AuthRepository(prisma);
const authService = new AuthService(authRepository);
const authController = new AuthController(authService);

router.post(
  "/register",
  strictLimiter,
  validate({ body: registerSchema }),
  (req, res, next) => authController.register(req, res, next),
);

router.post(
  "/login",
  strictLimiter,
  validate({ body: loginSchema }),
  (req, res) => authController.login(req, res),
);

router.post("/logout", authenticate, verifyActiveUser, (req, res) =>
  authController.logout(req, res),
);

router.post("/logout-all", authenticate, verifyActiveUser, (req, res) =>
  authController.logoutAll(req, res),
);

router.post("/refresh", strictLimiter, (req, res) =>
  authController.refresh(req, res),
);

export default router;
