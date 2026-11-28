import type { Request, Response, NextFunction } from "express";

// Wraps a controller so rejected promises reach the central error handler.
export const handle =
  (run: (req: Request, res: Response) => Promise<void>) =>
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      await run(req, res);
    } catch (error) {
      next(error);
    }
  };
