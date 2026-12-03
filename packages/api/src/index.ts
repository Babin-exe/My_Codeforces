import express from "express";
import { authRouter } from "./routes/auth.route.ts";
import { problemRouter } from "./routes/problem.route.ts";
import { errorHandler } from "./middleware/error.middleware.ts";
import cookieParser from "cookie-parser";
import { initStorage } from "./db/s3.ts";
import { initQueue } from "./db/kafka.ts";

const app = express();
app.use(express.json());
app.use(cookieParser());
const PORT = process.env.PORT || 4000;

app.use("/api/auth", authRouter);
app.use("/api/problems", problemRouter);


app.get("/", (req, res) => {
    console.log("Request from the user...");
    return res.status(200).json({ success: true, message: "Hehe" });
});



app.use(errorHandler);

async function startServer() {

    try {

        await initStorage();
        await initQueue();

        app.listen(PORT, async () => {
            console.log(`Listening to port ${PORT}`);
        })
    } catch (error) {
        console.log("Failed to start the server:", error);
        process.exit(1);
    }

};

startServer();
