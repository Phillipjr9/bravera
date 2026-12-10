import { app } from "./index.js";

const PORT = Number(process.env.API_PORT || 3001);
app.listen(PORT, "127.0.0.1", () => {
  console.log(`Bravera API on http://127.0.0.1:${PORT}`);
  console.log("Bravera API ready");
});
