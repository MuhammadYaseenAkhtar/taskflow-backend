import express from "express";
import { UserController } from "./users.controller.js";
import { UserService } from "./users.service.js";
import { UserRepository } from "./users.repository.js";
import { prisma } from "../../config/db.js";
import { authenticate } from "../../middlewares/authenticate.js";
import { validate } from "../../middlewares/validate.js";
import { updatePasswordSchema, updateProfileSchema } from "./users.schemas.js";
import { verifyActiveUser } from "../../middlewares/verifyActiveUser.js";

const router = express.Router();

const userRepository = new UserRepository(prisma);
const userService = new UserService(userRepository);
const userController = new UserController(userService);

router.get("/me", authenticate, verifyActiveUser, (req, res) =>
  userController.me(req, res),
);

router.patch(
  "/me/password",
  authenticate,
  verifyActiveUser,
  validate({ body: updatePasswordSchema }),
  (req, res) => userController.updatePassword(req, res),
);

router.patch(
  "/me",
  authenticate,
  verifyActiveUser,
  validate({ body: updateProfileSchema }),
  (req, res) => userController.updateProfile(req, res),
);

export default router;
