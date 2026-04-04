import app from "./app.js";
import { env } from "./config/env.js";

const PORT = env.PORT;

app.listen(PORT, () => {
  console.log(
    `app is listening on port ${PORT} and running at => http://localhost:${PORT} and your current enivornment is ${env.NODE_ENV}`,
  );
});
