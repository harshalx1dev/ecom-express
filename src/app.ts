import express, { NextFunction, Request, Response } from "express";
import cors from 'cors';
import { configDotenv } from 'dotenv';
import authRouter from "./routes/auth.routes";
import storeRouter from "./routes/store/store.routes";
import webhookRouter from "./routes/webhook.routes";
import cloudinaryRouter from "./routes/cloudinary.routes";

configDotenv();

// Express App
const app = express();

const origins = process.env.WHITELISTED_URLS?.split(';');

app.use(cors({
  origin(origin, callback) {
    if (!origin) return callback(null, true);
    if (origins && origins.includes(origin)) return callback(null, true);
    return callback(new Error("CORS blocked: " + origin));
  },
  methods: 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',
  credentials: true
}))

// Webhooks: Stripe signature checks need the raw body, so mount this BEFORE express.json()
app.use('/api/webhook', webhookRouter);

// JSON Body Parser
app.use(express.json());

// Auth Route
app.use('/api/auth', authRouter);

// Signed image uploads
app.use('/api/cloudinary', cloudinaryRouter);

// Store Route
app.use('/api', storeRouter);

// 404 handler for unmatched routes
app.use((req: Request, res: Response) => {
  res.status(404).json({
    error: 'Route not found',
    path: req.originalUrl,
    method: req.method,
  });
});

// Error-handling middleware
app.use((err: Error, req: Request, res: Response, next: NextFunction) => {
  // Prisma foreign-key violation: the record is still referenced by others (no onDelete is defined)
  if ((err as { code?: string }).code === 'P2003') {
    return res.status(409).json({ status: 'error', message: 'This item is still used by other records. Remove or reassign them first.' });
  }

  console.error('[UNHANDLED_ERROR]', err);
  return res.status(500).json({ status: 'error', message: 'Internal Server Error!' });
});

// Server Listener
// app.listen(process.env.PORT, () => console.log(`Server up and running on PORT: ${process.env.PORT}\nhttp://localhost:5000/`))
export default app;