import express from "express";
import { UserController } from "./users.controller.js";
import { UserService } from "./users.service.js";
import { UserRepository } from "./users.repository.js";
import { prisma } from "../../config/db.js";
import { authenticate } from "../../middlewares/authenticate.js";

const router = express.Router();

const userRepository = new UserRepository(prisma);
const userService = new UserService(userRepository);
const userController = new UserController(userService);

router.get("/me", authenticate, (req, res) => userController.me(req, res));

export default router;
